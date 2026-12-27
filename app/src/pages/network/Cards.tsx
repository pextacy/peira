import { readPace, readReserves } from '../../chain'
import { to } from '../../router'
import { Button, Card, Facts, Notice, Spinner, units } from '../../ui'
import { allBounties } from '../shared/everything'
import { Failed } from '../shared/failure'
import { useLoad } from '../shared/load'
import { byContract, byRule, type Group } from './activity'

const seconds = (n: number) => `${n.toLocaleString('en-US', { maximumFractionDigits: 1 })} seconds`

/** How fast ledgers follow each other, and what priority costs. */
export function Pace() {
  const { value, failed, busy, again } = useLoad(readPace)
  return (
    <Card title="Speed and fees now">
      {!value && !failed && <Spinner label="Measuring" />}
      <Failed title="The speed couldn’t be read" failure={failed} />
      {value && (
        <>
          <Facts
            items={[
              ['One ledger', `${seconds(value.seconds)} on average, over the last 50`],
              ['The newest', value.since < 1 ? 'Closed just now' : `Closed ${seconds(value.since)} ago`],
              ['Priority', `${units(BigInt(value.usualFee))} XLM is usual for contract calls, ${units(BigInt(value.highestFee))} XLM was the most lately`],
            ]}
          />
          <p className="small muted">
            {value.seconds > 10 || value.since > 30
              ? 'That is slower than usual, so a seal and a strike take longer.'
              : 'A seal counts from the next ledger on, so a strike can follow after about two of them.'}{' '}
            Priority comes on top of the fee for the work itself.
          </p>
        </>
      )}
      <Button quiet busy={busy} onClick={again}>
        Measure again
      </Button>
    </Card>
  )
}

/** The promise behind every bounty: the reward is there. */
export function Reserves() {
  const { value, failed, busy, again } = useLoad(readReserves)
  const short = value?.some(({ holds, owes }) => holds < owes)
  return (
    <Card title="Are the rewards really there?">
      <p className="muted small">Adds up the rewards of all open bounties, and asks the tokens how much the arena holds.</p>
      {!value && !failed && <Spinner label="Adding up the rewards" />}
      <Failed title="It couldn’t be added up" failure={failed} />
      {value && (
        <>
          <Notice kind={short ? 'error' : 'done'} title={short ? 'The arena holds less than it owes' : 'Every open reward is covered'} />
          <div className="table-box">
            <table>
              <thead>
                <tr>
                  <th scope="col">Token</th>
                  <th scope="col">Owed</th>
                  <th scope="col">Held</th>
                </tr>
              </thead>
              <tbody>
                {value.map(({ token, holds, owes }) => (
                  <tr key={token}>
                    <th scope="row">{token}</th>
                    <td>{units(owes)}</td>
                    <td>{units(holds)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <Button quiet busy={busy} onClick={again}>
        Add up again
      </Button>
    </Card>
  )
}

/** The same bounties, counted by contract and by rule. */
export function Groups() {
  const { value } = useLoad(allBounties) // The card with the totals says if this fails.
  if (!value?.length) return null
  return (
    <Card title="Which contracts, which rules">
      <Table title="Contract" groups={byContract(value).slice(0, 12)} />
      <Table title="Rule" groups={byRule(value)} />
    </Card>
  )
}

const Table = ({ title, groups }: { title: string; groups: Group[] }) => (
  <div className="table-box" tabIndex={0} role="region" aria-label={`Bounties by ${title.toLowerCase()}`}>
    <table className="small">
      <thead>
        <tr>
          {[title, 'Bounties', 'Open', 'Broken', 'Attempts'].map((name) => (
            <th key={name} scope="col">
              {name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {groups.map(({ name, hash, bounties, open, broken, attempts }) => (
          <tr key={hash ?? name}>
            <th scope="row">{hash ? <a href={`${to.board}?q=${hash}`}>{name}</a> : name}</th>
            <td>{bounties}</td>
            <td>{open}</td>
            <td>{broken}</td>
            <td>{attempts}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
)
