import { useCallback, useEffect, useRef, useState } from 'react'
import { type Account, type Bounty, type OnProgress, sealAttack, type SealedAttack, strikeSealed, throwaway, tokenSymbol } from '../../chain'
import { to } from '../../router'
import { AddressLink, Arrived, Button, Card, Notice, Progress, Reward, StepList, TxLink } from '../../ui'
import { forgetBounties } from '../shared/everything'
import { Failed, type Failure, failure, useAction } from '../shared/failure'
import { kept, useKept } from '../shared/kept'
import { useLoad, useRefresh } from '../shared/load'
import { useWallet } from '../shared/wallet'
import { useWorkbench, Workbench } from '../shared/Workbench'
import { Elsewhere } from './Elsewhere'
import { CommandLine } from './Extras'
import { rememberHunter, waitingAttacks } from './memory'
import { Payee } from './Payee'

export interface Paid {
  hunter: string
  sealTx: string
  strikeTx: string
}

/** What is being sent right now, or where it stopped. */
interface Sending {
  /** A seal from before is only struck. */
  onlyStrike: boolean
  at: 'seal' | 'wait' | 'strike'
  sealTx?: string
  failed?: Failure
}

/** Build an attack, rehearse it, then seal and strike. */
export function Hunt({
  bounty,
  onPaid,
  onChange,
}: {
  bounty: Bounty
  onPaid: (paid: Paid) => void
  /** The bounty may be different now. */
  onChange: () => void
}) {
  const { id, offer } = bounty
  const bench = useWorkbench(String(id), id, offer.target, offer)
  const { value: waiting = [], again: lookForSeals } = useLoad(useCallback(() => waitingAttacks(id), [id]))
  // Kept outside the page, because the sending goes on while the visitor looks at another one.
  const store = useRef(kept<Sending | null>(`sending:${id}`, null)).current
  const [sending, setSending] = useKept(store)
  // Kept here, so that it survives another rehearsal.
  const [payee, setPayee] = useState<Account | null>(null)
  const running = sending !== null && !sending.failed
  const { result } = bench

  // Somebody else may win, or the sponsor may leave, while an attack is being built.
  useRefresh(onChange, !running)

  // It may have been started before this page was opened again.
  const wasRunning = useRef(running)
  useEffect(() => {
    if (wasRunning.current && !running) {
      void lookForSeals()
      onChange()
    }
    wasRunning.current = running
  }, [running])

  async function send(account: Account, sealed?: SealedAttack) {
    const now = store.get()
    if (now && !now.failed) return
    setSending({ onlyStrike: Boolean(sealed), at: sealed ? 'strike' : 'seal', sealTx: sealed?.sealTx })
    const follow: OnProgress = ({ phase, tx }) => {
      if (phase === 'seal' && tx) setSending((now) => now && { ...now, sealTx: tx })
      if (phase === 'strike' || phase === 'wait') setSending((now) => now && { ...now, at: phase })
    }
    // The browser asks before the tab is closed, also while the visitor looks at another page.
    const ask = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', ask)
    try {
      if (!sealed && account.kind === 'wallet') rememberHunter(account.address)
      const attack = sealed ?? (await sealAttack(account, id, bench.steps, follow, { accepted: result?.outside }))
      const { tx } = await strikeSealed(account, attack, follow)
      onPaid({ hunter: attack.hunter, sealTx: attack.sealTx, strikeTx: tx })
      setSending(null)
    } catch (error) {
      setSending((now) => now && { ...now, failed: failure(error) })
    } finally {
      forgetBounties()
      window.removeEventListener('beforeunload', ask)
    }
  }

  const alreadySealed = waiting.some((attack) => JSON.stringify(attack.steps) === JSON.stringify(bench.steps))

  return (
    <>
      {sending && (
        <Arrived key={String(running)} scroll="center">
          <SendingNow sending={sending} />
        </Arrived>
      )}
      {!running &&
        waiting.map((attack) => (
          <Waiting key={attack.fingerprint} attack={attack} onStrike={(account) => send(account, attack)} />
        ))}

      <Workbench bench={bench} locked={running} quiet={waiting.length > 0} />
      {bench.ready && <CommandLine id={id} steps={bench.steps} />}

      {result?.broken && <Elsewhere key={JSON.stringify(result.steps)} bounty={bounty} steps={result.steps} />}

      {result?.broken && !alreadySealed && (
        <Card title="Get paid" aside={<Reward amount={offer.reward} token={tokenSymbol(offer.token)} />}>
          <p>
            First you <strong>seal</strong> the attack: only a fingerprint of it is recorded on Stellar, so nobody
            can read or copy it. A few seconds later you <strong>strike</strong>: the attack is revealed, runs on a fresh copy, and
            the reward arrives in the same transaction.
          </p>
          <p className="muted">
            From then on everyone can read the attack. A seal reserves nothing: if another hunter strikes first, they are
            paid.
          </p>
          {result.outside.length > 0 && <Outside addresses={result.outside} />}
          <p>
            <strong>A strike is public even if it fails, and then somebody else can copy it.</strong> A contract can be
            built to make that happen, even after a good rehearsal. Read its code first.
          </p>
          <p className="muted">
            The network fee of a strike is usually below 1 test XLM. If a contract makes it more than 10, nothing is signed.
          </p>
          <Payee token={offer.token} account={payee} setAccount={setPayee} locked={running}>
            {(account) => (
              <div className="stack">
                {account.kind === 'wallet' && (
                  <p className="small muted">Your wallet asks twice, once for each transaction. Keep this tab open in between.</p>
                )}
                <Button busy={running} onClick={() => send(account)}>
                  {running ? 'Sending' : 'Seal and strike'}
                </Button>
              </div>
            )}
          </Payee>
        </Card>
      )}
    </>
  )
}

