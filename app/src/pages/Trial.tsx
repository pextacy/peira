import { useCallback, type ReactNode } from 'react'
import {
  getBounty, getBountyTxs, getTransaction, getTrial, tokenSymbol,
  type Bounty, type BountyTxs, type Trial as Record,
} from '../chain'
import { fullUrl, queryOf, to, useHash } from '../router'
import { useShortcuts } from '../shell/keys'
import {
  AddressLink, Button, ButtonLink, Card, coinCount, coins, Facts, Page, date, RecordViews, Reward, ruleText, short, span, Spinner, StepList, TxLink, units,
} from '../ui'
import { allBounties } from './shared/everything'
import { Failed } from './shared/failure'
import { useLoad } from './shared/load'
import { NameAddress } from './shared/NameAddress'
import { Elsewhere, RustTest } from './trial/Use'
import { Checks, Keep } from './trial/Checks'
import type { Links } from './trial/report'

/** The record of the attack that broke bounty `id`. A trial has the number of its bounty. */
export default function Trial({ id }: { id: number }) {
  const load = useCallback(() => Promise.all([getBounty(id), getTrial(id)]), [id])
  const { value, failed, busy, again } = useLoad(load)
  const title = `Trial ${id}`

  if (failed) {
    return (
      <Page title={title}>
        <Failed title="This trial can’t be shown" failure={failed} />
        <div className="row">
          <Button onClick={again}>Try again</Button>
          <ButtonLink href={to.board} quiet>
            See the open bounties
          </ButtonLink>
        </div>
      </Page>
    )
  }
  if (!value) {
    return (
      <Page title={title}>
        <Spinner label="Reading the trial from testnet" />
      </Page>
    )
  }

  const [bounty, trial] = value
  if (!trial) {
    return (
      <Page title={title} lead={noTrial[bounty.status]}>
        <div className="row">
          <ButtonLink href={to.bounty(id)}>See bounty {id}</ButtonLink>
          <Button quiet busy={busy} onClick={again}>
            Look again
          </Button>
        </div>
      </Page>
    )
  }
  return <Broken title={title} bounty={bounty} trial={trial} />
}

const noTrial = {
  Open: 'Nobody has broken this bounty yet, so there is no trial to show. Only an attack that works gets a trial page. A failed strike gets none, but it is still public on Stellar.',
  Withdrawn: 'The sponsor took the reward back before anybody broke the rule, so there is no trial to show.',
  Broken: 'This bounty was broken, but its record can’t be read. The network archives records that nobody touches for a long time.',
}

function Broken({ title, bounty, trial }: { title: string; bounty: Bounty; trial: Record }) {
  const { offer } = bounty
  const reward = <Reward amount={offer.reward} token={tokenSymbol(offer.token)} paid />
  // Only the end counts: the step after which the rule stayed broken.
  const found = useLoad(useCallback(() => getBountyTxs(bounty.id), [bounty.id]))
  const txs = found.value
  const links: Links | undefined = txs && { open: txs.open, seal: txs.seal, strike: txs.strike, unanswered: txs.unanswered }
  const words = { rule: ruleText(offer.rule), why: whyBroken(bounty, trial) }
  const step = /^\d{1,2}$/.exec(queryOf(useHash()).get('step') ?? '')?.[0]
  const breakAt = trial.moments.map((m) => m.broken).lastIndexOf(false) + 1

  return (
    <Page
      title={title}
      lead={
        <>
          The rule broke at step {breakAt} of {trial.steps.length}. The hunter was paid {reward} in the same transaction.
        </>
      }
    >
      <Neighbours id={bounty.id} />
      <Keep bounty={bounty} trial={trial} words={words} txs={links} looking={!txs && found.busy} />
      <div className="split">
        <div className="stack">
          <h2>The attack, step by step</h2>
          <p className="muted">
            It ran on a fresh copy of the contract. The coins are play money, made for this trial only.
          </p>
          <RecordViews
            // A link to another step of the same trial begins again there.
            key={step}
            steps={trial.steps}
            moments={trial.moments}
            start={step === undefined ? undefined : Number(step)}
            linkTo={(at) => fullUrl(`${to.trial(bounty.id)}?step=${at}`)}
          />
          <Elsewhere bounty={bounty} steps={trial.steps} />
          <RustTest bounty={bounty} steps={trial.steps} strike={links?.strike} />
          <Checks bounty={bounty} trial={trial} strike={links?.strike} />
        </div>

        <div className="stack">
          <Card title="Payout">
            <Reward amount={offer.reward} token={tokenSymbol(offer.token)} big paid />
            <Facts
              items={[
                ['Paid to', <AddressLink address={trial.hunter} />],
                ['Offered by', <AddressLink address={offer.sponsor} />],
              ]}
            />
            <div>
              <NameAddress address={trial.hunter} who="hunter" />
            </div>
          </Card>
          <Transactions found={found} hunter={trial.hunter} />
          <Card title="The rule">
            <p>{words.rule}</p>
            <p className="muted">{words.why}</p>
          </Card>
          <Card title="How it started">
            <p>The hunter came with {coinCount(offer.purse)}.</p>
            {offer.setup.length > 0 && (
              <>
                <p>The opening scene, played by the victim:</p>
                <StepList steps={offer.setup} />
              </>
            )}
          </Card>
          <Card title="What was left behind">
            <p className="muted">
              These contracts were made for this trial, and anyone can inspect them. After about a week testnet archives them,
              and somebody has to restore them first.
            </p>
            <Facts
              items={[
                ['Broken copy', <AddressLink address={trial.scene.target} />],
                ['Coin', <AddressLink address={trial.scene.coin} />],
                ['Hunter', <AddressLink address={trial.scene.hunter} />],
                ['Victim', <AddressLink address={trial.scene.victim} />],
              ]}
            />
          </Card>
          <ButtonLink href={to.bounty(bounty.id)} quiet>
            See bounty {bounty.id}
          </ButtonLink>
        </div>
      </div>
    </Page>
  )
}

