import { useEffect, useRef, useState } from 'react'
import { type Bounty, getTrial, tokenSymbol } from '../../chain'
import { to } from '../../router'
import { AddressLink, Arrived, ButtonLink, Card, Reward, TxLink } from '../../ui'
import type { Paid } from './Hunt'
import { myHunters } from './memory'

/** Right after the reward arrived. */
export function PaidCard({ bounty: { id, offer }, paid }: { bounty: Bounty; paid: Paid }) {
  return (
    <Arrived scroll="center">
      <Card title="You broke it. You are paid.">
        <Reward amount={offer.reward} token={tokenSymbol(offer.token)} big paid />
        <p>
          It went to <AddressLink address={paid.hunter} /> in the same transaction that ran your attack and checked the
          rule.
        </p>
        <p className="row">
          <TxLink hash={paid.sealTx}>The seal</TxLink>
          <TxLink hash={paid.strikeTx}>The strike and the payment</TxLink>
        </p>
        <ButtonLink href={to.trial(id)}>See the trial</ButtonLink>
      </Card>
    </Arrived>
  )
}

/**
 * The end of a bounty while its page is open. It takes the focus like `Arrived`, but nobody asked for it:
 * whoever is writing or has a window open keeps the focus, and `onQuiet` has to tell them.
 */
export function ClosedNow({ bounty, onQuiet }: { bounty: Bounty; onQuiet: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (document.activeElement?.matches('input, select, textarea') || document.querySelector('dialog[open]')) return onQuiet()
    box.current?.focus({ preventScroll: true })
    box.current?.scrollIntoView({ block: 'center' })
  }, [])
  return (
    <div ref={box} tabIndex={-1} className="stack target">
      <ClosedCard bounty={bounty} />
    </div>
  )
}

export function ClosedCard({ bounty: { id, status } }: { bounty: Bounty }) {
  const [hunter, setHunter] = useState<string | null>(null)
  useEffect(() => {
    if (status !== 'Broken') return
    // Without the name the card is still right, so a failure needs no message.
    getTrial(id).then((trial) => setHunter(trial?.hunter ?? null), () => {})
  }, [id, status])

  if (status === 'Withdrawn') {
    return (
      <Card title="The sponsor took the reward back">
        <p>
          They gave a day’s notice first. This bounty is closed. That nobody broke the rule here doesn’t prove that the
          contract is safe.
        </p>
        <ButtonLink href={to.board}>See the open bounties</ButtonLink>
      </Card>
    )
  }
  return (
    <Card title={hunter && myHunters().includes(hunter) ? 'You broke this one' : 'Somebody broke this one'}>
      <p>
        The reward was paid{hunter && <> to <AddressLink address={hunter} /></>}, and the bounty is closed. The trial shows
        every step of the attack.
      </p>
      <div className="row">
        <ButtonLink href={to.trial(id)}>See the trial</ButtonLink>
        <ButtonLink quiet href={to.board}>
          See the open bounties
        </ButtonLink>
      </div>
    </Card>
  )
}
