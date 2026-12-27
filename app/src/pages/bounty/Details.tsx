import { type ReactNode, useCallback } from 'react'
import { type Bounty, deployment, exampleOf, getBountyTxs, getTransaction, keptFor, tokenSymbol } from '../../chain'
import { to } from '../../router'
import { AddressLink, argText, Button, Card, coinCount, date, Facts, Reward, ruleText, span, Spinner, StatusTag, StepList, TxLink } from '../../ui'
import { Failed } from '../shared/failure'
import { useLoad } from '../shared/load'
import { NameAddress } from '../shared/NameAddress'
import { CodeFacts } from './CodeFacts'
import { CodeTools, Functions } from './Extras'

export function RuleCard({ bounty: { offer } }: { bounty: Bounty }) {
  const { rule, purse } = offer
  return (
    <Card title="The rule">
      <p className="bounty-rule">{ruleText(rule)}</p>
      <p className="muted">
        {rule === 'NoProfit' && `They come with ${coinCount(purse)}, so one coin more breaks it. `}
        The rule is checked when the attack is over. Nothing else counts, and no person decides.
      </p>
      {typeof rule === 'object' && 'Check' in rule && (
        <>
          <p>Read the check before you start.</p>
          {rule.Check === deployment.wasm.checker && <a href={to.level(3)}>Read its source in level 3</a>}
          <Fetch hash={rule.Check} name="check" />
        </>
      )}
    </Card>
  )
}

export function SceneCard({ bounty: { offer } }: { bounty: Bounty }) {
  const { purse, ctor, setup } = offer
  const level = levelOf(offer.target)
  return (
    <Card title="Before the attack">
      <p>
        Every attack runs on a fresh copy: a new contract that nobody has used, a victim, and a hunter. You are
        the hunter. Hunter and victim get {coinCount(purse)} of play money each.
      </p>
      {ctor.length > 0 && <p>The contract is created with these values: {ctor.map(argText).join(', ')}.</p>}
      {setup.length === 0 ? (
        <p>Nothing else happens before you start.</p>
      ) : (
        <>
          <p>Then the victim does this:</p>
          <StepList steps={setup} />
        </>
      )}
      <details className="bounty-more">
        <summary>Read the contract’s code</summary>
        <div className="stack">
          {level && <a href={to.level(level)}>Read the source in level {level}</a>}
          <h3>Its functions</h3>
          <Functions target={offer.target} />
          <CodeFacts hash={offer.target} />
          <h3>The compiled file</h3>
          <Fetch hash={offer.target} name="contract" />
          <p className="muted">
            Opening a bounty proves that this scene can be played, not that the bounty is fair. Read the code, and
            rehearse.
          </p>
        </div>
      </details>
    </Card>
  )
}

/** The level that shows this contract's source, if it is one of ours. */
function levelOf(target: string): number | null {
  const name = exampleOf(target)?.name
  return name?.startsWith('level') ? Number(name.slice('level'.length)) : null
}

const Fetch = ({ hash, name }: { hash: string; name: string }) => (
  <>
    <p className="muted">Stellar keeps the compiled code under its hash, a fingerprint of the code.</p>
    <CodeTools hash={hash} name={name} />
    <p className="muted">With the Stellar command line you can download it too:</p>
    <pre className="bounty-command" tabIndex={0} aria-label={`Command that downloads the ${name}`}>
      stellar contract fetch --network testnet --wasm-hash {hash} --out-file {name}.wasm
    </pre>
  </>
)

/** `strikeTx` is the visitor’s own payout, which the servers may not list yet. */
export function FactsCard({ bounty, strikeTx }: { bounty: Bounty; strikeTx?: string }) {
  const { offer, status, attempts, leavesAt } = bounty
  return (
    <Card title="The bounty">
      <Facts
        items={[
          ['Reward', <Reward amount={offer.reward} token={tokenSymbol(offer.token)} paid={status === 'Broken'} />],
          ['Status', <StatusTag status={status} leaving={leavesAt > 0} />],
          ['Attempts', attempts === 0 ? 'None yet' : `${attempts} sealed`],
          ['Sponsor', <AddressLink address={offer.sponsor} />],
        ]}
      />
      <div>
        <NameAddress address={offer.sponsor} who="sponsor" />
      </div>
      <p className="small muted">
        An attempt is an attack that somebody sealed. Rehearsals aren’t recorded, so nobody can count them.
      </p>
      {status === 'Open' && (
        <p className="small muted">
          The sponsor can take the reward back a day after announcing it, or without notice by breaking the rule before you
          do.
        </p>
      )}
      <History bounty={bounty} strikeTx={strikeTx} />
    </Card>
  )
}

