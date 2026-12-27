// What people type, and the amount it becomes. A misread comma or point would cost somebody a reward.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readArg, readSpend } from "../src/builder/values.ts";
import { parseAmount } from "../src/chain/config.ts";
import { units } from "../src/ui/format.ts";

test("rewards: up to 7 decimals, always more than zero", () => {
  const good: [string, bigint][] = [
    ["50", 500_000_000n],
    [" 50.5 ", 505_000_000n],
    ["0.0000001", 1n],
    ["007", 70_000_000n],
    ["999999999999.9999999", 9_999_999_999_999_999_999n],
  ];
  for (const [text, stroops] of good) assert.equal(parseAmount(text), stroops, text);

  const bad = ["", " ", "0", "0.0000000", "-1", "+1", "1,5", "1,000", "1 000", "1.", ".5", "1.00000001", "1e3", "0x10", "1.2.3", "NaN", "١٢", "1".repeat(13)];
  for (const text of bad) assert.equal(parseAmount(text), null, text);
});

test("rewards look the same after a round trip", () => {
  for (const text of ["50", "0.0000001", "12.34", "1.0000001"]) assert.equal(units(parseAmount(text)!), text);
});

test("coins in a step: whole numbers, with or without separators", () => {
  for (const text of ["1000", "1,000", "1 000", " 1000 "]) assert.equal(readSpend(text).value, "1000", text);
  assert.equal(readSpend("0").value, "0");
  for (const text of ["", "1.5", "1,5", "1,00", "10,00,000", "-1", "1e3", "abc"]) {
    assert.equal(readSpend(text).value, undefined, text);
    assert.ok(readSpend(text).error, text);
  }
});

test("arguments: no value that the contract's type can't hold", () => {
  const amount = { name: "amount", type: "i128", accepts: "amount" } as const;
  const largest = 2n ** 127n - 1n;
  assert.deepEqual(readArg(amount, "-5").value, { Amount: "-5" });
  assert.deepEqual(readArg(amount, `${largest}`).value, { Amount: `${largest}` });
  assert.deepEqual(readArg(amount, `${-largest - 1n}`).value, { Amount: `${-largest - 1n}` });
  assert.equal(readArg(amount, `${largest + 1n}`).value, undefined);
  assert.equal(readArg(amount, `${-largest - 2n}`).value, undefined);

  const number = { name: "n", type: "u32", accepts: "number" } as const;
  assert.deepEqual(readArg(number, "4,294,967,295").value, { Number: 4294967295 });
  assert.equal(readArg(number, "4294967296").value, undefined);
  assert.equal(readArg(number, "-1").value, undefined);
});
