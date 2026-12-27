// What the sponsor fills in, and how it becomes an offer. No React here.
import {
  checkArgs, checkSteps, hashOf, type Account, type Arg, ArenaError, type ContractSpec, deployment, fund, getWasm, load, type Offer, open, type ParamSpec, parseAmount,
  PASSPHRASE, PeiraError, readSpec, type Rule, save, type Step, type Terms, throwaway, TOKENS, type TokenSymbol, uploadWasm,
} from '../../chain/index.ts'
import { TransactionBuilder } from '@stellar/stellar-sdk'
import { readArgs, startTexts } from '../../builder/values.ts'

export interface Code {
  /** Different for every file that was read, also when the same one is chosen again. */
  nr: number
  name: string
  bytes: Uint8Array
  spec: ContractSpec
}

export type RuleKind = 'NoProfit' | 'Solvent' | 'Check'

export interface Form {
  contract: Code | null
  /** null as long as a value is missing or wrong. */
  ctor: Arg[] | null
  /** The same values as typed, also half finished. null until the fields have appeared. */
  ctorTexts: string[] | null
  purse: string
  setup: Step[]
  rule: RuleKind
  /** The function that says what the contract owes, for the rule "Solvent". */
  owes: string
  owesArgs: Arg[] | null
  owesTexts: string[] | null
  checker: Code | null
  reward: string
  token: TokenSymbol
}

export const emptyForm: Form = {
  contract: null,
  ctor: null,
  ctorTexts: null,
  purse: '1000',
  setup: [],
  rule: 'NoProfit',
  owes: '',
  owesArgs: null,
  owesTexts: null,
  checker: null,
  reward: '10',
  token: 'XLM',
}

/** ArgsBuilder also reports its values when it appears. Then nothing has changed. */
export const same = (a: string[] | null, b: string[] | null) => JSON.stringify(a) === JSON.stringify(b)

// ---- Files ----

/** The network's own limit for the code of one contract. */
export const MAX_BYTES = 131_072
let files = 0

export async function readCode(file: File): Promise<Code> {
  if (file.size > MAX_BYTES) {
    throw new PeiraError('This file is larger than 128 KiB, the most that Stellar accepts for one contract. Choose the .wasm file of a release build.')
  }
  const bytes = new Uint8Array(await file.arrayBuffer())
  return { nr: ++files, name: file.name, bytes, spec: readSpec(bytes) }
}

/** The arena calls `broken` with exactly these values, so anything else would never give an answer. */
export async function readChecker(file: File): Promise<Code> {
  return checkChecker(await readCode(file))
}

function checkChecker(code: Code): Code {
  const broken = code.spec.functions.find((f) => f.name === 'broken')
  const types = broken?.params.map((p) => p.type).join()
  if (types !== 'Address,Address,Address,Address,i128' || broken?.returns !== 'bool') {
    throw new PeiraError('This contract has no function “broken” in the form shown above.')
  }
  if (code.spec.constructor?.params.length) throw new PeiraError('The constructor of a check can’t take any values.')
  return code
}

/** Our own contracts go by their name, others by the start of their hash. */
const nameOf = (hash: string) => Object.entries(deployment.wasm).find(([, known]) => known === hash)?.[0] ?? hash.slice(0, 8)

/** Code that is on testnet already. */
export async function codeFromChain(hash: string): Promise<Code> {
  const bytes = await getWasm(hash)
  if (!bytes) throw new PeiraError('There is no code with this hash on testnet.')
  return { nr: ++files, name: `${nameOf(hash)}.wasm`, bytes, spec: readSpec(bytes) }
}

/** The form as it was when a bounty with these terms was opened. */
export async function formFromTerms(terms: Terms): Promise<Form> {
  const { rule } = terms
  const [contract, checker] = await Promise.all([
    codeFromChain(terms.target),
    typeof rule === 'object' && 'Check' in rule ? codeFromChain(rule.Check).then(checkChecker) : null,
  ])
  const solvent = typeof rule === 'object' && 'Solvent' in rule ? rule.Solvent : null
  const owes = solvent && contract.spec.functions.find((f) => f.name === solvent[0])
  return {
    contract,
    ctor: terms.ctor,
    ctorTexts: startTexts(contract.spec.constructor?.params ?? [], terms.ctor),
    purse: terms.purse,
    setup: terms.setup,
    rule: checker ? 'Check' : solvent ? 'Solvent' : 'NoProfit',
    owes: owes?.name ?? '',
    owesArgs: owes ? solvent[1] : null,
    owesTexts: owes ? startTexts(owes.params, solvent[1]) : null,
    checker,
    reward: terms.reward,
    token: terms.token,
  }
}

// ---- Keeping the form until the tab is closed ----

const parts = ['contract', 'checker'] as const
/** What was saved last, because the code is large and rarely changes. */
const savedCode: Partial<Record<(typeof parts)[number], number>> = {}

export function saveForm(form: Form) {
  for (const part of parts) {
    const code = form[part]
    if (savedCode[part] === code?.nr) continue
    savedCode[part] = code?.nr
    save(`open:${part}`, code && { name: code.name, code: btoa(Array.from(code.bytes, (byte) => String.fromCharCode(byte)).join('')) })
  }
  save('open:form', { ...form, contract: null, checker: null })
}

