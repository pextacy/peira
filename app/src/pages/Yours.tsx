import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import {
  allSealed, balanceOf, type Backup, type Bounty, canKeep, forgetPaid, forgetSealed, fund, isLocked, listTrials, lockText, newAccounts, PeiraError, readBackup, restore, throwaway,
  THROWAWAY_WARNING, TOKENS, tokenSymbol, type Trial, unlockText, writeBackup,
} from '../chain'
import { to } from '../router'
import { AddressLink, Button, Card, CopyButton, date, Facts, Field, FileButton, Fold, Notice, Page, Reward, saveFile, Spinner, StatusTag, units } from '../ui'
import { myHunters, rememberHunter } from './bounty/memory'
import { readSmall } from './shared/AttackTools'
import { allBounties, forgetBounties } from './shared/everything'
import { Failed, useAction } from './shared/failure'
import { useKept } from './shared/kept'
import { useLoad } from './shared/load'
import { disconnect, useWallet, WalletPicker } from './shared/wallet'
import { watched } from './shared/watch'
import { useAtWork, useSealed } from './yours/atWork'
import { Deeds, Device, Names, Send } from './yours/Cards'

export default function Yours() {
  const { wallet, connect } = useWallet()
  const connecting = useAction()
  /** How often something that was being sent has ended. The balances are read again then. */
  const [ended, setEnded] = useState(0)
  const sponsor = throwaway('sponsor').address
  const address = wallet?.address
  const load = useCallback(async () => {
    const all = await allBounties()
    const hunters = [...myHunters(), ...(address ? [address] : [])]
    const trials = await listTrials(all.filter((b) => b.status === 'Broken').map((b) => b.id))
    forgetPaid(trials)
    return {
      all,
      opened: all.filter((b) => b.offer.sponsor === sponsor || b.offer.sponsor === address),
      won: all.filter((b) => hunters.includes(trials.get(b.id)?.hunter ?? '')),
      trials,
    }
  }, [sponsor, address])
  const { value, failed, busy, again } = useLoad(load)

  // A payment from here, or what was started on another page, can end while this one is open.
  const working = useAtWork(value?.all)
  const wasWorking = useRef(working)
  useEffect(() => {
    if (wasWorking.current && !working) {
      forgetBounties()
      void again()
      setEnded((n) => n + 1)
    }
    wasWorking.current = working
  }, [working])

  return (
    <Page title="Yours" lead="The accounts of this tab, and what you did with them. If you use a wallet, connect it to see its bounties too.">
      <div className="split">
        <div className="stack">
          <Waiting all={value?.all} />
          <Card title="Bounties you opened">
            <Lines value={value && value.opened} busy={busy} empty={<>None with these accounts. <a href={to.open}>Open a bounty</a>, for example with one of the practice contracts.</>}>
              {(bounty) => (
                <>
                  <StatusTag status={bounty.status} leaving={bounty.leavesAt > 0} />
                  {bounty.status === 'Open' && bounty.leavesAt > 0 && <span className="small muted"> You can take the reward back from {date(bounty.leavesAt)}</span>}
                </>
              )}
            </Lines>
          </Card>
          <Card title="Bounties you broke">
            <Won value={value} busy={busy} />
          </Card>
          <Watching all={value?.all} busy={busy} />
          <Failed title="The bounties couldn’t be read" failure={failed}>
            <Button quiet busy={busy} onClick={again}>
              Try again
            </Button>
          </Failed>
          <Card title="Your wallet">
            {wallet ? (
              <p>
                Connected: <AddressLink address={wallet.address} />
              </p>
            ) : (
              <p className="muted">None connected. You need one only for your own account.</p>
            )}
            {wallet && <Deeds address={wallet.address} who="wallet" />}
            <div className="row">
              <Button quiet busy={connecting.busy !== null} onClick={() => connecting.run('connect', connect)}>
                {wallet ? 'Connect another wallet' : 'Connect a wallet'}
              </Button>
              {wallet && (
                <Button quiet onClick={disconnect}>
                  Disconnect it
                </Button>
              )}
            </div>
            <Failed title="No wallet connected" failure={connecting.failed} />
          </Card>
          <Send wallet={wallet} />
          <Names />
          <Device working={working} />
        </div>
        <div className="stack">
          <Card title="Throwaway accounts">
            <Money key={`sponsor ${ended}`} role="sponsor" />
            <Money key={`hunter ${ended}`} role="hunter" />
            <p className="small muted">{THROWAWAY_WARNING}</p>
          </Card>
          <BackupCard working={working} />
        </div>
      </div>
      <WalletPicker />
    </Page>
  )
}

