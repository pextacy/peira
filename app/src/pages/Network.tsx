import { useCallback, useState } from 'react'
import { ARENA, type ArenaEvent, askServers, checkDeployment, type EventKind, recentEvents, tokenSymbol, TOKENS } from '../chain'
import { to } from '../router'
import { AddressLink, ago, Button, Card, CopyButton, date, Facts, Field, Notice, Page, Reward, saveFile, short, Spinner, style, TxLink } from '../ui'
import { eventsCsv, perDay } from './network/activity'
import { Groups, Pace, Reserves } from './network/Cards'
import { allBounties } from './shared/everything'
import { Failed } from './shared/failure'
import { useLoad } from './shared/load'

export default function Network() {
  return (
    <Page title="The network" lead="Whether the network answers, whether the code there is the published one, and what happened in the arena lately.">
      <div className="split">
        <div className="stack">
          <Servers />
          <Activity />
          <Groups />
        </div>
        <div className="stack">
          <Totals />
          <Reserves />
          <Pace />
          <Code />
        </div>
      </div>
    </Page>
  )
}

function Servers() {
  const { value: answers, busy, again } = useLoad(askServers)
  const silent = answers?.filter(({ ms }) => ms === null) ?? []
  return (
    <Card title="Is the network working?">
      {!answers && <Spinner label="Asking the servers" />}
      {answers && (
        <>
          <Notice kind={silent.length ? 'error' : 'done'} title={silent.length ? `No answer from: ${silent.map(({ name }) => name).join(', ')}` : 'Every server answers'}>
            {silent.length > 0 && <p>These servers aren’t part of Peira. Usually it helps to wait a few minutes.</p>}
          </Notice>
          <ul className="network-list">
            {answers.map(({ name, what, ms, note }) => (
              <li key={name}>
                <strong>{name}</strong> <span className="muted small">{what}</span>
                <span>{ms === null ? 'No answer' : `${note}, ${ms.toLocaleString('en-US')} ms`}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      <Button quiet busy={busy} onClick={again}>
        Ask again
      </Button>
    </Card>
  )
}

const happened: Record<EventKind, string> = {
  opened: 'was opened',
  sealed: 'got a sealed attack',
  struck: 'was broken and paid',
  announced: 'got notice from its sponsor',
  withdrawn: 'was withdrawn',
}

/** So many events are read at first. */
const NEWEST = 40
/** And so many are shown. */
const FIRST = 12
/** The server is asked for everything that it still remembers. */
const wholeWeek = async () => ({ complete: true, all: await recentEvents(Infinity) })
const lately = async () => {
  const all = await recentEvents(NEWEST)
  return { complete: all.length < NEWEST, all }
}

function Activity() {
  const [whole, setWhole] = useState(false)
  const [kind, setKind] = useState<EventKind | ''>('')
  const [shown, setShown] = useState(FIRST)
  const { value, failed, busy, again } = useLoad(whole ? wholeWeek : lately)
  const { all, complete } = value ?? {}
  const events = all?.filter((event) => !kind || event.kind === kind)
  return (
    <Card title="Lately in the arena">
      {!events && !failed && <Spinner label="Reading what happened" />}
      <Failed title="The events couldn’t be read" failure={failed} />
      {all && (
        <Field label="Show">
          {(p) => (
            <select {...p} value={kind} onChange={(e) => setKind(e.target.value as EventKind | '')}>
              <option value="">Everything</option>
              <option value="opened">Openings</option>
              <option value="sealed">Sealed attacks</option>
              <option value="struck">Broken and paid</option>
              <option value="announced">Notices</option>
              <option value="withdrawn">Withdrawals</option>
            </select>
          )}
        </Field>
      )}
      {complete && events && <Days events={events} />}
      {all && !complete && events && events.length > 0 && <p className="small muted">Only from the newest {all.length} events.</p>}
      {all && events?.length === 0 && (
        <p>
          {!kind ? 'Nothing in the last week.' : complete ? 'Nothing of this kind.' : `None among the newest ${all.length} events.${whole ? '' : ' Read the whole week to be sure.'}`}
        </p>
      )}
      {events && events.length > 0 && (
        <ol className="network-list network-events">
          {events.slice(0, shown).map(({ kind, bounty, tx, at }) => (
            <li key={`${tx} ${kind}`}>
              <span>
                <a href={to.bounty(bounty)}>Bounty {bounty}</a> {happened[kind] ?? kind}
              </span>
              <span className="muted small" title={date(at)}>
                {ago(at)}
              </span>
              <TxLink hash={tx} />
            </li>
          ))}
        </ol>
      )}
      <div className="row">
        <Button quiet busy={busy} onClick={again}>
          Look again
        </Button>
        {!whole && !complete && (
          <Button quiet disabled={busy} onClick={() => setWhole(true)}>
            Read the whole week
          </Button>
        )}
        {events && events.length > shown && (
          <Button quiet onClick={() => setShown(shown + 100)}>
            Show more
          </Button>
        )}
        {events && events.length > 0 && (
          <Button quiet disabled={busy} onClick={() => saveFile(complete ? 'peira-activity.csv' : 'peira-activity-newest.csv', eventsCsv(events), 'text/csv')}>
            {complete ? 'Save as CSV' : `Save ${events.length === 1 ? 'this one' : `these ${events.length}`} as CSV`}
          </Button>
        )}
      </div>
      <p className="small muted">The server remembers about a week. The board has every bounty that is still on the network.</p>
    </Card>
  )
}

/** One bar for each day. Every bar has its number, so nothing depends on the length alone. */
function Days({ events }: { events: ArenaEvent[] }) {
  const day = (at: number) => new Date(at * 1000).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: style.utc ? 'UTC' : undefined })
  const days = perDay(events, day, Date.now() / 1000)
  const most = Math.max(1, ...days.map(({ count }) => count))
  return (
    <div>
      <h3>For each day</h3>
      <dl className="network-days">
        {days.map(({ day: name, count }) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>
              <span className="network-bar" style={{ width: `${(count / most) * 100}%` }} aria-hidden="true" />
              <span>{count}</span>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

function Totals() {
  const { value: bounties, failed, again } = useLoad(allBounties)
  if (!bounties) {
    return (
      <Card title="All bounties together">
        {!failed && <Spinner label="Adding up" />}
        <Failed title="The bounties couldn’t be read" failure={failed}>
          <Button quiet onClick={again}>
            Try again
          </Button>
        </Failed>
      </Card>
    )
  }
  const sum = (status: string, token: string) =>
    bounties.filter((b) => b.status === status && b.offer.token === token).reduce((all, b) => all + b.offer.reward, 0n)
  const amounts = (status: string, paid?: boolean) => {
    const found = Object.values(TOKENS).filter((token) => sum(status, token) > 0n)
    if (!found.length) return 'Nothing'
    return (
      <span className="row">
        {found.map((token) => (
          <Reward key={token} amount={sum(status, token)} token={tokenSymbol(token)} paid={paid} />
        ))}
      </span>
    )
  }
  const count = (status: string) => bounties.filter((b) => b.status === status).length
  return (
    <Card title="All bounties together">
      <Facts
        items={[
          ['Open', count('Open')],
          ['Broken', count('Broken')],
          ['Withdrawn', count('Withdrawn')],
          ['Attempts', bounties.reduce((all, b) => all + b.attempts, 0).toLocaleString('en-US')],
          ['Locked now', amounts('Open')],
          ['Paid out', amounts('Broken', true)],
        ]}
      />
      <p className="small muted">Most of these are visitors who tried Peira and played both sides.</p>
    </Card>
  )
}

function Code() {
  const { value: checks, failed, again } = useLoad(useCallback(checkDeployment, []))
  const wrong = checks?.filter(({ same }) => !same) ?? []
  return (
    <Card title="Is it the published code?">
      <p className="muted small">
        This reads the code from the network, computes its hash here in your browser, and compares it with the hashes in the
        repository.
      </p>
      <p className="row">
        <AddressLink address={ARENA}>The arena</AddressLink>
        <CopyButton text={ARENA}>Copy its address</CopyButton>
      </p>
      {!checks && !failed && <Spinner label="Comparing the code" />}
      <Failed title="The code couldn’t be compared" failure={failed}>
        <Button quiet onClick={again}>
          Try again
        </Button>
      </Failed>
      {checks && (
        <>
          <Notice kind={wrong.length ? 'error' : 'done'} title={wrong.length ? 'Not all of it matches' : `All ${checks.length} contracts match`} />
          <ul className="network-list">
            {checks.map(({ name, hash, same }) => (
              <li key={name}>
                <strong>{name}</strong> <code title={hash}>{short(hash, 8, 6)}</code>
                <span>{same ? 'Matches' : same === null ? 'Not found' : 'Different'}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  )
}
