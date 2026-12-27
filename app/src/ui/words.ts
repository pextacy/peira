// Steps and rules in plain words. No React here, so that files and tests can use them too.
import type { Arg, Moment, Offer, Rule, Step } from '../chain/types.ts'
import { coinCount, coins } from './format.ts'

const names = { Victim: 'victim', Hunter: 'hunter', Target: 'contract', Coin: 'coin' }

/** "hunter", "1,000" */
export function argText(arg: Arg): string {
  if (typeof arg === 'string') return names[arg]
  return 'Amount' in arg ? coins(arg.Amount) : String(arg.Number)
}

/** "give(hunter, hunter, 1,000)" */
export const callText = ({ func, args }: Step) => `${func}(${args.map(argText).join(', ')})`

/** The rule in two words, for tables. */
export const ruleName = (rule: Rule) => (rule === 'NoProfit' ? 'No profit' : 'Solvent' in rule ? 'Solvent' : 'Own check')

/** What must never break, in one plain sentence. */
export function ruleText(rule: Rule): string {
  if (rule === 'NoProfit') return 'The attacker must not end up with more coins than they came with.'
  if ('Check' in rule) return 'The sponsor’s own check, a small contract, must not answer “broken”.'
  const [func, args] = rule.Solvent
  return `The contract must hold at least as many coins as ${func}(${args.map(argText).join(', ')}) says it owes.`
}

/** A numbered list to read or to post: "1. The hunter calls deposit(hunter, 1,000). The contract may take 1,000 coins." */
export const sentences = (steps: readonly Step[], who = 'hunter') =>
  steps
    .map((step, i) => `${i + 1}. The ${who} calls ${callText(step)}.${BigInt(step.spend) > 0n ? ` The contract may take ${coinCount(step.spend)}.` : ''}`)
    .join('\n')

/** The last line of a record whose attack stopped. `failed` is the step that failed, counted from 0. */
export function stoppedText(moments: readonly Moment[], failed: number, steps: number): string {
  const skipped = steps - failed - 1
  const end = moments.at(-1)?.broken
    ? `The rule was broken when step ${failed + 1} failed. An attack with a failed step doesn’t count, so try ending it after step ${failed}.`
    : moments.some(({ broken }) => broken)
      ? 'The rule held when the attack stopped.'
      : 'Nothing was broken.'
  return skipped > 0 ? `${skipped} later ${skipped === 1 ? 'step' : 'steps'} not run. ${end}` : end
}

/** What two offers don't have in common. The sponsor isn't part of the terms. */
export function differences(a: Offer, b: Offer, amount: (offer: Offer) => string): { what: string; a: string; b: string }[] {
  const scene = ({ setup }: Offer) => setup.map((step) => `${callText(step)}, may take ${coins(step.spend)}`).join('; ') || 'Nothing happens'
  const rows: [string, (offer: Offer) => string][] = [
    ['Reward', amount],
    ['Rule', ({ rule }) => (typeof rule === 'object' && 'Check' in rule ? `Own check ${rule.Check.slice(0, 8)}` : ruleText(rule))],
    ['Starting coins', ({ purse }) => coins(purse)],
    ['Constructor', ({ ctor }) => ctor.map(argText).join(', ') || 'No values'],
    ['Opening scene', scene],
    ['Contract code', ({ target }) => target.slice(0, 8)],
  ]
  return rows.map(([what, read]) => ({ what, a: read(a), b: read(b) })).filter((row) => row.a !== row.b)
}
