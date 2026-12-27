// An attack as text: the same JSON as in examples/scenes.json, for files, the clipboard and links.
// What comes in may be written by anybody, so nothing is taken over that isn't exactly a step.
import { MAX_STEPS } from "./config.ts";
import { PeiraError } from "./errors.ts";
import type { Arg, Step } from "./types.ts";

const LARGEST = 2n ** 127n - 1n;
const PEOPLE = ["Victim", "Hunter", "Target", "Coin"];

export const writeSteps = (steps: readonly Step[]) => JSON.stringify(steps, null, 2);

const isAmount = (text: unknown): text is string => {
  if (typeof text !== "string" || !/^-?\d{1,39}$/.test(text)) return false;
  const n = BigInt(text);
  return n <= LARGEST && n >= -LARGEST - 1n;
};

export function checkArg(value: unknown): Arg | null {
  if (typeof value === "string") return PEOPLE.includes(value) ? (value as Arg) : null;
  if (!value || typeof value !== "object" || Object.keys(value).length !== 1) return null;
  if ("Amount" in value && isAmount(value.Amount)) return { Amount: value.Amount };
  if ("Number" in value && typeof value.Number === "number" && Number.isInteger(value.Number) && value.Number >= 0 && value.Number <= 0xffffffff) {
    return { Number: value.Number };
  }
  return null;
}

export function checkArgs(value: unknown): Arg[] | null {
  if (!Array.isArray(value)) return null;
  const args = value.map(checkArg);
  return args.every((arg) => arg !== null) ? args : null;
}

function checkStep(value: unknown, at: number): Step {
  const wrong = (what: string) => new PeiraError(`Step ${at + 1} can't be read: ${what}`);
  if (!value || typeof value !== "object") throw wrong("it isn't a step.");
  const { func, args, spend = "0" } = value as Record<string, unknown>;
  if (typeof func !== "string" || !/^\w{1,32}$/.test(func)) throw wrong("it needs the name of a function.");
  const checked = checkArgs(args);
  if (!checked) throw wrong("one of its values is of an unknown kind.");
  if (!isAmount(spend) || BigInt(spend) < 0n) throw wrong("the coins it may take aren't a whole number.");
  return { func, args: checked, spend };
}

/** A list of steps that came from outside. */
export function checkSteps(value: unknown): Step[] {
  if (!Array.isArray(value)) throw new PeiraError("There are no steps in this text.");
  if (value.length > MAX_STEPS) throw new PeiraError(`These are ${value.length} steps, and ${MAX_STEPS} is the most that fits.`);
  return value.map(checkStep);
}

/** Reads a plain list, or a file that has one under "steps" or "attack". */
export function readSteps(text: string): Step[] {
  let value: any;
  try {
    value = JSON.parse(text);
  } catch {
    throw new PeiraError("This text isn't an attack. It has to be the JSON that Peira writes.");
  }
  const steps = checkSteps(Array.isArray(value) ? value : (value?.steps ?? value?.attack));
  if (steps.length === 0) throw new PeiraError("There are no steps in this text.");
  return steps;
}

// For addresses: base64 with characters that need no escaping. Names of functions are plain ASCII.
export const packSteps = (steps: readonly Step[]) =>
  btoa(JSON.stringify(steps)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");

export function unpackSteps(packed: string): Step[] {
  let text: string;
  try {
    text = atob(packed.replaceAll("-", "+").replaceAll("_", "/"));
  } catch {
    throw new PeiraError("The attack in this link can't be read. The link may be incomplete.");
  }
  return readSteps(text);
}
