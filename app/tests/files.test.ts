// What comes in from files, links and the clipboard can be written by anybody. And what goes out has to be right.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Keypair } from "@stellar/stellar-sdk";
import { quickAmounts, suggestScene, totalSpend } from "../src/builder/values.ts";
import { fund, throwaway } from "../src/chain/account.ts";
import { newAccounts, readBackup, restore, writeBackup } from "../src/chain/backup.ts";
import { ARENA, deployment, TOKENS } from "../src/chain/config.ts";
import { fingerprint, randomHex } from "../src/chain/encode.ts";
import { getExample, offerOf } from "../src/chain/examples.ts";
import { packSteps, readSteps, unpackSteps, writeSteps } from "../src/chain/steps.ts";
import { load, save } from "../src/chain/storage.ts";
import { plainAmount, readTerms, termsOf, writeTerms } from "../src/chain/terms.ts";
import type { Bounty, FuncSpec, SealedAttack } from "../src/chain/types.ts";
import { applyFilter, everything, narrows, readFilter, toCsv, toJson, writeFilter } from "../src/pages/board/filter.ts";
import { calendarFile } from "../src/pages/bounty/calendar.ts";
import { reportOf } from "../src/pages/trial/report.ts";
import { span } from "../src/ui/format.ts";

void fund;
const { attack } = getExample("vault");

test("an attack survives text and links", () => {
  assert.deepEqual(readSteps(writeSteps(attack)), attack);
  assert.deepEqual(readSteps(JSON.stringify({ steps: attack })), attack);
  assert.deepEqual(unpackSteps(packSteps(attack)), attack);
  assert.match(packSteps(attack), /^[\w-]+$/);
});

test("nothing is taken for a step that isn't one", () => {
  const step = attack[0]!;
  const bad: unknown[] = [
    null, 5, "x", [], {}, [null], [{}],
    [{ ...step, func: "rm -rf" }], [{ ...step, func: "a'b" }], [{ ...step, func: "x".repeat(33) }],
    [{ ...step, args: ["Sponsor"] }], [{ ...step, args: [{ Amount: 5 }] }], [{ ...step, args: [{ Amount: "1.5" }] }],
    [{ ...step, args: [{ Amount: String(2n ** 127n) }] }], [{ ...step, args: [{ Number: -1 }] }], [{ ...step, args: [{ Number: 1, Amount: "1" }] }],
    [{ ...step, spend: "-1" }], [{ ...step, spend: 5 }],
    Array(13).fill(step),
  ];
  for (const value of bad) assert.throws(() => readSteps(JSON.stringify(value)), { name: "PeiraError" }, JSON.stringify(value));
  assert.throws(() => readSteps("{"), { name: "PeiraError" });
  assert.throws(() => unpackSteps("%%%"), { name: "PeiraError" });
  // Fields that don't belong there are dropped.
  assert.deepEqual(readSteps(JSON.stringify([{ ...step, extra: 1 }])), [step]);
});

test("terms survive a file, for each kind of rule", () => {
  for (const name of ["vault", "level2", "level3"] as const) {
    const terms = termsOf(offerOf(name, "", 25_000_000n));
    assert.equal(terms.reward, "2.5");
    assert.deepEqual(readTerms(writeTerms(terms)), terms);
  }
  const good = JSON.parse(writeTerms(termsOf(offerOf("vault", "", 1n))));
  for (const change of [{ peira: "x" }, { target: "zz" }, { rule: "Free" }, { rule: { Check: "1" } }, { reward: "0" }, { reward: "1e9" }, { token: "BTC" }, { token: "toString" }, { purse: "-1" }, { ctor: ["Me"] }]) {
    assert.throws(() => readTerms(JSON.stringify({ ...good, ...change })), { name: "PeiraError" }, JSON.stringify(change));
  }
  assert.equal(plainAmount(12_345_678_900_000_000n), "1234567890");
});

test("a backup brings back the accounts and the sealed attacks", () => {
  const before = [throwaway("sponsor").address, throwaway("hunter").address];
  const salt = randomHex();
  const hunter = before[1]!;
  const sealed: SealedAttack = { id: 7, hunter, steps: attack, salt, fingerprint: fingerprint(7, hunter, attack, salt), sealTx: "", sealLedger: 5 };
  save("sealed", [sealed]);
  const file = writeBackup();

  newAccounts();
  save("sealed", []);
  assert.notEqual(throwaway("sponsor").address, before[0]);
  restore(readBackup(file));
  assert.deepEqual([throwaway("sponsor").address, throwaway("hunter").address], before);
  assert.deepEqual(load("sealed"), [sealed]);
  restore(readBackup(file));
  assert.equal(load<unknown[]>("sealed")!.length, 1, "twice is the same as once");

  const value = JSON.parse(file);
  const bad = [
    { ...value, arena: TOKENS.XLM },
    { ...value, accounts: { ...value.accounts, hunter: Keypair.random().publicKey() } },
    { ...value, sealed: [{ ...sealed, salt: randomHex() }] },
    { ...value, sealed: [{ ...sealed, hunter: before[0] }] },
    { ...value, sealed: {} },
  ];
  for (const one of bad) assert.throws(() => readBackup(JSON.stringify(one)), { name: "PeiraError" });
  assert.equal(value.arena, ARENA);
});

