// Talks to the testnet RPC server: reads the arena, checks what a signature would approve, and sends.
import { Account as Source, Address, hash, Keypair, Operation, rpc, scValToNative, StrKey, type Transaction, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import { ARENA, deployment, PASSPHRASE, TOKENS, USDC_ISSUER } from "./config.ts";
import * as encode from "./encode.ts";
import { ArenaError, explain, OutsideError, PeiraError, simulationError } from "./errors.ts";
import { storyOf, workOf } from "./story.ts";
import type { Account, Bounty, Offer, Rehearsal, Sent, Step, Trial } from "./types.ts";

type ScVal = xdr.ScVal;
type Invocation = xdr.SorobanAuthorizedInvocation;

export const server = new rpc.Server(deployment.rpc, { timeout: 15_000 });
export const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** The most we pay for priority, on top of the real cost: 0.01 XLM. */
const INCLUSION_FEE = "100000";
/** Calls to the arena cost about 1 XLM at most, but a hostile contract could make a strike expensive. */
const MAX_FEE = 100_000_000n; // 10 XLM
/** Uploading runs no contract code, but its cost grows with the size: about 15 XLM for the largest file. */
const MAX_UPLOAD_FEE = 250_000_000n; // 25 XLM
/** Only one new bounty fits into a ledger, so many visitors at once need several tries. A wallet asks each time. */
const TRIES = { throwaway: 12, wallet: 4 };

// ---- Reading ----

const dataKey = (key: ScVal) =>
  xdr.LedgerKey.contractData(
    new xdr.LedgerKeyContractData({
      contract: new Address(ARENA).toScAddress(),
      key,
      durability: xdr.ContractDataDurability.persistent,
    }),
  );

export interface Stored {
  value: ScVal;
  /** The ledger of the last change. */
  ledger: number;
}

/** Reads the arena's records directly, many at once. Missing ones are null. */
async function records(keys: ScVal[]): Promise<(Stored | null)[]> {
  const found = new Map<string, Stored>();
  for (let i = 0; i < keys.length; i += 200) {
    const { entries } = await server.getLedgerEntries(...keys.slice(i, i + 200).map(dataKey));
    for (const { val, lastModifiedLedgerSeq = 0 } of entries) {
      if (val.type !== "contractData") continue;
      found.set(val.value.key.toXdr("base64"), { value: val.value.val, ledger: lastModifiedLedgerSeq });
    }
  }
  return keys.map((key) => found.get(key.toXdr("base64")) ?? null);
}

const record = async (name: "Bounty" | "Trial", id: number) => (await records([encode.variant(name, encode.u32(id))]))[0]!;
export const bountyRecord = (id: number) => record("Bounty", id);

/** Runs a read-only call. Nobody signs or pays. */
const read = async (contract: string, func: string, args: ScVal[]) => (await simulateRead(contract, func, args)).result!.retval;

async function simulateRead(contract: string, func: string, args: ScVal[]) {
  const nobody = new Source(StrKey.encodeEd25519PublicKey(new Uint8Array(32)), "0");
  const sim = await server.simulateTransaction(build(nobody, Operation.invokeContractFunction({ contract, function: func, args })));
  if (rpc.Api.isSimulationError(sim)) throw simulationError(sim.error);
  if (sim.result!.auth.length) {
    throw new PeiraError("This contract asks for somebody's approval during the attack. A real strike doesn't give it, so this result can't be trusted.");
  }
  return sim;
}

/** How many bounties were ever opened. They are numbered from 1. */
export const getCount = async (): Promise<number> => scValToNative(await read(ARENA, "count", []));

export async function getBounty(id: number): Promise<Bounty> {
  const found = await bountyRecord(id);
  if (found) return encode.readBounty(id, found.value);
  if (id >= 1 && id <= (await getCount())) {
    throw new PeiraError("The network has archived this bounty. It does that after about 90 days, unless the bounty was used shortly before.");
  }
  throw new PeiraError("There is no bounty with this number.", { code: ArenaError.NotFound });
}

/** Newest first. `before` continues an earlier list. Archived bounties are left out. */
export async function listBounties({ before, limit = 100 }: { before?: number; limit?: number } = {}): Promise<Bounty[]> {
  const last = (before ?? (await getCount()) + 1) - 1;
  const ids = Array.from({ length: Math.max(0, Math.min(limit, last)) }, (_, i) => last - i);
  const found = await records(ids.map((id) => encode.variant("Bounty", encode.u32(id))));
  return ids.flatMap((id, i) => (found[i] ? [encode.readBounty(id, found[i].value)] : []));
}

/** Just these bounties. Unknown and archived ones are left out. */
export async function readBounties(ids: number[]): Promise<Bounty[]> {
  const found = await records(ids.map((id) => encode.variant("Bounty", encode.u32(id))));
  return ids.flatMap((id, i) => (found[i] ? [encode.readBounty(id, found[i].value)] : []));
}

/** About how many seconds the network still keeps a bounty that nobody touches. null if it doesn't say. */
export async function keptFor(id: number): Promise<number | null> {
  const { entries, latestLedger } = await server.getLedgerEntries(dataKey(encode.variant("Bounty", encode.u32(id))));
  const until = entries[0]?.liveUntilLedgerSeq;
  return until ? Math.max(0, until - latestLedger) * 5 : null;
}

/** The record of the attack that broke this bounty, or null. */
export async function getTrial(id: number): Promise<Trial | null> {
  const found = await record("Trial", id);
  return found && encode.readTrial(found.value);
}

/** The records of several trials at once. Bounties without one are left out. */
export async function listTrials(ids: number[]): Promise<Map<number, Trial>> {
  const found = await records(ids.map((id) => encode.variant("Trial", encode.u32(id))));
  return new Map(ids.flatMap((id, i) => (found[i] ? [[id, encode.readTrial(found[i].value)] as const] : [])));
}

/** The ledger in which this attack was sealed, or null if it wasn't. */
export async function getSeal(id: number, hunter: string, fingerprint: string): Promise<number | null> {
  const [found] = await records([encode.variant("Seal", encode.u32(id), encode.address(hunter), encode.bytes(fingerprint))]);
  return found ? scValToNative(found.value) : null;
}

/**
 * Runs an attack without recording or paying anything.
 * The RPC server sees the steps. No other visitor does.
 */
export async function rehearse(id: number, steps: Step[]): Promise<Rehearsal> {
  const nonce = encode.randomHex();
  const sim = await simulateRead(ARENA, "rehearse", [encode.u32(id), encode.steps(steps), encode.bytes(nonce)]);
  const copies = encode.copies("peira:rehearse", nonce);
  return {
    ...encode.readRehearsal(sim.result!.retval),
    work: workOf(sim),
    inside: storyOf(sim, copies, ARENA),
    outside: outsiders(sim, copies),
    fee: BigInt(sim.minResourceFee),
    instructions: sim.transactionData.build().resources.instructions,
  };
}

/**
 * The contracts (C…) and accounts (G…) whose data a simulated trial touches, apart from the arena,
 * the trial's own copies and `known`. A hostile target can read such data to learn whether it
 * should fail: then a rehearsal works, and the strike shows the attack without being paid.
 * Not found this way: chance, the time, and data that is read only under a later condition.
 */
function outsiders(sim: rpc.Api.SimulateTransactionSuccessResponse, copies: string[], known: string[] = []): string[] {
  const keys = [...sim.transactionData.getReadOnly(), ...sim.transactionData.getReadWrite()];
  const touched = keys.flatMap((key) => {
    if (key.type === "account" || key.type === "trustline") return [Address.fromScAddress(xdr.ScAddress.scAddressTypeAccount(key.value.accountId))];
    if (key.type !== "contractData") return [];
    const { contract, key: entry } = key.value;
    // Reading somebody's token balance is a way to learn something too, so the holder counts.
    const holders = encode.addressesIn(entry);
    const owner = Address.fromScAddress(contract);
    return Object.values(TOKENS).includes(owner.toString()) ? [owner, ...holders] : [owner];
  });
  const expected = new Set([ARENA, ...copies, ...known]);
  return [...new Set(touched.map(String))].filter((address) => !expected.has(address));
}

/** What the arena itself computes. Shows the attack to the server: only for comparing with our own result. */
export async function arenaFingerprint(id: number, hunter: string, steps: Step[], salt: string): Promise<string> {
  const args = [encode.u32(id), encode.address(hunter), encode.steps(steps), encode.bytes(salt)];
  return encode.toHex(scValToNative(await read(ARENA, "fingerprint", args)));
}

/** In the token's smallest unit. null if this account doesn't exist or can't hold the token. */
export async function balanceOf(address: string, token: string): Promise<bigint | null> {
  try {
    return scValToNative(await read(token, "balance", [encode.address(address)]));
  } catch (error) {
    if (error instanceof PeiraError) return null;
    throw error;
  }
}

const codeKey = (wasmHash: string) =>
  xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: new xdr.Hash(encode.fromHex(wasmHash)) }));

