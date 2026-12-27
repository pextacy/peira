// What a visitor can do with an attack that worked.
import { useState } from 'react'
import { type Bounty, packSteps, type Step } from '../../chain'
import { to } from '../../router'
import { Button, Card, CopyButton, Field, saveFile } from '../../ui'
import { allBounties } from '../shared/everything'
import { useLoad } from '../shared/load'
import { rustTest } from './rustTest'

export function Elsewhere({ bounty: { id, offer }, steps }: { bounty: Bounty; steps: Step[] }) {
  const { value: all } = useLoad(allBounties)
  const [text, setText] = useState('')
  const open = all?.filter((b) => b.status === 'Open') ?? []
  const same = open.filter((b) => b.offer.target === offer.target).sort((a, b) => b.id - a.id)
  const n = Number(text.trim().replace(/^#/, ''))
  const found = open.find((b) => b.id === n)
  const link = (to_: number) => `${to.bounty(to_)}?attack=${packSteps(steps)}`
  return (
    <Card title="Use this attack">
      <p className="muted">Loads its steps into the workbench of an open bounty. You rehearse them there first; nothing is sent.</p>
      {same.length > 0 && (
        <p>
          Open, with the same contract:{' '}
          {same.slice(0, 5).map((b, i) => (
            <span key={b.id}>
              {i > 0 && ', '}
              <a href={link(b.id)}>Bounty {b.id}</a>
            </span>
          ))}
        </p>
      )}
      <form
        className="tools-name"
        onSubmit={(event) => {
          event.preventDefault()
          if (found) window.location.hash = link(found.id)
        }}
      >
        <Field
          label="Number of an open bounty"
          error={text.trim() && all && !found ? (n === id ? 'This one is broken already.' : 'There is no open bounty with this number.') : undefined}
        >
          {(p) => <input {...p} value={text} inputMode="numeric" autoComplete="off" onChange={(e) => setText(e.target.value)} />}
        </Field>
        <Button quiet type="submit" disabled={!found}>
          Load it there
        </Button>
      </form>
    </Card>
  )
}

export function RustTest({ bounty, steps }: { bounty: Bounty; steps: Step[] }) {
  const code = rustTest(bounty, steps)
  if (!code) return null
  return (
    <Card title="Keep the bug out">
      <p>
        This attack as a Rust test for the contract’s own repository. It fails while the attack works, and passes once the
        contract is repaired.
      </p>
      <div className="row">
        <Button quiet onClick={() => saveFile(`peira_${bounty.id}.rs`, code)}>
          Save the test
        </Button>
        <CopyButton text={code}>Copy the test</CopyButton>
      </div>
      <details>
        <summary>Read it</summary>
        <pre className="small" tabIndex={0} aria-label="Rust test that repeats the attack">
          {code}
        </pre>
      </details>
    </Card>
  )
}
