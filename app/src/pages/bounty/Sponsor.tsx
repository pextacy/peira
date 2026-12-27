import { useState } from 'react'
import { announce, type Bounty, throwaway, withdraw } from '../../chain'
import { Button, Card, date, Notice, TxLink } from '../../ui'
import { forgetBounties } from '../shared/everything'
import { Failed, useAction } from '../shared/failure'
import { useKept } from '../shared/kept'
import { useWallet } from '../shared/wallet'
import { leaving } from '../yours/atWork'

/** Announce, and a day later take the reward back. Only for whoever opened the bounty. */
export function Sponsor({
  bounty,
  now,
  onChange,
}: {
  bounty: Bounty
  /** Unix seconds. */
  now: number
  onChange: () => Promise<unknown>
}) {
  const { id, offer, leavesAt } = bounty
  const { wallet, connect } = useWallet()
  const { busy, failed, run } = useAction()
  const [announced, setAnnounced] = useState<string | null>(null)
  const [sending] = useKept(leaving)
  const own = throwaway('sponsor')
  const account = [own, wallet].find((one) => one?.address === offer.sponsor)

  if (!account) {
    return (
      <details className="bounty-more">
        <summary>Did you open this bounty?</summary>
        <div className="stack">
          <p>With the account that opened it you can take the reward back, one day after you announce it.</p>
          {wallet && <p>The connected wallet is another account.</p>}
          <Button quiet busy={busy !== null} onClick={() => run('connect', connect)}>
            {wallet ? 'Connect another wallet' : 'Connect a wallet'}
          </Button>
          <Failed title="No wallet connected" failure={failed} />
        </div>
      </details>
    )
  }

  const send = (work: () => Promise<{ tx: string }>, then?: (tx: string) => void) =>
    run('send', async () => {
      leaving.set(true)
      const ask = (event: BeforeUnloadEvent) => event.preventDefault()
      window.addEventListener('beforeunload', ask)
      try {
        const { tx } = await work()
        then?.(tx)
      } finally {
        leaving.set(false)
        window.removeEventListener('beforeunload', ask)
        forgetBounties()
        await onChange()
      }
    })

  return (
    <Card title="Your bounty">
      {leavesAt === 0 && (
        <>
          <p>
            You can take the reward back a day after you announce it. Attacks still count until you do. An announcement
            can’t be undone.
          </p>
          <Button quiet busy={busy !== null || sending} onClick={() => send(() => announce(account, id), setAnnounced)}>
            Announce the withdrawal
          </Button>
        </>
      )}
      {announced && (
        <Notice kind="done" title="Announced">
          <p>
            <TxLink hash={announced} />
          </p>
        </Notice>
      )}
      {leavesAt > now && <p>You can take the reward back from {date(leavesAt)}. Attacks still count until you do.</p>}
      {leavesAt > 0 && leavesAt <= now && (
        <>
          <p>The day of notice is over. Until you take the reward back, attacks still count.</p>
          <Button quiet busy={busy !== null || sending} onClick={() => send(() => withdraw(account, id))}>
            Take the reward back
          </Button>
        </>
      )}
      <Failed title="That didn’t work" failure={failed} />
    </Card>
  )
}
