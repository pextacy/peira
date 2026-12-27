// A hostile contract can ask for the visitor's real approval while it runs. Whatever the testnet
// server answers, the app may only sign what it expected. The server is played by this file:
// nothing here uses the network.
import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import { Account as Source, Address, SorobanDataBuilder, xdr } from "@stellar/stellar-sdk";
import { announce, open, seal, server, strike, withdraw } from "../src/chain/client.ts";
import { ARENA, TOKENS } from "../src/chain/config.ts";
import * as encode from "../src/chain/encode.ts";
import { OutsideError } from "../src/chain/errors.ts";
import type { Account, Offer, Step } from "../src/chain/types.ts";

const ME = "GAEQSCIJBEEQSCIJBEEQSCIJBEEQSCIJBEEQSCIJBEEQSCIJBEEQSH7S";
const THIEF = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";
const HASH = "ab".repeat(32);
const steps: Step[] = [{ func: "deposit", args: ["Hunter", { Amount: "1000" }], spend: "1000" }];
const offer: Offer = {
  sponsor: ME, token: TOKENS.XLM, reward: 500_000_000n, target: HASH, ctor: ["Coin"], setup: [], purse: 1000n, rule: "NoProfit",
};

type Invocation = xdr.SorobanAuthorizedInvocation;
const call = (contract: string, functionName: string, args: xdr.ScVal[], subInvocations: Invocation[] = []) =>
  new xdr.SorobanAuthorizedInvocation({
    function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
      new xdr.InvokeContractArgs({ contractAddress: new Address(contract).toScAddress(), functionName, args }),
    ),
    subInvocations,
  });
const byMe = (rootInvocation: Invocation) =>
  new xdr.SorobanAuthorizationEntry({ credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(), rootInvocation });
const bySomebodyElse = (rootInvocation: Invocation) =>
  new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsAddress(
      new xdr.SorobanAddressCredentials({
        address: new Address(THIEF).toScAddress(), nonce: 1n, signatureExpirationLedger: 0, signature: xdr.ScVal.scvVoid(),
      }),
    ),
    rootInvocation,
  });

const transfer = (from: string, to: string, amount: bigint, token = TOKENS.XLM) =>
  call(token, "transfer", [encode.address(from), encode.address(to), encode.i128(amount)]);
const theft = transfer(ME, THIEF, 1n);

let auth: xdr.SorobanAuthorizationEntry[] = [];
let data = new SorobanDataBuilder();
/** Signing is the moment that counts. This wallet notes it and goes no further. */
let asked = 0;
const me: Account = {
  kind: "wallet",
  address: ME,
  sign: async () => {
    asked++;
    throw new Error("asked to sign");
  },
};

mock.method(server, "getAccount", async () => new Source(ME, "1"));
mock.method(server, "sendTransaction", async () => assert.fail("something was sent"));
mock.method(server, "simulateTransaction", async () => ({
  _parsed: true, id: "1", latestLedger: 1, events: [], minResourceFee: String(data.build().resourceFee), transactionData: data,
  result: { auth, retval: xdr.ScVal.scvVoid() },
}));

beforeEach(() => {
  auth = [];
  data = new SorobanDataBuilder();
  asked = 0;
});

async function signs(run: () => Promise<unknown>, approvals: xdr.SorobanAuthorizationEntry[]) {
  auth = approvals;
  asked = 0;
  await assert.rejects(run, /asked to sign/);
  assert.equal(asked, 1);
}
async function refuses(run: () => Promise<unknown>, approvals: xdr.SorobanAuthorizationEntry[], reason: RegExp = /^PeiraError: Not signed/) {
  auth = approvals;
  asked = 0;
  await assert.rejects(run, reason);
  assert.equal(asked, 0);
}

test("a strike is signed only without any approval", async () => {
  const run = () => strike(me, 1, ME, steps, HASH);
  await signs(run, []);
  await refuses(run, [byMe(theft)]);
  await refuses(run, [bySomebodyElse(theft)]);
  const args = [encode.u32(1), encode.address(ME), encode.steps(steps), encode.bytes(HASH)];
  await refuses(run, [byMe(call(ARENA, "strike", args))]);
});

