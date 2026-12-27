// Proves on testnet, from Node, that src/chain/ works: npm run prove
// Makes its own accounts, sends real transactions, and stops at the first thing that is wrong.
import assert from "node:assert/strict";
import { Asset } from "@stellar/stellar-sdk";
import { fund, throwaway } from "../src/chain/account.ts";
import { tryItNow } from "../src/chain/attack.ts";
import { arenaFingerprint, balanceOf, getBounty, getCount, getTrial, listBounties, rehearse, strike } from "../src/chain/client.ts";
import { deployment, PASSPHRASE, TOKENS, txUrl, USDC_ISSUER } from "../src/chain/config.ts";
import { fingerprint, randomHex } from "../src/chain/encode.ts";
import { PeiraError } from "../src/chain/errors.ts";
import { getExample } from "../src/chain/examples.ts";
import { getBountyTxs } from "../src/chain/history.ts";
import { getSpec } from "../src/chain/spec.ts";
import { units } from "../src/ui/format.ts";

const refusedWith = (code: number) => (error: unknown) => error instanceof PeiraError && error.code === code;

const { attack, honest } = getExample("vault");
const { sponsor, hunter } = { sponsor: throwaway("sponsor"), hunter: throwaway("hunter") };
assert.equal(new Asset("USDC", USDC_ISSUER).contractId(PASSPHRASE), TOKENS.USDC);

console.log("Reading");
const salt = randomHex();
assert.equal(fingerprint(7, hunter.address, attack, salt), await arenaFingerprint(7, hunter.address, attack, salt));
console.log("  the local fingerprint equals the arena's");
const count = await getCount();
assert.equal((await getBounty(1)).status, "Broken");
assert.deepEqual((await listBounties({ before: 2, limit: 1 })).map((b) => b.id), [1]);
assert.equal((await getTrial(1))!.moments.at(-1)!.broken, true);
assert.equal((await getBountyTxs(1)).strike, deployment.examples.vault.strike_tx);
console.log(`  ${count} bounties, and the record of the first`);
const { functions } = await getSpec(deployment.wasm.vault);
console.log(`  the vault's functions: ${functions.map((f) => `${f.name}(${f.params.map((p) => p.type).join(", ")})`).join(" ")}`);

console.log("One press, with two accounts that don't exist yet");
const start = performance.now();
let last = start;
const result = await tryItNow(({ phase, tx }) => {
  const now = performance.now();
  if (tx) console.log(`  ${phase.padEnd(7)} ${((now - last) / 1000).toFixed(1)} s  ${txUrl(tx)}`);
  if (tx || phase === "open") last = now;
});
console.log(`  bounty ${result.bounty} paid after ${((performance.now() - start) / 1000).toFixed(1)} s, funding included`);

const balance = (await balanceOf(hunter.address, TOKENS.XLM))!;
console.log(`  the hunter started with 10,000 XLM and has ${units(balance)}`);
assert.ok(balance > 100_000_000_000n + result.reward - 20_000_000n);
assert.equal((await getBounty(result.bounty)).status, "Broken");
assert.equal(result.value.hunter, hunter.address);
const txs = await getBountyTxs(result.bounty);
assert.deepEqual([txs.open, txs.seal, txs.strike, txs.complete], [result.openTx, result.sealTx, result.tx, true]);
console.log("  the three transactions were found again from the bounty's number");

console.log("Refusals");
await assert.rejects(strike(hunter, result.bounty, hunter.address, attack, salt), refusedWith(2));
await assert.rejects(getBounty(999_999), refusedWith(1));
const open = (await listBounties({ limit: await getCount() })).find((b) => b.status === "Open");
assert.ok(open, "there is no open bounty to test with");
await assert.rejects(strike(hunter, open.id, hunter.address, attack, salt), refusedWith(12));
assert.equal((await rehearse(result.bounty, honest)).broken, false);
const failing = await rehearse(result.bounty, [{ func: "nothing", args: [], spend: "0" }]);
assert.equal(failing.failedStep, 0);
console.log("  a paid bounty, a missing one, an unsealed attack, an honest attack, a step that fails");

await fund(sponsor.address); // an existing account: does nothing
console.log("Everything held.");
