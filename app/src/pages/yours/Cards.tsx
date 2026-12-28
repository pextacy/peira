import { useCallback, useState } from 'react'
import { type Account, canKeep, type Deed, isAccount, lastDeeds, parseAmount, PeiraError, removeFromDevice, sendXlm, throwaway } from '../../chain'
import { to } from '../../router'
import { addressNames, AddressLink, ago, Button, date, Field, Fold, FileButton, Notice, saveFile, Spinner, TxLink } from '../../ui'
import { readSmall } from '../shared/AttackTools'
import { Failed, failure, useAction } from '../shared/failure'
import { useKept } from '../shared/kept'
import { useLoad } from '../shared/load'
import { paying } from './atWork'
import { keepItems, keptParts, names, readDevice, writeDevice } from './device'

const did: Record<string, string> = { open: 'opened', seal: 'sealed an attack on', strike: 'struck', announce: 'gave notice for', withdraw: 'withdrew' }

/** The last transactions of an account, whatever they were. */
export function Deeds({ address, who }: { address: string; who: string }) {
  const [open, setOpen] = useState(false)
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Last transactions of your {who}</summary>
      {open && <DeedList address={address} />}
    </details>
  )
}

function DeedList({ address }: { address: string }) {
  const { value: deeds, failed, again } = useLoad(useCallback(() => lastDeeds(address), [address]))
  const text = ({ func }: Deed) => {
    if (!func) return 'Something outside the arena'
    const word = did[func] ?? `called ${func}`
    return `${word[0]!.toUpperCase()}${word.slice(1)}${func === 'open' ? ' a bounty' : ''}`
  }
  if (failed) {
    return (
      <Failed title="The transactions couldn’t be read" failure={failed}>
        <Button quiet onClick={again}>
          Try again
        </Button>
      </Failed>
    )
  }
  if (!deeds) return <Spinner label="Asking Horizon" />
  if (deeds.length === 0) return <p className="muted small">None yet.</p>
  return (
    <ul className="tools-list small">
      {deeds.map((deed) => (
        <li key={deed.tx}>
          <span>
            {text(deed)} {deed.bounty !== null && <a href={to.bounty(deed.bounty)}>bounty {deed.bounty}</a>}
            {!deed.worked && <strong>, but it failed</strong>}
          </span>
          <span>
            <span className="muted" title={date(deed.at)}>
              {ago(deed.at)}
            </span>{' '}
            <TxLink hash={deed.tx} />
          </span>
        </li>
      ))}
    </ul>
  )
}

/** Test XLM from one of the accounts to any other. */
export function Send({ wallet }: { wallet: Account | null }) {
  const [from, setFrom] = useState('hunter')
  const [target, setTarget] = useState('')
  const [text, setText] = useState('10')
  // Kept, so that a look at another page neither offers the button again too early nor loses the result.
  const [{ busy, tx, failed }, setPaying] = useKept(paying)
  // The wallet may have been disconnected after it was chosen.
  const sender = from === 'wallet' && !wallet ? 'hunter' : from
  const amount = parseAmount(text)
  const address = target.trim()
  return (
    <Fold title="Send XLM" open={busy || Boolean(tx ?? failed)}>
      <p className="small muted">For example from a throwaway account to your wallet, or to somebody who needs some to begin.</p>
      <form
        className="stack"
        onSubmit={async (event) => {
          event.preventDefault()
          if (!amount || !isAccount(address)) return
          setPaying({ busy: true })
          try {
            const tx = await sendXlm(sender === 'wallet' ? wallet! : throwaway(sender as 'hunter' | 'sponsor'), address, amount)
            setPaying({ busy: false, tx })
          } catch (error) {
            setPaying({ busy: false, failed: failure(error) })
          }
        }}
      >
        <Field label="From">
          {(p) => (
            <select {...p} value={sender} onChange={(e) => setFrom(e.target.value)}>
              <option value="hunter">Your hunter</option>
              <option value="sponsor">Your sponsor</option>
              {wallet && <option value="wallet">Your wallet</option>}
            </select>
          )}
        </Field>
        <Field label="To this account" error={address && !isAccount(address) ? 'The address of an account starts with G and has 56 characters.' : undefined}>
          {(p) => <input {...p} value={target} autoComplete="off" spellCheck={false} onChange={(e) => setTarget(e.target.value)} />}
        </Field>
        <Field label="Amount in XLM" error={amount ? undefined : 'Enter an amount above 0, for example 10.'}>
          {(p) => <input {...p} value={text} inputMode="decimal" autoComplete="off" onChange={(e) => setText(e.target.value)} />}
        </Field>
        <div>
          <Button quiet type="submit" busy={busy} disabled={!amount || !isAccount(address)}>
            Send it
          </Button>
        </div>
      </form>
      {tx && (
        <Notice kind="done" title="Sent">
          <TxLink hash={tx} />
        </Notice>
      )}
      <Failed title={failed?.tx ? 'The network didn’t confirm it. Look it up before you send again' : 'Nothing was sent'} failure={failed} />
    </Fold>
  )
}

