// Plain-English reasons for everything that can go wrong.

/** The arena's error numbers (contracts/arena/src/errors.rs). */
export const ArenaError = {
  NotFound: 1, Closed: 2, RuleHolds: 3, BrokenAlready: 4, BadReward: 5, BadPurse: 6, TokenNotAllowed: 7,
  TooManySteps: 8, SceneFailed: 9, RuleUnanswered: 10, AlreadySealed: 11, NotSealed: 12, SealTooFresh: 13,
  StepFailed: 14, NotAnnounced: 15, TooEarly: 16, CannotLock: 17, CannotPay: 18,
} as const;

const REASONS: Record<number, string> = {
  1: "There is no bounty with this number.",
  2: "This bounty is closed. The reward has been paid out or taken back.",
  3: "The attack ran, but the rule still holds. Nothing was paid.",
  4: "The rule is already broken before any attack.",
  5: "The reward must be more than zero.",
  6: "The starting coins must be more than zero.",
  7: "This arena doesn't take rewards in this token.",
  8: "An attack and an opening scene can have at most 12 steps each.",
  9: "A step of the opening scene failed.",
  10: "The rule gave no answer. Its function or checker failed, or returned the wrong type.",
  11: "You have already sealed exactly this attack.",
  12: "This attack wasn't sealed by this account.",
  13: "The seal is too new. It counts a few seconds later.",
  14: "A step of the attack failed. Rehearse it to see which one.",
  15: "Announce the withdrawal first, one day ahead.",
  16: "The day of notice isn't over yet.",
  17: "The reward couldn't be locked. Check that the account holds enough of the token.",
  18: "The reward couldn't be sent. The account that should get it can't receive this token yet.",
};

export class PeiraError extends Error {
  /** The arena's error number, if the arena refused. */
  readonly code?: number;
  /** The transaction, if one was sent. */
  readonly tx?: string;
  /** That transaction may still arrive. Without this, it is certain that it changed nothing. */
  readonly pending?: boolean;
  /** What the server or wallet said, for people who want to look closer. */
  readonly detail?: string;

  constructor(message: string, more: { code?: number; tx?: string; pending?: boolean; detail?: string } = {}) {
    super(message);
    this.name = "PeiraError";
    Object.assign(this, more);
  }
}

/** A strike that wasn't sent, because the contract under attack looks at something outside the trial. */
export class OutsideError extends PeiraError {
  readonly outside: string[];

  /** `shown`: an earlier strike was sent, so the attack may be public already. */
  constructor(outside: string[], shown = false) {
    const start = shown
      ? "Not sent again. An earlier strike may already have shown your attack, so others can copy it."
      : "Not sent, so your attack is still secret.";
    super(
      `${start} The contract looks at data outside the trial (${outside.join(", ")}). Whoever controls that data could make your strike fail, and then copy the attack. If you have read the code and accept this, strike again.`,
    );
    this.outside = outside;
  }
}

/** Turns the error text of a simulated arena call into something readable. */
export function simulationError(detail: string): PeiraError {
  // Only the first line is the arena's own answer. Below it is the log, which strangers' code can write to.
  const first = detail.split("\n", 1)[0]!;
  const code = Number(/Error\(Contract, #(\d+)\)/.exec(first)?.[1]) || undefined;
  if (code) return new PeiraError(REASONS[code] ?? `The arena refused with error ${code}.`, { code, detail });
  if (/ExceededLimit/.test(first)) return new PeiraError("This is too much work for one transaction.", { detail });
  if (/Error\(Auth/.test(first)) return new PeiraError("The call needs an approval that this account can't give.", { detail });
  if (/Error\((Context|WasmVm|Storage)/.test(first)) {
    return new PeiraError(
      "The network stopped the call. Usually the contract code isn't on testnet, or creating a copy of it failed.",
      { detail },
    );
  }
  return new PeiraError("The network refused the call.", { detail });
}

/** The sentence to show for any error thrown by this folder, a wallet or the network. */
export const explain = (error: unknown): string => reason(error).replaceAll("'", "’"); // as in the rest of the app

function reason(error: unknown): string {
  if (error instanceof PeiraError) return error.message;
  const message = error && typeof error === "object" && "message" in error ? String(error.message) : String(error);
  const name = error && typeof error === "object" && "name" in error ? error.name : "";
  if (name === "SecurityError") {
    return "This browser doesn't let Peira keep anything, so wallets can't be used here. Allow site data for this page, then reload it.";
  }
  if (/reject|denied|declined|closed the modal|cancel/i.test(message)) return "The wallet didn't sign. Nothing was sent.";
  if (name === "TimeoutError" || /fetch|network ?error|load failed|timed? ?out|429|50\d/i.test(message)) {
    return "The testnet server didn't answer. Check your connection and try again.";
  }
  return message;
}
