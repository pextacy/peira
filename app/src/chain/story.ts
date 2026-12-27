// What happened inside a rehearsal: who moved which coins, and why a step failed. The RPC server
// reports every call inside a simulation. The names of functions in it come from strangers' code.
import { type rpc, scValToNative, StrKey, xdr } from "@stellar/stellar-sdk";

export type Who = "hunter" | "victim" | "contract" | "coin" | "check" | "arena" | "somebody else";

export interface Move {
  from: Who;
  to: Who;
  amount: bigint;
}

/** One step of the attack, seen from inside. */
export interface Inside {
  func: string;
  /** Coins that changed hands. What a failed step moved is undone, so it isn't here. */
  moves: Move[];
  /** Calls that the contract under attack made to others. */
  calls: { to: Who; func: string }[];
  /** Why the step failed, in a sentence. */
  reason?: string;
}

interface Event {
  by: string | null;
  topics: any[];
  data: any;
}

function read({ event }: xdr.DiagnosticEvent): Event {
  const { topics, data } = event.body.value;
  const by = event.contractId;
  return { by: by ? StrKey.encodeContract((by as any).value ?? by) : null, topics: topics.map((topic) => scValToNative(topic)), data: scValToNative(data) };
}

/** `copies` are the contracts of this trial, in the order of encode.copies(). */
export function storyOf(sim: rpc.Api.SimulateTransactionSuccessResponse, copies: string[], arena: string): Inside[] {
  try {
    // Contracts can publish events that look like the network's own reports, but not of its type.
    const reports = (sim.events ?? []).filter(({ event }) => event.type.name === "diagnostic");
    return tell(reports.map(read), copies, arena);
  } catch {
    return []; // Only an addition: the result of the rehearsal doesn’t depend on it.
  }
}

function tell(events: Event[], copies: string[], arena: string): Inside[] {
  const [coin, , hunter, target] = copies;
  const names: Who[] = ["coin", "victim", "hunter", "contract", "check"];
  const who = (address: unknown): Who => {
    const at = copies.indexOf(String(address));
    return at >= 0 ? names[at]! : address === arena ? "arena" : "somebody else";
  };
  const steps: Inside[] = [];
  let now: Inside | null = null;
  let open: Move[] = []; // transfers that haven’t returned yet
  let errors: Event[] = [];
  let caught: Event[] = []; // errors that a contract was handed back, and could deal with

  for (const event of events) {
    const [kind, callee, func] = event.topics;
    if (kind === "fn_call" && event.by === arena) {
      const to = StrKey.encodeContract(callee);
      // The arena lets the hunter act once for each step.
      if (to === hunter && func === "act") {
        now = { func: String(event.data[1]), moves: [], calls: [] };
        steps.push(now);
        open = [];
        errors = [];
        caught = [];
        continue;
      }
    }
    if (!now) continue;
    if (kind === "fn_call") {
      const to = StrKey.encodeContract(callee);
      if (event.by === target) now.calls.push({ to: who(to), func: String(func) });
      if (to === coin && func === "transfer") open.push({ from: who(event.data[0]), to: who(event.data[1]), amount: event.data[2] });
    } else if (kind === "fn_return" && event.by === coin && callee === "transfer") {
      const done = open.pop();
      if (done) now.moves.push(done);
    } else if (kind === "fn_return" && event.by === hunter && callee === "act") {
      now = null; // the arena goes on with the balances and the rule
    } else if (kind === "error") {
      if (event.by === arena) {
        now.moves = [];
        now.reason = whyFailed(now.func, errors.length ? errors : caught, coin!, target!, who);
        now = null;
      } else {
        errors.push(event);
        if (Array.isArray(event.data) && event.data[0] === "contract try_call failed") {
          caught = errors;
          errors = [];
        }
      }
    }
  }
  return steps;
}

/** The first error is the innermost one, so it is the cause. */
function whyFailed(func: string, errors: Event[], coin: string, target: string, who: (address: unknown) => Who): string {
  const first = errors[0];
  if (!first) return "The network stopped it, without a reason.";
  const { type, errorType, code } = first.topics[1] ?? {};
  const text = String(Array.isArray(first.data) ? first.data[0] : first.data);
  // The call that failed, as the one who made it reports it.
  const transfer = errors.map(({ data }) => data).find((data) => Array.isArray(data) && data[0] === "contract call failed" && data[1] === "transfer")?.[2];
  const amount = transfer && BigInt(transfer[2]).toLocaleString("en-US");

  if (type === "contract") return `The contract refused it with its own error number ${code}.`;
  if (first.by === coin && errorType === "sceAuth") {
    return transfer
      ? `The contract tried to move ${amount} coins from the ${who(transfer[0])} to the ${who(transfer[1])}, but this step doesn’t allow exactly that. Check how many coins it may take.`
      : "The contract tried to move coins that this step doesn’t allow it to take.";
  }
  if (first.by === coin && transfer) return `The ${who(transfer[0])} was to pay ${amount} coins, but doesn’t hold that many, or the amount is below 0.`;
  if (errorType === "sceAuth") {
    const wanted = Array.isArray(first.data) ? who(first.data[1]) : "somebody else";
    return `${func} needs the approval of the ${wanted}. The hunter can only approve what they do themselves.`;
  }
  if (/non-existent contract function/.test(text)) return first.by === target ? `The contract has no function called ${func}.` : "The contract called a function that doesn’t exist.";
  if (/MismatchingParameterLen/.test(text)) return `${func} takes a different number of values.`;
  if (errorType === "sceBudget") return "It was too much work for one transaction.";
  if (/UnreachableCodeReached/.test(text) && first.by === target) {
    return `The contract stopped itself in ${String(first.data[1])}. One of its own conditions didn’t hold, a number became too large or too small, or something it looked for wasn’t there.`;
  }
  return `The network says: ${text.slice(0, 200)}`;
}

/** What a rehearsal used, beside the limits that the network sets. */
export interface Work {
  instructions: number;
  /** Records it looked at, and records it changed or made. */
  reads: number;
  writes: number;
  writeBytes: number;
}

export function workOf(sim: rpc.Api.SimulateTransactionSuccessResponse): Work {
  const { instructions, writeBytes } = sim.transactionData.build().resources;
  const writes = sim.transactionData.getReadWrite().length;
  return { instructions, reads: sim.transactionData.getReadOnly().length + writes, writes, writeBytes };
}

