import { useState, type KeyboardEvent } from 'react'
import type { FuncSpec, Step } from '../chain/types'
import { Button, Field, Prose, coins } from '../ui'
import { ArgFields, type Held } from './ArgsBuilder'
import { readArgs, readSpend, startTexts, suggestSpend, type Actor } from './values'

/** The fields of one step. Nothing changes in the list until it is saved. */
export function StepEditor({
  func,
  step,
  number,
  actor,
  purse,
  held,
  onSave,
  onCancel,
}: {
  func: FuncSpec
  /** The step being edited; none for a new one. */
  step?: Step
  number: number
  actor: Actor
  purse?: bigint
  held?: Held
  onSave: (step: Step) => void
  onCancel: () => void
}) {
  const [texts, setTexts] = useState(() => startTexts(func.params, step?.args, actor))
  // null = follow the suggestion
  const [ownSpend, setOwnSpend] = useState<string | null>(() =>
    step && step.spend !== suggestSpend(func, startTexts(func.params, step.args)).spend ? step.spend : null,
  )
  const [tried, setTried] = useState(false)

  const who = actor.toLowerCase()
  const suggestion = suggestSpend(func, texts)
  const spendText = ownSpend ?? suggestion.spend
  const spend = readSpend(spendText)

  function save() {
    const args = readArgs(func.params, texts)
    if (args && spend.value !== undefined) onSave({ func: func.name, args, spend: spend.value })
    else setTried(true)
  }

  // Not a <form>, because the page around it may be one.
  function onKeyDown(e: KeyboardEvent) {
    if (e.key === 'Escape') onCancel()
    if (e.key === 'Enter' && e.target instanceof HTMLInputElement) {
      e.preventDefault()
      save()
    }
  }

  return (
    <div
      className="builder-editor"
      role="group"
      aria-label={`Step ${number}: ${func.name}`}
      tabIndex={-1}
      data-focus="editor"
      onKeyDown={onKeyDown}
    >
      <h3>
        Step {number}: {func.name}
      </h3>
      {func.doc && (
        <p className="muted builder-doc">
          <Prose text={func.doc} />
        </p>
      )}
      <ArgFields params={func.params} texts={texts} onChange={setTexts} actor={actor} showErrors={tried} purse={purse} held={held} />
      <Field
        label="Coins the contract may take"
        hint={
          <>
            A contract can’t take coins without permission. This allows one payment of exactly this many coins from the{' '}
            {who} to the contract, during this step only. Use 0 if the function takes no coins.
          </>
        }
        error={spend.error}
      >
        {(p) => (
          <input
            {...p}
            value={spendText}
            inputMode="numeric"
            autoComplete="off"
            onChange={(e) => setOwnSpend(e.target.value)}
          />
        )}
      </Field>
      {suggestion.from && spend.value === suggestion.spend && (
        <p className="small muted">
          Same as <code>{suggestion.from}</code>, because <code>{func.name}</code> sounds like a payment. If the
          contract takes a different number of coins, the step fails.
        </p>
      )}
      {spend.value !== suggestion.spend && (
        <Button quiet className="builder-suggest" onClick={() => setOwnSpend(null)}>
          Use {coins(suggestion.spend)}, the suggestion
        </Button>
      )}
      <div className="row">
        <Button onClick={save}>{step ? 'Save step' : 'Add step'}</Button>
        <Button quiet onClick={onCancel}>
          Cancel
        </Button>
      </div>
      {tried && (!readArgs(func.params, texts) || spend.error) && (
        <p className="field-error" role="alert">
          Not saved yet. Check the fields marked above.
        </p>
      )}
    </div>
  )
}
