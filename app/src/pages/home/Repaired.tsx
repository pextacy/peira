import { useState } from 'react'
import { freshBounty, getExample, type Rehearsal, rehearse } from '../../chain'
import { Button, Card, Prose, TrialRecord } from '../../ui'
import { sources } from '../levels/source'
import { Failed, useAction } from '../shared/failure'
import { compareLines } from './lines'

const { attack } = getExample('vault')

/** The attack that just worked, against the vault without the bug. */
export function Repaired() {
  const [result, setResult] = useState<Rehearsal | null>(null)
  const { busy, failed, run } = useAction()
  return (
    <Card title="The same attack on the repaired vault">
      {!result && (
        <>
          <p>One line was moved to fix the vault. Do the same three steps still work?</p>
          <Button quiet busy={busy !== null} onClick={() => run('run', async () => setResult(await rehearse(freshBounty('fixed'), attack)))}>
            Try it on the repaired vault
          </Button>
        </>
      )}
      {result && (
        <>
          <TrialRecord steps={attack} moments={result.moments} failedStep={result.failedStep} play />
          <p>
            <Prose text={getExample('fixed').explanation} /> That doesn’t prove that no other attack works.
          </p>
          <h3>What was changed in the code</h3>
          <Changed />
        </>
      )}
      <Failed title="It didn’t run" failure={failed} />
    </Card>
  )
}

/** The lines that differ between the vault and its repaired version, with their surroundings. */
function Changed() {
  const lines = compareLines(sources.vault, sources.fixed)
  const near = lines.filter((_, i) => lines.slice(Math.max(0, i - 3), i + 4).some(({ kind }) => kind !== 'same'))
  return (
    <pre className="home-changed small" tabIndex={0} role="region" aria-label="Lines that differ in the repaired vault">
      <code>
        {near.map(({ kind, text }, i) => (
          <span key={i} className={kind}>
            {kind === 'gone' ? '− ' : kind === 'new' ? '+ ' : '  '}
            {text}
            {'\n'}
          </span>
        ))}
      </code>
    </pre>
  )
}
