// So that nobody has to believe a trial page: run the attack again, and check the seal.
import { useState } from 'react'
import { type Bounty, checkSeal, type Rehearsal, rehearse, type SealCheck, type Trial } from '../../chain'
import { Button, Card, CopyButton, Notice, saveFile } from '../../ui'
import { fullUrl, to } from '../../router'
import { Failed, useAction } from '../shared/failure'
import { type Links, recordOf, reportOf } from './report'

export function Checks({ bounty: { id }, trial, strike }: { bounty: Bounty; trial: Trial; strike: string | null | undefined }) {
  const [again, setAgain] = useState<Rehearsal | null>(null)
  const [seal, setSeal] = useState<SealCheck | null>(null)
  const { busy, failed, run } = useAction()
  const same =
    again?.broken &&
    again.moments.length === trial.moments.length &&
    again.moments.every((m, i) => (['hunter', 'target', 'victim', 'broken'] as const).every((key) => m[key] === trial.moments[i]![key]))

  return (
    <Card title="Check it yourself">
      <p className="muted">You don’t have to believe this page. Both checks ask the network, and send nothing.</p>
      <div className="row">
        <Button quiet busy={busy === 'run'} disabled={busy !== null} onClick={() => run('run', async () => setAgain(await rehearse(id, trial.steps)))}>
          Run the attack again
        </Button>
        <Button quiet busy={busy === 'seal'} disabled={busy !== null || !strike} onClick={() => run('seal', async () => setSeal(await checkSeal(id, trial, strike!)))}>
          Check the seal
        </Button>
      </div>
      {again && (
        <Notice kind={same ? 'done' : 'error'} title={same ? 'The same result again' : 'A different result this time'}>
          <p>
            {same
              ? 'The attack ran on another fresh copy just now. Every balance was the same, and the rule broke again.'
              : 'The attack ran on another fresh copy just now and didn’t end the same way. The contract may depend on the time, on chance, or on something outside the trial.'}
          </p>
        </Notice>
      )}
      {seal && (
        <Notice kind="done" title="The seal fits">
          <p>
            The fingerprint of these steps was recorded in ledger {seal.sealedIn.toLocaleString('en-US')}. The attack was shown
            in ledger {seal.struckIn.toLocaleString('en-US')}, so it was fixed before anybody could see it.
          </p>
          <p className="small mono">{seal.fingerprint}</p>
        </Notice>
      )}
      <Failed title="The check didn’t work" failure={failed} />
    </Card>
  )
}

export function Keep({ bounty, trial, words, txs, looking }: { bounty: Bounty; trial: Trial; words: { rule: string; why: string }; txs?: Links; looking: boolean }) {
  const { id } = bounty
  const url = fullUrl(to.trial(id))
  return (
    <div className="row no-print">
      <CopyButton text={url}>Copy the link</CopyButton>
      {/* Both files name the transactions, so they wait for them. */}
      <Button quiet disabled={looking} onClick={() => saveFile(`peira-trial-${id}.md`, reportOf(bounty, trial, words, txs, url), 'text/markdown')}>
        Save a report
      </Button>
      <Button quiet disabled={looking} onClick={() => saveFile(`peira-trial-${id}.json`, recordOf(bounty, trial, txs), 'application/json')}>
        Save the data
      </Button>
      <Button quiet onClick={() => window.print()}>
        Print
      </Button>
    </div>
  )
}
