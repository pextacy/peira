import { useEffect, useRef, useState } from 'react'
import { type Bounty, getCount, listBounties, throwaway } from '../chain'
import { queryOf, setQuery, to, useHash } from '../router'
import { Button, ButtonLink, Page, Reward, Spinner } from '../ui'
import { ClosedList } from './board/ClosedList'
import { Compact } from './board/Compact'
import { Compare } from './board/Compare'
import { applyFilter, type Filter, narrows, readFilter, sums, writeFilter } from './board/filter'
import { Filters } from './board/Filters'
import { OpenBounty } from './board/OpenBounty'
import { Failed, type Failure, failure } from './shared/failure'
import { kept, useKept } from './shared/kept'
import { useRefresh } from './shared/load'
import { useWallet } from './shared/wallet'
import { watched } from './shared/watch'
import './board/board.css'

/** Bounty numbers per request. */
const PAGE = 100
/** Most bounties are closed soon, so one press may read several pages until an open one turns up. */
const MAX_PAGES = 5

interface Loaded {
  bounties: Bounty[]
  /** The newest and the oldest number looked at so far. */
  newest: number
  oldest: number
  /** When it was read. */
  at: Date
}

/** The newest bounty at the last visit on this device, and what it was when this visit began. */
const seen = kept('seen', 0, { device: true })
const seenBefore = seen.get()

/** Bounties that the visitor doesn't want to see, on this device. */
const hiddenOnes = kept<number[]>('hidden', [], { device: true })
const asTable = kept('board:table', false, { device: true })

async function readOlder(from: Loaded | null): Promise<Loaded> {
  const newest = from?.newest ?? (await getCount())
  let oldest = from?.oldest ?? newest + 1
  const bounties = [...(from?.bounties ?? [])]
  for (let page = 0; page < MAX_PAGES && oldest > 1; page++) {
    const found = await listBounties({ before: oldest, limit: PAGE })
    oldest = Math.max(1, oldest - PAGE)
    bounties.push(...found)
    if (found.some((bounty) => bounty.status === 'Open')) break
  }
  return { bounties, newest, oldest, at: new Date() }
}

/** The same range again, and whatever is new since. */
async function readAgain({ oldest }: Loaded): Promise<Loaded> {
  const newest = await getCount()
  return { bounties: await listBounties({ before: newest + 1, limit: newest - oldest + 1 }), newest, oldest, at: new Date() }
}

