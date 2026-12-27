// The pure parts of additions 86 to 170 in docs/FEATURES.md. Run `stellar contract build` first: one test reads built contracts, and is skipped without them.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { amountsIn, asHunter, changeAmount, moveStep, repeatStep } from "../src/builder/change.ts";
import { isSum, readSum } from "../src/builder/sums.ts";
import { getExample, offerOf } from "../src/chain/examples.ts";
import { inspect } from "../src/chain/inspect.ts";
import { isLocked, lockText, unlockText } from "../src/chain/lock.ts";
import type { Bounty, Step } from "../src/chain/types.ts";
import { applyFilter, everything, narrows, readFilter, sums, toMarkdown, writeFilter } from "../src/pages/board/filter.ts";
import { badge, bountyMarkdown } from "../src/pages/bounty/share.ts";
import { compareLines } from "../src/pages/home/lines.ts";
import { byContract, byRule, eventsCsv, perDay } from "../src/pages/network/activity.ts";
import { openCommand } from "../src/pages/open/command.ts";
import { rehearsalReport } from "../src/pages/shared/rehearsalReport.ts";
import { rustTest } from "../src/pages/trial/rustTest.ts";
import { date, style } from "../src/ui/format.ts";
import { differences, sentences } from "../src/ui/words.ts";

const { attack } = getExample("vault");
const bounty = (id: number, change: Partial<Bounty> = {}, offer: Partial<Bounty["offer"]> = {}): Bounty => ({
  id, status: "Open", attempts: 0, leavesAt: 0, ...change,
  offer: { ...offerOf("vault", "GSPONSOR", 10_000_000n), ...offer },
});
const built = (name: string) => new URL(`../../target/wasm32v1-none/release/${name}.wasm`, import.meta.url);
const wasm = (name: string) => readFile(built(name));
const notBuilt = !["vault", "arena"].every((name) => existsSync(built(name))) && "build the contracts first: stellar contract build --locked";

test("88: dates in UTC", () => {
  style.utc = true;
  assert.match(date(1_798_335_245), /27 December.* UTC/);
  style.utc = false;
});

test("128: sums in amounts", () => {
  const cases: [string, bigint | null][] = [
    ["2 * 1000 + 1", 2001n], ["1,000 * 2", 2000n], ["2^10 - 1", 1023n], ["-(3 + 4) * 2", -14n], ["7 / 2", 3n],
    ["max", 2n ** 127n - 1n], ["min", -(2n ** 127n)], ["max + 1", 2n ** 127n], ["2 + 3 * 4", 14n], ["-2^2", -4n], ["10 - 3 - 2", 5n],
    ["1 / 0", null], ["2 +", null], ["(1", null], ["1 2", null], ["9^999", null], ["2^300^2", null], ["constructor", null], ["", null], ["1.5 + 1", null],
  ];
  for (const [text, value] of cases) assert.equal(readSum(text), value, text);
  assert.equal(isSum("1000"), false);
  assert.equal(isSum("-5"), false);
  assert.equal(isSum("5 - 1"), true);
});

test("131 to 134: changes to a list of steps", () => {
  const [a, b, c] = attack as [Step, Step, Step];
  assert.deepEqual(moveStep(attack, 2, 0), [c, a, b]);
  assert.deepEqual(moveStep(attack, 0, 2), [b, c, a]);
  assert.deepEqual(repeatStep(attack, 1, 3, 32), [a, b, b, b, c]);
  assert.equal(repeatStep(attack, 1, 99, 32).length, 32, "never more than fit");
  assert.deepEqual(amountsIn(attack), ["1000", "2000"]);
  assert.deepEqual(changeAmount([a], "1000", "7"), [{ func: "deposit", args: ["Hunter", { Amount: "7" }], spend: "7" }]);
  assert.equal(changeAmount([a], "1000", "-7")[0]!.spend, "1000", "a contract can't take less than nothing");
  assert.deepEqual(asHunter(getExample("vault").setup), [{ func: "deposit", args: ["Hunter", { Amount: "1000" }], spend: "1000" }]);
});

