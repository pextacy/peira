// The words the whole app uses for what is on chain. Import from "../chain" (index.ts).
//
// Attacks and scenes keep the JSON form of examples/scenes.json, so amounts inside a step are
// decimal strings. Everything read from the chain as a number of coins is a bigint.
// Play money has no decimals. Rewards are in the token's smallest unit (1 XLM = 10_000_000).

import type { Inside, Work } from "./story.ts";

export type Arg = "Victim" | "Hunter" | "Target" | "Coin" | { Amount: string } | { Number: number };

export interface Step {
  func: string;
  args: Arg[];
  /** Coins the target may take from the caller during this call. */
  spend: string;
}

/** `Check` holds the wasm hash of the sponsor's checker (hex). */
export type Rule = "NoProfit" | { Solvent: [func: string, args: Arg[]] } | { Check: string };

export interface Offer {
  sponsor: string;
  /** Contract address of the reward token. */
  token: string;
  reward: bigint;
  /** Wasm hash of the contract to attack (hex). */
  target: string;
  ctor: Arg[];
  setup: Step[];
  purse: bigint;
  rule: Rule;
}

export type Status = "Open" | "Broken" | "Withdrawn";

export interface Bounty {
  id: number;
  offer: Offer;
  status: Status;
  /** Number of seals recorded on chain. Not a number of people. */
  attempts: number;
  /** Unix seconds; 0 = no withdrawal announced. */
  leavesAt: number;
}

/** The four contracts of one trial. */
export interface Scene {
  coin: string;
  target: string;
  victim: string;
  hunter: string;
}

/** Coins held at one point of a trial, and whether the rule is broken there. */
export interface Moment {
  victim: bigint;
  hunter: bigint;
  target: bigint;
  broken: boolean;
}

/** The record of an attack that worked. moments[0] is before the attack, then one per step. */
export interface Trial {
  /** The real account that was paid. */
  hunter: string;
  steps: Step[];
  scene: Scene;
  moments: Moment[];
}

export interface Rehearsal {
  moments: Moment[];
  /** Counted from 0. null = every step ran. */
  failedStep: number | null;
  broken: boolean;
  /** Contracts and accounts outside the trial whose data it touched. Normally none; see outsiders() in client.ts. */
  outside: string[];
  /** What the network would ask for this work, in stroops. A strike costs about ten times as much, because it also pays rent for the record. */
  fee: bigint;
  /** How much of a transaction's computing limit it used. */
  instructions: number;
  /** What it read and wrote. */
  work: Work;
  /** What happened inside each step that was started. Empty if the server didn't say. */
  inside: Inside[];
}

/**
 * The transactions of a bounty. The RPC server only keeps events for some days, so a hash can be
 * missing: then it is null, and the page should say that it is no longer available, not hide it.
 * If `unanswered`, a server didn't answer, so it may still be there and trying again can help.
 */
export interface BountyTxs {
  open: string | null;
  seals: { tx: string; hunter: string; fingerprint: string }[];
  /** The seal that belongs to the winning strike. null unless that is certain. */
  seal: string | null;
  strike: string | null;
  announce: string | null;
  withdraw: string | null;
  /** False if older events may be missing, so `seals` may be incomplete too. */
  complete: boolean;
  /** True if a source couldn't be read. */
  unanswered: boolean;
}

/** An account that can sign: a throwaway one in this browser, or a wallet. */
export interface Account {
  kind: "throwaway" | "wallet";
  address: string;
  /** Signs a transaction (XDR, base64) and returns the signed XDR. */
  sign(xdr: string): Promise<string>;
}

/** A sent and confirmed transaction. */
export interface Sent<T = void> {
  tx: string;
  ledger: number;
  value: T;
}

/**
 * What is needed to strike. Kept in sessionStorage from just before the seal is sent until the
 * payout, so that neither a reload nor a lost answer loses an attack.
 */
export interface SealedAttack {
  id: number;
  hunter: string;
  steps: Step[];
  /** 32 random bytes (hex). Secret until the strike. */
  salt: string;
  fingerprint: string;
  sealTx: string;
  /** null until the seal is confirmed. */
  sealLedger: number | null;
  /** The last strike that was sent. */
  strikeTx?: string;
  /** Data outside the trial that the hunter was warned about. */
  accepted?: string[];
}

export type Phase = "funding" | "open" | "seal" | "wait" | "strike" | "done";

/** One call when a phase starts, and one with `tx` when its transaction is confirmed. */
export interface Progress {
  phase: Phase;
  tx?: string;
  /** Known once the bounty is open. */
  bounty?: number;
}
export type OnProgress = (progress: Progress) => void;

/** One public function of a contract, read from its wasm. */
export interface FuncSpec {
  name: string;
  doc: string;
  params: ParamSpec[];
  /** Soroban type name of the result, for example "i128", or "()" for none. */
  returns: string;
  /** True if every parameter can be filled with an Arg. */
  usable: boolean;
}

export interface ParamSpec {
  name: string;
  /** Soroban type name, for example "Address", "i128", "u32", "Vec<Address>". */
  type: string;
  /** Which kind of Arg fits. null = an attack can't fill this parameter. */
  accepts: "address" | "amount" | "number" | null;
}

/** One entry of examples/scenes.json. */
export interface Example {
  name: string;
  crate: string;
  title: string;
  description: string;
  ctor: Arg[];
  setup: Step[];
  purse: string;
  /** Here `Check` holds the name of the checker crate, not a hash. offerOf() translates it. */
  rule: Rule;
  attack: Step[];
  hints: string[];
  explanation: string;
  honest: Step[];
}
