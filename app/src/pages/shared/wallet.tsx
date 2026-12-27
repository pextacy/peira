import { useEffect, useId, useRef } from 'react'
import { type Account, listWallets, PeiraError, type Wallet } from '../../chain'
import { Button, Spinner } from '../../ui'
import { Failed, useAction } from './failure'
import { kept, useKept } from './kept'
import { useLoad } from './load'

interface Request {
  resolve(account: Account): void
  reject(reason: Error): void
}

const connected = kept<Account | null>('wallet', null)
/** Whoever waits for a wallet. The picker is open for as long. */
const asking = kept<Request | null>('wallet:asking', null)

const cancel = () => asking.get()?.reject(new PeiraError('You closed the list of wallets without choosing one.'))
window.addEventListener('hashchange', cancel)

/** The visitor's own wallet, the same one on every page. A page that uses this also shows a `WalletPicker`. */
export function useWallet() {
  const [wallet] = useKept(connected)
  async function connect() {
    const opener = document.activeElement
    const card = opener?.closest('section')
    try {
      const account = await new Promise<Account>((resolve, reject) => asking.set({ resolve, reject }))
      connected.set(account)
      return account
    } finally {
      asking.set(null)
      // Back to the button, once the page has drawn it again, or to the card it was in.
      setTimeout(() => {
        const back = [opener, card, document.querySelector('main')].find((e) => e?.isConnected && !e.matches(':disabled'))
        if (!(back instanceof HTMLElement) || document.activeElement !== document.body) return
        if (back === card) back.tabIndex = -1
        back.focus({ preventScroll: true })
      }, 100)
    }
  }
  return { wallet, connect }
}

/** Peira forgets the wallet. What the wallet itself remembers is up to the wallet. */
export const disconnect = () => connected.set(null)

/** The list of wallets, while somebody is asked to choose one. */
export function WalletPicker() {
  const [request] = useKept(asking)
  return request && <Picker onChosen={request.resolve} />
}

function Picker({ onChosen }: { onChosen: (account: Account) => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const title = useId()
  const { value: wallets, failed, again } = useLoad(listWallets)
  const { busy, failed: refused, run } = useAction()

  // The browser keeps the focus inside, and closes it with Escape.
  useEffect(() => {
    const box = dialog.current!
    box.showModal()
    return () => box.close()
  }, [])
  // At the start, and again when a wallet refused, because the pressed button was switched off.
  useEffect(() => heading.current?.focus(), [refused])

  const choose = (wallet: Wallet) => run(wallet.name, async () => onChosen(await wallet.connect()))
  const missing = wallets?.filter((wallet) => !wallet.available) ?? []

  return (
    <dialog ref={dialog} className="dialog" aria-labelledby={title} onClose={() => dialog.current?.open || cancel()}>
      <div className="stack">
        <h2 id={title} ref={heading} tabIndex={-1} className="target">
          Connect a wallet
        </h2>
        <p className="muted">Set it to testnet first. Peira never sees your secret key.</p>
        {!wallets && !failed && <Spinner label="Looking for wallets" />}
        <Failed title="The wallets couldn’t be loaded" failure={failed}>
          <Button quiet onClick={again}>
            Try again
          </Button>
        </Failed>
        {wallets
          ?.filter((wallet) => wallet.available)
          .map((wallet) => (
            <Button key={wallet.name} quiet busy={busy === wallet.name} disabled={busy !== null} onClick={() => choose(wallet)}>
              {wallet.name === 'Varial' ? 'Varial (formerly Freighter)' : wallet.name}
            </Button>
          ))}
        {busy && <Spinner label={`Waiting for ${busy}`} />}
        <Failed title="The wallet didn’t connect" failure={refused} />
        {missing.length > 0 && (
          <p className="small muted">
            Not found in this browser:{' '}
            {missing.map(({ name, url }, i) => (
              <span key={name}>
                {i > 0 && ', '}
                <a href={url} target="_blank" rel="noreferrer">
                  {name === 'Varial' ? 'Varial (formerly Freighter)' : name}
                </a>
              </span>
            ))}
            . The links open their websites in a new tab.
          </p>
        )}
        <Button quiet onClick={cancel}>
          Cancel
        </Button>
      </div>
    </dialog>
  )
}