test("137, 145: an attack in sentences, and a rehearsal as a file", () => {
  assert.equal(sentences(attack).split("\n")[0], "1. The hunter calls deposit(hunter, 1,000). The contract may take 1,000 coins.");
  const moment = { victim: 0n, hunter: 1000n, target: 1000n, broken: false };
  const text = rehearsalReport({ id: 7, rule: "R", steps: attack, moments: [moment, { ...moment, hunter: 0n }], failedStep: 1, broken: false, inside: [
    { func: "deposit", moves: [], calls: [] }, { func: "give", moves: [], calls: [], reason: "Because." },
  ] }, new Date(0));
  assert.match(text, /^# Rehearsal against Peira bounty 7\n\nStep 2 failed\. Because\. Nothing was sent or paid\./);
  assert.match(text, /\| 2 \| `give\(hunter, hunter, 1,000\)` \| 0 \| failed \|/);
  assert.deepEqual(JSON.parse(/```json\n(.*)\n```/.exec(text)![1]!), attack);
});

test("105 to 109, 114, 115: more filters, sums and Markdown", () => {
  const list = [
    bounty(1), bounty(2, { leavesAt: 5 }, { reward: 30_000_000n, sponsor: "GME" }), bounty(3, { status: "Broken" }), bounty(4, { status: "Withdrawn", leavesAt: 9 }),
  ];
  const ids = (change: Partial<typeof everything>, own = { hidden: [] as number[], accounts: ["GME"] }) => applyFilter(list, { ...everything, ...change }, [], own).map(({ id }) => id);
  assert.deepEqual(ids({ min: "2.5" }), [2]);
  assert.deepEqual(ids({ min: "x" }), [4, 3, 2, 1], "an amount that can't be read leaves nothing out");
  assert.deepEqual(ids({ status: "Withdrawn" }), [4]);
  assert.deepEqual(ids({ notice: "given", status: "Open" }), [2]);
  assert.deepEqual(ids({ notice: "none" }), [3, 1]);
  assert.deepEqual(ids({ others: true }), [4, 3, 1]);
  assert.deepEqual(ids({}, { hidden: [1, 2], accounts: [] }), [4, 3]);
  assert.deepEqual(ids({ hidden: true }, { hidden: [1, 2], accounts: [] }), [4, 3, 2, 1]);
  const filter = { ...everything, min: "5", status: "Open", notice: "none", others: true, hidden: true } as const;
  assert.deepEqual(readFilter(writeFilter(filter)), filter);
  assert.equal(narrows({ ...everything, hidden: true, min: "x" }), false);
  assert.deepEqual(sums(list), [{ token: "XLM", sum: 60_000_000n }]);
  assert.equal(toMarkdown(list.slice(0, 1), (id) => `x/${id}`).split("\n")[2], "| [1](x/1) | Open | 1 test XLM | No profit | 0 |");
});

test("120, 125, 126: differences, a badge and a summary", () => {
  const [a, b] = [bounty(1), bounty(2, {}, { reward: 20_000_000n, purse: 5n })];
  const amount = ({ reward }: Bounty["offer"]) => String(reward);
  assert.deepEqual(differences(a.offer, a.offer, amount), []);
  assert.deepEqual(differences(a.offer, b.offer, amount), [{ what: "Reward", a: "10000000", b: "20000000" }, { what: "Starting coins", a: "1,000", b: "5" }]);
  assert.match(badge(a), /^<svg [^>]*aria-label="Peira bounty 1: 1 test XLM, open">/);
  const text = bountyMarkdown(a, "https://example.org/#/bounty/1");
  assert.match(text, /\*\*Before the attack the victim calls:\*\* `deposit\(victim, 1,000\)`/);
  assert.match(text, /That doesn’t mean the contract is safe\./);
});

test("100 to 104: the arena's activity", () => {
  const event = (at: number) => ({ kind: "opened" as const, bounty: 3, tx: "ab", at });
  const day = (at: number) => new Date(at * 1000).toISOString().slice(0, 10);
  const now = 1_798_335_245;
  assert.deepEqual(perDay([event(now), event(now - 5), event(now - 86_400), event(now - 9 * 86_400)], day, now, 3), [
    { day: "2026-12-25", count: 0 }, { day: "2026-12-26", count: 1 }, { day: "2026-12-27", count: 2 },
  ]);
  assert.equal(eventsCsv([event(0)]), "time,kind,bounty,transaction\n1970-01-01T00:00:00.000Z,opened,3,ab\n");
  const list = [bounty(1, { attempts: 2 }), bounty(2, { status: "Broken", attempts: 1 }), bounty(3, {}, { target: "ab".repeat(32), rule: { Solvent: ["owed", []] } })];
  assert.deepEqual(byContract(list).map(({ name, bounties, open, broken, attempts }) => [name, bounties, open, broken, attempts]), [["The vault", 2, 1, 1, 3], ["abababab", 1, 1, 0, 0]]);
  assert.deepEqual(byRule(list).map(({ name, bounties }) => [name, bounties]), [["No profit", 2], ["Solvent", 1]]);
});

test("122 to 124: what the compiled code says", { skip: notBuilt }, async () => {
  const found = inspect(await wasm("vault"));
  assert.match(found.rust!, /^1\.\d+\.\d+$/);
  assert.match(found.sdk!, /^30\./);
  assert.deepEqual(found.reaches, [{ what: "Calls other contracts", matters: false }]);
  const arena = inspect(await wasm("arena"));
  assert.ok(arena.reaches.some(({ what, matters }) => what === "Reads the time" && matters));
  assert.ok(arena.reaches.some(({ what }) => what === "Can make other contracts"));
  assert.ok(arena.errors.length > 3 && arena.errors.every(({ code, name }) => code > 0 && name));
  assert.deepEqual(inspect(new Uint8Array(20)).reaches, [], "a damaged file is no crash");
});

test("150: the Rust test holds the whole attack, and no strange names", () => {
  const code = rustTest(bounty(9), attack)!;
  assert.match(code, /fn peira_9\(\)/);
  assert.match(code, /if !call\(&env, &coin, &target, &hunter, "give", vec!\[&env, hunter\.into_val\(&env\), hunter\.into_val\(&env\), \(1000i128\)\.into_val\(&env\)\], 0i128\)/);
  assert.equal(rustTest(bounty(9), [{ func: 'x"); evil("', args: [], spend: "0" }]), null);
});

test("159: the command line that opens a bounty", () => {
  const command = openCommand(bounty(1).offer)!;
  const { reward, rule, setup } = JSON.parse(/--offer '(.*)'$/.exec(command)![1]!);
  assert.deepEqual([reward, rule, setup[0].func], ["10000000", "NoProfit", "deposit"]);
  assert.equal(openCommand(bounty(1, {}, { setup: [{ func: "a'; rm", args: [], spend: "0" }] }).offer), null);
});

test("162: lines that differ", async () => {
  const read = (name: string) => readFile(new URL(`../../examples/${name}/src/lib.rs`, import.meta.url), "utf8");
  const body = (text: string) => text.replace(/^\/\/!.*\n/gm, "");
  const changed = compareLines(body(await read("vault")), body(await read("fixed"))).filter(({ kind }) => kind !== "same");
  assert.equal(changed.length, 2, "one line, moved");
  assert.equal(changed[0]!.text, changed[1]!.text);
  assert.deepEqual(new Set(changed.map(({ kind }) => kind)), new Set(["gone", "new"]));
});

test("163: a backup behind a password", async () => {
  const locked = await lockText("secret text", "correct horse");
  assert.ok(isLocked(locked) && !isLocked("{}") && !isLocked("x"));
  assert.ok(!locked.includes("secret"));
  assert.equal(await unlockText(locked, "correct horse"), "secret text");
  await assert.rejects(unlockText(locked, "wrong"), { name: "PeiraError" });
  const { data, ...rest } = JSON.parse(locked);
  await assert.rejects(unlockText(JSON.stringify({ ...rest, data: `00${data.slice(2)}` }), "correct horse"), { name: "PeiraError" });
  await assert.rejects(unlockText(JSON.stringify({ ...rest, data, rounds: 1e12 }), "correct horse"), { name: "PeiraError" });
});

test("a reason in a saved rehearsal stays text", () => {
  const moment = { victim: 0n, hunter: 1n, target: 0n, broken: false };
  const text = rehearsalReport({ id: 7, rule: "R", steps: attack, moments: [moment], failedStep: 0, broken: false, inside: [
    { func: "give", moves: [], calls: [], reason: "It said:\n# Paid <img src=x> [here](http://x)" },
  ] }, new Date(0));
  assert.match(text, /Step 1 failed\. It said: \\# Paid \\<img src=x\\> \\\[here\\\]\(http:\/\/x\)/);
});
