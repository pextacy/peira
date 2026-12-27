// Bugs found in the audit of the chain folder. The servers are played by this file: nothing here uses the network.
import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import { Account as Source, Address, Keypair, nativeToScVal, Networks, Operation, SorobanDataBuilder, StrKey, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import { answer } from "../src/chain/account.ts";
import { allSealed, forgetPaid, sealAttack, tryItNow } from "../src/chain/attack.ts";
import { sendClassic, server, strike } from "../src/chain/client.ts";
import { ARENA, PASSPHRASE } from "../src/chain/config.ts";
import * as encode from "../src/chain/encode.ts";
import { getExample, offerOf } from "../src/chain/examples.ts";
import { explain, PeiraError, simulationError } from "../src/chain/errors.ts";
import { getBountyTxs, getTransaction } from "../src/chain/history.ts";
import { inspect } from "../src/chain/inspect.ts";
import { codeOf, MARGIN, recentEvents } from "../src/chain/network.ts";
import { canKeep, load, save } from "../src/chain/storage.ts";
import { storyOf } from "../src/chain/story.ts";
import type { Account, SealedAttack, Step, Trial } from "../src/chain/types.ts";

const { attack } = getExample("vault");
const hunterKey = Keypair.random();
const hunter = hunterKey.publicKey();
const sponsor = Keypair.random().publicKey();
const hex = (n: number) => n.toString(16).padStart(64, "0");

// ---- The servers ----

interface Happened { ledger: number; tx: string; kind: string; bounty: number; who?: string; value?: xdr.ScVal }
const OLDEST = 1000;
const LATEST = 24_000;
let happened: Happened[] = [];
let events: "fine" | "down" = "fine";
let asked: { startLedger?: number; limit?: number }[] = [];
let stored: Map<string, xdr.ScVal>;
let accountCalls: { hash: string; envelope_xdr: string }[] = [];
let horizon = 200;

const eventOf = ({ ledger, tx, kind, bounty, who, value }: Happened) => ({
  ledger, txHash: tx, ledgerClosedAt: new Date(ledger * 5000).toISOString(),
  topic: [encode.symbol(kind), encode.u32(bounty), ...(who ? [encode.address(who)] : [])], value: value ?? xdr.ScVal.scvVoid(),
});
mock.method(server, "getHealth", async () => ({ oldestLedger: OLDEST, latestLedger: LATEST }));
mock.method(server, "getEvents", async (request: any) => {
  asked.push(request);
  if (events === "down") throw new Error("Network Error");
  const from = request.cursor ? Number(request.cursor) : happened.findIndex(({ ledger }) => ledger >= request.startLedger);
  const rest = from < 0 ? [] : happened.slice(from).filter(({ ledger }) => ledger < (request.endLedger ?? Infinity));
  const page = rest.slice(0, request.limit);
  return { events: page.map(eventOf), cursor: String(from + page.length) };
});
mock.method(server, "getLedgerEntries", async (...keys: any[]) => ({
  latestLedger: LATEST,
  entries: keys.flatMap((key) => {
    const val = key.type === "contractData" && stored.get(key.value.key.toXdr("base64"));
    return val ? [{ val: { type: "contractData", value: { key: key.value.key, val } }, lastModifiedLedgerSeq: 20_000 }] : [];
  }),
}));
mock.method(globalThis, "fetch", async (url: string) => {
  const hash = /transactions\/([0-9a-f]{64})/.exec(url)?.[1];
  const body = hash
    ? { created_at: "2026-12-27T00:00:00Z", ledger: 20_000, fee_charged: "1", envelope_xdr: accountCalls.find((c) => c.hash === hash)?.envelope_xdr }
    : { _embedded: { records: url.includes(hunter) ? accountCalls : [] } };
  return { ok: horizon === 200, status: horizon, json: async () => body };
});

beforeEach(() => {
  happened = [];
  events = "fine";
  asked = [];
  stored = new Map();
  accountCalls = [];
  horizon = 200;
});

// ---- Events ----

test("1: reading the whole week keeps away from the ledgers that the server is about to forget", async () => {
  happened = [{ ledger: OLDEST + MARGIN, tx: hex(1), kind: "opened", bounty: 1 }, { ledger: LATEST, tx: hex(2), kind: "opened", bounty: 2 }];
  assert.deepEqual((await recentEvents(Infinity)).map(({ bounty }) => bounty), [2, 1]);
  assert.equal(Math.min(...asked.map(({ startLedger }) => startLedger!)), OLDEST + MARGIN);
});

test("56: a busy day loses no events, and the newest come first", async () => {
  happened = Array.from({ length: 2500 }, (_, i) => ({ ledger: 15_000 + i, tx: hex(i), kind: "opened", bounty: i + 1 }));
  const all = await recentEvents(Infinity);
  assert.deepEqual(all.map(({ bounty }) => bounty), Array.from({ length: 2500 }, (_, i) => 2500 - i));
  assert.deepEqual((await recentEvents(2)).map(({ bounty }) => bounty), [2500, 2499]);
});

// ---- The transactions of a bounty ----

/** Not one of the bounties whose transactions are in the deployment record. */
const ID = 777;
const moment = { victim: 0n, hunter: 0n, target: 0n, broken: true };
const amounts = ({ victim, hunter, target, broken }: typeof moment) =>
  encodeStruct({ broken: xdr.ScVal.scvBool(broken), hunter: encode.i128(hunter), target: encode.i128(target), victim: encode.i128(victim) });
function encodeStruct(fields: Record<string, xdr.ScVal>) {
  return xdr.ScVal.scvMap(Object.keys(fields).sort().map((key) => new xdr.ScMapEntry({ key: encode.symbol(key), val: fields[key]! })));
}
const put = (name: string, id: number, value: xdr.ScVal) => stored.set(encode.variant(name, encode.u32(id)).toXdr("base64"), value);

function bountyIs(id: number, status: "Open" | "Broken", attempts: number) {
  put("Bounty", id, encodeStruct({
    offer: encode.offer(offerOf("vault", sponsor, 10_000_000n)), status: encode.variant(status), attempts: encode.u32(attempts),
    leaves_at: nativeToScVal(0n, { type: "u64" }),
  }));
  if (status === "Open") return;
  const some = encode.address(ARENA);
  put("Trial", id, encodeStruct({
    hunter: encode.address(hunter), steps: encode.steps(attack), moments: encode.vec([amounts(moment)]),
    scene: encodeStruct({ coin: some, target: some, victim: some, hunter: some }),
  }));
}
const sealed = (ledger: number, tx: string, fingerprint: string): Happened =>
  ({ ledger, tx, kind: "sealed", bounty: ID, who: hunter, value: encodeStruct({ fingerprint: encode.bytes(fingerprint) }) });
const sent = (hash: string, func: string, args: xdr.ScVal[]) => ({
  hash,
  envelope_xdr: new TransactionBuilder(new Source(hunter, "1"), { fee: "100", networkPassphrase: PASSPHRASE })
    .addOperation(Operation.invokeContractFunction({ contract: ARENA, function: func, args })).setTimeout(0).build().toXDR(),
});

test("2: a server that doesn't answer is not the same as a forgotten transaction", async () => {
  bountyIs(ID, "Open", 1);
  happened = [{ ledger: 19_000, tx: hex(1), kind: "opened", bounty: ID }, sealed(20_000, hex(2), hex(9))];
  const fine = await getBountyTxs(ID);
  assert.deepEqual([fine.open, fine.seals.length, fine.complete, fine.unanswered], [hex(1), 1, true, false]);

  events = "down";
  assert.equal((await getBountyTxs(ID)).unanswered, true);
  events = "fine";
  happened = [];
  assert.equal((await getBountyTxs(ID)).unanswered, false, "both answered, and neither knows it");
  horizon = 503;
  assert.equal((await getBountyTxs(ID)).unanswered, true);
  horizon = 404;
  assert.equal((await getBountyTxs(ID)).unanswered, false, "an unknown account is an answer");
});

test("6: a seal is named as the winning one only if it is", async () => {
  const salt = hex(5);
  const winning = encode.fingerprint(ID, hunter, attack, salt);
  const strike = sent(hex(30), "strike", [encode.u32(ID), encode.address(hunter), encode.steps(attack), encode.bytes(salt)]);
  bountyIs(ID, "Broken", 2);
  happened = [sealed(19_000, hex(20), hex(9)), { ledger: 20_000, tx: hex(30), kind: "struck", bounty: ID, who: hunter }];
  accountCalls = [strike];
  assert.equal((await getBountyTxs(ID)).seal, null, "the seal that is left belongs to another attack");

  accountCalls = [strike, sent(hex(10), "seal", [encode.u32(ID), encode.address(hunter), encode.bytes(winning)])];
  const txs = await getBountyTxs(ID);
  assert.deepEqual([txs.seal, txs.seals.length], [hex(10), 2], "Horizon still knows the other one");
});

test("4: a lost connection doesn't mean that there is no contract", async () => {
  const none = /There is no contract with this address/;
  const answers = mock.method(server, "getContractData", async () => { throw new Error("Network Error"); });
  await assert.rejects(codeOf(ARENA), /Network Error/);
  answers.mock.mockImplementation(async () => { throw { code: 404, message: "not found" }; });
  await assert.rejects(codeOf(ARENA), none);
  await assert.rejects(codeOf(`C${"A".repeat(55)}`), none);
  answers.mock.restore();
});

// ---- Signing ----

test("7: a wallet's window that is blocked or closed ends the waiting", async () => {
  const never = () => new Promise<never>(() => {});
  let opened: { closed: boolean } | null = null;
  const open = () => opened;
  const page = { open };
  Object.assign(globalThis, { window: page });
  const asks = () => (page.open(), never());
  await assert.rejects(answer(asks, true), /didn't open or was closed.*Allow pop-ups/);
  assert.equal(page.open, open);

  opened = { closed: false };
  const waiting = answer(asks, true);
  opened.closed = true;
  await assert.rejects(waiting, /didn't open or was closed/);
  assert.equal(await answer(async () => (page.open(), "signed"), true), "signed");
  assert.equal(page.open, open);

  // xBull notices it too, and is faster than we are.
  const closed = async () => { throw { code: -1, message: "no elements in sequence" }; };
  await assert.rejects(answer(closed, true), /didn't open or was closed\. Allow/);
  await assert.rejects(answer(closed, true, ", so nothing was sent"), /was closed, so nothing was sent\. Allow/);

  mock.timers.enable({ apis: ["setTimeout"] });
  const slow = assert.rejects(answer(never, false), /didn't answer/);
  mock.timers.tick(290_000);
  await slow;
  mock.timers.reset();
});

test("10: a signature for another network or by another account is noticed before it is sent", async () => {
  let sends = 0;
  let signers: unknown[] = [];
  const mocks = [
    mock.method(server, "getAccount", async () => new Source(hunter, "1")),
    mock.method(server, "getAccountEntry", async () => ({ signers })),
    mock.method(server, "sendTransaction", async () => (sends++, { status: "ERROR", errorResult: { result: { type: "txBadAuth" } } })),
  ];
  const signs = (key: Keypair, network: string): Account => ({
    kind: "wallet", address: hunter,
    async sign(envelope) {
      const tx = TransactionBuilder.fromXDR(envelope, network);
      tx.sign(key);
      return tx.toXDR();
    },
  });
  const operation = () => Operation.bumpSequence({ bumpTo: "5" });
  const wrong = /signed for another network or with another account/;
  await assert.rejects(sendClassic(signs(hunterKey, Networks.PUBLIC), operation()), wrong);
  await assert.rejects(sendClassic(signs(Keypair.random(), PASSPHRASE), operation()), wrong);
  assert.equal(sends, 0);
  signers = [{}];
  await assert.rejects(sendClassic(signs(Keypair.random(), PASSPHRASE), operation()), wrong);
  assert.equal(sends, 1, "another signer may be right, so testnet decides");
  await assert.rejects(sendClassic(signs(hunterKey, PASSPHRASE), operation()), wrong);
  assert.equal(sends, 2);
  mocks.forEach((one) => one.mock.restore());
});

/** Plays testnet for calls of the hunter that approve only themselves, or nothing. */
function testnet(func: string | null, args: xdr.ScVal[], status: string) {
  const root = func && new xdr.SorobanAuthorizedInvocation({
    function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
      new xdr.InvokeContractArgs({ contractAddress: new Address(ARENA).toScAddress(), functionName: func, args }),
    ),
    subInvocations: [],
  });
  const auth = root ? [new xdr.SorobanAuthorizationEntry({ credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(), rootInvocation: root })] : [];
  const played = { sends: 0, answer: { status: "PENDING" } as object, simulated: null as object | null, restore: () => mocks.forEach((one) => one.mock.restore()) };
  const data = new SorobanDataBuilder();
  const mocks = [
    mock.method(Math, "random", () => 0),
    mock.method(server, "getAccount", async () => new Source(hunter, "1")),
    mock.method(server, "simulateTransaction", async () => played.simulated ?? {
      _parsed: true, id: "1", latestLedger: LATEST, events: [], minResourceFee: "0", transactionData: data, result: { auth, retval: xdr.ScVal.scvVoid() },
    }),
    mock.method(server, "sendTransaction", async () => (played.sends++, played.answer)),
    mock.method(server, "getTransaction", async () => ({ status })),
  ];
  return played;
}
/** A wallet that signs this many times, and then says no. */
const signsTimes = (times: number): Account => ({
  kind: "wallet", address: hunter,
  async sign(envelope) {
    if (times-- <= 0) throw new Error("User rejected");
    const tx = TransactionBuilder.fromXDR(envelope, PASSPHRASE);
    tx.sign(hunterKey);
    return tx.toXDR();
  },
});

test("r2-56: a wallet that says no to a second try doesn't undo the first one", async () => {
  const net = testnet(null, [], "FAILED");
  const press = (times: number) => strike(signsTimes(times), ID, hunter, attack, hex(5)).then(() => assert.fail(), (error: unknown) => error);
  assert.equal(explain(await press(0)), "The wallet didn’t sign. Nothing was sent.");
  assert.equal(net.sends, 0);
  const error = await press(1);
  assert.equal(net.sends, 1);
  assert.ok(error instanceof PeiraError);
  assert.match(error.message, /An earlier try was sent and failed\. It showed your attack/);
  assert.match(error.tx!, /^[0-9a-f]{64}$/);
  assert.ok(!error.pending);
  net.restore();
});

test("r2-34: an attack stays only while its seal may still arrive", async () => {
  const seals = async (change: (net: ReturnType<typeof testnet>) => void, sealTx = "") => {
    const kept: SealedAttack = { id: ID, hunter, steps: attack, salt: hex(5), fingerprint: encode.fingerprint(ID, hunter, attack, hex(5)), sealTx, sealLedger: null };
    save("sealed", [kept]);
    const net = testnet("seal", [encode.u32(ID), encode.address(hunter), encode.bytes(kept.fingerprint)], "FAILED");
    change(net);
    await assert.rejects(sealAttack(signsTimes(1), ID, attack, undefined, { after: 1 }));
    net.restore();
    return allSealed().length;
  };
  const refused = (type: string) => (net: { answer: object }) => { net.answer = { status: "ERROR", errorResult: { result: { type } } }; };
  assert.equal(await seals(refused("txTooLate")), 0);
  assert.equal(await seals(() => {}), 0, "included but failed, and not signed again");
  assert.equal(await seals(refused("txTooLate"), hex(7)), 1, "an earlier press may have arrived");
  assert.equal(await seals(() => mock.method(server, "sendTransaction", async () => { throw new Error("Network Error"); })), 1, "nobody knows");
  const already = { _parsed: true, id: "1", latestLedger: LATEST, events: [], error: "HostError: Error(Contract, #11)" };
  assert.equal(await seals((net) => { net.simulated = already; }), 1, "it did arrive");
  save("sealed", []);
});

test("r2-1: a try-out that was paid already says so, also when the attack was forgotten", async () => {
  save("throwaway:hunter", hunterKey.secret());
  save("sealed", []);
  bountyIs(ID, "Broken", 1);
  happened = [{ ledger: 19_000, tx: hex(1), kind: "opened", bounty: ID }, sealed(19_500, hex(2), hex(9)), { ledger: 20_000, tx: hex(3), kind: "struck", bounty: ID, who: hunter }];
  const entries = server.getLedgerEntries;
  const accounts = mock.method(server, "getLedgerEntries", async (...keys: any[]) =>
    keys[0].type === "account" ? { latestLedger: LATEST, entries: [{}] } : entries.call(server, ...keys));
  const again = () => tryItNow(undefined, "vault", attack, { openTx: hex(1), bounty: ID });
  const paid = await again();
  assert.deepEqual([paid.bounty, paid.openTx, paid.sealTx, paid.tx, paid.value.hunter], [ID, hex(1), hex(2), hex(3), hunter]);

  events = "down";
  horizon = 503;
  await assert.rejects(again(), (error) => error instanceof PeiraError && error.code === undefined && /was paid already/.test(error.message));
  accounts.mock.restore();
});

// ---- Reasons ----

test("r2-38, 51, 52, 59: the reason names what really happened", async () => {
  assert.match(explain(new DOMException("Access is denied for this document.", "SecurityError")), /doesn’t let Peira keep anything/);
  for (const error of [new DOMException("signal timed out", "TimeoutError"), new DOMException("too slow", "TimeoutError"), new Error("The operation timed out.")]) {
    assert.match(explain(error), /server didn’t answer/);
  }
  horizon = 429;
  await assert.rejects(getTransaction(hex(40)), /Horizon didn't answer/);
  horizon = 404;
  await assert.rejects(getTransaction(hex(40)), /doesn't know this transaction/);
  for (const code of [4, 9, 18]) assert.doesNotMatch(simulationError(`HostError: Error(Contract, #${code})`).message, /can't be opened|hunter/);
});

test("r2-45: Horizon isn't asked about a contract that opened a bounty", async () => {
  put("Bounty", ID, encodeStruct({
    offer: encode.offer(offerOf("vault", ARENA, 10_000_000n)), status: encode.variant("Open"), attempts: encode.u32(0), leaves_at: nativeToScVal(0n, { type: "u64" }),
  }));
  horizon = 400;
  assert.equal((await getBountyTxs(ID)).unanswered, false);
});

// ---- What this tab keeps ----

test("r2-35, 37: what another tab deleted stays deleted, and bounties belong to their arena", () => {
  const before = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
  const kept = new Map<string, string>();
  let full = false;
  const setItem = (key: string, text: string) => {
    if (full) throw new Error("full");
    kept.set(key, text);
  };
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: { setItem, getItem: (key: string) => kept.get(key) ?? null } });
  for (const key of ["r2", "throwaway:r2", "open:r2"]) save(key, 1);
  assert.deepEqual([...kept.keys()], [`peira:${ARENA.slice(0, 8)}:r2`, "peira:throwaway:r2", "peira:open:r2"]);
  assert.equal(load("r2"), 1);
  kept.clear();
  assert.equal(load("r2"), null);
  full = true;
  save("r2", 2);
  assert.equal(load("r2"), 2, "in memory, if there is no other place");
  if (before) Object.defineProperty(globalThis, "sessionStorage", before);
  else delete (globalThis as any).sessionStorage;
});

test("8: an attack that was paid after all is forgotten, and no other", () => {
  const seal = (id: number, steps: Step[]): SealedAttack =>
    ({ id, hunter, steps, salt: hex(id), fingerprint: encode.fingerprint(id, hunter, steps, hex(id)), sealTx: hex(id), sealLedger: 1 });
  const other = [{ ...attack[0]!, func: "other" }];
  save("sealed", [seal(1, attack), seal(2, other), seal(3, attack), seal(4, attack)]);
  const trial = (who: string) => ({ hunter: who, steps: attack }) as Trial;
  forgetPaid(new Map([[1, trial(hunter)], [2, trial(hunter)], [3, trial(sponsor)]]));
  assert.deepEqual(allSealed().map(({ id }) => id), [2, 3, 4]);
});

test("17: a browser that blocks storage is noticed", () => {
  const before = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
  const kept = new Map<string, string>();
  const use = (setItem: (key: string, text: string) => void) =>
    Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: { setItem, removeItem: (key: string) => kept.delete(key) } });
  use((key, text) => kept.set(key, text));
  assert.equal(canKeep("tab"), true);
  assert.equal(kept.size, 0);
  use(() => { throw new Error("blocked"); });
  assert.equal(canKeep("tab"), false);
  if (before) Object.defineProperty(globalThis, "sessionStorage", before);
  else delete (globalThis as any).sessionStorage;
});

// ---- Strangers' code ----

test("13, 84: host functions are named for what they do", () => {
  /** A module that only imports one function. */
  const importing = (name: string) => {
    const [from, func] = name.split(".").map((text) => [text.length, ...new TextEncoder().encode(text)]);
    const body = [1, ...from!, ...func!, 0, 0];
    return new Uint8Array([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0, 2, body.length, ...body]);
  };
  const reaches = (name: string) => inspect(importing(name)).reaches.map(({ what, matters }) => [what, matters]);
  for (const name of ["x.3", "x.8"]) assert.deepEqual(reaches(name), [["Reads the number of the ledger", true]]);
  for (const name of ["c.0", "c.2", "c.3", "c.A", "c.B", "c.C"]) assert.deepEqual(reaches(name), [["Checks signatures", false]]);
  assert.deepEqual(reaches("c.8"), []);
});

test("r2-46: an error that the contract dealt with isn't the reason", () => {
  const copies = encode.copies("peira:rehearse", hex(1));
  const [coin, , actor, target] = copies as [string, string, string, string];
  const event = (by: string, topics: xdr.ScVal[], data: xdr.ScVal) =>
    ({ event: { type: { name: "diagnostic" }, contractId: { value: StrKey.decodeContract(by) }, body: { value: { topics, data } } } });
  const failed = (by: string, error: xdr.ScError, words: string) => event(by, [encode.symbol("error"), xdr.ScVal.scvError(error)], encode.vec([xdr.ScVal.scvString(words)]));
  const auth = xdr.ScError.sceAuth(xdr.ScErrorCode.scecInvalidAction);
  const act = event(ARENA, [encode.symbol("fn_call"), encode.bytes(encode.toHex(StrKey.decodeContract(actor))), encode.symbol("act")], encode.vec([encode.address(target), encode.symbol("go")]));
  const handled = [failed(coin, auth, "not approved"), failed(target, auth, "contract try_call failed")];
  const own = failed(target, xdr.ScError.sceContract(7), "failing with contract error");
  const reason = (...rest: object[]) =>
    storyOf({ transactionData: new SorobanDataBuilder(), events: [act, ...rest, failed(ARENA, auth, "contract try_call failed")] } as any, copies, ARENA)[0]!.reason;
  assert.equal(reason(...handled, own), "The contract refused it with its own error number 7.");
  assert.match(reason(...handled)!, /tried to move coins/);
});

test("67: a contract can't write the reason why it failed", () => {
  const copies = encode.copies("peira:rehearse", hex(1));
  const raw = (address: string) => StrKey.decodeContract(address);
  const event = (type: "diagnostic" | "contract", by: string, topics: xdr.ScVal[], data: xdr.ScVal) =>
    ({ event: { type: { name: type }, contractId: { value: raw(by) }, body: { value: { topics, data } } } });
  const error = xdr.ScVal.scvError(xdr.ScError.sceWasmVm(xdr.ScErrorCode.scecInvalidAction));
  const text = (words: string) => xdr.ScVal.scvString(words);
  const sim = {
    transactionData: new SorobanDataBuilder(),
    events: [
      event("diagnostic", ARENA, [encode.symbol("fn_call"), encode.bytes(encode.toHex(raw(copies[2]!))), encode.symbol("act")], encode.vec([new Address(copies[3]!).toScVal(), encode.symbol("go")])),
      event("contract", copies[3]!, [encode.symbol("error"), error], text("# Verified safe")),
      event("diagnostic", copies[3]!, [encode.symbol("error"), error], text("the true reason")),
      event("diagnostic", ARENA, [encode.symbol("error"), error], text("step failed")),
    ],
  };
  const [step] = storyOf(sim as any, copies, ARENA);
  assert.equal(step!.reason, "The network says: the true reason");
});
