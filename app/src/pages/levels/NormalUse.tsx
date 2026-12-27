import { useState } from 'react'
import { freshBounty, type Rehearsal, rehearse, type Step } from '../../chain'
import { Button, Card, TrialRecord } from '../../ui'
import { Failed, useAction } from '../shared/failure'
import type { Playable } from '../shared/tryout'

/** What an honest person would do. It shows how the contract is meant to work, not where it breaks. */
export function NormalUse({ name, steps }: { name: Playable; steps: Step[] }) {
  const [result, setResult] = useState<Rehearsal | null>(null)
  const { busy, failed, run } = useAction()
  return (
    <Card title="Normal use">
      <p className="muted">Watch somebody honest use the contract first. The rule holds, and it gives nothing away.</p>
      {result && <TrialRecord steps={steps} moments={result.moments} failedStep={result.failedStep} play />}
      {!result && (
        <Button quiet busy={busy !== null} onClick={() => run('run', async () => setResult(await rehearse(freshBounty(name), steps)))}>
          Show normal use
        </Button>
      )}
      <Failed title="It didn’t run" failure={failed} />
    </Card>
  )
}
