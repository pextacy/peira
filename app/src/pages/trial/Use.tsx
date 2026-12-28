// What a visitor can do with an attack that worked.
import { useCallback, useState } from 'react'
import { type Bounty, getBounty, getTransaction, packSteps, PeiraError, type Step } from '../../chain'
import { to } from '../../router'
import { Button, CopyButton, Field, Fold, saveFile } from '../../ui'
import { allBounties } from '../shared/everything'
import { Failed, useAction } from '../shared/failure'
import { useLoad } from '../shared/load'
import { rustTest } from './rustTest'

const closed = { Broken: 'Somebody has broken this bounty already.', Withdrawn: 'The sponsor of this bounty took the reward back.' }

export function Elsewhere({ bounty: { id, offer }, steps }: { bounty: Bounty; steps: Step[] }) {
  const { value: all } = useLoad(allBounties)
  const [text, setText] = useState('')
  const { busy, failed, run } = useAction()
  const open = all?.filter((b) => b.status === 'Open') ?? []
  const same = open.filter((b) => b.offer.target === offer.target).sort((a, b) => b.id - a.id)
  const n = Number(/^#?(\d{1,9})$/.exec(text.trim())?.[1] ?? 0)
  const wrong = n === id ? 'This one is broken already.' : n ? undefined : 'Write the number of a bounty, for example 12.'
  const link = (to_: number) => `${to.bounty(to_)}?attack=${packSteps(steps)}`
  return (
    <Fold title="Use this attack">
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
          const here = window.location.hash
          // Asked now, because the list above may be older than the bounty.
          void run(String(n), async () => {
            const { status } = await getBounty(n)
            if (status !== 'Open') throw new PeiraError(closed[status])
            if (window.location.hash === here) window.location.hash = link(n)
          })
        }}
      >
        <Field label="Number of an open bounty" error={text.trim() ? wrong : undefined}>
          {(p) => <input {...p} value={text} inputMode="numeric" autoComplete="off" onChange={(e) => setText(e.target.value)} />}
        </Field>
        <Button quiet type="submit" busy={busy !== null} disabled={wrong !== undefined}>
          Load it there
        </Button>
      </form>
      <Failed title="The steps can’t be loaded there" failure={failed?.at === String(n) ? failed : null} />
    </Fold>
  )
}

export function RustTest({ bounty, steps, strike }: { bounty: Bounty; steps: Step[]; strike: string | null | undefined }) {
  const { value: ran } = useLoad(useCallback(async () => (strike ? getTransaction(strike) : undefined), [strike]))
  const code = rustTest(bounty, steps, ran)
  if (!code) return null
  return (
    <Fold title="Keep the bug out">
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
    </Fold>
  )
}
