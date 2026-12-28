import { useEffect, useRef, useState } from 'react'
import { type Bounty, exampleOf, titleOf, tokenSymbol } from '../../chain'
import { to } from '../../router'
import { Button, Reward } from '../../ui'
import { attemptsText } from './OpenBounty'

/** Every "Try it now" leaves a broken bounty behind, so the list starts short. */
const MORE = 10
const STEP = 5 * MORE

const texts = {
  Broken: { title: 'Broken', note: 'An attack broke the rule, and the reward was paid to the hunter.' },
  Withdrawn: { title: 'Withdrawn', note: 'The sponsor took the reward back, a day or more after announcing it.' },
}

export function ClosedList({ status, bounties }: { status: 'Broken' | 'Withdrawn'; bounties: Bounty[] }) {
  const [shown, setShown] = useState(MORE)
  const firstNew = useRef<HTMLAnchorElement>(null)
  // The button may be gone now, so a keyboard continues at the first bounty it added.
  useEffect(() => firstNew.current?.focus(), [shown])

  const all = bounties.filter((bounty) => bounty.status === status)
  if (all.length === 0) return null

  const broken = status === 'Broken'
  return (
    <section className="stack board-closed">
      <h2>{texts[status].title}</h2>
      <p className="board-note">{texts[status].note}</p>
      <ul>
        {all.slice(0, shown).map(({ id, offer, attempts }, i) => (
          <li key={id}>
            <a ref={i === shown - STEP ? firstNew : undefined} href={broken ? to.trial(id) : to.bounty(id)} aria-label={broken ? `See how bounty ${id} was broken` : undefined}>Bounty {id}</a>
            <span className="board-note">
              {titleOf(offer.target) ?? attemptsText(attempts)}
              {broken && spoiler(offer.target)}
            </span>
            <Reward paid={broken} amount={offer.reward} token={tokenSymbol(offer.token)} />
          </li>
        ))}
      </ul>
      {all.length > shown && (
        <Button quiet onClick={() => setShown(shown + STEP)}>
          Show more {status.toLowerCase()} bounties
        </Button>
      )}
    </section>
  )
}

/** Trials show the whole attack, and three of the contracts are puzzles. */
function spoiler(target: string): string {
  const level = /^level(\d)$/.exec(exampleOf(target)?.name ?? '')?.[1]
  return level ? `, shows a solution of level ${level}` : ''
}