/** The code behind a wasm hash, or null if it isn't on testnet. */
export async function getWasm(wasmHash: string): Promise<Uint8Array | null> {
  const { entries } = await server.getLedgerEntries(codeKey(wasmHash));
  const val = entries[0]?.val;
  return val?.type === "contractCode" ? val.value.code : null;
}

export async function accountExists(address: string): Promise<boolean> {
  const key = xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId: new Address(address).toScAddress().value as xdr.AccountId }));
  return (await server.getLedgerEntries(key)).entries.length > 0;
}

// ---- What a signature approves ----

const call = (contract: string, func: string, args: ScVal[], inner: Invocation[] = []): Invocation =>
  new xdr.SorobanAuthorizedInvocation({
    function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
      new xdr.InvokeContractArgs({ contractAddress: new Address(contract).toScAddress(), functionName: func, args }),
    ),
    subInvocations: inner,
  });

/**
 * A hostile target can ask for the signer's real approval while it runs, for example to move their
 * XLM. So a transaction may approve exactly what we expect (null = nothing at all), or isn't signed.
 */
export function checkApprovals(auth: xdr.SorobanAuthorizationEntry[], expected: Invocation | null): void {
  const fine = expected
    ? auth.length === 1 &&
      auth[0]!.credentials.type === "sorobanCredentialsSourceAccount" &&
      auth[0]!.rootInvocation.equals(expected)
    : auth.length === 0;
  if (fine) return;
  if (auth.length === 1 && expected && auth[0]!.rootInvocation.equals(expected)) {
    throw new PeiraError("Not signed: this has to be approved by another account. Use the one that opened the bounty.");
  }
  throw new PeiraError(
    "Not signed: this transaction asks for an approval that it doesn't need. The contract under attack may be trying to reach your account.",
    { detail: JSON.stringify(auth.map((entry) => entry.toJson())) },
  );
}

