// The longer paths, with progress: an attack from seal to payout, and the one-press try-out.
import { fund, throwaway } from "./account.ts";
import { balanceOf, getBounty, getSeal, getTrial, open, openedBy, rehearse, seal, sleep, strike } from "./client.ts";
import { fingerprint, randomHex } from "./encode.ts";
import { ArenaError, OutsideError, PeiraError } from "./errors.ts";
import { type ExampleName, getExample, offerOf } from "./examples.ts";
import { load, save } from "./storage.ts";
import type { Account, OnProgress, SealedAttack, Step, Trial } from "./types.ts";

const quiet: OnProgress = () => {};
const stored = () => load<SealedAttack[]>("sealed") ?? [];
const without = ({ fingerprint }: SealedAttack) => stored().filter((a) => a.fingerprint !== fingerprint);
const keep = (attack: SealedAttack) => save("sealed", [...without(attack), attack]);
const forget = (attack: SealedAttack) => save("sealed", without(attack));
const refusedWith = (error: unknown, code: number) => error instanceof PeiraError && error.code === code;

/** Attacks that this tab sealed for a bounty but didn't strike with yet, for example after a reload. */
export async function sealedAttacks(id: number, hunters: string[]): Promise<SealedAttack[]> {
  const mine = stored().filter((a) => a.id === id && hunters.includes(a.hunter));
  return (await Promise.all(mine.map((a) => confirm(a).catch(() => null)))).filter((a) => a !== null);
}

/** Every attack that this tab sealed and wasn't paid for yet. */
export const allSealed = (): SealedAttack[] => stored();

/** Drops a sealed attack from this tab. Its seal stays on chain, but without the steps and the salt it is of no use. */
export const forgetSealed = (attack: SealedAttack): void => forget(attack);

/** Looks whether the seal arrived. Its confirmation may have been lost. */
async function confirm(attack: SealedAttack): Promise<SealedAttack | null> {
  if (attack.sealLedger !== null) return attack;
  const sealLedger = await getSeal(attack.id, attack.hunter, attack.fingerprint);
  if (sealLedger === null) return null;
  const confirmed = { ...attack, sealLedger };
  keep(confirmed);
  return confirmed;
}

/**
 * Seals an attack: puts only its fingerprint on chain. The steps and the salt stay in this tab
 * until the strike. Refuses first if the hunter couldn't be paid or the attack doesn't work.
 * Asked again for the same attack, it goes on with the first seal instead of making a second one.
 * `after` is the ledger in which the bounty was opened, if that was just now. `accepted` is what
 * the hunter was warned about after the rehearsal (Rehearsal.outside).
 */
export async function sealAttack(
  hunter: Account, id: number, steps: Step[], onProgress = quiet,
  { after, accepted }: { after?: number; accepted?: string[] } = {},
): Promise<SealedAttack> {
  onProgress({ phase: "seal", bounty: id });
  const wanted = JSON.stringify(steps);
  const earlier = stored().find((a) => a.id === id && a.hunter === hunter.address && JSON.stringify(a.steps) === wanted);
  const attack = (earlier && (await confirm(earlier))) ?? (await sendSeal(hunter, { ...(earlier ?? draft(hunter.address, id, steps)), accepted }, after));
  onProgress({ phase: "seal", tx: attack.sealTx, bounty: id });
  return attack;
}

function draft(hunter: string, id: number, steps: Step[]): SealedAttack {
  const salt = randomHex();
  return { id, hunter, steps, salt, fingerprint: fingerprint(id, hunter, steps, salt), sealTx: "", sealLedger: null };
}

async function sendSeal(hunter: Account, attack: SealedAttack, after?: number): Promise<SealedAttack> {
  if (after === undefined) await expectToWork(attack);
  try {
    const { tx, ledger } = await seal(hunter, attack.id, attack.fingerprint, { after, onSend: (sealTx) => keep({ ...attack, sealTx }) });
    const sealed = { ...attack, sealTx: tx, sealLedger: ledger };
    keep(sealed);
    return sealed;
  } catch (error) {
    // An earlier try arrived after all.
    const sealed = refusedWith(error, ArenaError.AlreadySealed) && (await confirm(attack));
    if (sealed) return sealed;
    throw error;
  }
}