function Outside({ addresses }: { addresses: string[] }) {
  return (
    <Notice title="This contract looks at data outside the trial">
      <p>
        Whoever controls that data could make your strike fail on purpose, and then copy the attack. Find out what it is for
        before you seal.
      </p>
      <ul>
        {addresses.map((address) => (
          <li key={address}>
            <AddressLink address={address} />
          </li>
        ))}
      </ul>
    </Notice>
  )
}

function SendingNow({ sending: { onlyStrike, at, sealTx, failed } }: { sending: Sending }) {
  const sealing = at === 'seal' && !sealTx
  const state = failed ? 'failed' : 'now'
  return (
      <Card title={failed ? 'It stopped here' : 'Sending your attack'}>
        <Progress
          items={[
            {
              label: onlyStrike ? 'Sealed earlier' : 'Seal the attack',
              state: sealing ? state : 'done',
              tx: sealTx,
            },
            {
              label: 'Strike and get paid',
              state: sealing ? 'waiting' : state,
              note: at === 'wait' && !failed ? 'Waiting a few seconds. A seal counts once Stellar has moved on to its next round.' : undefined,
            },
          ]}
        />
        <Failed title={sealing ? 'Not sealed' : 'Not paid yet'} failure={failed} />
      </Card>
  )
}

/** An attack that was sealed in this tab but not paid, for example because the page was reloaded or the strike failed. */
function Waiting({ attack, onStrike }: { attack: SealedAttack; onStrike: (account: Account) => void }) {
  const { wallet, connect } = useWallet()
  const connecting = useAction()
  const own = throwaway('hunter')
  // A strike needs no approval by the hunter: whoever sends it, only the sealed account is paid.
  const sender = attack.hunter === own.address ? own : wallet
  return (
    <Card title="Your sealed attack is waiting">
      <p>
        {attack.strikeTx
          ? 'You sealed this attack and sent a strike, but it isn’t confirmed as paid. The attack may be public now, and others can copy it.'
          : 'You sealed this attack but haven’t struck yet.'}{' '}
        The reward goes to <AddressLink address={attack.hunter} />.{' '}
        <TxLink hash={attack.sealTx}>The seal</TxLink>
        {attack.strikeTx && (
          <>
            {' '}
            <TxLink hash={attack.strikeTx}>The strike</TxLink>
          </>
        )}
      </p>
      <StepList steps={attack.steps} />
      <p className="small muted">It is kept in this tab only. Closing the tab loses it, and you would have to seal it again. <a href={to.yours}>Save it to a file</a></p>
      {sender ? (
        <Button onClick={() => onStrike(sender)}>{attack.strikeTx ? 'Strike again' : 'Strike now'}</Button>
      ) : (
        <Button busy={connecting.busy !== null} onClick={() => connecting.run('connect', connect)}>
          Connect a wallet to strike
        </Button>
      )}
      <Failed title="No wallet connected" failure={connecting.failed} />
    </Card>
  )
}