/** Read from the transaction that is about to be signed, not from what the server said about it. */
function approvalsOf(tx: Transaction): xdr.SorobanAuthorizationEntry[] {
  return tx.operations.flatMap((operation) => (operation.type === "invokeHostFunction" ? (operation.auth ?? []) : []));
}

// ---- Sending ----

function build(source: Source, operation: xdr.Operation) {
  // Five minutes: time to sign in a wallet, and room for a clock that is a little off.
  return new TransactionBuilder(source, { fee: INCLUSION_FEE, networkPassphrase: PASSPHRASE }).addOperation(operation).setTimeout(300).build();
}

/** For calls whose hash must not get lost, even if the answer never arrives. */
interface Follow {
  /** Don't trust a server that hasn't seen this ledger yet. */
  after?: number;
  /** Called with the hash just before the transaction is sent. */
  onSend?: (tx: string) => void;
}

interface SendOptions extends Follow {
  /** What the signer approves. null = nothing. */
  approves: Invocation | null;
  /** Looks at the simulation, and throws if this should not be signed. `failed` is an earlier try that was included. */
  inspect?: (sim: rpc.Api.SimulateTransactionSuccessResponse, failed?: string) => void;
  /** In stroops. */
  maxFee?: bigint;
  /** What everybody can see now if a try was included but failed. */
  reveals?: string;
}