export function loadForm(): Form | null {
  try {
    const form = load<Form>('open:form')
    if (!form) return null
    const [contract, checker] = parts.map((part) => {
      const kept = load<{ name: string; code: string }>(`open:${part}`)
      if (!kept) return null
      const bytes = Uint8Array.from(atob(kept.code), (c) => c.charCodeAt(0))
      return { nr: ++files, name: kept.name, bytes, spec: readSpec(bytes) }
    })
    return { ...emptyForm, ...form, contract: contract!, checker: checker! }
  } catch {
    return null // An older version of the app wrote it.
  }
}

// ---- The unfinished form as a file ----

const encodeBytes = (bytes: Uint8Array) => btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''))

/** Also with the code, which may not be on testnet yet. */
export const writeForm = (form: Form) =>
  JSON.stringify({ peira: 'form', ...form, ...Object.fromEntries(parts.map((part) => [part, form[part] && { name: form[part].name, code: encodeBytes(form[part].bytes) }])) }, null, 2)

/** Checks everything, because the file may come from somebody else. */
export function readForm(text: string): Form {
  let value: any
  try {
    value = JSON.parse(text)
  } catch {
    value = null
  }
  if (value?.peira !== 'form') throw new PeiraError('This file doesn’t hold an unfinished bounty.')
  const code = (part: any): Code | null => {
    if (!part) return null
    const bytes = Uint8Array.from(atob(String(part.code)), (c) => c.charCodeAt(0))
    if (bytes.length > MAX_BYTES) throw new Error('too large')
    return { nr: ++files, name: String(part.name).slice(0, 100), bytes, spec: readSpec(bytes) }
  }
  const texts = (list: any): string[] | null => (Array.isArray(list) && list.every((one) => typeof one === 'string') ? list : null)
  const short = (one: any, otherwise: string) => (typeof one === 'string' && one.length <= 100 ? one : otherwise)
  // Always from the texts, because they are what the form shows. The file could name other values.
  const args = (params: ParamSpec[] | undefined, typed: string[] | null) => (params && typed ? checkArgs(readArgs(params, typed)) : null)
  try {
    const contract = code(value.contract)
    const checker = code(value.checker)
    const ctorTexts = texts(value.ctorTexts)
    const owesTexts = texts(value.owesTexts)
    const owes = /^\w{1,32}$/.test(value.owes) ? value.owes : ''
    return {
      contract,
      checker: checker && checkChecker(checker),
      ctor: args(contract ? (contract.spec.constructor?.params ?? []) : undefined, ctorTexts),
      ctorTexts,
      setup: value.setup?.length ? checkSteps(value.setup) : [],
      rule: ['NoProfit', 'Solvent', 'Check'].includes(value.rule) ? value.rule : 'NoProfit',
      owes,
      owesArgs: args(contract?.spec.functions.find((f) => f.name === owes)?.params, owesTexts),
      owesTexts,
      purse: short(value.purse, emptyForm.purse),
      reward: short(value.reward, emptyForm.reward),
      token: Object.hasOwn(TOKENS, value.token) ? value.token : 'XLM',
    }
  } catch {
    throw new PeiraError('This file is damaged.')
  }
}

// ---- What changed between two builds ----

/** In sentences. Empty if both are the same code. */
export function codeChanges(before: Code, after: Code): string[] {
  if (hashOf(before.bytes) === hashOf(after.bytes)) return []
  const all = ({ spec }: Code) =>
    new Map([...(spec.constructor ? [{ ...spec.constructor, name: 'the constructor' }] : []), ...spec.functions].map((f) => [f.name, `(${f.params.map((p) => `${p.name}: ${p.type}`).join(', ')}) -> ${f.returns}`]))
  const [old, now] = [all(before), all(after)]
  const size = after.bytes.length - before.bytes.length
  const names = (list: string[]) => list.join(', ')
  const gone = [...old.keys()].filter((name) => !now.has(name))
  const added = [...now.keys()].filter((name) => !old.has(name))
  const different = [...now].filter(([name, form]) => old.has(name) && old.get(name) !== form).map(([name]) => name)
  return [
    size === 0 ? 'The size is the same, but the code isn’t.' : `It is ${Math.abs(size).toLocaleString('en-US')} bytes ${size > 0 ? 'larger' : 'smaller'}.`,
    ...(added.length ? [`New: ${names(added)}`] : []),
    ...(gone.length ? [`Gone: ${names(gone)}`] : []),
    ...(different.length ? [`Other values or another answer: ${names(different)}`] : []),
    ...(!added.length && !gone.length && !different.length ? ['Every function takes and returns the same as before.'] : []),
  ]
}

/** The functions that can say how many coins the contract owes. */
export const amountFuncs = (code: Code) =>
  code.spec.functions.filter((f) => f.usable && /^(i128|Result<i128, .+>)$/.test(f.returns))

// ---- Checking the fields ----