function Lines({ value, busy, empty, children }: { value?: Bounty[]; busy: boolean; empty: ReactNode; children: (bounty: Bounty) => ReactNode }) {
  if (!value) return busy ? <Spinner label="Looking through the bounties" /> : <p className="muted">Couldn’t be read.</p>
  if (value.length === 0) return <p className="muted">{empty}</p>
  return (
    <ul className="tools-list">
      {value.map((bounty) => (
        <li key={bounty.id}>
          <span>
            <a href={to.bounty(bounty.id)}>Bounty {bounty.id}</a> {children(bounty)}
          </span>
          <Reward amount={bounty.offer.reward} token={tokenSymbol(bounty.offer.token)} paid={bounty.status === 'Broken'} />
        </li>
      ))}
    </ul>
  )
}

function Won({ value, busy }: { value?: { won: Bounty[]; trials: Map<number, Trial> }; busy: boolean }) {
  const sums = Object.values(TOKENS).flatMap((token) => {
    const sum = value?.won.filter((b) => b.offer.token === token).reduce((all, b) => all + b.offer.reward, 0n) ?? 0n
    return sum > 0n ? [{ token, sum }] : []
  })
  return (
    <>
      <Lines value={value?.won} busy={busy} empty={<>None with these accounts yet. <a href={to.home}>Break the vault</a> in half a minute, or <a href={to.levels}>find a bug yourself</a>.</>}>
        {({ id }) => <a href={to.trial(id)}>See the trial</a>}
      </Lines>
      {sums.length > 0 && (
        <p className="row">
          Paid to you:
          {sums.map(({ token, sum }) => (
            <Reward key={token} amount={sum} token={tokenSymbol(token)} paid />
          ))}
        </p>
      )}
    </>
  )
}

/** Attacks that were sealed but not paid, on every bounty. A forgotten one is of no use to anybody. */
function Waiting({ all }: { all?: Bounty[] }) {
  const attacks = useSealed()
  const [leaving, setLeaving] = useState<string | null>(null)
  if (attacks.length === 0) return null
  return (
    <Card title="Sealed, but not paid yet">
      <ul className="tools-list">
        {attacks.map((attack) => {
          const { id, fingerprint, steps, sealLedger } = attack
          const status = all?.find((bounty) => bounty.id === id)?.status
          return (
            <li key={fingerprint}>
              <span>
                <a href={to.bounty(id)}>Bounty {id}</a> <span className="muted">{steps.map((step) => step.func).join(', ')}</span>
              </span>
              <span className="small">{status && (status === 'Open' ? (sealLedger === null ? 'The seal isn’t confirmed' : 'Still open: go there to strike') : `Too late, it is ${status.toLowerCase()}`)}</span>
              {leaving !== fingerprint ? (
                <Button quiet aria-label={`Discard the attack on bounty ${id}`} onClick={() => setLeaving(fingerprint)}>
                  Discard
                </Button>
              ) : (
                <span className="row small">
                  Without its steps the seal is worth nothing.
                  <Button
                    quiet
                    onClick={() => {
                      forgetSealed(attack)
                      setLeaving(null)
                    }}
                  >
                    Discard it for good
                  </Button>
                  <Button quiet onClick={() => setLeaving(null)}>
                    Keep it
                  </Button>
                </span>
              )}
            </li>
          )
        })}
      </ul>
    </Card>
  )
}

function Watching({ all, busy }: { all?: Bounty[]; busy: boolean }) {
  const [list] = useKept(watched)
  if (list.length === 0) return null
  return (
    <Card title="Bounties you watch">
      <Lines value={all?.filter(({ id }) => list.includes(id))} busy={busy} empty="They aren’t on the network any more.">
        {({ status, leavesAt }) => <StatusTag status={status} leaving={leavesAt > 0} />}
      </Lines>
    </Card>
  )
}

function Money({ role }: { role: 'sponsor' | 'hunter' }) {
  const { address } = throwaway(role)
  const load = useCallback(() => Promise.all([balanceOf(address, TOKENS.XLM), balanceOf(address, TOKENS.USDC)]), [address])
  const { value, failed: unread, busy: reading, again } = useLoad(load)
  const { busy, failed, run } = useAction()
  const [xlm, usdc] = value ?? []
  return (
    <div className="stack">
      <h3>{role === 'sponsor' ? 'Your sponsor' : 'Your hunter'}</h3>
      <p className="row">
        <AddressLink address={address} />
        <CopyButton text={address} label={`Copy the address of your ${role}`} />
      </p>
      {value && (
        <Facts
          items={[
            ['XLM', xlm == null ? 'Not on the network yet' : units(xlm)],
            ['USDC', usdc == null ? 'Can’t hold it yet' : units(usdc)],
          ]}
        />
      )}
      <Failed title="The balances couldn’t be read" failure={unread}>
        <Button quiet busy={reading} onClick={again}>
          Try again
        </Button>
      </Failed>
      {value && xlm == null && (
        <Button
          quiet
          busy={busy !== null}
          onClick={() =>
            run('fund', async () => {
              await fund(address)
              await again()
            })
          }
        >
          Get 10,000 XLM
        </Button>
      )}
      <Deeds address={address} who={role} />
      <Failed title="No money yet" failure={failed} />
    </div>
  )
}