/**
 * Simulates, checks the approvals, signs, sends, and waits for the result.
 *
 * A transaction that was included but failed changed nothing. The usual reason is that somebody
 * else's came first, for example another open took the bounty number. So it is built again from the
 * new state, and if there is a real reason, the next simulation names it.
 */
async function send(
  account: Account, operation: xdr.Operation,
  { approves, after = 0, onSend, inspect, maxFee = MAX_FEE, reveals = "" }: SendOptions,
): Promise<Sent<ScVal | undefined>> {
  let failed: string | undefined;
  for (let attempt = 0; attempt < TRIES[account.kind]; attempt++) {
    if (attempt) await sleep(500 + Math.random() * 4500); // so that two colliding visitors drift apart
    const source = await server.getAccount(account.address).catch(async (error: unknown) => {
      if (await accountExists(account.address)) throw error;
      throw new PeiraError("This account doesn't exist on the network yet. It needs some XLM first.");
    });
    const plain = build(source, operation);

    const sim = await simulate(plain, after);
    inspect?.(sim, failed);
    const tx = rpc.assembleTransaction(plain, sim).build();
    checkApprovals(approvalsOf(tx), approves);
    if (BigInt(tx.fee) > maxFee) {
      throw new PeiraError(`Not signed: the network fee would be unusually high, more than ${maxFee / 10_000_000n} XLM.`, { detail: `${tx.fee} stroops` });
    }

    const answer = await account.sign(tx.toXDR()).catch((error: unknown) => {
      if (!failed) throw error;
      // "Nothing was sent" would be wrong here.
      throw new PeiraError(`Not sent again, because the wallet didn't sign. An earlier try was sent and failed.${reveals}`, { tx: failed, detail: explain(error) });
    });
    const signed = TransactionBuilder.fromXDR(answer, PASSPHRASE);
    const hashHex = encode.toHex(tx.hash());
    if (encode.toHex(signed.hash()) !== hashHex) throw changedByWallet();
    await checkSigner(account, signed);
    onSend?.(hashHex);
    const result = await submit(signed, hashHex);
    if (result.status === "retry") continue;
    if (result.status === "failed") {
      failed = hashHex;
      continue;
    }
    return { tx: hashHex, ledger: result.ledger, value: result.value };
  }
  throw new PeiraError(
    failed ? "The transaction failed several times, probably because the network is busy. Try again." : "The network didn't accept the transaction. Try again in a moment.",
    { tx: failed },
  );
}

async function simulate(tx: ReturnType<typeof build>, after: number) {
  for (let i = 0; ; i++) {
    const sim = await server.simulateTransaction(tx);
    if (sim.latestLedger < after && i < 30) {
      await sleep(500);
      continue;
    }
    if (rpc.Api.isSimulationError(sim)) throw simulationError(sim.error);
    return sim;
  }
}

type Outcome = { status: "retry" } | { status: "failed" } | { status: "done"; ledger: number; value?: ScVal };

type Signed = Parameters<typeof server.sendTransaction>[0];
/** Sent, but nobody knows yet whether they arrived. By hash. */
const unsettled = new Map<string, Signed>();