const single: [string, () => Promise<unknown>, xdr.ScVal[]][] = [
  ["seal", () => seal(me, 1, HASH), [encode.u32(1), encode.address(ME), encode.bytes(HASH)]],
  ["announce", () => announce(me, 1), [encode.u32(1)]],
  ["withdraw", () => withdraw(me, 1), [encode.u32(1)]],
];
for (const [name, run, args] of single) {
  test(`${name} is signed only for the call itself`, async () => {
    const expected = call(ARENA, name, args);
    await signs(run, [byMe(expected)]);
    await refuses(run, []);
    await refuses(run, [byMe(theft)]);
    await refuses(run, [byMe(expected), byMe(theft)]);
    await refuses(run, [byMe(call(ARENA, name, args, [theft]))]);
    await refuses(run, [byMe(call(ARENA, name, [encode.u32(2), ...args.slice(1)]))]);
    await refuses(run, [byMe(call(TOKENS.XLM, name, args))]);
    await refuses(run, [bySomebodyElse(expected)], /another account/);
  });
}

test("open is signed only for the call and the one transfer of the reward", async () => {
  const run = () => open(me, offer);
  const args = [encode.offer(offer)];
  const reward = transfer(ME, ARENA, offer.reward);
  const opening = (...inner: Invocation[]) => byMe(call(ARENA, "open", args, inner));
  await signs(run, [opening(reward)]);
  await refuses(run, [opening()]);
  await refuses(run, [opening(reward, theft)]);
  await refuses(run, [opening(reward, reward)]);
  await refuses(run, [opening(reward), byMe(theft)]);
  await refuses(run, [opening(transfer(ME, ARENA, offer.reward + 1n))]);
  await refuses(run, [opening(transfer(ME, THIEF, offer.reward))]);
  await refuses(run, [opening(transfer(ME, ARENA, offer.reward, TOKENS.USDC))]);
  await refuses(run, [opening(call(TOKENS.XLM, "transfer", [encode.address(ME), encode.address(ARENA), encode.i128(offer.reward)], [theft]))]);
});

test("a strike that costs more than 10 XLM isn't signed", async () => {
  const costing = (resourceFee: number) => new SorobanDataBuilder().setResourceFee(resourceFee);
  data = costing(99_900_000); // and 100,000 stroops for priority
  await signs(() => strike(me, 1, ME, steps, HASH), []);
  data = costing(99_900_001);
  await refuses(() => strike(me, 1, ME, steps, HASH), [], /fee would be unusually high/);
});

test("a strike isn't sent when the contract reads something outside the trial, unless that was accepted", async () => {
  const stored = (contract: string, key: xdr.ScVal = encode.symbol("mood")) =>
    xdr.LedgerKey.contractData(
      new xdr.LedgerKeyContractData({
        contract: new Address(contract).toScAddress(), key, durability: xdr.ContractDataDurability.persistent,
      }),
    );
  const own = encode.copies("peira:strike", encode.fingerprint(1, ME, steps, HASH)).map((copy) => stored(copy));
  data = new SorobanDataBuilder().setReadOnly([stored(ARENA), ...own]);
  await signs(() => strike(me, 1, ME, steps, HASH), []);

  const outside = "CADQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQP5KR";
  data = new SorobanDataBuilder().setReadOnly([stored(ARENA), ...own, stored(outside)]);
  await assert.rejects(strike(me, 1, ME, steps, HASH), (e: unknown) => e instanceof OutsideError && e.outside.join() === outside);
  assert.equal(asked, 1); // still only the one from before
  await signs(() => strike(me, 1, ME, steps, HASH, { accepted: [outside] }), []);

  // Both sides of somebody's allowance count too. They are in a map inside the key.
  const from = new xdr.ScMapEntry({ key: encode.symbol("from"), val: encode.address(THIEF) });
  const spender = new xdr.ScMapEntry({ key: encode.symbol("spender"), val: encode.address(outside) });
  const allowance = xdr.ScVal.scvVec([encode.symbol("Allowance"), xdr.ScVal.scvMap([from, spender])]);
  data = new SorobanDataBuilder().setReadOnly([stored(ARENA), ...own, stored(TOKENS.XLM, allowance)]);
  asked = 0;
  await assert.rejects(strike(me, 1, ME, steps, HASH), (e: unknown) => e instanceof OutsideError && e.outside.join() === [THIEF, outside].join());
  assert.equal(asked, 0);
  await signs(() => strike(me, 1, ME, steps, HASH, { accepted: [THIEF, outside] }), []);
});

