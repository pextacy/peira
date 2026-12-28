// About the network and the arena as a whole: does testnet answer, is the code the recorded one, what happened lately.
import { hash, type rpc, scValToNative, StrKey, xdr } from "@stellar/stellar-sdk";
import { balanceOf, getCount, getWasm, listBounties, server } from "./client.ts";
import { ARENA, deployment, TOKENS, type TokenSymbol } from "./config.ts";
import * as encode from "./encode.ts";
import { PeiraError } from "./errors.ts";

export const HORIZON = "https://horizon-testnet.stellar.org";
const FAUCET = "https://friendbot.stellar.org/";

export interface Answer {
  name: string;
  what: string;
  /** null = no answer. */
  ms: number | null;
  note?: string;
}

/** Asks each server that the app depends on. Never fails: a silent server is part of the answer. */
export async function askServers(): Promise<Answer[]> {
  const ask = async (name: string, what: string, work: () => Promise<string>): Promise<Answer> => {
    const start = performance.now();
    try {
      const note = await work();
      return { name, what, ms: Math.round(performance.now() - start), note };
    } catch {
      return { name, what, ms: null };
    }
  };
  const get = async (url: string) => {
    const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
    if (response.status >= 500) throw new Error(String(response.status));
  };
  return Promise.all([
    ask("RPC server", "Reads bounties, rehearses and sends", async () => `Ledger ${(await server.getLatestLedger()).sequence.toLocaleString("en-US")}`),
    ask("Arena", "The contract that runs the attacks and pays", async () => `${await getCount()} bounties opened so far`),
    ask("Horizon", "Finds older transactions", async () => (await get(HORIZON), "Answers")),
    // Without an address it hands out nothing and only complains, which is an answer too.
    ask("Friendbot", "Funds new accounts", async () => (await get(FAUCET), "Answers")),
  ]);
}

/** The code hash of a contract on testnet (C…). */
export async function codeOf(contract: string): Promise<string> {
  const missing = new PeiraError("There is no contract with this address on the network.");
  if (!StrKey.isValidContract(contract)) throw missing;
  const entry = await server.getContractData(contract, xdr.ScVal.scvLedgerKeyContractInstance()).catch((error: unknown) => {
    // Anything else says nothing about the contract, for example a lost connection.
    throw (error as { code?: unknown } | null)?.code === 404 ? missing : error;
  });
  const val = entry.val.type === "contractData" ? entry.val.value.val : null;
  if (val?.type !== "scvContractInstance") throw missing;
  const { executable } = val.value;
  if (executable.type !== "contractExecutableWasm") throw new PeiraError("This contract is built into Stellar. It has no code of its own.");
  return encode.toHex(executable.value.value);
}

export const hashOf = (code: Uint8Array) => encode.toHex(hash(code));

export interface CodeCheck {
  name: string;
  hash: string;
  /** null = the code isn't on testnet (any more). */
  same: boolean | null;
}

/** Compares what is on testnet with deployments/testnet.json. The arena by its address, the rest by hashing their code again. */
export async function checkDeployment(): Promise<CodeCheck[]> {
  return Promise.all(
    Object.entries(deployment.wasm).map(async ([name, expected]): Promise<CodeCheck> => {
      const wanted = name === "arena" ? await codeOf(ARENA) : expected;
      const code = await getWasm(wanted);
      return { name, hash: expected, same: code && hashOf(code) === expected };
    }),
  );
}

export type EventKind = "opened" | "sealed" | "struck" | "announced" | "withdrawn";

export interface ArenaEvent {
  kind: EventKind;
  bounty: number;
  tx: string;
  /** Unix seconds. */
  at: number;
}

/** The server forgets its oldest ledger every few seconds, also while we read. This leaves about 8 minutes. */
export const MARGIN = 100;
/** The server gives at most this many events per request. */
const PAGE = 1000;