async function submit(tx: Signed, hashHex: string): Promise<Outcome> {
  unsettled.set(hashHex, tx);
  // From here on it may have arrived, whatever goes wrong. So every error names the transaction.
  const sent = await server.sendTransaction(tx).catch(() => {
    throw unconfirmed(hashHex);
  });
  if (sent.status === "TRY_AGAIN_LATER") return { status: "retry" };
  if (sent.status === "ERROR") {
    const reason = sent.errorResult?.result.type;
    if (reason === "txBadSeq" || reason === "txInsufficientFee") return { status: "retry" };
    if (reason === "txInsufficientBalance") throw new PeiraError("This account doesn't have enough XLM for the network fee.");
    if (reason === "txTooLate") {
      throw new PeiraError("The transaction expired before it reached the network. Sign within five minutes, and check that your computer's clock is right. Then try again.", { detail: reason });
    }
    if (reason === "txBadAuth") throw wrongSigner(reason);
    throw new PeiraError("The network refused the transaction.", { detail: reason });
  }
  let unanswered = 0;
  for (let i = 0; i < 120 && unanswered < 10; i++) {
    // A dead connection should be noticed within a minute, so each question gets only a few seconds.
    const got = await Promise.race([server.getTransaction(hashHex).catch(() => null), sleep(4000).then(() => null)]);
    unanswered = got ? 0 : unanswered + 1;
    if (got?.status === "SUCCESS") return { status: "done", ledger: got.ledger, value: got.returnValue };
    if (got?.status === "FAILED") return { status: "failed" };
    await sleep(700);
  }
  // Not sent again: it could still arrive, and then it would count twice.
  throw unconfirmed(hashHex);
}

const unconfirmed = (tx: string) =>
  new PeiraError("The transaction was sent, but the network hasn't confirmed it yet. Check your connection.", { tx, pending: true });

/** Sends an operation that calls no contract, for example a trustline. */
export async function sendClassic(account: Account, operation: xdr.Operation): Promise<Sent> {
  const tx = build(await server.getAccount(account.address), operation);
  const signed = TransactionBuilder.fromXDR(await account.sign(tx.toXDR()), PASSPHRASE);
  const hashHex = encode.toHex(tx.hash());
  if (encode.toHex(signed.hash()) !== hashHex) throw changedByWallet();
  await checkSigner(account, signed);
  const result = await submit(signed, hashHex);
  if (result.status !== "done") throw new PeiraError("The network didn't accept the transaction. Try again in a moment.");
  return { tx: hashHex, ledger: result.ledger, value: undefined };
}

const changedByWallet = () =>
  new PeiraError("Not sent: the wallet returned a different transaction than the one it was asked to sign.");

const wrongSigner = (detail?: string) =>
  new PeiraError("The wallet signed for another network or with another account. Set it to testnet and to the account you connected, then try again.", { detail });

/** Some wallets ignore which network and account they are asked for. Better noticed before anything is sent. */
async function checkSigner(account: Account, tx: Signed): Promise<void> {
  const key = Keypair.fromPublicKey(account.address);
  if (tx.signatures.some(({ signature }) => key.verify(tx.hash(), signature))) return;
  // An account can have other signers. If it has, or can't be read, testnet decides.
  const entry = await server.getAccountEntry(account.address).catch(() => null);
  if (entry?.signers.length === 0) throw wrongSigner();
}

const done = ({ tx, ledger }: Sent<unknown>): Sent => ({ tx, ledger, value: undefined });

function callArena(account: Account, func: string, args: ScVal[], options: SendOptions) {
  return send(account, Operation.invokeContractFunction({ contract: ARENA, function: func, args }), options);
}
/** For the calls that only the signer has to approve, and nothing inside them. */
const approveOnly = (func: string, args: ScVal[]) => call(ARENA, func, args);

/** Locks the reward and opens the bounty. The value is its number. */
export async function open(account: Account, offer: Offer): Promise<Sent<number>> {
  const args = [encode.offer(offer)];
  const transfer = call(offer.token, "transfer", [encode.address(offer.sponsor), encode.address(ARENA), encode.i128(offer.reward)]);
  const sent = await callArena(account, "open", args, { approves: call(ARENA, "open", args, [transfer]) });
  return { ...sent, value: scValToNative(sent.value!) };
}

