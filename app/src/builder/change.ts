// Changes to a whole list of steps. No React here.
import type { Arg, Step } from '../chain/types.ts'

/** What the victim did in the opening scene, done by the hunter. */
export const asHunter = (setup: readonly Step[]): Step[] =>
  setup.map((step) => ({ ...step, args: step.args.map((arg): Arg => (arg === 'Victim' ? 'Hunter' : arg)) }))

/** The amounts that these steps use, without zeros, each once. */
export function amountsIn(steps: readonly Step[]): string[] {
  const all = steps.flatMap(({ args, spend }) => [...args.flatMap((arg) => (typeof arg === 'object' && 'Amount' in arg ? [arg.Amount] : [])), spend])
  return [...new Set(all)].filter((amount) => amount !== '0').sort((a, b) => (BigInt(a) < BigInt(b) ? -1 : 1))
}

/** One amount instead of another, in the values and in what the contract may take. That can't be below 0. */
export const changeAmount = (steps: readonly Step[], from: string, to: string): Step[] =>
  steps.map((step) => ({
    ...step,
    args: step.args.map((arg) => (typeof arg === 'object' && 'Amount' in arg && arg.Amount === from ? { Amount: to } : arg)),
    spend: step.spend === from && !to.startsWith('-') ? to : step.spend,
  }))

/** The step at `at` moved to the place `to`. */
export function moveStep(steps: readonly Step[], at: number, to: number): Step[] {
  const step = steps[at]!
  return steps.toSpliced(at, 1).toSpliced(to, 0, step)
}

/** The step at `at` done `times` times in a row, as far as there is room. */
export const repeatStep = (steps: readonly Step[], at: number, times: number, most: number): Step[] =>
  steps.toSpliced(at, 1, ...Array<Step>(Math.min(times, most - steps.length + 1)).fill(steps[at]!))
