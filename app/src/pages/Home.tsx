import { useEffect, useRef } from 'react'
import { getExample, prepareTryOut, THROWAWAY_WARNING, TRY_REWARD } from '../chain'
import { to } from '../router'
import {
  AddressLink, Button, ButtonLink, Card, Facts, Page, Prose, Reward, ruleText, StepList, TrialRecord, TxLink, units,
} from '../ui'
import { Source, sources } from './levels/source'
import { Repaired } from './home/Repaired'
import { useKept } from './shared/kept'
import { type Run, runs, Stages, start } from './shared/tryout'
import './home/home.css'

const vault = getExample('vault')
const breakVault = () => start('vault', vault.attack)

/** What each step of the vault's attack does, in the order of examples/scenes.json. */
const meaning = [
  'The hunter puts their own 1,000 coins into the vault.',
  'Then gives those 1,000 to themselves. The vault adds the gift but loses the subtraction, so it now owes them 2,000.',
  'And takes out 2,000. Half of it was the victim’s.',
]

export default function Home() {
  const [run] = useKept(runs.vault)
  const progress = useRef<HTMLDivElement>(null)
  const result = useRef<HTMLDivElement>(null)
  const watching = useRef(false)

  // Funding takes several seconds, so it starts now. If it fails here, the press tries again and reports it.
  useEffect(() => void prepareTryOut().catch(() => {}), [])

  // Take the visitor along, but only while they are here and haven't moved on to something else.
  useEffect(() => {
    if (run.state === 'running') {
      watching.current = true
      moveTo(progress.current, 'nearest')
    } else if (run.state === 'paid' && watching.current && progress.current?.contains(document.activeElement)) {
      moveTo(result.current, 'start')
    }
  }, [run.state])

  return (
    <Page
      title="Break it. Get paid."
      lead="Peira is for Stellar contracts before launch. A sponsor posts a contract, a reward and a rule that must never break. Anyone can attack a fresh copy. If the rule breaks, the reward is paid in that same transaction."
    >
      <p>
        <strong>Never post a contract that holds real money.</strong> Every attack is public.
      </p>

      {run.state !== 'paid' && (
        <div className="row">
          <Button big busy={run.state === 'running'} onClick={breakVault}>
            {run.state === 'running' ? 'Breaking the vault' : run.state === 'failed' ? 'Try again' : 'Break a vault now'}
          </Button>
          <span className="muted">No wallet needed. It usually takes about half a minute, and longer when many people try at once.</span>
        </div>
      )}

      {run.state !== 'idle' && (
        <div ref={progress} tabIndex={-1} className="target">
          <Card title={run.state === 'paid' ? 'What just happened' : 'On the Stellar test network'}>
            <Stages run={run} />
          </Card>
        </div>
      )}

      <p className="home-warning muted small">You play both sides, with test money only. {THROWAWAY_WARNING}</p>

      {run.state === 'paid' ? (
        <div ref={result} tabIndex={-1} className="target">
          <Result run={run} play={watching.current} />
        </div>
      ) : (
        <Preview />
      )}
    </Page>
  )
}

function moveTo(element: HTMLElement | null, block: ScrollLogicalPosition) {
  const still = document.documentElement.dataset.motion === 'none' || window.matchMedia('(prefers-reduced-motion: reduce)').matches
  element?.focus({ preventScroll: true })
  element?.scrollIntoView({ block, behavior: still ? 'auto' : 'smooth' })
}

/** What the press is going to do. */
function Preview() {
  return (
    <div className="split">
      <Card title="The attack">
        <StepList steps={vault.attack} notes={meaning} />
      </Card>
      <Card title={vault.title}>
        <p>{vault.description} It has a bug, planted for this example.</p>
        <Facts
          items={[
            ['Rule', ruleText(vault.rule)],
            ['At the start', 'A victim has 1,000 coins in the vault. The hunter holds 1,000 of their own.'],
            ['Reward', <Reward amount={TRY_REWARD} token="test XLM" />],
          ]}
        />
        <details>
          <summary>Read its code</summary>
          <Source code={sources.vault} label="Source code of the vault" file="vault.rs" />
        </details>
      </Card>
    </div>
  )
}

function Result({ run, play }: { run: Run; play: boolean }) {
  const { payout, seconds } = run
  if (!payout) return null
  const { value: trial, bounty, reward, tx } = payout
  return (
    <div className="stack">
      <h2 className="home-paid">
        The vault broke. <strong>{units(reward)} XLM paid.</strong>
      </h2>
      <p>
        The reward arrived {seconds !== undefined && `${seconds} seconds after your press, `}in <TxLink hash={tx}>the same transaction</TxLink> that broke
        the rule. No person had to approve it.
      </p>
      <div className="split">
        <TrialRecord steps={trial.steps} moments={trial.moments} play={play} />
        <div className="stack">
          <Card title="Paid">
            <Reward amount={reward} token="test XLM" big paid />
            <Facts
              items={[
                ['To', <AddressLink address={trial.hunter} />],
                ['Broken copy', <AddressLink address={trial.scene.target} />],
                ['Record', <a href={to.trial(bounty)}>Trial {bounty}</a>],
              ]}
            />
          </Card>
          <Card title="Why it worked">
            <p>
              <Prose text={vault.explanation} />
            </p>
          </Card>
        </div>
      </div>
      <Repaired />
      <div className="row home-next">
        <ButtonLink big href={to.level(1)}>
          Find the next bug yourself
        </ButtonLink>
        <Button quiet onClick={breakVault}>
          Run it again
        </Button>
      </div>
    </div>
  )
}