export default function Board() {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [failed, setFailed] = useState<Failure>()
  const [busy, setBusy] = useState(true)
  const range = useRef<HTMLParagraphElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const filter = readFilter(queryOf(useHash()))
  const [following] = useKept(watched)
  const [hidden, setHidden] = useKept(hiddenOnes)
  const [table, setTable] = useKept(asTable)
  const { wallet } = useWallet()
  const mine = [throwaway('sponsor').address, ...(wallet ? [wallet.address] : [])]
  const setFilter = (next: Filter) => setQuery(writeFilter(next))

  async function load() {
    setBusy(true)
    setFailed(undefined)
    try {
      setLoaded(await readOlder(loaded))
    } catch (reason) {
      setFailed(failure(reason))
    }
    setBusy(false)
  }

  async function loadOlder() {
    await load()
    // The button was disabled and may be gone, so a keyboard continues from the line above it.
    const near = range.current ?? heading.current
    near?.focus({ preventScroll: true })
  }

  useEffect(() => {
    void load()
  }, [])

  async function refresh() {
    const fresh = await readAgain(loaded!)
    // Older bounties may have been added meanwhile.
    setLoaded((now) => (now === loaded ? fresh : now))
  }
  async function refreshNow() {
    setBusy(true)
    setFailed(undefined)
    await refresh().catch((reason) => setFailed(failure(reason)))
    setBusy(false)
  }

  // If this fails, the list stays as it is until the next time.
  useRefresh(() => refresh().catch(() => {}), loaded !== null && !busy)

  const newest = loaded?.newest
  useEffect(() => {
    if (newest) seen.set((before) => Math.max(before, newest))
  }, [newest])

  const all = loaded?.bounties ?? []
  const found = applyFilter(all, filter, following, { hidden, accounts: mine })
  const open = found.filter((bounty) => bounty.status === 'Open')
  const filtered = narrows(filter)
  const away = all.filter(({ id }) => hidden.includes(id)).length

  return (
    <Page
      title="The board"
      lead="Contracts with a reward on them. Break the rule in a fresh copy of the contract, and the network pays you."
    >
      {loaded && loaded.newest > 0 && <Filters filter={filter} onChange={setFilter} found={found} all={all.length} />}
      <section className="stack">
        <h2 ref={heading} tabIndex={-1} className="target">
          Open bounties
        </h2>
        <p className="board-note">
          An open bounty means only that nobody has broken this rule here yet. It doesn’t mean the contract is safe. An
          attempt is an attack recorded on chain, whether or not it worked. One person can make several.
        </p>
        {open.length > 0 && (
          <div className="row">
            <span className="row board-sum">
              {open.length === 1 ? '1 bounty' : `${open.length} bounties`} with
              {sums(open).map(({ token, sum }) => (
                <Reward key={token} amount={sum} token={token} />
              ))}
            </span>
            <Button quiet onClick={() => (window.location.hash = to.bounty(open[Math.floor(Math.random() * open.length)]!.id))}>
              Pick one for me
            </Button>
            <Button quiet aria-pressed={table} onClick={() => setTable(!table)}>
              As a table
            </Button>
          </div>
        )}
        {(away > 0 || filter.hidden) && (
          <p className="row board-note">
            {away === 1 ? 'You have hidden 1 bounty.' : `You have hidden ${away} bounties.`}
            <Button quiet onClick={() => setFilter({ ...filter, hidden: !filter.hidden })}>
              {filter.hidden ? 'Leave them out' : 'Show hidden ones too'}
            </Button>
          </p>
        )}
        {open.length > 0 && table && <Compact bounties={open} mine={mine} />}
        {open.length > 0 && !table && (
          <ul className="board-open">
            {open.map((bounty) => (
              <OpenBounty key={bounty.id} bounty={bounty} isNew={seenBefore > 0 && bounty.id > seenBefore}
                mine={mine}
                hidden={hidden.includes(bounty.id)}
                onHide={() => setHidden((now) => (now.includes(bounty.id) ? now.filter((n) => n !== bounty.id) : [...now, bounty.id]))}
              />
            ))}
          </ul>
        )}
        {loaded && filtered && open.length === 0 && <p>No open bounty fits your choice.</p>}
        {loaded && (
          <p ref={range} tabIndex={-1} className="board-note target" role="status">
            {rangeText(loaded, all.filter((bounty) => bounty.status === 'Open').length)}
          </p>
        )}
        {loaded && (
          <div className="row">
            <span className="board-note">Read at {loaded.at.toLocaleTimeString('en-GB')}. It is read again every 20 seconds.</span>
            <Button quiet busy={busy} onClick={refreshNow}>
              Read it now
            </Button>
          </div>
        )}
        {busy && !loaded && <Spinner label="Reading the bounties from testnet" />}
        <Failed title="The bounties couldn’t be read" failure={failed} />
        {(failed || (loaded && loaded.oldest > 1)) && (
          <Button quiet busy={busy} onClick={loadOlder}>
            {failed ? 'Try again' : 'Look at older bounties'}
          </Button>
        )}
        {loaded?.newest === 0 && (
          <ButtonLink href={to.open}>
            Open the first bounty
          </ButtonLink>
        )}
      </section>
      <Compare all={all} />
      <ClosedList status="Broken" bounties={found} />
      <ClosedList status="Withdrawn" bounties={found} />
    </Page>
  )
}

function rangeText({ bounties, newest, oldest }: Loaded, open: number): string {
  if (newest === 0) return 'Nobody has opened a bounty yet.'
  const missing = newest - oldest + 1 - bounties.length
  return [
    open === 0 && 'None of these is open right now.',
    oldest === 1 ? `This covers all ${newest} bounties ever opened.` : `This covers bounties ${newest} to ${oldest}.`,
    missing > 0 && `${missing} of them couldn’t be read. The network archives a bounty that nobody has touched for about 90 days.`,
  ]
    .filter(Boolean)
    .join(' ')
}