async function expectToWork({ id, hunter, steps }: SealedAttack) {
  const { offer } = await getBounty(id);
  const [balance, rehearsal] = await Promise.all([balanceOf(hunter, offer.token), rehearse(id, steps)]);
  if (balance === null) {
    throw new PeiraError("Not sealed: this account can't receive the reward yet. It needs test XLM, and for USDC a trustline.", { code: ArenaError.CannotPay });
  }
  if (rehearsal.failedStep !== null) {
    throw new PeiraError(`Not sealed: step ${rehearsal.failedStep + 1} fails.`, { code: ArenaError.StepFailed });
  }
  if (!rehearsal.broken) throw new PeiraError("Not sealed: the rule still holds after this attack.", { code: ArenaError.RuleHolds });
}

export interface Struck {
  tx: string;
  value: Trial;
}

/** Reveals a sealed attack. If it breaks the rule, the hunter is paid in this same transaction. */
export async function strikeSealed(account: Account, attack: SealedAttack, onProgress = quiet): Promise<Struck> {
  const { id } = attack;
  onProgress({ phase: "strike", bounty: id });
  const struck = await sendStrike(account, attack, () => onProgress({ phase: "wait", bounty: id }));
  forget(attack);
  onProgress({ phase: "strike", tx: struck.tx, bounty: id });
  return struck;
}

async function sendStrike(account: Account, attack: SealedAttack, onWait: () => void): Promise<Struck> {
  const { id, hunter, steps, salt, sealLedger, strikeTx, accepted = [] } = attack;
  let latest = attack;
  const update = (change: Partial<SealedAttack>) => keep((latest = { ...latest, ...change }));
  const follow = { after: sealLedger ?? undefined, accepted, shown: Boolean(strikeTx), onSend: (tx: string) => update({ strikeTx: tx }) };
  for (let i = 0; ; i++) {
    try {
      return await strike(account, id, hunter, steps, salt, follow);
    } catch (error) {
      // The hunter reads the warning now, so the next press counts as a yes.
      if (error instanceof OutsideError) update({ accepted: [...accepted, ...error.outside] });
      // Closed, perhaps by our own earlier strike, whose confirmation was lost.
      if (strikeTx && refusedWith(error, ArenaError.Closed)) {
        const trial = await getTrial(id);
        if (trial?.hunter === hunter) return { tx: strikeTx, value: trial };
      }
      // A seal counts from the next ledger on. That is at most a few seconds away.
      if (!refusedWith(error, ArenaError.SealTooFresh) || i >= 30) throw error;
      if (i === 0) onWait();
      await sleep(700);
    }
  }
}

/** The opening of an earlier try. Without `bounty` it was sent, but not confirmed. */
export interface Resume {
  openTx: string;
  bounty?: number;
}

export interface TryOut extends Struck {
  bounty: number;
  openTx: string;
  sealTx: string;
  reward: bigint;
}

/** Call this when the page loads, so that the press itself is faster. */
export async function prepareTryOut(): Promise<{ sponsor: Account; hunter: Account }> {
  const accounts = { sponsor: throwaway("sponsor"), hunter: throwaway("hunter") };
  await Promise.all([fund(accounts.sponsor.address), fund(accounts.hunter.address)]);
  return accounts;
}

/** 50 test XLM, in stroops. */
export const TRY_REWARD = 500_000_000n;

/**
 * The whole story with real testnet transactions. The visitor plays both sides: their own sponsor
 * opens a new bounty for an example, and their own hunter breaks it with `steps`.
 */
export async function tryItNow(
  onProgress = quiet,
  name: Exclude<ExampleName, "fixed"> = "vault",
  steps: Step[] = getExample(name).attack,
  resume?: Resume,
): Promise<TryOut> {
  onProgress({ phase: "funding" });
  const { sponsor, hunter } = await prepareTryOut();

  onProgress({ phase: "open", bounty: resume?.bounty });
  const earlier = resume && (resume.bounty ?? (await openedBy(resume.openTx)));
  const opened = earlier
    ? { value: earlier, tx: resume.openTx, ledger: undefined }
    : await open(sponsor, offerOf(name, sponsor.address, TRY_REWARD));
  const { value: bounty, tx: openTx } = opened;
  onProgress({ phase: "open", tx: openTx, bounty });

  const attack = await sealAttack(hunter, bounty, steps, onProgress, { after: opened.ledger });
  const struck = await strikeSealed(hunter, attack, onProgress);
  onProgress({ phase: "done", tx: struck.tx, bounty });
  return { ...struck, bounty, openTx, sealTx: attack.sealTx, reward: TRY_REWARD };
}