const bounty = (id: number, change: Partial<Bounty> = {}, offer: Partial<Bounty["offer"]> = {}): Bounty => ({
  id, status: "Open", attempts: 0, leavesAt: 0, ...change,
  offer: { ...offerOf("vault", "GSPONSOR", 10_000_000n), ...offer },
});
const list = [
  bounty(1, { attempts: 3 }),
  bounty(2, {}, { reward: 30_000_000n, target: "ab".repeat(32), sponsor: "GOTHER" }),
  bounty(3, { attempts: 1 }, { token: TOKENS.USDC, reward: 20_000_000n, rule: { Solvent: ["total_owed", []] } }),
  bounty(12, { status: "Broken" }, { rule: { Check: "cd".repeat(32) } }),
];
const ids = (change: Partial<typeof everything>, watched: number[] = []) => applyFilter(list, { ...everything, ...change }, watched).map((b) => b.id);

test("the board's filters", () => {
  assert.deepEqual(ids({}), [12, 3, 2, 1]);
  assert.deepEqual(ids({ q: "1" }), [1], "a number is one bounty, not every number with this digit");
  assert.deepEqual(ids({ q: "#12" }), [12]);
  assert.deepEqual(ids({ q: "gother" }), [2]);
  assert.deepEqual(ids({ q: "abababab" }), [2]);
  assert.deepEqual(ids({ q: "Total_owed" }), [3]);
  assert.deepEqual(ids({ q: "the vault" }), [12, 3, 1]);
  assert.deepEqual(ids({ rule: "Check" }), [12]);
  assert.deepEqual(ids({ token: "USDC" }), [3]);
  assert.deepEqual(ids({ code: "others" }), [2]);
  assert.deepEqual(ids({ code: "practice" }), [12, 3, 1]);
  assert.deepEqual(ids({ untried: true }), [12, 2]);
  assert.deepEqual(ids({ watched: true }, [3, 99]), [3]);
  assert.deepEqual(ids({ sort: "oldest" }), [1, 2, 3, 12]);
  assert.deepEqual(ids({ sort: "reward" }), [2, 12, 1, 3], "each token for itself");
  assert.deepEqual(ids({ sort: "attempts" }), [12, 2, 3, 1]);
});

test("a filter survives the address, and nonsense in it is ignored", () => {
  const filter = { ...everything, q: "a&b=c", rule: "Solvent", untried: true, sort: "reward" } as const;
  assert.deepEqual(readFilter(new URLSearchParams(writeFilter(filter).toString())), filter);
  assert.equal(writeFilter(everything).toString(), "");
  assert.deepEqual(readFilter(new URLSearchParams("rule=x&token=BTC&sort=1&watched=yes")), everything);
  assert.equal(narrows({ ...everything, sort: "oldest" }), false);
  assert.equal(narrows(filter), true);
});

test("the list as CSV and JSON", () => {
  const [head, first] = toCsv(list).split("\n");
  assert.equal(head!.split(",").length, first!.split(",").length);
  assert.match(first!, /^1,Open,3,1,XLM,NoProfit,/);
  assert.equal(JSON.parse(toJson(list)).length, 4);
});

test("a scene is suggested only if nothing has to be guessed", () => {
  const address = { name: "who", type: "Address", accepts: "address" } as const;
  const amount = { name: "amount", type: "i128", accepts: "amount" } as const;
  const func = (name: string, params: FuncSpec["params"]): FuncSpec => ({ name, params, doc: "", returns: "()", usable: true });
  assert.deepEqual(suggestScene([func("withdraw", [address, amount]), func("deposit", [address, amount])], 1000n), [
    { func: "deposit", args: ["Victim", { Amount: "1000" }], spend: "1000" },
  ]);
  assert.equal(suggestScene([func("withdraw", [address, amount])], 1000n), null);
  assert.equal(suggestScene([func("deposit", [address, address, amount])], 1000n), null);
  assert.equal(suggestScene([func("deposit", [address, amount, { name: "n", type: "u32", accepts: "number" }])], 1000n), null);
  assert.equal(totalSpend(attack), 1000n);
  assert.equal(quickAmounts(1000n).find(({ label }) => label === "Largest")!.text, String(2n ** 127n - 1n));
});

test("times in words", () => {
  const cases: [number, string][] = [[-5, "less than a minute"], [59, "less than a minute"], [60, "1 minute"], [3600, "1 hour"], [7380, "2 hours 3 minutes"], [86_400, "1 day"], [90_000, "1 day 1 hour"], [86_460, "1 day"]];
  for (const [seconds, text] of cases) assert.equal(span(seconds), text);
});

test("the calendar file has the right moment", () => {
  const file = calendarFile(5, 1_798_300_000, "http://x/#/bounty/5", 1_798_200_000);
  assert.match(file, /DTSTART:20261226T154640Z\r\n/);
  assert.ok(file.endsWith("END:VCALENDAR\r\n"));
});

test("a report shows every step and where the rule broke", () => {
  const moments = [
    { victim: 0n, hunter: 1000n, target: 1000n, broken: false },
    { victim: 0n, hunter: 0n, target: 2000n, broken: false },
    { victim: 0n, hunter: 0n, target: 2000n, broken: false },
    { victim: 0n, hunter: 2000n, target: 0n, broken: true },
  ];
  const trial = { hunter: "GHUNTER", steps: attack, scene: { coin: "", target: "", victim: "", hunter: "" }, moments };
  const { open_tx } = deployment.examples.vault;
  const text = reportOf(list[0]!, trial, { rule: "The rule.", why: "The reason." }, { open: open_tx, seal: null, strike: null }, "http://x");
  assert.match(text, /broke at step 3 of 3/);
  assert.match(text, /\| 3 \| `withdraw\(hunter, 2,000\)` \| 2,000 \| 0 \| 0 \| \*\*broken\*\* \|/);
  assert.ok(text.includes(open_tx) && !text.includes("Sealed"));
});
