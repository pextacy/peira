import { type Bounty, exampleOf, titleOf, tokenSymbol } from '../../chain'
import { to } from '../../router'
import { WatchButton } from '../shared/watch'
import { AddressLink, Button, date, Reward, ruleText, short, StatusTag } from '../../ui'
import { CompareBox } from './Compare'
import { Marks } from './Marks'

/** `isNew`: opened since the last visit on this device. `tools`: with the ways to compare and hide it. */
export function OpenBounty({ bounty, isNew, mine, tools, hidden, onHide }: { bounty: Bounty; isNew: boolean; mine: readonly string[]; tools: boolean; hidden: boolean; onHide: () => void }) {
  const { id, offer, attempts, leavesAt } = bounty
  return (
    <li className="board-row">
      <div className="board-what">
        <h3>
          <a href={to.bounty(id)}>Bounty {id}</a>
          {isNew && <span className="board-new">New since your last visit</span>}
        </h3>
        <Marks bounty={bounty} mine={mine} />
        <p>
          <span className="muted">Rule:</span> {ruleText(offer.rule)}
        </p>
        <p className="board-note">
          {contractName(offer.target)}, posted by <AddressLink address={offer.sponsor} />
        </p>
        {leavesAt > 0 && (
          <p className="board-note">
            <StatusTag status="Open" leaving />.{' '}
            {leavesAt * 1000 > Date.now()
              ? `The sponsor can take the reward back from ${date(leavesAt)}. Until then an attack still counts.`
              : 'The sponsor can take the reward back at any moment. Until that happens an attack still counts.'}
          </p>
        )}
      </div>
      <div className="board-stakes">
        <Reward big amount={offer.reward} token={tokenSymbol(offer.token)} />
        <span className="board-note">{attemptsText(attempts)}</span>
        <WatchButton id={id} />
        {(tools || hidden) && (
          <span className="board-small">
            <CompareBox id={id} />
            <Button quiet aria-label={hidden ? `Bring bounty ${id} back` : `Hide bounty ${id}`} onClick={onHide}>
              {hidden ? 'Bring back' : 'Hide'}
            </Button>
          </span>
        )}
      </div>
    </li>
  )
}

export function attemptsText(attempts: number): string {
  if (attempts === 0) return 'No attempts yet'
  return attempts === 1 ? '1 attempt' : `${attempts.toLocaleString('en')} attempts`
}

/** The planted bugs go by their title. "The vault, repaired" doesn't: here that would sound like a promise. */
function contractName(hash: string): string {
  const example = exampleOf(hash)
  if (example) return example.name === 'fixed' ? `Contract code ${short(hash)}` : `Peira’s practice contract “${example.title}”`
  return titleOf(hash) ?? `Contract code ${short(hash)}`
}
