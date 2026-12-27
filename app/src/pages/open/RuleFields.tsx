import { useState } from 'react'
import { ArgsBuilder } from '../../builder'
import { Button, Field, Notice, saveFile } from '../../ui'
import templateCargo from './template/Cargo.toml?raw'
import templateLib from './template/lib.rs?raw'
import { Choice } from './Choice'
import { CodeFile } from './CodeFile'
import { amountFuncs, readChecker, same, type Code, type Form, type RuleKind } from './form'

const checkerForm = `fn broken(
  env: Env,
  coin: Address,
  target: Address,
  victim: Address,
  hunter: Address,
  purse: i128,
) -> bool`

export function RuleFields({ form, contract, change }: { form: Form; contract: Code; change: (part: Partial<Form>) => void }) {
  const funcs = amountFuncs(contract)
  const owes = funcs.find((f) => f.name === form.owes)
  return (
    <fieldset className="stack">
      <legend className="hidden">Rule</legend>
      <Guide solvent={funcs.map((f) => f.name)} rule={form.rule} onChoose={(rule) => change({ rule })} />
      <Choice group="rule" checked={form.rule === 'NoProfit'} onChoose={() => change({ rule: 'NoProfit' })} title="No profit">
        The attacker must not end up with more coins than they came with.
      </Choice>
      <Choice group="rule" checked={form.rule === 'Solvent'} onChoose={() => change({ rule: 'Solvent' })} title="Solvent">
        The contract must hold at least as many coins as one of its own functions says it owes.
      </Choice>
      {form.rule === 'Solvent' &&
        (funcs.length === 0 ? (
          <Notice title="No function fits this rule">
            <p>
              It needs a function that returns an amount (<code>i128</code>): everything the contract owes at that moment.
            </p>
          </Notice>
        ) : (
          <div className="open-inner stack">
            <Field label="Function that says what the contract owes" hint="It has to return the total, not the balance of one person.">
              {(p) => (
                <select {...p} value={form.owes} onChange={(e) => change({ owes: e.target.value, owesArgs: null, owesTexts: null })}>
                  <option value="">Choose…</option>
                  {funcs.map((f) => (
                    <option key={f.name}>{f.name}</option>
                  ))}
                </select>
              )}
            </Field>
            {owes && owes.params.length > 0 && <p className="small muted">Values for {owes.name}:</p>}
            {owes && (
              <ArgsBuilder
                key={`${contract.nr} ${owes.name}`}
                params={owes.params}
                start={form.owesTexts ?? undefined}
                onChange={(owesArgs, owesTexts) => same(owesTexts, form.owesTexts) || change({ owesArgs, owesTexts })}
              />
            )}
          </div>
        ))}
      <Choice group="rule" checked={form.rule === 'Check'} onChoose={() => change({ rule: 'Check' })} title="Your own check">
        A small contract of yours looks at the result and answers whether the rule is broken.
      </Choice>
      {form.rule === 'Check' && (
        <div className="open-inner stack">
          <p className="small muted">It needs this function, and no constructor values:</p>
          <pre className="small">{checkerForm}</pre>
          <div className="row">
            <Button quiet onClick={() => saveFile('lib.rs', templateLib)}>
              Save a template (lib.rs)
            </Button>
            <Button quiet onClick={() => saveFile('Cargo.toml', templateCargo)}>
              Save its Cargo.toml
            </Button>
          </div>
          <p className="small muted">
            Put <code>lib.rs</code> into a folder <code>src</code> beside <code>Cargo.toml</code>, change it, and run{' '}
            <code>stellar contract build</code>.
          </p>
          <CodeFile
            label="Contract with your check"
            hint="A .wasm file. Its code becomes public too."
            code={form.checker}
            read={readChecker}
            onChange={(checker) => change({ checker })}
          />
        </div>
      )}
    </fieldset>
  )
}

const worries: { text: string; rule: RuleKind; why: string }[] = [
  { text: 'Somebody takes out more than they put in', rule: 'NoProfit', why: '“No profit” breaks as soon as the attacker ends with more coins than they came with.' },
  { text: 'It promises more than it can pay', rule: 'Solvent', why: '“Solvent” compares the coins that the contract holds with the total that it says it owes. It also breaks if nobody has taken anything yet.' },
  { text: 'Somebody can’t get their own coins back', rule: 'Check', why: 'Only your own check can ask whether the victim could still leave with everything.' },
  { text: 'Something else must stay as it is', rule: 'Check', why: 'Your own check can call your contract and look at anything it says.' },
]

/** Helps to choose, without choosing by itself. */
function Guide({ solvent, rule, onChoose }: { solvent: string[]; rule: RuleKind; onChoose: (rule: RuleKind) => void }) {
  const [at, setAt] = useState('')
  const found = at === '' ? null : worries[Number(at)]!
  return (
    <details>
      <summary>Not sure which one fits?</summary>
      <div className="stack">
        <Field label="What must never happen?">
          {(p) => (
            <select {...p} value={at} onChange={(e) => setAt(e.target.value)}>
              <option value="">Choose…</option>
              {worries.map(({ text }, i) => (
                <option key={text} value={i}>
                  {text}
                </option>
              ))}
            </select>
          )}
        </Field>
        {found && (
          <>
            <p>{found.why}</p>
            {found.rule === 'Solvent' && (
              <p className="small muted">
                {solvent.length ? `These functions could say what it owes: ${solvent.join(', ')}. It has to be the total of everybody.` : 'But no function of your contract returns an amount, so it needs one more function, or your own check.'}
              </p>
            )}
            <div>
              <Button quiet disabled={rule === found.rule} onClick={() => onChoose(found.rule)}>
                {rule === found.rule ? 'This rule is chosen' : 'Take this rule'}
              </Button>
            </div>
          </>
        )}
      </div>
    </details>
  )
}