/** The transactions behind the bounty. The network's servers forget some of them after about a week. */
function History({ bounty, strikeTx }: { bounty: Bounty; strikeTx?: string }) {
  const { id, status, attempts, leavesAt } = bounty
  // Every change of the bounty has a transaction of its own.
  const load = useCallback(async () => ({ status, attempts, leavesAt, txs: await getBountyTxs(id) }), [id, status, attempts, leavesAt])
  const { value, failed, busy, again } = useLoad(load)

  if (failed) {
    return (
      <Failed title="The transactions couldn’t be loaded" failure={failed}>
        <Button quiet onClick={again}>
          Try again
        </Button>
      </Failed>
    )
  }
  if (!value) return <Spinner label="Looking for the transactions" />

  const { txs } = value
  // The list can be older than the bounty. Then what it lacks may just have happened.
  const looking = busy || value.status !== status || value.attempts !== attempts || value.leavesAt !== leavesAt
  const strike = txs.strike ?? strikeTx ?? null
  const lacks =
    !txs.open || txs.seals.length < attempts || (leavesAt > 0 && !txs.announce) || (status === 'Broken' && !strike) || (status === 'Withdrawn' && !txs.withdraw)
  const none = looking ? 'Looking for it' : txs.unanswered ? 'Couldn’t be looked up' : 'No longer available'
  const link = (tx: string | null) => (tx ? <TxLink hash={tx} /> : none)
  const items: [string, ReactNode][] = [['Opened', link(txs.open)]]
  if (attempts > 0) {
    const missing = attempts - txs.seals.length
    items.push([
      'Sealed',
      <ul className="bounty-seals">
        {txs.seals.slice(-5).map((seal) => (
          <Seal key={seal.tx} {...seal} />
        ))}
        {txs.seals.length > 5 && (
          <li>
            <details>
              <summary className="small">{txs.seals.length - 5} before these</summary>
              <ul className="bounty-seals">
                {txs.seals.slice(0, -5).map((seal) => (
                  <Seal key={seal.tx} {...seal} />
                ))}
              </ul>
            </details>
          </li>
        )}
        {txs.seals.length > 1 && (
          <li className="small muted">
            From {new Set(txs.seals.map(({ hunter }) => hunter)).size === 1 ? 'one account' : `${new Set(txs.seals.map(({ hunter }) => hunter)).size} different accounts`}. One person can have several.
          </li>
        )}
        {missing > 0 && !looking && (
          <li className="small muted">
            {missing} {txs.unanswered ? 'couldn’t be looked up' : 'no longer available'}
          </li>
        )}
      </ul>,
    ])
  }
  if (leavesAt > 0) items.push(['Notice given', link(txs.announce)])
  if (status === 'Broken') items.push(['Paid', link(strike)])
  if (status === 'Withdrawn') items.push(['Withdrawn', link(txs.withdraw)])
  return (
    <>
      <h3>Transactions</h3>
      <Facts items={items} />
      {txs.unanswered && lacks && (
        <div>
          <Button quiet busy={busy} onClick={again}>
            Try again
          </Button>
        </div>
      )}
      <Age id={id} open={txs.open} running={status === 'Open'} />
    </>
  )
}

const Seal = ({ tx, hunter }: { tx: string; hunter: string }) => (
  <li>
    <TxLink hash={tx} /> <span className="small muted">by</span> <AddressLink address={hunter} />
  </li>
)

/** Since when it exists, and how long the network keeps it. Only additions, so a silent server is no error. */
function Age({ id, open, running }: { id: number; open: string | null; running: boolean }) {
  const load = useCallback(() => Promise.all([open && getTransaction(open).catch(() => null), keptFor(id).catch(() => null)]), [id, open])
  const { value } = useLoad(load)
  if (!value) return null
  const [opened, left] = value
  const items: [string, ReactNode][] = []
  if (opened) items.push(['Opened on', date(opened.at)])
  if (opened && running) items.push(['Open for', span(Date.now() / 1000 - opened.at)])
  if (left !== null) items.push(['Kept for', `About ${span(left)}, and longer if somebody uses it`])
  if (items.length === 0) return null
  return (
    <>
      <h3>Time</h3>
      <Facts items={items} />
    </>
  )
}
