import { type Bounty, exampleOf, tokenSymbol } from '../../chain'
import { to } from '../../router'
import { ruleName, Reward, short } from '../../ui'
import { Marks } from './Marks'

/** The open bounties as one line each. */
export function Compact({ bounties, mine }: { bounties: Bounty[]; mine: readonly string[] }) {
  return (
    <div className="table-box" tabIndex={0} role="region" aria-label="Open bounties as a table">
      <table className="board-table">
        <thead>
          <tr>
            {['Bounty', 'Reward', 'Rule', 'Attempts', 'Contract', ''].map((name) => (
              <th key={name} scope="col">
                {name || <span className="hidden">Yours</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {bounties.map((bounty) => (
            <tr key={bounty.id}>
              <th scope="row">
                <a href={to.bounty(bounty.id)}>{bounty.id}</a>
              </th>
              <td>
                <Reward amount={bounty.offer.reward} token={tokenSymbol(bounty.offer.token)} />
              </td>
              <td>{ruleName(bounty.offer.rule)}</td>
              <td>{bounty.attempts}</td>
              <td>{exampleOf(bounty.offer.target)?.title ?? short(bounty.offer.target)}</td>
              <td>
                <Marks bounty={bounty} mine={mine} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
