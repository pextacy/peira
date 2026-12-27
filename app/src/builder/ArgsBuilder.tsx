import { Fragment, useEffect, useState } from 'react'
import type { Arg, ParamSpec } from '../chain/types'
import { Button, coins, Field, Notice } from '../ui'
import { isSum } from './sums'
import { quickAmounts, quickNumbers, readArg, readArgs, startTexts, type Actor } from './values'

export interface Held {
  hunter: string
  target: string
}

const people = [
  ['Hunter', 'The hunter'],
  ['Victim', 'The victim'],
  ['Target', 'The contract'],
  ['Coin', 'The coin'],
] as const

/** One field per parameter, by type. Errors show once a field was left, or when `showErrors` is set. */
export function ArgFields({
  params,
  texts,
  onChange,
  actor,
  showErrors,
  purse,
  held,
}: {
  params: ParamSpec[]
  texts: string[]
  onChange: (texts: string[]) => void
  actor?: Actor
  showErrors?: boolean
  /** The coins that everybody starts with. With it, amounts get buttons for the usual values. */
  purse?: bigint
  /** What each held at the end of the last rehearsal. */
  held?: Held
}) {
  const [left, setLeft] = useState<number[]>([])
  return params.map((param, i) => {
    const text = texts[i] ?? ''
    const set = (value: string) => onChange(params.map((_, k) => (k === i ? value : (texts[k] ?? ''))))
    const show = showErrors || (left.includes(i) && text !== '')
    const common = { value: text, onBlur: () => setLeft([...left, i]) }
    const value = readArg(param, text).value
    const choices = param.accepts === 'number' ? quickNumbers : param.accepts === 'amount' && purse !== undefined ? quickAmounts(purse) : []
    const known = param.accepts === 'amount' && held ? [['What the hunter had', held.hunter], ['What the contract had', held.target]] : []
    const quick = choices.length > 0 && (
      <div className="row builder-quick" role="group" aria-label={`Usual values for ${param.name}`}>
        {[...choices, ...known.map(([label, text]) => ({ label: `${label}: ${coins(text!)}`, text: text! }))].map(({ label, text: value }) => (
          <Button key={label} quiet onClick={() => set(value)}>
            {label}
          </Button>
        ))}
      </div>
    )
    return (
      <Fragment key={i}>
      <Field
        label={<code>{param.name}</code>}
        hint={hints[param.accepts ?? 'none']}
        error={show ? readArg(param, text).error : undefined}
      >
        {(p) =>
          param.accepts === 'address' ? (
            <select {...p} {...common} onChange={(e) => set(e.target.value)}>
              <option value="">Choose…</option>
              {people.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                  {value === actor && ' (caller)'}
                </option>
              ))}
            </select>
          ) : (
            // No number keypad for amounts: on some phones it has no minus sign.
            <input
              {...p}
              {...common}
              inputMode={param.accepts === 'number' ? 'numeric' : undefined}
              autoComplete="off"
              onChange={(e) => set(e.target.value)}
            />
          )
        }
      </Field>
      {param.accepts === 'amount' && isSum(text) && typeof value === 'object' && 'Amount' in value && <p className="small muted">= {coins(value.Amount)}</p>}
      {quick}
      </Fragment>
    )
  })
}

const hints = {
  address: undefined,
  amount: 'A whole number, usually an amount of coins. Sums work too, for example 2 * 1000 + 1.',
  number: 'A whole number, 0 or more.',
  none: undefined,
}

type Props = {
  params: ParamSpec[]
  /** The texts to begin with, as `onChange` gave them. Read once; give the component a new `key` to start again. */
  start?: string[]
  /** Gets all arguments, or null as long as one is missing or wrong, and the texts as typed. Also called at the start. */
  onChange: (args: Arg[] | null, texts: string[]) => void
}

/** Arguments of one call that is not a step: a contract's constructor, or the function of a "Solvent" rule. */
export function ArgsBuilder(props: Props) {
  return <Args key={JSON.stringify(props.params)} {...props} />
}

function Args({ params, start, onChange }: Props) {
  const [texts, setTexts] = useState(() => start ?? startTexts(params))
  const change = (next: string[]) => {
    setTexts(next)
    onChange(readArgs(params, next), next)
  }
  // Tell the page about the values that were filled in for it.
  useEffect(() => void onChange(readArgs(params, texts), texts), [])

  const impossible = params.filter((p) => p.accepts === null)
  if (impossible.length > 0) {
    return (
      <Notice kind="error" title="Peira can’t fill in these values">
        <p>{explain(impossible)}</p>
      </Notice>
    )
  }
  if (params.length === 0) return <p className="muted">Nothing to fill in here.</p>
  return <ArgFields params={params} texts={texts} onChange={change} />
}

/** Says in plain words why some parameters can't be filled in. */
export function explain(params: ParamSpec[]) {
  return (
    <>
      {params.map((p, i) => (
        <span key={i}>
          {i > 0 && ', '}
          <code>{p.name}</code> has the type <code>{p.type}</code>
        </span>
      ))}
      . Peira can only fill in the hunter, the victim, the contract, the coin, amounts (<code>i128</code>) and numbers (
      <code>u32</code>).
    </>
  )
}
