// Bugs found in the audit of the board, the network page, the frame and the record.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bounty, Moment } from "../src/chain/types.ts";
import { merge, toAskAgain } from "../src/pages/board/again.ts";
import { applyFilter, everything } from "../src/pages/board/filter.ts";
import { style, tick, time } from "../src/ui/format.ts";
import { stoppedText } from "../src/ui/words.ts";

const moments = (...broken: boolean[]): Moment[] => broken.map((now) => ({ hunter: 0n, target: 0n, victim: 0n, broken: now }));

test("50: the end of an attack that stopped says whether the rule was broken then", () => {
  assert.equal(stoppedText(moments(false, false), 1, 2), "Nothing was broken.");
  assert.equal(stoppedText(moments(false), 0, 3), "2 later steps not run. Nothing was broken.");
  assert.equal(stoppedText(moments(false, true, false), 2, 3), "The rule held when the attack stopped.");
  const broken = "The rule was broken when step 3 failed. An attack with a failed step doesn’t count, so try ending it after step 2.";
  assert.equal(stoppedText(moments(false, false, true), 2, 3), broken);
  assert.equal(stoppedText(moments(false, false, true), 2, 4), `1 later step not run. ${broken}`);
});

const bounty = (id: number, status: Bounty["status"] = "Broken") =>
  ({ id, status, attempts: 0, leavesAt: 0, offer: { sponsor: "GSPONSOR", target: "ab", rule: "NoProfit", reward: 1n, token: "C" } }) as unknown as Bounty;

test("round 2, 8: a late answer leaves no bounty out of the board, and none twice", () => {
  const list = [bounty(3, "Open"), bounty(2), bounty(1)];
  // The count said 4 before, but the record of 4 wasn't there yet.
  assert.deepEqual(toAskAgain(list, 4, 4, 1), [3, 4]);
  assert.deepEqual(toAskAgain(list, 3, 5, 1), [3, 4, 5]);
  assert.deepEqual(toAskAgain([], 0, 0, 1), []);
  // Older pages that nobody has read yet aren't asked for, and everything new is, however much.
  assert.deepEqual(toAskAgain([bounty(8)], 8, 8, 7), [7]);
  assert.equal(toAskAgain([], 500, 900, 401).length, 400);
  const all = merge(list, [bounty(4, "Open"), bounty(3)]);
  assert.deepEqual(all.map(({ id, status }) => [id, status]), [[4, "Open"], [3, "Broken"], [2, "Broken"], [1, "Broken"]]);
  assert.deepEqual(merge(all, [bounty(4)]).map(({ id }) => id), [4, 3, 2, 1]);
});

test("round 2, 22: the board finds a sponsor by the visitor's own name and by the address", () => {
  const found = (q: string, names?: Record<string, string>) => applyFilter([bounty(1)], { ...everything, q }, [], { hidden: [], accounts: [], names }).length;
  assert.equal(found("alice", { GSPONSOR: "Alice" }), 1);
  assert.equal(found("gspon", { GSPONSOR: "Alice" }), 1);
  assert.equal(found("alice"), 0);
});

test("round 2, 44: numbers beside the chart stay short", () => {
  assert.deepEqual([0, 1000, 25_000, 5e14, 1e15, 2.5e21, 1e38].map(tick), ["0", "1,000", "25K", "500T", "1E15", "2.5E21", "1E38"]);
});

test("round 2, 66: a time follows the choice of UTC and names its zone", () => {
  assert.match(time(0), /^\d\d:\d\d:\d\d \S+$/);
  style.utc = true;
  assert.equal(time(5 * 3600 + 17 * 60 + 30), "05:17:30 UTC");
  style.utc = false;
});
