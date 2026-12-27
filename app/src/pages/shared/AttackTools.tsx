// What can be done with a whole attack: undo, keep it, pass it on, bring one in.
import { useState } from 'react'
import { MAX_STEPS, packSteps, PeiraError, readSteps, type Step, unpackSteps, writeSteps } from '../../chain'
import { fullUrl, pathOf, queryOf, setQuery, useHash } from '../../router'
import { ago, Button, CopyButton, Field, FileButton, Notice, saveFile, sentences, StepList } from '../../ui'
import { Failed, useAction } from './failure'
import { kept, useKept } from './kept'
import { readSmall } from './readSmall'

export { readSmall }

interface Draft {
  name: string
  /** Code hash of the contract that it was built for. */
  target: string
  steps: Step[]
  /** Unix seconds. */
  at: number
}

const drafts = kept<Draft[]>('drafts', [], { device: true })

/** While `disabled` nothing can be loaded, but what is typed stays. */
export function AttackTools({ steps, target, disabled, onLoad }: { steps: Step[]; target: string; disabled: boolean; onLoad: (steps: Step[]) => void }) {
  const [text, setText] = useState('')
  const [add, setAdd] = useState(false)
  const { failed, run } = useAction()

  const load = (name: string, read: () => Promise<string>) =>
    run(name, async () => {
      const found = readSteps(await read())
      const all = add ? [...steps, ...found] : found
      if (all.length > MAX_STEPS) throw new PeiraError(`Together these are ${all.length} steps, and ${MAX_STEPS} is the most that fits.`)
      onLoad(all)
      setText('')
    })

  return (
    <details>
      <summary>Save, share or load an attack</summary>
      <div className="stack">
        {steps.length > 0 && (
          <>
            <div className="row">
              <CopyButton text={() => writeSteps(steps)}>Copy as text</CopyButton>
              <CopyButton text={() => sentences(steps)}>Copy as sentences</CopyButton>
              <Button quiet onClick={() => saveFile('attack.json', writeSteps(steps), 'application/json')}>
                Save to a file
              </Button>
              <CopyButton text={() => fullUrl(`${pathOf(window.location.hash)}?attack=${packSteps(steps)}`)}>Copy a link with the attack</CopyButton>
            </div>
            <p className="small muted">Whoever gets the text, the file or the link can use your attack before you do.</p>
          </>
        )}
        <Drafts steps={steps} target={target} disabled={disabled} onLoad={onLoad} />
        <Field label="Load an attack from text" hint="The JSON that Peira copies or saves. You can undo loading it.">
          {(p) => <textarea {...p} rows={3} value={text} spellCheck={false} className="mono" onChange={(e) => setText(e.target.value)} />}
        </Field>
        {steps.length > 0 && (
          <label className="check">
            <input type="checkbox" checked={add} onChange={(e) => setAdd(e.target.checked)} />
            Add loaded steps at the end, instead of replacing the ones above
          </label>
        )}
        <div className="row">
          <Button quiet disabled={disabled || !text.trim()} onClick={() => load('text', async () => text)}>
            Load the text
          </Button>
          <FileButton accept=".json,application/json" disabled={disabled} onFile={(file) => load('file', () => readSmall(file))}>
            Load a file
          </FileButton>
        </div>
        <Failed title="Not loaded" failure={failed} />
      </div>
    </details>
  )
}

function Drafts({ steps, target, disabled, onLoad }: { steps: Step[]; target: string; disabled: boolean; onLoad: (steps: Step[]) => void }) {
  const [all, setAll] = useKept(drafts)
  const [name, setName] = useState('')
  const mine = all.filter((draft) => draft.target === target)
  const clean = name.trim()

  function keep() {
    const draft = { name: clean, target, steps, at: Math.floor(Date.now() / 1000) }
    setAll((now) => [...now.filter((d) => d.target !== target || d.name !== clean), draft])
    setName('')
  }
  return (
    <>
      {steps.length > 0 && (
        <div className="tools-name">
          <Field label="Keep it under a name" hint="On this device only, for every bounty with this contract. The same name replaces the earlier one.">
            {(p) => <input {...p} value={name} maxLength={60} autoComplete="off" onChange={(e) => setName(e.target.value)} />}
          </Field>
          <Button quiet disabled={!clean} onClick={keep}>
            Keep
          </Button>
        </div>
      )}
      {mine.length > 0 && (
        <ul className="tools-list" aria-label="Attacks you kept">
          {mine.map((draft) => (
            <li key={draft.name}>
              <span>
                <strong>{draft.name}</strong>{' '}
                <span className="small muted">
                  {draft.steps.length} {draft.steps.length === 1 ? 'step' : 'steps'}, {ago(draft.at)}
                </span>
              </span>
              <span className="row">
                <Button quiet disabled={disabled} aria-label={`Load ${draft.name}`} onClick={() => onLoad(draft.steps)}>
                  Load
                </Button>
                <Button quiet aria-label={`Delete ${draft.name}`} onClick={() => setAll((now) => now.filter((d) => d.target !== target || d.name !== draft.name))}>
                  Delete
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

/** An attack that came with the address. It is only loaded if the visitor wants it, and not while `disabled`. */
export function AttackFromLink({ disabled, onLoad }: { disabled?: boolean; onLoad: (steps: Step[]) => void }) {
  const query = queryOf(useHash())
  const packed = query.get('attack')
  if (!packed) return null

  const done = () => {
    query.delete('attack')
    setQuery(query)
  }
  let steps: Step[]
  try {
    steps = unpackSteps(packed)
  } catch (error) {
    return (
      <Notice kind="error" title="The attack in this link can’t be read">
        <p>{error instanceof Error && error.message.replaceAll("'", '’')}</p>
        <Button quiet onClick={done}>
          Go on without it
        </Button>
      </Notice>
    )
  }
  return (
    <Notice title="This link brings an attack">
      <p>Somebody put these steps into the link. Loading them sends nothing. You can rehearse them first.</p>
      <StepList steps={steps} />
      <div className="row">
        <Button
          quiet
          disabled={disabled}
          onClick={() => {
            onLoad(steps)
            done()
          }}
        >
          Load these steps
        </Button>
        <Button quiet onClick={done}>
          Ignore them
        </Button>
      </div>
    </Notice>
  )
}