/** Changes the accounts, so everything that this tab has in memory about the old ones has to go. */
function begin(change: () => void) {
  // The reload would bring back nothing, and lose the accounts that are here now.
  if (!canKeep('tab')) throw new PeiraError('This browser doesn’t let Peira keep anything, so this can’t be done here.')
  // Otherwise the bounty's page wouldn't look for what the old hunter has sealed.
  allSealed().forEach(({ hunter }) => rememberHunter(hunter))
  change()
  window.location.reload()
}

/** An attack stays in the tab, but it can only pay the account that sealed it. */
function OldHunter() {
  const own = throwaway('hunter').address
  if (!useSealed().some(({ hunter }) => hunter === own)) return null
  return <p>A sealed attack of yours is still waiting. You can strike with it later from a wallet, but it pays the old hunter, so save a backup first.</p>
}

function BackupCard({ working }: { working: boolean }) {
  const [file, setFile] = useState<Backup | null>(null)
  const [renewing, setRenewing] = useState(false)
  const [password, setPassword] = useState('')
  /** A file that waits for its password. */
  const [locked, setLocked] = useState<string | null>(null)
  const [key, setKey] = useState('')
  const { busy, failed, run } = useAction()

  return (
    <Fold title="Keep them, or start afresh">
      <p>
        A backup holds both accounts and your sealed attacks. With it you can take a reward back or strike after this tab is
        closed.
      </p>
      <p className="small muted">It holds secret keys and attacks that nobody has seen yet. Don’t pass it on, and never send real money to these accounts.</p>
      <Field label="Password for the backup" hint="If you leave it empty, everybody who has the file can use it. Nobody can bring a forgotten password back.">
        {(p) => <input {...p} type="password" value={password} autoComplete="new-password" onChange={(e) => setPassword(e.target.value)} />}
      </Field>
      <div className="row">
        <Button
          quiet
          busy={busy === 'save'}
          onClick={() => run('save', async () => saveFile('peira-backup.json', password ? await lockText(writeBackup(), password) : writeBackup(), 'application/json'))}
        >
          Save a backup
        </Button>
        <FileButton accept=".json,application/json" disabled={working} onFile={(chosen) =>
            run('read', async () => {
              setFile(null)
              setLocked(null)
              const text = await readSmall(chosen, 10_000_000)
              if (isLocked(text)) setLocked(text)
              else setFile(readBackup(text))
            })
          }
        >
          Restore a backup
        </FileButton>
        <Button quiet disabled={working} onClick={() => setRenewing(true)}>
          New accounts
        </Button>
      </div>
      {working && <p className="small muted">Something is being sent. You can change accounts when that has finished.</p>}
      {locked && (
        <form
          className="tools-name"
          onSubmit={(event) => {
            event.preventDefault()
            void run('unlock', async () => {
              setFile(readBackup(await unlockText(locked, key)))
              setLocked(null)
              setKey('')
            })
          }}
        >
          <Field label="Password of this file">{(p) => <input {...p} type="password" value={key} autoComplete="off" onChange={(e) => setKey(e.target.value)} />}</Field>
          <Button quiet type="submit" busy={busy === 'unlock'} disabled={!key}>
            Unlock it
          </Button>
        </form>
      )}
      <Failed title={failed?.at === 'save' ? 'Not saved' : failed?.at === 'change' ? 'Not changed' : 'Not restored'} failure={failed} />
      {file && (
        <Notice title="Replace the accounts of this tab?">
          <p>
            The backup brings two accounts and {file.sealed.length === 1 ? '1 sealed attack' : `${file.sealed.length} sealed attacks`}. The
            accounts you have here now are lost, unless you save them first.
          </p>
          <OldHunter />
          <div className="row">
            <Button
              quiet
              disabled={working}
              onClick={() =>
                run('change', async () =>
                  begin(() => {
                    restore(file)
                    file.sealed.forEach(({ hunter }) => rememberHunter(hunter))
                  }),
                )
              }
            >
              Replace them
            </Button>
            <Button quiet onClick={() => setFile(null)}>
              Keep the ones here
            </Button>
          </div>
        </Notice>
      )}
      {renewing && (
        <Notice title="Make two new accounts?">
          <p>The old ones are lost, unless you save them first. Rewards that they locked can then only be won, not taken back.</p>
          <OldHunter />
          <div className="row">
            <Button quiet disabled={working} onClick={() => run('change', async () => begin(newAccounts))}>
              Make new ones
            </Button>
            <Button quiet onClick={() => setRenewing(false)}>
              Keep the old ones
            </Button>
          </div>
        </Notice>
      )}
    </Fold>
  )
}
