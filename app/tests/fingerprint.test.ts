// The app computes fingerprints itself, so that no server sees the attack. They have to be the
// arena's. The arena's own tests check the same file (contracts/arena/tests/arena/sealing.rs).
import assert from "node:assert/strict";
import { test } from "node:test";
import shared from "../../contracts/arena/tests/fingerprint.json" with { type: "json" };
import { fingerprint } from "../src/chain/encode.ts";
import type { Step } from "../src/chain/types.ts";

const { id, hunter } = shared;
const steps = shared.steps as Step[];
const salt = shared.salt_byte.toString(16).repeat(32);

test("the fingerprint is the one the arena computes", () => {
  assert.equal(fingerprint(id, hunter, steps, salt), shared.fingerprint);
});

test("every part of an attack changes the fingerprint", () => {
  const other = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";
  const [first, ...rest] = steps as [Step, ...Step[]];
  const all = [
    fingerprint(id, hunter, steps, salt),
    fingerprint(id + 1, hunter, steps, salt),
    fingerprint(id, other, steps, salt),
    fingerprint(id, hunter, rest, salt),
    fingerprint(id, hunter, [...rest, first], salt),
    fingerprint(id, hunter, [{ ...first, spend: "1" }, ...rest], salt),
    fingerprint(id, hunter, steps, "00".repeat(32)),
  ];
  assert.equal(new Set(all).size, all.length);
});
