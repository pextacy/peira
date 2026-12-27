// What a sponsor sees has to be what is locked, also when the form comes from somebody else's file.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readSpec } from "../src/chain/spec.ts";
import { emptyForm, type Form, missing, readForm, writeForm } from "../src/pages/open/form.ts";
import { twoValues } from "./browser/twoValues.ts";

const bytes = new Uint8Array(twoValues());
const form: Form = {
  ...emptyForm,
  contract: { nr: 1, name: "two.wasm", bytes, spec: readSpec(bytes) },
  ctor: [{ Number: 5 }, { Number: 10 }],
  ctorTexts: ["5", "10"],
  rule: "Solvent",
  owes: "owed",
  owesArgs: [{ Number: 7 }],
  owesTexts: ["7"],
};
const readWith = (change: object) => readForm(JSON.stringify({ ...JSON.parse(writeForm(form)), ...change }));

test("an unfinished bounty comes back as it was saved", () => {
  const { contract, ...rest } = readForm(writeForm(form));
  const { contract: before, ...others } = form;
  assert.deepEqual(rest, others);
  assert.deepEqual(contract!.bytes, before!.bytes);
});

test("a file can't use other values than the ones it shows", () => {
  const read = readWith({ ctor: [{ Number: 1 }, "Victim"], owesArgs: ["Hunter"] });
  assert.deepEqual(read.ctor, form.ctor);
  assert.deepEqual(read.owesArgs, form.owesArgs);
});

test("values that aren't shown, or can't be read, are missing", () => {
  for (const ctorTexts of [undefined, null, ["5"], ["5", "Victim"]]) {
    const read = readWith({ ctorTexts });
    assert.equal(read.ctor, null);
    assert.ok(missing(read, null).includes("Fill in the values for the constructor."));
  }
  assert.equal(readWith({ owesTexts: null }).owesArgs, null);
  assert.equal(readWith({ owes: "nothing" }).owesArgs, null);
  assert.equal(readWith({ contract: null }).ctor, null);
});
