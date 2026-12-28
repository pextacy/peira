// Finds the transactions of a bounty. The arena stores what happened, but not in which transaction.
//
// 1. The deployment record knows those of the examples.
// 2. The RPC server has the arena's events, but only for about the last seven days.
// 3. Horizon keeps every transaction of an account, so it can fill gaps for the two main people.
// What none of them knows stays null.
import { scValToNative, StrKey, Transaction, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import { bountyRecord, getSeal, getTrial, server } from "./client.ts";
import { ARENA, deployment, PASSPHRASE } from "./config.ts";
import * as encode from "./encode.ts";
import { PeiraError } from "./errors.ts";
import { eventsBetween, HORIZON, MARGIN } from "./network.ts";
import type { Bounty, BountyTxs, Step, Trial } from "./types.ts";

/** The server looks through at most this many ledgers per request. */
const WINDOW = 10_000;

type Recorded = { bounty: number; open_tx?: string; seal_tx?: string; strike_tx?: string };

/** Never fails because of a missing or slow source: it returns what could be found. */
export async function getBountyTxs(id: number): Promise<BountyTxs> {
  const [found, trial] = await Promise.all([bountyRecord(id), getTrial(id)]);
  const txs: BountyTxs = { open: null, seals: [], seal: null, strike: null, announce: null, withdraw: null, complete: false, unanswered: false };
  if (!found) return txs;
  const bounty = encode.readBounty(id, found.value);

  const noAnswer = () => {
    txs.unanswered = true;
  };
  await addEvents(txs, id, found.ledger).catch(noAnswer);

  const examples: Recorded[] = [...Object.values(deployment.examples), ...Object.values(deployment.open)];
  const recorded = examples.find((example) => example.bounty === id);
  txs.open ??= recorded?.open_tx ?? null;
  txs.strike ??= recorded?.strike_tx ?? null;

  const lacks = !txs.open || (bounty.leavesAt && !txs.announce) || (bounty.status === "Withdrawn" && !txs.withdraw);
  await Promise.all([
    lacks && addFromAccount(txs, bounty, bounty.offer.sponsor).catch(noAnswer),
    trial && (txs.seals.length < bounty.attempts || !txs.strike) && addFromAccount(txs, bounty, trial.hunter).catch(noAnswer),
  ]);

  // A hunter may have sealed several attacks here, also ones that no server lists any more. Then the
  // strike has to tell which seal won.
  const winners = txs.seals.filter((s) => s.hunter === trial?.hunter);
  txs.seal = recorded?.seal_tx ?? null;
  if (!txs.seal && winners.length === 1 && txs.seals.length >= bounty.attempts) txs.seal = winners[0]!.tx;
  else if (!txs.seal && winners.length && trial && txs.strike) {
    const won = await revealed(id, trial, txs.strike).catch(noAnswer);
    txs.seal = winners.find((s) => s.fingerprint === won?.fingerprint)?.tx ?? null;
  }
  txs.complete = Boolean(txs.open) && txs.seals.length >= bounty.attempts;
  return txs;
}

/** Goes back from the last change of the bounty until its opening, or until the server's memory ends. */
async function addEvents(txs: BountyTxs, id: number, lastChange: number): Promise<void> {
  const number = encode.u32(id).toXdr("base64");
  const topic = (name: string, ...more: string[]) => [encode.symbol(name).toXdr("base64"), number, ...more];
  const topics = [topic("opened"), topic("announced"), topic("withdrawn"), topic("sealed", "*"), topic("struck", "*")];
  const oldest = (await server.getHealth()).oldestLedger + MARGIN;
  for (let end = lastChange + 1; !txs.open && end > oldest; end -= WINDOW) {
    const events = await eventsBetween(Math.max(oldest, end - WINDOW), end, topics);
    const seals: BountyTxs["seals"] = [];
    for (const { topic: [name, , who], value, txHash } of events) {
      const kind = String(scValToNative(name!));
      if (kind === "sealed") seals.push({ tx: txHash, hunter: scValToNative(who!), fingerprint: encode.toHex(scValToNative(value).fingerprint) });
      if (kind === "opened") txs.open = txHash;
      if (kind === "struck") txs.strike = txHash;
      if (kind === "announced") txs.announce = txHash;
      if (kind === "withdrawn") txs.withdraw = txHash;
    }
    txs.seals.unshift(...seals);
  }
}

/** Looks through the last 200 transactions of one account for calls about this bounty. */
async function addFromAccount(txs: BountyTxs, bounty: Bounty, account: string): Promise<void> {
  if (!StrKey.isValidEd25519PublicKey(account)) return; // Horizon lists nothing for a contract
  const response = await fetch(`${HORIZON}/accounts/${account}/transactions?order=desc&limit=200`, { signal: AbortSignal.timeout(20_000) });
  if (response.status === 404) return; // it knows no such account
  if (!response.ok) throw new PeiraError("Horizon didn't answer. Try again in a minute.");
  const page: { _embedded: { records: { hash: string; envelope_xdr: string }[] } } = await response.json();
  const calls = page._embedded.records.flatMap(({ hash, envelope_xdr }) => {
    const call = arenaCall(envelope_xdr);
    return call ? [{ hash, ...call }] : [];
  });
  const about = (func: string) => calls.filter((c) => c.func === func && scValToNative(c.args[0]!) === bounty.id);

  // An opening doesn't name its bounty. The offer identifies it, if we see the whole history of the
  // account and the same offer wasn't made twice.
  const offer = encode.offer(bounty.offer);
  const openings = calls.filter((c) => c.func === "open" && c.args[0]!.equals(offer));
  if (openings.length === 1 && page._embedded.records.length < 200) txs.open ??= openings[0]!.hash;

  txs.strike ??= about("strike")[0]?.hash ?? null;
  txs.announce ??= about("announce").at(-1)?.hash ?? null; // later calls changed nothing
  txs.withdraw ??= about("withdraw")[0]?.hash ?? null;
  const missing = about("seal").filter((c) => !txs.seals.some((s) => s.tx === c.hash));
  txs.seals.unshift(...missing.map((c) => ({ tx: c.hash, hunter: account, fingerprint: encode.toHex(scValToNative(c.args[2]!)) })).reverse());
}

interface Sent {
  /** Unix seconds. */
  at: number;
  ledger: number;
  envelope: string;
  /** What the network took for it, in stroops. */
  fee: bigint;
}

const sent = new Map<string, Promise<Sent>>();

/** When a transaction happened, and what was in it. Horizon keeps this until testnet is reset. */
export function getTransaction(tx: string): Promise<Sent> {
  const known = sent.get(tx) ?? readTransaction(tx);
  sent.set(tx, known);
  known.catch(() => sent.delete(tx));
  return known;
}

async function readTransaction(tx: string): Promise<Sent> {
  const response = await fetch(`${HORIZON}/transactions/${tx}`, { signal: AbortSignal.timeout(20_000) });
  if (response.status === 404) throw new PeiraError("Horizon doesn't know this transaction (yet).");
  if (!response.ok) throw new PeiraError("Horizon didn't answer. Try again in a minute.");
  const { created_at, ledger, envelope_xdr, fee_charged } = await response.json();
  return { at: Math.floor(Date.parse(created_at) / 1000), ledger, envelope: envelope_xdr, fee: BigInt(fee_charged) };
}

export interface SealCheck {
  fingerprint: string;
  sealedIn: number;
  struckIn: number;
}

/** The fingerprint of what a strike revealed, and the ledger it is in. */
async function revealed(id: number, trial: Trial, strikeTx: string): Promise<{ fingerprint: string; ledger: number }> {
  const { envelope, ledger } = await getTransaction(strikeTx);
  const call = arenaCall(envelope);
  if (call?.func !== "strike" || scValToNative(call.args[0]!) !== id) throw new PeiraError("This transaction isn't the strike on this bounty.");
  const [, hunter, steps, salt] = call.args as [xdr.ScVal, xdr.ScVal, xdr.ScVal, xdr.ScVal];
  if (!sameSteps(trial.steps, steps) || scValToNative(hunter) !== trial.hunter) {
    throw new PeiraError("The strike and the record of this trial don't show the same attack.");
  }
  return { fingerprint: encode.fingerprint(id, trial.hunter, trial.steps, encode.toHex(scValToNative(salt))), ledger };
}

/**
 * Computes the fingerprint again from what the strike revealed, and looks it up among the seals on
 * chain. So nobody has to believe that the attack was fixed before it was shown.
 */
export async function checkSeal(id: number, trial: Trial, strikeTx: string): Promise<SealCheck> {
  const { fingerprint, ledger } = await revealed(id, trial, strikeTx);
  const sealedIn = await getSeal(id, trial.hunter, fingerprint);
  if (sealedIn === null) throw new PeiraError("The seal isn't on the network any more. The network archives seals after about 90 days.");
  return { fingerprint, sealedIn, struckIn: ledger };
}

export interface Deed {
  tx: string;
  /** Unix seconds. */
  at: number;
  worked: boolean;
  /** For example "strike". null = something that isn't about the arena. */
  func: string | null;
  bounty: number | null;
}

/** The last ten transactions of an account, and what they had to do with the arena. */
export async function lastDeeds(account: string): Promise<Deed[]> {
  const response = await fetch(`${HORIZON}/accounts/${account}/transactions?order=desc&limit=10&include_failed=true`, { signal: AbortSignal.timeout(20_000) });
  if (response.status === 404) return []; // not on testnet yet
  if (!response.ok) throw new PeiraError("Horizon didn't answer. Try again in a minute.");
  const { _embedded } = await response.json();
  return _embedded.records.map(({ hash, created_at, successful, envelope_xdr }: any): Deed => {
    const call = arenaCall(envelope_xdr);
    const first = call?.args[0];
    return {
      tx: hash,
      at: Math.floor(Date.parse(created_at) / 1000),
      worked: successful,
      func: call?.func ?? null,
      bounty: call && call.func !== "open" && first ? Number(scValToNative(first)) : null,
    };
  });
}

const sameSteps = (steps: Step[], value: xdr.ScVal) => encode.steps(steps).equals(value);

function arenaCall(envelope: string): { func: string; args: xdr.ScVal[] } | null {
  const tx = TransactionBuilder.fromXDR(envelope, PASSPHRASE);
  const operation = tx instanceof Transaction ? tx.operations[0] : tx.innerTransaction.operations[0];
  if (operation?.type !== "invokeHostFunction" || operation.func.type !== "hostFunctionTypeInvokeContract") return null;
  const { contractAddress, functionName, args } = operation.func.value;
  if (!contractAddress.equals(encode.address(ARENA).value as xdr.ScAddress)) return null;
  return { func: functionName.toString(), args };
}