/** Whole coins of play money. The arena refuses more than half of the largest i128. */
export function readPurse(text: string): bigint | null {
  const clean = text.trim().replace(/(\d)[, ](?=\d{3}\b)/g, '$1')
  if (!/^\d{1,38}$/.test(clean)) return null
  const purse = BigInt(clean)
  return purse > 0n && purse < 2n ** 126n ? purse : null
}

/** What still has to be done before the opening can be tried. */
export function missing(form: Form, account: Account | null): string[] {
  const list: string[] = []
  if (!form.contract) return ['Choose the contract.']
  if (!form.ctor) list.push('Fill in the values for the constructor.')
  if (!readPurse(form.purse)) list.push('Enter the starting coins.')
  if (form.rule === 'Solvent' && !form.owes) list.push('Choose the function that says what the contract owes.')
  else if (form.rule === 'Solvent' && !form.owesArgs) list.push(`Fill in the values for ${form.owes}.`)
  if (form.rule === 'Check' && !form.checker) list.push('Choose the contract with your own check.')
  if (!parseAmount(form.reward)) list.push('Enter the reward.')
  if (!account) list.push('Choose the account that pays the reward.')
  else if (account.kind === 'throwaway' && form.token === 'USDC') list.push('Choose XLM, or pay from a wallet. A throwaway account has no USDC.')
  return list
}

// ---- Trying ----

/** Thrown instead of signing. */
class Unsigned extends Error {}

/**
 * Everything that open() does, up to the signature: the network plays the opening, and nothing is
 * sent. Returns the network fee of the transaction that would have been signed, in stroops.
 */
async function simulateOpen(account: Account, offer: Offer): Promise<bigint> {
  let fee = 0n
  const unwilling: Account = {
    ...account,
    sign(xdr) {
      const tx = TransactionBuilder.fromXDR(xdr, PASSPHRASE)
      fee = BigInt(tx.fee)
      return Promise.reject(new Unsigned())
    },
  }
  await open(unwilling, offer).catch((error: unknown) => {
    if (!(error instanceof Unsigned)) throw error
  })
  return fee
}

/** Which step of the scene fails, counted from 1: the shortest beginning of the scene that is refused. */
async function failingStep(account: Account, offer: Offer): Promise<number> {
  for (let n = 1; n < offer.setup.length; n++) {
    const code = await simulateOpen(account, { ...offer, setup: offer.setup.slice(0, n) }).then(
      () => undefined,
      (error: unknown) => (error instanceof PeiraError ? error.code : undefined),
    )
    if (code === ArenaError.SceneFailed) return n
  }
  return offer.setup.length
}

/**
 * Puts the code on testnet, because the network can only copy what it has, and simulates the
 * opening. Returns the offer that worked, and its network fee. A throwaway account pays for the code, so a wallet signs
 * only once, for the bounty itself.
 */
export async function tryOpening(account: Account, form: Form, say: (text: string) => void): Promise<{ offer: Offer; fee: bigint }> {
  const payer = throwaway('sponsor')
  say('Getting test money for a throwaway account')
  await fund(payer.address)

  async function upload(code: Code): Promise<string> {
    say(`Putting ${code.name} on testnet`)
    const { hash } = await uploadWasm(payer, code.bytes)
    // The server that simulates can be a moment behind.
    for (let i = 0; i < 20 && !(await getWasm(hash)); i++) await new Promise((done) => setTimeout(done, 700))
    return hash
  }

  const target = await upload(form.contract!)
  let rule: Rule = 'NoProfit'
  if (form.rule === 'Solvent') rule = { Solvent: [form.owes, form.owesArgs!] }
  if (form.rule === 'Check') rule = { Check: await upload(form.checker!) }
  const offer: Offer = {
    sponsor: account.address,
    token: TOKENS[form.token],
    reward: parseAmount(form.reward)!,
    target,
    ctor: form.ctor!,
    setup: form.setup,
    purse: readPurse(form.purse)!,
    rule,
  }

  say('Playing the opening on the network, without sending it')
  let fee: bigint
  try {
    fee = await simulateOpen(account, offer)
  } catch (error) {
    if (!(error instanceof PeiraError)) throw error
    if (error.code === ArenaError.SceneFailed) {
      const n = await failingStep(account, offer)
      throw new PeiraError(
        `Step ${n} of the opening scene, ${offer.setup[n - 1]!.func}, failed. The contract may have refused the call, the victim may have too few coins, or the contract took a different number of coins than the step allows. A wrong constructor value can also cause this.`,
      )
    }
    if (error.code === ArenaError.BrokenAlready && form.rule === 'NoProfit') {
      throw new PeiraError('The attacker already has more coins than at the start, before any attack. Change the opening scene.')
    }
    // No number from the arena: the copy itself couldn't be made. The first line is the network's own answer.
    if (error.code === undefined && form.ctor!.length > 0 && /Error\((Context|WasmVm|Storage)/.test(error.detail?.split('\n', 1)[0] ?? '')) {
      throw new PeiraError(`${error.message} Check the values for the constructor first.`, { detail: error.detail })
    }
    throw error
  }
  return { offer, fee }
}