export function Names() {
  const [all, set] = useKept(addressNames)
  const [address, setAddress] = useState('')
  const [name, setName] = useState('')
  const fine = /^[GC][A-Z2-7]{55}$/.test(address.trim())
  return (
    <Fold title="Names for addresses">
      <p className="small muted">Peira then shows the name instead of the address, everywhere. Only you see it.</p>
      {Object.keys(all).length > 0 && (
        <ul className="tools-list">
          {Object.entries(all).map(([known, called]) => (
            <li key={known}>
              <AddressLink address={known} />
              <Button quiet aria-label={`Forget the name ${called}`} onClick={() => set(({ [known]: _, ...others }) => others)}>
                Forget
              </Button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault()
          if (!fine || !name.trim()) return
          set((now) => ({ ...now, [address.trim()]: name.trim() }))
          setAddress('')
          setName('')
        }}
      >
        <Field label="Address to name" error={address.trim() && !fine ? 'An address starts with G or C and has 56 characters.' : undefined}>
          {(p) => <input {...p} value={address} autoComplete="off" spellCheck={false} onChange={(e) => setAddress(e.target.value)} />}
        </Field>
        <Field label="Name for it">{(p) => <input {...p} value={name} maxLength={40} autoComplete="off" onChange={(e) => setName(e.target.value)} />}</Field>
        <div>
          <Button quiet type="submit" disabled={!fine || !name.trim()}>
            Add the name
          </Button>
        </div>
      </form>
    </Fold>
  )
}

/** Notes, names, saved attacks and settings: to another device, or away from this one. */
export function Device({ working }: { working: boolean }) {
  const [file, setFile] = useState<Record<string, unknown> | null>(null)
  const [clearing, setClearing] = useState(false)
  const { failed, run } = useAction()
  const here = keptParts()
  // Everything in memory is about the old values, so the page begins again.
  const begin = (change: () => void) =>
    run('change', async () => {
      if (!canKeep('device')) throw new PeiraError('This browser doesn’t let Peira keep anything, so this can’t be done here.')
      change()
      window.location.reload()
    })
  return (
    <Fold title="Kept on this device">
      <p>{here.length ? `${here.join(', ')}.` : 'Nothing yet.'}</p>
      <p className="small muted">Your accounts and sealed attacks aren’t part of this. They belong to the tab, and to their own backup.</p>
      <div className="row">
        <Button quiet disabled={!here.length} onClick={() => saveFile('peira-device.json', writeDevice(), 'application/json')}>
          Save it to a file
        </Button>
        <FileButton
          accept=".json,application/json"
          disabled={working}
          onFile={(chosen) =>
            run('read', async () => {
              setFile(null)
              setFile(readDevice(await readSmall(chosen, 10_000_000)))
            })
          }
        >
          Load it from a file
        </FileButton>
        <Button quiet disabled={!here.length || working} onClick={() => setClearing(true)}>
          Delete it
        </Button>
      </div>
      {working && <p className="small muted">Something is being sent. You can load or delete this when that has finished.</p>}
      <Failed title={failed?.at === 'change' ? 'Not changed' : 'Not loaded'} failure={failed} />
      {file && (
        <Notice title="Replace what this device keeps?">
          <p>The file brings: {names(file).join(', ') || 'nothing'}. The same things that are here now are replaced.</p>
          <div className="row">
            <Button quiet disabled={working} onClick={() => begin(() => keepItems(file))}>
              Use the file
            </Button>
            <Button quiet onClick={() => setFile(null)}>
              Leave it as it is
            </Button>
          </div>
        </Notice>
      )}
      {clearing && (
        <Notice title="Delete all of this?">
          <p>Notes, names, saved attacks and settings are gone then, unless you save them first. Your accounts stay.</p>
          <div className="row">
            <Button quiet disabled={working} onClick={() => begin(removeFromDevice)}>
              Delete all of it
            </Button>
            <Button quiet onClick={() => setClearing(false)}>
              Don’t delete it
            </Button>
          </div>
        </Notice>
      )}
    </Fold>
  )
}
