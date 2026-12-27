// The contracts with planted bugs, from examples/scenes.json and deployments/testnet.json.
import scenes from "../../../examples/scenes.json" with { type: "json" };
import { deployment, TOKENS } from "./config.ts";
import { PeiraError } from "./errors.ts";
import type { Example, Offer } from "./types.ts";

export type ExampleName = keyof typeof deployment.examples;
/** With the same apostrophes as the rest of the app. */
const examples: Example[] = JSON.parse(JSON.stringify(scenes).replaceAll("'", "’"));

export function getExample(name: ExampleName): Example {
  return examples.find((example) => example.name === name)!;
}

/** Which example this code is, if any. */
export const exampleOf = (wasmHash: string): Example | undefined =>
  examples.find(({ crate }) => (deployment.wasm as Record<string, string>)[crate] === wasmHash);

/** Contracts that weren't written for Peira, and for which `scripts/open-oz-vault.mjs` opened a bounty. */
const real: Record<string, { title: string; wasm: string }> = (deployment as { real?: Record<string, { title: string; wasm: string }> }).real ?? {};

/** What this code is called, if it is known here. */
export const titleOf = (wasmHash: string): string | undefined =>
  exampleOf(wasmHash)?.title ?? Object.values(real).find(({ wasm }) => wasm === wasmHash)?.title.replaceAll("'", "’");

/** The bounty of this example that was left open at deployment. Somebody may have broken it since. */
export function freshBounty(name: ExampleName): number {
  return name === "fixed" ? deployment.examples.fixed.bounty : deployment.open[name].bounty;
}

/** What to pass to open(), to open a new bounty for an example. The reward is in stroops. */
export function offerOf(name: ExampleName, sponsor: string, reward: bigint): Offer {
  const { crate, ctor, setup, purse, rule } = getExample(name);
  const target = wasmOf(crate);
  return {
    sponsor,
    token: TOKENS.XLM,
    reward,
    target,
    ctor,
    setup,
    purse: BigInt(purse),
    rule: typeof rule === "object" && "Check" in rule ? { Check: wasmOf(rule.Check) } : rule,
  };
}

function wasmOf(crate: string): string {
  const hash = (deployment.wasm as Record<string, string>)[crate];
  if (!hash) throw new PeiraError(`The example ${crate} isn't deployed.`);
  return hash;
}