/**
 * The number of the bounty that this earlier transaction opened, or null once it is certain that it
 * opened none. Throws while that is not certain, because a second opening would lock a second reward.
 */
export async function openedBy(tx: string): Promise<number | null> {
  const signed = unsettled.get(tx);
  const deadline = signed && "timeBounds" in signed ? Number(signed.timeBounds?.maxTime) : Infinity;
  for (let i = 0; i < 25; i++) {
    const got = await server.getTransaction(tx);
    if (got.status === "SUCCESS") return scValToNative(got.returnValue!);
    if (got.status === "FAILED" || Number(got.latestLedgerCloseTime) > deadline) return null;
    // It may never have arrived. The very same transaction can't count twice.
    if (i === 0 && signed) await server.sendTransaction(signed).catch(() => null);
    await sleep(700);
  }
  throw unconfirmed(tx);
}

export async function seal(account: Account, id: number, fingerprint: string, follow: Follow = {}): Promise<Sent> {
  const args = [encode.u32(id), encode.address(account.address), encode.bytes(fingerprint)];
  return done(await callArena(account, "seal", args, { ...follow, approves: approveOnly("seal", args) }));
}

/**
 * `account` only pays the fee and approves nothing. The reward goes to `hunter`, who sealed.
 * Not sent if the trial touches data outside of it that isn't in `accepted`. `shown` says that an
 * earlier strike with these steps was sent, so they may not be secret any more.
 */
export async function strike(
  account: Account, id: number, hunter: string, steps: Step[], salt: string,
  { accepted = [], shown = false, ...follow }: Follow & { accepted?: string[]; shown?: boolean } = {},
): Promise<Sent<Trial>> {
  const args = [encode.u32(id), encode.address(hunter), encode.steps(steps), encode.bytes(salt)];
  const copies = encode.copies("peira:strike", encode.fingerprint(id, hunter, steps, salt));
  const inspect: SendOptions["inspect"] = (sim, failed) => {
    const outside = outsiders(sim, copies, [...Object.values(TOKENS), USDC_ISSUER, hunter, ...accepted]);
    if (outside.length) throw new OutsideError(outside, shown || failed !== undefined);
  };
  const reveals = " It showed your attack, so others can copy it now.";
  const sent = await callArena(account, "strike", args, { ...follow, approves: null, inspect, reveals });
  return { ...sent, value: encode.readTrial(sent.value!) };
}

export async function announce(account: Account, id: number): Promise<Sent> {
  const args = [encode.u32(id)];
  return done(await callArena(account, "announce", args, { approves: approveOnly("announce", args) }));
}

export async function withdraw(account: Account, id: number): Promise<Sent> {
  const args = [encode.u32(id)];
  return done(await callArena(account, "withdraw", args, { approves: approveOnly("withdraw", args) }));
}

/** Puts contract code on testnet and returns its hash. Sends nothing if the code is already there. */
export async function uploadWasm(account: Account, wasm: Uint8Array): Promise<{ hash: string; tx: string | null }> {
  const wasmHash = encode.toHex(hash(wasm));
  if (await getWasm(wasmHash)) return { hash: wasmHash, tx: null };
  const upload = send(account, Operation.uploadContractWasm({ wasm }), { approves: null, maxFee: MAX_UPLOAD_FEE });
  const { tx } = await upload.catch((error: unknown) => {
    const refused = error instanceof PeiraError && error.detail?.split("\n", 1)[0]!.includes("Error(WasmVm");
    if (!refused) throw error;
    throw new PeiraError(
      "Stellar doesn't accept this code. Build it again with stellar contract build, and choose the .wasm file from target/wasm32v1-none/release.",
      { detail: error.detail },
    );
  });
  return { hash: wasmHash, tx };
}
