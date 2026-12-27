// Proves on testnet that a reward in USDC is really paid: node scripts/prove-usdc.ts (in app/)
// Makes two new accounts, buys test USDC with test XLM on the Stellar exchange, opens a bounty for
// the example vault with it, breaks the vault, and stops at the first thing that is wrong.
import assert from "node:assert/strict";
import { Asset, Operation } from "@stellar/stellar-sdk";
import { fund, throwaway, trustUsdc } from "../src/chain/account.ts";
import { sealAttack, strikeSealed } from "../src/chain/attack.ts";
import { balanceOf, getBounty, open, sendClassic } from "../src/chain/client.ts";
import { ARENA, PASSPHRASE, TOKENS, txUrl, USDC_ISSUER } from "../src/chain/config.ts";
import { ArenaError, PeiraError } from "../src/chain/errors.ts";
import { getExample, offerOf } from "../src/chain/examples.ts";
import { units } from "../src/ui/format.ts";

const REWARD = 50_000_000n; // 5 USDC
const MOST = "200"; // XLM to spend on it at most. The price on testnet means nothing and jumps around.

const usdc = new Asset("USDC", USDC_ISSUER);
assert.equal(usdc.contractId(PASSPHRASE), TOKENS.USDC);
const show = (what: string, tx: string) => console.log(`  ${what.padEnd(16)} ${txUrl(tx)}`);
const { attack } = getExample("vault");

console.log("Two new accounts");
const { sponsor, hunter } = { sponsor: throwaway("sponsor"), hunter: throwaway("hunter") };
await Promise.all([fund(sponsor.address), fund(hunter.address)]);
console.log(`  sponsor ${sponsor.address}\n  hunter  ${hunter.address}`);

console.log("The sponsor gets test USDC");
show("trustline", await trustUsdc(sponsor));
const buy = Operation.pathPaymentStrictReceive({
  sendAsset: Asset.native(),
  sendMax: MOST,
  destination: sponsor.address,
  destAsset: usdc,
  destAmount: units(REWARD),
});
const bought = await sendClassic(sponsor, buy).catch((error: unknown) => {
  throw new Error(`Couldn't buy ${units(REWARD)} test USDC for at most ${MOST} test XLM. Perhaps nobody sells it right now.`, { cause: error });
});
show("purchase", bought.tx);
assert.equal(await balanceOf(sponsor.address, TOKENS.USDC), REWARD);

console.log(`A bounty of ${units(REWARD)} USDC`);
const opened = await open(sponsor, { ...offerOf("vault", sponsor.address, REWARD), token: TOKENS.USDC });
const id = opened.value;
show(`open, number ${id}`, opened.tx);
const { offer, status } = await getBounty(id);
assert.deepEqual([offer.token, offer.reward, status], [TOKENS.USDC, REWARD, "Open"]);
assert.equal(await balanceOf(sponsor.address, TOKENS.USDC), 0n);

console.log("The hunter");
await assert.rejects(
  sealAttack(hunter, id, attack),
  (error) => error instanceof PeiraError && error.code === ArenaError.CannotPay,
);
console.log("  without a trustline the app refuses to seal");
show("trustline", await trustUsdc(hunter));
assert.equal(await balanceOf(hunter.address, TOKENS.USDC), 0n);
const arenaBefore = (await balanceOf(ARENA, TOKENS.USDC))!;
const sealed = await sealAttack(hunter, id, attack); // rehearses first
show("seal", sealed.sealTx);
const struck = await strikeSealed(hunter, sealed);
show("strike", struck.tx);

assert.equal(struck.value.hunter, hunter.address);
assert.equal((await getBounty(id)).status, "Broken");
const balance = await balanceOf(hunter.address, TOKENS.USDC);
assert.equal(balance, REWARD);
console.log(`  the hunter had 0 USDC and now has ${units(balance)}`);
// Other people's USDC bounties may move this at the same time, so it is shown and not asserted.
console.log(`  the arena had ${units(arenaBefore)} USDC and now has ${units((await balanceOf(ARENA, TOKENS.USDC))!)}`);
console.log("Everything held.");
