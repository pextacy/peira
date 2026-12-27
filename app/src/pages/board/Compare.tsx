import { type Bounty, exampleOf, tokenSymbol } from '../../chain'
import { to } from '../../router'
import { Button, coins, Reward, ruleText, short, StepList } from '../../ui'
import { kept, useKept } from '../shared/kept'
import { attemptsText } from './OpenBounty'

const MOST = 3
const chosen = kept<number[]>('compare', [], { reload: true })

export function CompareBox({ id }: { id: number }) {
  const [list, set] = useKept(chosen)
  const on = list.includes(id)
  return (
    <label className="check small">
      <input
        type="checkbox"
        checked={on}
        disabled={!on && list.length >= MOST}
        aria-label={`Compare bounty ${id}`}
        onChange={() => set((now) => (on ? now.filter((n) => n !== id) : [...now, id]))}
      />
      Compare
    </label>
  )
}

/** Up to three bounties beside each other. */
export function Compare({ all }: { all: Bounty[] }) {
  const [list, set] = useKept(chosen)
  const found = list.flatMap((id) => all.find((bounty) => bounty.id === id) ?? [])
  if (found.length === 0) return null
  return (
    <section className="stack" aria-label="Comparison">
      <h2>Side by side</h2>
      {found.length === 1 && <p className="board-note">Choose one or two more to compare them with bounty {found[0]!.id}.</p>}
      {found.length > 1 && (
        <div className="table-box" tabIndex={0} role="region" aria-label="The chosen bounties beside each other">
          <table className="board-compare">
            <thead>
              <tr>
                <td />
                {found.map(({ id }) => (
                  <th key={id} scope="col">
                    <a href={to.bounty(id)}>Bounty {id}</a>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(
                [
                  ['Reward', ({ offer }) => <Reward amount={offer.reward} token={tokenSymbol(offer.token)} />],
                  ['Rule', ({ offer }) => ruleText(offer.rule)],
                  ['Contract', ({ offer }) => exampleOf(offer.target)?.title ?? short(offer.target)],
                  ['Attempts', ({ attempts }) => attemptsText(attempts)],
                  ['Starting coins', ({ offer }) => coins(offer.purse)],
                  ['The victim', ({ offer }) => (offer.setup.length ? <StepList steps={offer.setup} /> : 'Does nothing')],
                  ['Notice', ({ leavesAt }) => (leavesAt ? 'Given' : 'None')],
                ] as [string, (bounty: Bounty) => React.ReactNode][]
              ).map(([name, cell]) => (
                <tr key={name}>
                  <th scope="row">{name}</th>
                  {found.map((bounty) => (
                    <td key={bounty.id}>{cell(bounty)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div>
        <Button quiet onClick={() => set([])}>
          Stop comparing
        </Button>
      </div>
    </section>
  )
}
