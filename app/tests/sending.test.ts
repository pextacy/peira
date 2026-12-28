// What people are told when testnet refuses something, or an attack is already public.
// The server is played by this file: nothing here uses the network.
import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import { Account as Source, Address, SorobanDataBuilder, xdr } from "@stellar/stellar-sdk";
import { sealedAttacks, strikeSealed } from "../src/chain/attack.ts";
import { seal, server, uploadWasm } from "../src/chain/client.ts";
import { ARENA } from "../src/chain/config.ts";
import { fingerprint } from "../src/chain/encode.ts";
import { OutsideError, PeiraError } from "../src/chain/errors.ts";
import { save } from "../src/chain/storage.ts";
import type { Account, SealedAttack } from "../src/chain/types.ts";

const ME = "GAEQSCIJBEEQSCIJBEEQSCIJBEEQSCIJBEEQSCIJBEEQSCIJBEEQSH7S";
const OUTSIDE = "CADQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQP5KR";
const HASH = "ab".repeat(32);

let sent = 0;
const me: Account = { kind: "wallet", address: ME, sign: async (tx) => tx };
/** For tests that end at the signature. */
const signsOnly: Account = { ...me, sign: async () => { throw new Error("asked to sign"); } };

let simulated: () => object;
let answer: object;
const works = (data = new SorobanDataBuilder()) => ({
  _parsed: true, id: "1", latestLedger: 1, events: [], minResourceFee: String(data.build().resourceFee), transactionData: data,
  result: { auth: [], retval: xdr.ScVal.scvVoid() },
});
mock.method(Math, "random", () => 0); // the shortest pause between two tries
mock.method(server, "getAccount", async () => new Source(ME, "1"));
mock.method(server, "getLedgerEntries", async () => ({ entries: [], latestLedger: 1 }));
mock.method(server, "simulateTransaction", async () => simulated());
mock.method(server, "sendTransaction", async () => (sent++, answer));
mock.method(server, "getTransaction", async () => ({ status: "FAILED" }));

beforeEach(() => {
  sent = 0;
  simulated = () => works();
  answer = { status: "PENDING" };
});

test("an expired transaction is explained", async () => {
  answer = { status: "ERROR", errorResult: { result: { type: "txTooLate" } } };
  const args = [xdr.ScVal.scvU32(1), new Address(ME).toScVal(), xdr.ScVal.scvBytes(Uint8Array.from({ length: 32 }, () => 0xab))];
  const call = new xdr.SorobanAuthorizedInvocation({
    function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
      new xdr.InvokeContractArgs({ contractAddress: new Address(ARENA).toScAddress(), functionName: "seal", args }),
    ),
    subInvocations: [],
  });
  const approval = new xdr.SorobanAuthorizationEntry({ credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(), rootInvocation: call });
  simulated = () => ({ ...works(), result: { auth: [approval], retval: xdr.ScVal.scvVoid() } });
  await assert.rejects(seal(me, 1, HASH), /expired before it reached the network/);
});

test("an upload may cost up to 25 XLM", async () => {
  const wasm = new Uint8Array([1]);
  simulated = () => works(new SorobanDataBuilder().setResourceFee(249_900_000)); // and 100,000 stroops for priority
  await assert.rejects(uploadWasm(signsOnly, wasm), /asked to sign/);
  simulated = () => works(new SorobanDataBuilder().setResourceFee(249_900_001));
  await assert.rejects(uploadWasm(signsOnly, wasm), /more than 25 XLM/);
});

test("code that the network refuses is named as the problem", async () => {
  const refuse = (error: string) => () => ({ _parsed: true, id: "1", latestLedger: 1, events: [], error });
  simulated = refuse("HostError: Error(WasmVm, InvalidAction)\nlog");
  await assert.rejects(uploadWasm(me, new Uint8Array([1])), (e) => e instanceof PeiraError && /doesn't accept this code/.test(e.message) && /WasmVm/.test(e.detail!));
  simulated = refuse("HostError: Error(Budget, ExceededLimit)\nError(WasmVm, InvalidAction)");
  await assert.rejects(uploadWasm(me, new Uint8Array([1])), /too much work/);
});

test("after a strike was sent, the warning doesn't call the attack secret", async () => {
  const kept = new Map<string, string>();
  Object.assign(globalThis, { sessionStorage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v) } });
  const steps: SealedAttack["steps"] = [{ func: "deposit", args: ["Hunter", { Amount: "1000" }], spend: "1000" }];
  const attack: SealedAttack = { id: 1, hunter: ME, steps, salt: HASH, fingerprint: fingerprint(1, ME, steps, HASH), sealTx: HASH, sealLedger: 1 };
  const key = xdr.LedgerKey.contractData(
    new xdr.LedgerKeyContractData({
      contract: new Address(OUTSIDE).toScAddress(), key: xdr.ScVal.scvSymbol("mood"), durability: xdr.ContractDataDurability.persistent,
    }),
  );
  const looksOutside = () => works(new SorobanDataBuilder().setReadOnly([key]));
  const warning = (start: RegExp) => (e: unknown) => e instanceof OutsideError && start.test(e.message);

  simulated = looksOutside;
  await assert.rejects(strikeSealed(me, attack), warning(/^Not sent, so your attack is still secret\./));
  assert.equal(sent, 0);

  save("sealed", [attack]);
  let first = true;
  simulated = () => (first ? ((first = false), works()) : looksOutside());
  await assert.rejects(strikeSealed(me, attack), warning(/^Not sent again\. An earlier strike may already have shown/));
  assert.equal(sent, 1);

  // The next press knows about the strike and about the yes to the warning.
  const [stored] = await sealedAttacks(1, [ME]);
  assert.match(stored!.strikeTx!, /^[0-9a-f]{64}$/);
  assert.deepEqual(stored!.accepted, [OUTSIDE]);
  simulated = looksOutside;
  await assert.rejects(strikeSealed(me, { ...stored!, accepted: [] }), warning(/^Not sent again\./));
  assert.equal(sent, 1);
  await assert.rejects(strikeSealed(signsOnly, stored!), /asked to sign/);
});
