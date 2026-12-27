// Bugs found in the attack builder and what is shared around it. The server is played by this file: nothing here uses the network.
import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { SorobanDataBuilder, xdr } from "@stellar/stellar-sdk";
import { readBackup, writeBackup } from "../src/chain/backup.ts";
import { server } from "../src/chain/client.ts";
import { fingerprint } from "../src/chain/encode.ts";
import { lockText, unlockText } from "../src/chain/lock.ts";
import { save } from "../src/chain/storage.ts";
import type { SealedAttack, Step } from "../src/chain/types.ts";
import { allBounties, forgetBounties } from "../src/pages/shared/everything.ts";
import { readSmall } from "../src/pages/shared/readSmall.ts";

const ME = "GAEQSCIJBEEQSCIJBEEQSCIJBEEQSCIJBEEQSCIJBEEQSCIJBEEQSH7S";

let count = 0;
let asked = 0;
let hold: Promise<void> | null = null;
mock.method(Math, "random", () => 0); // the shortest pause between two tries
mock.method(server, "simulateTransaction", async () => {
  await hold;
  return {
    _parsed: true, id: "1", latestLedger: 1, events: [], minResourceFee: "0", transactionData: new SorobanDataBuilder(),
    result: { auth: [], retval: xdr.ScVal.scvU32(count) },
  };
});
mock.method(server, "getLedgerEntries", async (...keys: unknown[]) => {
  asked += keys.length;
  return { entries: [], latestLedger: 1 };
});

test("16: a large backup can be loaded again, with and without a password", async () => {
  const steps: Step[] = Array.from({ length: 12 }, () => ({ func: "deposit", args: ["Hunter", { Amount: "1000" }], spend: "1000" }));
  const sealed: SealedAttack[] = Array.from({ length: 300 }, (_, i) => {
    const salt = i.toString(16).padStart(64, "0");
    return { id: i + 1, hunter: ME, steps, salt, fingerprint: fingerprint(i + 1, ME, steps, salt), sealTx: salt, sealLedger: 1 };
  });
  save("sealed", sealed);
  const text = writeBackup();
  const locked = await lockText(text, "a password");
  for (const content of [text, locked]) {
    const file = new File([content], "peira-backup.json");
    assert.ok(file.size > 200_000);
    await assert.rejects(readSmall(file), /too large/);
    assert.equal(await readSmall(file, 10_000_000), content);
  }
  assert.equal(readBackup(await unlockText(locked, "a password")).sealed.length, 300);
});

test("57: all bounties are read, not only the newest 2,000", async () => {
  count = 2500;
  forgetBounties();
  asked = 0;
  await allBounties();
  assert.equal(asked, 2500);
});

test("41: the bounties are read again after a transaction, and not before", async () => {
  count = 3;
  forgetBounties();
  asked = 0;
  await allBounties();
  await allBounties();
  assert.equal(asked, 3);
  forgetBounties();
  await allBounties();
  assert.equal(asked, 6);
});

test("41: an old read that fails doesn't drop a newer one", async () => {
  forgetBounties();
  let fail = () => {};
  hold = new Promise((_, reject) => (fail = () => reject(new Error("no answer"))));
  const old = allBounties();
  hold = null;
  forgetBounties();
  const newer = allBounties();
  fail();
  await assert.rejects(old);
  await newer;
  assert.equal(allBounties(), newer);
});