/** The rule against the last balances, in one sentence. */
function whyBroken({ offer: { rule, purse } }: Bounty, { moments }: Record): string {
  const end = moments.at(-1)!
  if (rule === 'NoProfit') {
    return `At the end the hunter held ${coinCount(end.hunter)}, ${coins(end.hunter - purse)} more than they came with.`
  }
  if ('Check' in rule) return 'At the end the check answered “broken”.'
  return `At the end the contract held ${coinCount(end.target)}, less than it said it owes.`
}

/** Loaded on its own, because looking for old transactions can take a while. */
function Transactions({ found, hunter }: { found: ReturnType<typeof useLoad<BountyTxs>>; hunter: string }) {
  const { value: txs, failed, busy, again } = found
  return (
    <Card title="Transactions">
      {failed ? (
        <Failed title="The transactions couldn’t be loaded" failure={failed}>
          <Button quiet onClick={again}>
            Try again
          </Button>
        </Failed>
      ) : txs ? (
        <>
          <Found txs={txs} hunter={hunter} busy={busy} again={again} />
          {txs.strike && <Times open={txs.open} seal={txs.seal} strike={txs.strike} />}
        </>
      ) : (
        <Spinner label="Looking for the transactions" />
      )}
    </Card>
  )
}

/** When it was opened and broken, and what the network took. Only an addition, so a silent server is no error. */
function Times({ open, seal, strike }: { open: string | null; seal: string | null; strike: string }) {
  const load = useCallback(() => Promise.all([open && getTransaction(open), getTransaction(strike), seal && getTransaction(seal)]), [open, seal, strike])
  const { value } = useLoad(load)
  if (!value) return null
  const [opened, struck, sealed] = value
  const fees = [
    ['opening', opened],
    ['sealing', sealed],
    ['striking', struck],
  ] as const
  return (
    <Facts
      items={[
        ...(opened ? [['Opened on', date(opened.at)] as [string, ReactNode]] : []),
        ['Broken on', `${date(struck.at)}, in ledger ${struck.ledger.toLocaleString('en-US')}`],
        ...(opened ? [['It held for', span(struck.at - opened.at)] as [string, ReactNode]] : []),
        ['Network fees', `${fees.flatMap(([name, tx]) => (tx ? [`${units(tx.fee)} XLM for ${name}`] : [])).join(', ')}`],
      ]}
    />
  )
}

function Found({ txs, hunter, busy, again }: { txs: BountyTxs; hunter: string; busy: boolean; again: () => void }) {
  // The seal of this attack, or every seal it could be.
  const seals = txs.seal ? [txs.seal] : txs.seals.filter((s) => s.hunter === hunter).map((s) => s.tx)
  const link = (tx: string | null): ReactNode => (tx ? <TxLink hash={tx}>{short(tx)}</TxLink> : <span className="muted">{txs.unanswered ? 'Couldn’t be looked up' : 'Not found'}</span>)
  const linked = txs.open && seals.length > 0 && txs.strike
  return (
    <>
      <Facts
        items={[
          ['Opened', link(txs.open)],
          [
            'Sealed',
            seals.length > 1 ? (
              <span className="row">
                {seals.map((tx, i) => (
                  <TxLink key={tx} hash={tx}>
                    Seal {i + 1}
                  </TxLink>
                ))}
              </span>
            ) : (
              link(seals[0] ?? null)
            ),
          ],
          ['Run and paid', link(txs.strike)],
        ]}
      />
      {seals.length > 1 && (
        <p className="muted small">This hunter sealed several attacks here. One of these seals belongs to this one.</p>
      )}
      {seals.length === 1 && !txs.seal && (
        <p className="muted small">Not every seal on this bounty was found, so this one may belong to another attack.</p>
      )}
      {(!linked || (txs.unanswered && !txs.seal)) && (
        <>
          <p className="muted small">
            {txs.unanswered
              ? linked && seals.length > 1
                ? 'A public server didn’t answer, so it isn’t known which one.'
                : 'A public server didn’t answer, so not every transaction of this bounty could be looked up.'
              : 'The public servers didn’t list every transaction of this bounty. They forget older ones.'}{' '}
            The steps, the balances and the payout on this page are read from the arena itself.
          </p>
          {txs.unanswered && (
            <div>
              <Button quiet busy={busy} onClick={again}>
                Try again
              </Button>
            </div>
          )}
        </>
      )}
    </>
  )
}

/** The broken bounties before and after this one. */
function Neighbours({ id }: { id: number }) {
  const { value: all } = useLoad(allBounties)
  const trials = all?.filter(({ status }) => status === 'Broken').map((bounty) => bounty.id) ?? []
  const before = trials.filter((n) => n < id).reduce((most, n) => Math.max(most, n), 0)
  const after = trials.filter((n) => n > id).reduce((least, n) => Math.min(least, n), Infinity)
  useShortcuts((key) => {
    if (key === 'j' && after < Infinity) window.location.hash = to.trial(after)
    else if (key === 'k' && before) window.location.hash = to.trial(before)
    else return false
    return true
  })
  if (!before && after === Infinity) return null
  return (
    <nav className="row no-print" aria-label="Other trials">
      {before > 0 && <a href={to.trial(before)}>Trial {before}</a>}
      {after < Infinity && <a href={to.trial(after)}>Trial {after}</a>}
    </nav>
  )
}
