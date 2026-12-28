// Other ways to begin than a file from this computer.
import { useState } from 'react'
import { codeOf, type ExampleName, getExample, offerOf, PeiraError, readTerms, type Terms, termsOf } from '../../chain'
import { Button, Field, FileButton } from '../../ui'
import { readSmall } from '../shared/AttackTools'
import { Failed, useAction } from '../shared/failure'
import { type Code, codeFromChain, type Form, formFromTerms, readForm } from './form'

const names: ExampleName[] = ['vault', 'level1', 'level2', 'level3', 'fixed']
/** 10 test XLM. */
const REWARD = 100_000_000n

/** `open` counts only at first, so nothing closes while it is used. */
export function Start({ open, onForm, onCode }: { open: boolean; onForm: (form: Form) => void; onCode: (code: Code) => void }) {
  const [example, setExample] = useState<ExampleName>('vault')
  const [begun] = useState(open)
  const [place, setPlace] = useState('')
  const { busy, failed, run } = useAction()
  const fill = (name: string, terms: () => Promise<Terms>) => run(name, async () => onForm(await formFromTerms(await terms())))

  const find = async () => {
    const text = place.trim()
    if (/^[0-9a-f]{64}$/i.test(text)) return onCode(await codeFromChain(text.toLowerCase()))
    if (/^C[A-Z2-7]{55}$/.test(text)) return onCode(await codeFromChain(await codeOf(text)))
    throw new PeiraError('Enter a contract address that starts with C, or a hash with 64 characters.')
  }

  return (
    <details open={begun}>
      <summary>No file at hand? Start another way</summary>
      <div className="stack">
        <div className="open-with">
          <Field label="One of Peira’s practice contracts" hint="Fills in everything: the code, the scene and the rule.">
            {(p) => (
              <select {...p} value={example} onChange={(e) => setExample(e.target.value as ExampleName)}>
                {names.map((name) => (
                  <option key={name} value={name}>
                    {getExample(name).title}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Button quiet busy={busy === 'example'} disabled={busy !== null} onClick={() => fill('example', async () => termsOf(offerOf(example, '', REWARD)))}>
            Fill it in
          </Button>
        </div>
        <div className="open-with">
          <Field label="Code that is on the network already" hint="The address of a contract (C…) or the hash of its code. Only the code is taken, not what the contract holds.">
            {(p) => <input {...p} value={place} autoComplete="off" spellCheck={false} onChange={(e) => setPlace(e.target.value)} />}
          </Field>
          <Button quiet busy={busy === 'chain'} disabled={busy !== null || !place.trim()} onClick={() => run('chain', find)}>
            Use this code
          </Button>
        </div>
        <div className="row">
          <FileButton accept=".json,application/json" disabled={busy !== null} onFile={(file) => fill('file', async () => readTerms(await readSmall(file)))}>
            Load saved terms
          </FileButton>
          <span className="small muted">A file saved on a bounty’s page or below this form.</span>
        </div>
        <div className="row">
          <FileButton
            accept=".json,application/json"
            disabled={busy !== null}
            onFile={(file) =>
              run('form', async () => {
                // Two contracts of the largest size fit.
                if (file.size > 500_000) throw new PeiraError('This file is too large to be an unfinished bounty.')
                onForm(readForm(await file.text()))
              })
            }
          >
            Load an unfinished bounty
          </FileButton>
          <span className="small muted">A file saved with “Save it unfinished”.</span>
        </div>
        <Failed title="That didn’t work" failure={failed} />
      </div>
    </details>
  )
}
