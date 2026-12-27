// What people type or choose, and how it becomes an Arg. No React here.
import type { Arg, FuncSpec, ParamSpec, Step } from '../chain/types'
import { isSum, readSum } from './sums.ts'

/** Who carries out the steps: the hunter in an attack, the victim in the opening scene. */
export type Actor = 'Hunter' | 'Victim'

type Read<T> = { value: T; error?: undefined } | { value?: undefined; error: string }

const LARGEST_AMOUNT = 2n ** 127n - 1n
const LARGEST_NUMBER = 2 ** 32 - 1

/** Whole numbers only. "1,000" and "1 000" are fine, "1.5" and "1,5" are not. */
function readWhole(text: string): bigint | null {
  const clean = text.trim().replace(/^−/, '-')
  if (!/^-?(\d+|\d{1,3}([, ]\d{3})+)$/.test(clean)) return null
  return BigInt(clean.replace(/[, ]/g, ''))
}

function readAmount(text: string): Read<bigint> {
  if (!text.trim()) return { error: 'Enter an amount.' }
  const n = readWhole(text) ?? (isSum(text) ? readSum(text) : null)
  if (n === null) return { error: 'Enter a whole number, for example 1000, or a sum such as 2 * 1000 + 1.' }
  if (n > LARGEST_AMOUNT || n < -LARGEST_AMOUNT - 1n) return { error: 'This number is too large for a contract.' }
  return { value: n }
}

/** What a field for an amount says, as text, or why it can't be read. */
export function readAmountText(text: string): Read<string> {
  const { value, error } = readAmount(text)
  return value === undefined ? { error: error! } : { value: String(value) }
}

export function readSpend(text: string): Read<string> {
  const amount = readAmount(text)
  if (amount.value === undefined) return amount
  if (amount.value < 0n) return { error: 'This can’t be less than 0.' }
  return { value: String(amount.value) }
}

/** Reads the text of one field. */
export function readArg(param: ParamSpec, text: string): Read<Arg> {
  if (param.accepts === 'address') {
    return text ? { value: text as 'Victim' | 'Hunter' | 'Target' | 'Coin' } : { error: 'Choose one.' }
  }
  if (param.accepts === 'amount') {
    const amount = readAmount(text)
    return amount.value === undefined ? amount : { value: { Amount: String(amount.value) } }
  }
  if (param.accepts === 'number') {
    const n = readWhole(text)
    if (n === null || n < 0n || n > LARGEST_NUMBER) return { error: 'Enter a whole number from 0 to 4,294,967,295.' }
    return { value: { Number: Number(n) } }
  }
  return { error: 'Peira can’t fill this in.' }
}

/** All fields together, or null as long as one of them is missing or wrong. */
export function readArgs(params: ParamSpec[], texts: string[]): Arg[] | null {
  const args: Arg[] = []
  for (const [i, param] of params.entries()) {
    const { value } = readArg(param, texts[i] ?? '')
    if (value === undefined) return null
    args.push(value)
  }
  return args
}

/** An Arg back into the text of its field, if it still fits the field. */
function writeArg(param: ParamSpec, arg: Arg): string {
  if (typeof arg === 'string') return param.accepts === 'address' ? arg : ''
  if ('Amount' in arg) return param.accepts === 'amount' ? arg.Amount : ''
  return param.accepts === 'number' ? String(arg.Number) : ''
}

/**
 * The texts to begin with. Without args only the obvious is filled in: a parameter called "coin"
 * gets the coin, and the first other address is whoever makes the call.
 */
export function startTexts(params: ParamSpec[], args?: Arg[], actor?: Actor): string[] {
  if (args) return params.map((param, i) => (args[i] === undefined ? '' : writeArg(param, args[i])))
  let caller: string = actor ?? ''
  return params.map((param) => {
    if (param.accepts !== 'address') return ''
    if (/coin|token|asset|currency/i.test(param.name)) return 'Coin'
    const text = caller
    caller = ''
    return text
  })
}

const paysIn = new Set(
  'add back bid buy contribute deposit donate fund invest join lend lock pay repay stake subscribe supply'.split(' '),
)
const paysOut = new Set('cancel claim close end redeem refund remove withdraw'.split(' '))

/**
 * How many coins the contract probably takes, guessed from the function's name: a deposit takes
 * its amount, most other functions take nothing. Only ever a suggestion that people can change.
 */
export function suggestSpend(func: FuncSpec, texts: string[]): { spend: string; from?: string } {
  const words = func.name.toLowerCase().split('_')
  const i = func.params.findIndex((param) => param.accepts === 'amount')
  if (i < 0 || !words.some((w) => paysIn.has(w)) || words.some((w) => paysOut.has(w))) return { spend: '0' }
  const amount = readSpend(texts[i] ?? '').value
  return amount === undefined ? { spend: '0' } : { spend: amount, from: func.params[i].name }
}

/** Amounts worth trying: small, half, everything, one more, and the edges where contracts go wrong. */
export function quickAmounts(purse: bigint): { label: string; text: string }[] {
  const amounts: [string, bigint][] = [
    ['0', 0n], ['1', 1n], ['Half', purse / 2n], ['All', purse], ['All + 1', purse + 1n], ['−1', -1n], ['Largest', LARGEST_AMOUNT],
  ]
  return amounts.map(([label, n]) => ({ label, text: String(n) }))
}

/** Numbers worth trying: the first ones, and the largest. */
export const quickNumbers = [
  { label: '0', text: '0' },
  { label: '1', text: '1' },
  { label: 'Largest', text: String(LARGEST_NUMBER) },
]

/** The coins that the contract may take in all steps together. */
export const totalSpend = (steps: readonly Step[]) => steps.reduce((sum, step) => sum + BigInt(step.spend), 0n)

/**
 * A scene to begin with: the victim puts all their coins in, with the first function that sounds
 * like a payment and needs nothing else that would have to be guessed. null if there is none.
 */
export function suggestScene(funcs: FuncSpec[], purse: bigint): Step[] | null {
  for (const func of callable(funcs)) {
    if (!func.usable) continue
    const texts = startTexts(func.params, undefined, 'Victim').map((text, i) => (func.params[i].accepts === 'amount' ? String(purse) : text))
    const { spend } = suggestSpend(func, texts)
    const args = readArgs(func.params, texts)
    if (args && spend !== '0' && args.includes('Victim')) return [{ func: func.name, args, spend }]
  }
  return null
}

/** Why a step doesn't fit this contract, for example after another contract was chosen. */
export function stepProblem(step: Step, funcs: FuncSpec[]): string | null {
  const func = funcs.find((f) => f.name === step.func)
  if (!func) return `This contract has no function called ${step.func}.`
  const fits =
    step.args.length === func.params.length && readArgs(func.params, startTexts(func.params, step.args)) !== null
  return fits ? null : 'The values don’t fit this function. Edit the step.'
}

/** Functions that start with __ are run by the network, not by people. */
export const callable = (funcs: FuncSpec[]) => funcs.filter((f) => !f.name.startsWith('__'))
