// Between the app's types and the values that contracts read and return.
import { Address, hash, nativeToScVal, scValToNative, StrKey, xdr } from "@stellar/stellar-sdk";
import { ARENA, PASSPHRASE } from "./config.ts";
import type { Arg, Bounty, Moment, Offer, Rehearsal, Rule, Status, Step, Trial } from "./types.ts";

type ScVal = xdr.ScVal;
const { ScVal } = xdr;

export const u32 = (n: number) => ScVal.scvU32(n);
export const symbol = (text: string) => ScVal.scvSymbol(text);
export const address = (text: string) => new Address(text).toScVal();
export const i128 = (n: bigint | string) => nativeToScVal(BigInt(n), { type: "i128" });
export const bytes = (hex: string) => ScVal.scvBytes(fromHex(hex));
export const vec = (items: ScVal[]) => ScVal.scvVec(items);
/** A Rust struct. The network wants its fields in alphabetical order. */
const struct = (fields: Record<string, ScVal>) =>
  ScVal.scvMap(Object.keys(fields).sort().map((key) => new xdr.ScMapEntry({ key: symbol(key), val: fields[key]! })));
/** One case of a Rust enum. */
export const variant = (name: string, ...values: ScVal[]) => vec([symbol(name), ...values]);

export function toHex(data: Uint8Array): string {
  return Array.from(data, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function fromHex(hex: string): Uint8Array {
  if (!/^([0-9a-f]{2})*$/i.test(hex)) throw new Error("This isn't a hexadecimal value.");
  return Uint8Array.from(hex.match(/../g) ?? [], (pair) => parseInt(pair, 16));
}

export const randomHex = () => toHex(crypto.getRandomValues(new Uint8Array(32)));

const arg = (a: Arg): ScVal => {
  if (typeof a === "string") return variant(a);
  return "Amount" in a ? variant("Amount", i128(a.Amount)) : variant("Number", u32(a.Number));
};
const args = (list: Arg[]) => vec(list.map(arg));

export const steps = (list: Step[]) =>
  vec(list.map((s) => struct({ func: symbol(s.func), args: args(s.args), spend: i128(s.spend) })));

const rule = (r: Rule): ScVal => {
  if (r === "NoProfit") return variant("NoProfit");
  return "Solvent" in r ? variant("Solvent", symbol(r.Solvent[0]), args(r.Solvent[1])) : variant("Check", bytes(r.Check));
};

export const offer = (o: Offer) =>
  struct({
    sponsor: address(o.sponsor),
    token: address(o.token),
    reward: i128(o.reward),
    target: bytes(o.target),
    ctor: args(o.ctor),
    setup: steps(o.setup),
    purse: i128(o.purse),
    rule: rule(o.rule),
  });

/** What the arena's `fingerprint` returns, computed here so that no server sees the attack. */
export function fingerprint(id: number, hunter: string, attack: Step[], salt: string): string {
  return toHex(hash(vec([u32(id), address(hunter), steps(attack), bytes(salt)]).toXdr()));
}

/** The five contracts that a trial can make (contracts/arena/src/trial.rs, Seed): coin, victim, hunter, target, checker. */
export function copies(tag: "peira:rehearse" | "peira:strike", seed: string): string[] {
  return [0, 1, 2, 3, 4].map((part) => {
    const salt = hash(Uint8Array.from([...new TextEncoder().encode(tag), ...fromHex(seed), part]));
    const from = new xdr.ContractIdPreimageFromAddress({ address: new Address(ARENA).toScAddress(), salt });
    const id = xdr.HashIdPreimage.envelopeTypeContractId(
      new xdr.HashIdPreimageContractId({
        networkId: new xdr.Hash(hash(new TextEncoder().encode(PASSPHRASE))),
        contractIdPreimage: xdr.ContractIdPreimage.contractIdPreimageFromAddress(from),
      }),
    );
    return StrKey.encodeContract(hash(id.toXdr()));
  });
}

/** The addresses in the key of a record, for example in ["Balance", holder] or ["Allowance", { from, spender }]. */
export function addressesIn(key: ScVal): Address[] {
  if (key.type === "scvAddress") return [Address.fromScVal(key)];
  if (key.type === "scvVec") return (key.value ?? []).flatMap(addressesIn);
  if (key.type === "scvMap") return (key.value ?? []).flatMap((entry) => [entry.key, entry.val].flatMap(addressesIn));
  return [];
}

// Reading. scValToNative turns an enum case into [name, ...values] and a struct into an object.
const readArg = ([name, value]: [string, any]): Arg => {
  if (name === "Amount") return { Amount: String(value) };
  return name === "Number" ? { Number: value } : (name as Arg);
};
const readStep = (s: any): Step => ({ func: s.func, args: s.args.map(readArg), spend: String(s.spend) });
const readRule = ([name, a, b]: [string, any, any]): Rule => {
  if (name === "Solvent") return { Solvent: [a, b.map(readArg)] };
  return name === "Check" ? { Check: toHex(a) } : "NoProfit";
};
const readMoment = ({ victim, hunter, target, broken }: any): Moment => ({ victim, hunter, target, broken });

export function readBounty(id: number, value: ScVal): Bounty {
  const { offer: o, status, attempts, leaves_at } = scValToNative(value);
  return {
    id,
    offer: {
      sponsor: o.sponsor,
      token: o.token,
      reward: o.reward,
      target: toHex(o.target),
      ctor: o.ctor.map(readArg),
      setup: o.setup.map(readStep),
      purse: o.purse,
      rule: readRule(o.rule),
    },
    status: status[0] as Status,
    attempts,
    leavesAt: Number(leaves_at),
  };
}

export function readTrial(value: ScVal): Trial {
  const { hunter, steps: list, scene, moments } = scValToNative(value);
  return { hunter, steps: list.map(readStep), scene, moments: moments.map(readMoment) };
}

export function readRehearsal(value: ScVal): Pick<Rehearsal, "moments" | "failedStep" | "broken"> {
  const { moments, failed_step, broken } = scValToNative(value);
  return { moments: moments.map(readMoment), failedStep: failed_step ?? null, broken };
}
