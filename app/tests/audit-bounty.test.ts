// What a trial leaves in a visitor's own files has to be right.
import assert from "node:assert/strict";
import { test } from "node:test";
import { getExample, offerOf } from "../src/chain/examples.ts";
import type { Bounty, Rule, Step } from "../src/chain/types.ts";
import { type Links, recordOf, reportOf } from "../src/pages/trial/report.ts";
import { rustTest } from "../src/pages/trial/rustTest.ts";

const vault = getExample("vault");
const bounty: Bounty = { id: 9, offer: offerOf("vault", "GSPONSOR", 500000000n), status: "Broken", attempts: 1, leavesAt: 0 };
const moments = [false, false, false, true].map((broken) => ({ victim: 0n, hunter: 1000n, target: 1000n, broken }));
const trial = { hunter: "GHUNTER", steps: vault.attack, scene: { coin: "", target: "", victim: "", hunter: "" }, moments };
const [open, seal, strike] = ["a", "b", "c"].map((c) => c.repeat(64)) as [string, string, string];
const report = (txs?: Links) => reportOf(bounty, trial, { rule: "The rule.", why: "The reason." }, txs, "http://x");
const looked = (txs?: Links) => JSON.parse(recordOf(bounty, trial, txs)).transactionsLookedUp;

test("the Rust test lets an actor call the contract, as the arena does", () => {
  const zero: Step = { func: "zero", args: ["Hunter"], spend: "0" };
  const code = rustTest(bounty, [zero])!;
  assert.match(code, /impl Actor \{/);
  assert.match(code, /env\.authorize_as_current_contract\(/);
  assert.match(code, /args: \(me, target\.clone\(\), spend\)\.into_val\(&env\)/, "also a payment of 0 is approved");
  assert.match(code, /if !call\(&env, &coin, &target, &hunter, "zero", vec!\[&env, hunter\.into_val\(&env\)\], 0i128\)/);
  assert.doesNotMatch(code, /MockAuth/);
});

test("the Rust test sets the clock before it makes any contract", () => {
  const code = rustTest(bounty, vault.attack, { at: 1_798_100_000, ledger: 6_412_335 })!;
  assert.ok(code.includes("set_timestamp(1798100000)") && code.includes("set_sequence_number(6412335)"));
  for (const made of ["env.register(", "env.register_at("]) assert.ok(code.indexOf("set_sequence_number(") < code.indexOf(made));
  assert.match(rustTest(bounty, vault.attack)!, /set_timestamp\(1798000000\)/, "without the time of the strike");
});

test("the Rust test asks the rule as often as the arena does, always the same check", () => {
  const steps = vault.attack;
  for (const rule of [{ Check: "0".repeat(64) }, { Solvent: ["owed", []] }, "NoProfit"] as Rule[]) {
    const code = rustTest({ ...bounty, offer: { ...bounty.offer, rule } }, steps)!;
    const scene = code.indexOf("// The opening scene");
    const attack = code.indexOf("// The attack.");
    assert.ok(scene > 0 && code.indexOf("let broken = ") < scene, "ready before the scene");
    const first = code.indexOf("assert_eq!(broken(), Some(false)");
    assert.ok(first > scene && first < attack, "asked once before the attack");
    assert.equal(code.slice(attack).match(/broken\(\)/g)!.length, steps.length, "and once after every step");
    assert.equal(code.split('include_bytes!("check.wasm")').length - 1, typeof rule === "object" && "Check" in rule ? 1 : 0);
  }
});

test("a report names the transactions that it lacks", () => {
  assert.doesNotMatch(report({ open, seal, strike }), /Not found|looked up/);
  assert.match(report({ open, seal: null, strike: null }), /- Not found, or not certain: the seal, the strike\n/);
  assert.match(report({ open, seal: null, strike, unanswered: true }), /- Couldn’t be looked up when this was saved: the seal\n/);
  assert.match(report(undefined), /- Couldn’t be looked up when this was saved: the opening, the seal, the strike\n/);
});

test("the data says whether the transactions were looked up", () => {
  assert.equal(looked({ open, seal: null, strike }), true);
  assert.equal(looked({ open, seal, strike, unanswered: true }), true, "nothing is missing");
  assert.equal(looked({ open, seal: null, strike, unanswered: true }), false);
  assert.equal(looked(undefined), false);
});
