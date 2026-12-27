// The throwaway accounts and the sealed attacks of a tab, as a file. Without it, closing the tab loses both.
import { Keypair } from "@stellar/stellar-sdk";
import { type Role, throwaway } from "./account.ts";
import { ARENA } from "./config.ts";
import { fingerprint } from "./encode.ts";
import { PeiraError } from "./errors.ts";
import { checkSteps } from "./steps.ts";
import { load, save } from "./storage.ts";
import type { SealedAttack } from "./types.ts";

const ROLES: Role[] = ["sponsor", "hunter"];
const key = (role: Role) => `throwaway:${role}`;

export interface Backup {
  /** Secret keys. For test money only. */
  accounts: Record<Role, string>;
  sealed: SealedAttack[];
}

export function writeBackup(): string {
  ROLES.forEach(throwaway); // makes the ones that were never used
  const [sponsor, hunter] = ROLES.map((role) => load<string>(key(role)));
  return JSON.stringify({ peira: "backup", arena: ARENA, accounts: { sponsor, hunter }, sealed: load("sealed") ?? [] }, null, 2);
}

/** Checks a file completely before anything of it is used. */
export function readBackup(text: string): Backup {
  let value: any;
  try {
    value = JSON.parse(text);
  } catch {
    value = null;
  }
  if (value?.peira !== "backup") throw new PeiraError("This file isn't a backup made by Peira.");
  if (value.arena !== ARENA) throw new PeiraError("This backup belongs to another arena, so its bounties aren't here.");
  const { sponsor, hunter } = value.accounts ?? {};
  try {
    Keypair.fromSecret(sponsor);
    Keypair.fromSecret(hunter);
  } catch {
    throw new PeiraError("The accounts in this backup can't be read.");
  }
  if (!Array.isArray(value.sealed)) throw new PeiraError("The sealed attacks in this backup can't be read.");
  return { accounts: { sponsor, hunter }, sealed: value.sealed.map(checkSealed) };
}

function checkSealed(attack: any): SealedAttack {
  const steps = checkSteps(attack?.steps);
  const { id, hunter, salt, sealTx, sealLedger, strikeTx } = attack;
  const isHash = (text: unknown) => typeof text === "string" && /^[0-9a-f]{64}$/.test(text);
  let same = false;
  try {
    // The fingerprint covers everything that a strike needs.
    same = Number.isInteger(id) && isHash(salt) && fingerprint(id, hunter, steps, salt) === attack.fingerprint;
  } catch {
    // An address that isn't one.
  }
  if (!same) throw new PeiraError("A sealed attack in this backup is damaged.");
  return {
    id, hunter, steps, salt, fingerprint: attack.fingerprint,
    sealTx: isHash(sealTx) ? sealTx : "",
    sealLedger: Number.isInteger(sealLedger) ? sealLedger : null,
    // What was accepted once has to be read again.
    ...(isHash(strikeTx) && { strikeTx }),
  };
}

/** Replaces the accounts of this tab, and adds the sealed attacks. */
export function restore({ accounts, sealed }: Backup): void {
  for (const role of ROLES) save(key(role), accounts[role]);
  const now = load<SealedAttack[]>("sealed") ?? [];
  save("sealed", [...now, ...sealed.filter((attack) => !now.some((a) => a.fingerprint === attack.fingerprint))]);
}

/** Two unused accounts instead of the ones this tab has. */
export function newAccounts(): void {
  for (const role of ROLES) save(key(role), Keypair.random().secret());
}
