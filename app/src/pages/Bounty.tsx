import { useCallback, useEffect, useRef, useState } from 'react'
import { ArenaError, exampleOf, getBounty, titleOf, tokenSymbol } from '../chain'
import { to } from '../router'
import { Button, ButtonLink, date, Notice, Page, Spinner, units } from '../ui'
import { ClosedCard, ClosedNow, PaidCard } from './bounty/Closed'
import { FactsCard, RuleCard, SceneCard } from './bounty/Details'
import { BySponsor, Leaving, Moves, Notes, PassOn, SameCode } from './bounty/Extras'
import { Hunt, type Paid } from './bounty/Hunt'
import { Sponsor } from './bounty/Sponsor'
import { Failed } from './shared/failure'
import { useLoad } from './shared/load'
import { WalletPicker } from './shared/wallet'
import { remember } from '../shell/recent'
import './bounty/bounty.css'

export default function Bounty({ id }: { id: number }) {
  const { value: bounty, failed, again: load } = useLoad(useCallback(() => getBounty(id), [id]))
  const [paid, setPaid] = useState<Paid | null>(null)
  const now = useNow()
  const exists = bounty !== undefined
  useEffect(() => {
    if (exists) remember(id)
  }, [id, exists])
  // Whether it was open while this page was: then its end is news.
  const wasOpen = useRef(false)
  const [quietly, setQuietly] = useState(false)

  if (!bounty) {
    const missing = failed?.code === ArenaError.NotFound
    return (
      <Page title={`Bounty ${id}`}>
        {!failed && <Spinner label="Reading the bounty from the network" />}
        {missing && (
          <Notice title="There is no bounty with this number">
            <p>It may not have been opened yet.</p>
            <ButtonLink quiet href={to.board}>
              See the open bounties
            </ButtonLink>
          </Notice>
        )}
        {!missing && (
          <Failed title="The bounty couldn’t be loaded" failure={failed}>
            <Button quiet onClick={load}>
              Try again
            </Button>
          </Failed>
        )}
      </Page>
    )
  }

  const { offer, status, leavesAt } = bounty
  const example = exampleOf(offer.target)
  const title = titleOf(offer.target)
  const open = status === 'Open' && !paid
  if (open) wasOpen.current = true
  // The reload after a payout can fail or come too early.
  const shown = paid && status === 'Open' ? { ...bounty, status: 'Broken' as const } : bounty
  const lead: string[] = []
  if (example) lead.push(`One of Peira’s own example contracts. ${example.description}`)
  if (open) lead.push(`The first attack that breaks the rule is paid ${units(offer.reward)} ${tokenSymbol(offer.token)}.`)

  return (
    <Page
      title={`Bounty ${id}${title ? `: ${title}` : ''}`}
      lead={lead.join(' ')}
    >
      <Moves id={id} />
      {/* Always here, because a screen reader may miss a status that appears together with its text. */}
      <p className="hidden" role="status">
        {quietly && 'This bounty is closed now.'}
      </p>
      {open && leavesAt > 0 && (
        <Notice title={leavesAt > now ? 'The sponsor is leaving' : 'The sponsor can leave at any moment'}>
          <p>
            {leavesAt > now
              ? `They can take the reward back from ${date(leavesAt)}. Attacks count until they do, so strike before then.`
              : `The day of notice ended on ${date(leavesAt)}. Attacks count until the reward is taken back.`}
          </p>
          <Leaving id={id} leavesAt={leavesAt} now={now} />
        </Notice>
      )}
      {paid && <PaidCard bounty={bounty} paid={paid} />}
      {!paid && !open && (wasOpen.current ? <ClosedNow bounty={bounty} onQuiet={() => setQuietly(true)} /> : <ClosedCard bounty={bounty} />)}

      <div className="split">
        <div className="stack">
          <RuleCard bounty={bounty} />
          <SceneCard bounty={bounty} />
          {open && (
            <Hunt
              bounty={bounty}
              onChange={load}
              onPaid={(result) => {
                setPaid(result)
                load()
              }}
            />
          )}
          {!open && <SameCode bounty={bounty} />}
        </div>
        <div className="stack">
          <FactsCard bounty={shown} strikeTx={paid?.strikeTx} />
          {open && <Sponsor bounty={bounty} now={now} onChange={load} />}
          {open && <SameCode bounty={bounty} />}
          <BySponsor bounty={bounty} />
          <PassOn bounty={shown} />
          <Notes id={id} />
        </div>
      </div>
      <WalletPicker />
    </Page>
  )
}

/** Unix seconds, so that the end of a notice shows without a reload. */
function useNow() {
  const seconds = () => Math.floor(Date.now() / 1000)
  const [now, setNow] = useState(seconds)
  useEffect(() => {
    const timer = setInterval(() => setNow(seconds()), 15_000)
    return () => clearInterval(timer)
  }, [])
  return now
}
