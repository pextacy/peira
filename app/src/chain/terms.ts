// The terms of a bounty as a file, to keep them or to open another bounty like it.
import { parseAmount, tokenSymbol, TOKENS, type TokenSymbol } from "./config.ts";
import { PeiraError } from "./errors.ts";
import { checkArgs, checkSteps } from "./steps.ts";
import type { Arg, Offer, Rule, Step } from "./types.ts";

export interface Terms {
  /** Wasm hash of the contract. */
  target: string;
  ctor: Arg[];
  setup: Step[];
  /** Whole coins. */
  purse: string;
  rule: Rule;
  /** "2.5" */
  reward: string;
  token: TokenSymbol;
}

const isHash = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f]{64}$/.test(value);

/** 25000000 -> "2.5", the way it is typed into the form. */
export function plainAmount(units: bigint): string {
  const rest = (units % 10_000_000n).toString().padStart(7, "0").replace(/0+$/, "");
  return `${units / 10_000_000n}${rest && `.${rest}`}`;
}

export function termsOf({ target, ctor, setup, purse, rule, reward, token }: Offer): Terms {
  const symbol = tokenSymbol(token);
  return { target, ctor, setup, purse: String(purse), rule, reward: plainAmount(reward), token: symbol === "USDC" ? "USDC" : "XLM" };
}

export const writeTerms = (terms: Terms) => JSON.stringify({ peira: "terms", ...terms }, null, 2);

export function readTerms(text: string): Terms {
  let value: any;
  try {
    value = JSON.parse(text);
  } catch {
    value = null;
  }
  if (value?.peira !== "terms") throw new PeiraError("This file doesn't hold the terms of a bounty.");
  const { target, purse, reward, token } = value;
  const ctor = checkArgs(value.ctor);
  const rule = readRule(value.rule);
  const fine =
    isHash(target) && ctor && rule && typeof purse === "string" && /^\d{1,38}$/.test(purse) &&
    typeof reward === "string" && parseAmount(reward) && typeof token === "string" && Object.hasOwn(TOKENS, token);
  if (!fine) throw new PeiraError("Some of the terms in this file are missing or wrong.");
  return { target, ctor, setup: checkSteps(value.setup), purse, rule, reward, token: token as TokenSymbol };
}

function readRule(rule: any): Rule | null {
  if (rule === "NoProfit") return rule;
  if (isHash(rule?.Check)) return { Check: rule.Check };
  const [func, list] = Array.isArray(rule?.Solvent) ? rule.Solvent : [];
  const args = checkArgs(list);
  return typeof func === "string" && /^\w{1,32}$/.test(func) && args ? { Solvent: [func, args] } : null;
}
