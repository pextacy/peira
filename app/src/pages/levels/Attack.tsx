import { useEffect } from 'react'
import { deployment, type Example, freshBounty, prepareTryOut, THROWAWAY_WARNING } from '../../chain'
import { to } from '../../router'
import { Arrived, Button, ButtonLink, Card, Prose, Reward, TrialRecord, TxLink } from '../../ui'
import { useKept } from '../shared/kept'
import { type Playable, reset, type Run, runs, Stages, start } from '../shared/tryout'
import { useWorkbench, Workbench } from '../shared/Workbench'

/** Build an attack and rehearse it, then open a bounty of one's own and break it for real. */
export function Attack({ level, name, example }: { level: number; name: Playable; example: Example }) {
  const bench = useWorkbench(name, freshBounty(name), deployment.wasm[name], { purse: BigInt(example.purse), rule: example.rule, setup: example.setup })
  const [run] = useKept(runs[name])
  const running = run.state === 'running'
  const works = bench.result?.broken

  // Get the accounts ready while the visitor reads the result. If it fails, the strike tries again.
  useEffect(() => {
    if (works) prepareTryOut().catch(() => {})
  }, [works])

  if (run.state === 'paid') return <Paid level={level} name={name} example={example} run={run} />

  return (
    <div className="stack">
      <Workbench bench={bench} locked={running} />
      {(works || run.state !== 'idle') && (
        <Card title="Now do it for real">
          <p>
            You play both sides, with test money. Your sponsor opens a bounty for this contract. Your hunter seals the
            attack, so it stays hidden, and then strikes, which reveals it.
          </p>
          {run.state !== 'idle' && (
            <Arrived key={run.state}>
              <Stages run={run} />
            </Arrived>
          )}
          {(works || running) && (
            <Button big busy={running} onClick={() => start(name, bench.steps)}>
              {running ? 'Running on testnet' : run.state === 'failed' ? 'Try again' : 'Strike for 50 test XLM'}
            </Button>
          )}
          <p className="small muted">
            {works || running
              ? 'It usually takes about half a minute. Keep this tab open until the reward arrives.'
              : 'Rehearse your steps again to go on.'}
          </p>
          <p className="small muted">{THROWAWAY_WARNING}</p>
        </Card>
      )}
    </div>
  )
}

function Paid({ level, name, example, run }: { level: number; name: Playable; example: Example; run: Run }) {
  const { bounty, reward, tx, value: trial } = run.payout!
  return (
    <Arrived scroll="start">
      <Card>
        <h2>
          You broke it. <Reward amount={reward} token="test XLM" paid /> arrived.
        </h2>
        <p>
          The network ran your attack, checked the rule and paid your hunter, all in{' '}
          <TxLink hash={tx}>one transaction</TxLink>.
        </p>
        <TrialRecord steps={trial.steps} moments={trial.moments} play />
        <h3>What was wrong</h3>
        <p>
          <Prose text={example.explanation} />
        </p>
        <h3>What happened on testnet</h3>
        <Stages run={run} />
        <div className="row">
          {level < 3 ? (
            <ButtonLink href={to.level(level + 1)}>Go to level {level + 1}</ButtonLink>
          ) : (
            <ButtonLink href={to.board}>See the open bounties</ButtonLink>
          )}
          <ButtonLink quiet href={to.trial(bounty)}>
            See the full trial
          </ButtonLink>
          <Button quiet onClick={() => reset(name)}>
            Play it again
          </Button>
        </div>
      </Card>
    </Arrived>
  )
}