/** The arena's events from `startLedger` until just before `endLedger`, oldest first. Not more than 10,000 ledgers. */
export async function eventsBetween(startLedger: number, endLedger: number, topics?: string[][]): Promise<rpc.Api.EventResponse[]> {
  const filters = [{ type: "contract" as const, contractIds: [ARENA], ...(topics && { topics }) }];
  const found: rpc.Api.EventResponse[] = [];
  let page = await server.getEvents({ filters, startLedger, endLedger, limit: PAGE });
  for (;;) {
    // Only the first request knows where to end.
    found.push(...page.events.filter(({ ledger }) => ledger < endLedger));
    if (page.events.length < PAGE || page.events.at(-1)!.ledger >= endLedger) return found;
    page = await server.getEvents({ filters, cursor: page.cursor, limit: PAGE });
  }
}

/** What happened in the arena, newest first. The server remembers about a week. */
export async function recentEvents(wanted = 40): Promise<ArenaEvent[]> {
  const { oldestLedger, latestLedger } = await server.getHealth();
  const oldest = oldestLedger + MARGIN;
  const found: ArenaEvent[] = [];
  for (let end = latestLedger + 1; found.length < wanted && end > oldest; end -= 10_000) {
    const events = await eventsBetween(Math.max(oldest, end - 10_000), end);
    found.push(
      ...events
        .map(({ topic, txHash, ledgerClosedAt }) => ({
          kind: scValToNative(topic[0]!) as EventKind,
          bounty: Number(scValToNative(topic[1]!)),
          tx: txHash,
          at: Math.floor(Date.parse(ledgerClosedAt) / 1000),
        }))
        .reverse(),
    );
  }
  return found.slice(0, wanted);
}

export interface Pace {
  /** Average seconds from one ledger to the next, over the last 50. */
  seconds: number;
  /** Seconds since the newest ledger that Horizon knows. */
  since: number;
  /** What half of the contract calls lately paid for priority at most, and the highest, in stroops. */
  usualFee: number;
  highestFee: number;
}

/** How fast testnet works at the moment, and what priority costs. */
export async function readPace(): Promise<Pace> {
  const [response, fees] = await Promise.all([
    fetch(`${HORIZON}/ledgers?order=desc&limit=50`, { signal: AbortSignal.timeout(15_000) }),
    server.getFeeStats(),
  ]);
  if (!response.ok) throw new PeiraError("Horizon didn't answer. Try again in a minute.");
  const times: number[] = (await response.json())._embedded.records.map((ledger: { closed_at: string }) => Date.parse(ledger.closed_at) / 1000);
  return {
    seconds: (times[0]! - times.at(-1)!) / (times.length - 1),
    since: Math.max(0, Date.now() / 1000 - times[0]!),
    usualFee: Number(fees.sorobanInclusionFee.p50),
    highestFee: Number(fees.sorobanInclusionFee.max),
  };
}

export interface Reserve {
  token: TokenSymbol;
  /** What the arena holds. */
  holds: bigint;
  /** The rewards of all open bounties together. */
  owes: bigint;
}

/** Whether the arena holds what it has promised. Read twice if it doesn't seem so: a payout may have come in between. */
export async function readReserves(): Promise<Reserve[]> {
  const look = async () => {
    const open = (await listBounties({ limit: Infinity })).filter(({ status }) => status === "Open");
    return Promise.all(
      (Object.entries(TOKENS) as [TokenSymbol, string][]).map(async ([token, address]) => ({
        token,
        holds: (await balanceOf(ARENA, address)) ?? 0n,
        owes: open.filter(({ offer }) => offer.token === address).reduce((sum, { offer }) => sum + offer.reward, 0n),
      })),
    );
  };
  const first = await look();
  return first.every(({ holds, owes }) => holds >= owes) ? first : look();
}

let limit: Promise<number> | undefined;
/** The most instructions that testnet allows one transaction right now. */
export function maxInstructions(): Promise<number> {
  const key = () => xdr.LedgerKey.configSetting(new xdr.LedgerKeyConfigSetting({ configSettingId: xdr.ConfigSettingId.configSettingContractComputeV0 }));
  limit ??= server.getLedgerEntries(key()).then(({ entries }) => {
    const val = entries[0]?.val;
    if (val?.type !== "configSetting" || val.value.type !== "configSettingContractComputeV0") throw new PeiraError("The limits of the network couldn't be read.");
    return Number(val.value.value.txMaxInstructions);
  });
  limit.catch(() => (limit = undefined));
  return limit;
}
