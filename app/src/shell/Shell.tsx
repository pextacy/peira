// What surrounds every page: settings, shortcuts, the jump to a bounty, and the word that the connection is gone.
import { type FormEvent, useRef, useState, useSyncExternalStore } from 'react'
import { useKept } from '../pages/shared/kept'
import { to } from '../router'
import { Button, Dialog, Field } from '../ui'
import { useShortcuts } from './keys'
import { recent } from './recent'
import { applySettings, settings, type Settings } from './settings'

type Shown = 'jump' | 'keys' | null

const pages: Record<string, [href: string, name: string]> = {
  t: [to.home, 'Try it'],
  l: [to.levels, 'Levels'],
  b: [to.board, 'Board'],
  o: [to.open, 'Open a bounty'],
  y: [to.yours, 'Yours'],
  h: [to.help, 'How it works'],
  n: [to.network, 'Network'],
}

export function useShell() {
  const [shown, setShown] = useState<Shown>(null)
  const afterG = useRef(false)
  useShortcuts((key) => {
    const page = afterG.current ? pages[key.toLowerCase()] : undefined
    afterG.current = key === 'g'
    if (page) window.location.hash = page[0]
    else if (key === '/') setShown('jump')
    else if (key === '?') setShown('keys')
    else return false
    return true
  })

  return { shown, setShown }
}

export function Windows({ shown, setShown }: ReturnType<typeof useShell>) {
  const close = () => setShown(null)
  if (shown === 'jump') return <Jump onClose={close} />
  if (shown === 'keys') return <Keys onClose={close} />
  return null
}

/** A number goes straight to that bounty. Anything else is looked for on the board. */
function Jump({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState('')
  const [wrong, setWrong] = useState(false)
  const [last] = useKept(recent)
  function go(event: FormEvent) {
    event.preventDefault()
    const wanted = text.trim().replace(/^#/, '')
    if (!wanted) return setWrong(true)
    const trial = /^t(?:rial)?\s*#?([1-9]\d{0,9})$/i.exec(wanted)?.[1]
    if (trial) window.location.hash = to.trial(Number(trial))
    else window.location.hash = /^[1-9]\d{0,9}$/.test(wanted) ? to.bounty(Number(wanted)) : `${to.board}?${new URLSearchParams({ q: wanted })}`
    onClose()
  }
  return (
    <Dialog title="Go to a bounty" onClose={onClose}>
      <form className="stack" onSubmit={go}>
        <Field
          label="Number, address or code hash"
          hint="A number opens that bounty, and “trial 1” its trial. An address finds what an account has posted, and a hash finds bounties for that code."
          error={wrong && !text.trim() ? 'Enter something to look for.' : undefined}
        >
          {(p) => <input {...p} value={text} autoFocus autoComplete="off" spellCheck={false} onChange={(e) => setText(e.target.value)} />}
        </Field>
        {last.length > 0 && (
          <nav className="row small" aria-label="Lately opened">
            Lately opened:
            {last.map((id) => (
              <a key={id} href={to.bounty(id)} onClick={onClose}>
                Bounty {id}
              </a>
            ))}
          </nav>
        )}
        <Button type="submit">Go</Button>
        <Button quiet onClick={onClose}>
          Cancel
        </Button>
      </form>
    </Dialog>
  )
}

function Keys({ onClose }: { onClose: () => void }) {
  const [now, set] = useKept(settings)
  return (
    <Dialog title="Keyboard shortcuts" onClose={onClose}>
      <dl className="keys">
        <Key keys={['/']}>Go to a bounty</Key>
        <Key keys={['?']}>This list</Key>
        {Object.entries(pages).map(([key, [, name]]) => (
          <Key key={key} keys={['g', key]}>
            {name}
          </Key>
        ))}
        <Key keys={['j']}>The next bounty or trial</Key>
        <Key keys={['k']}>The one before</Key>
        <Key keys={['w']}>Watch this bounty</Key>
        <Key keys={['Ctrl or ⌘', 'Enter']}>Rehearse the attack</Key>
        <Key keys={['Ctrl or ⌘', 'Z']}>Undo a change to the attack</Key>
      </dl>
      <label className="check">
        <input type="checkbox" checked={now.keys} onChange={(e) => {
          set((before) => ({ ...before, keys: e.target.checked }))
          applySettings() // another tab may have changed the others
        }} />
        Use the single-key shortcuts
      </label>
      <Button quiet onClick={onClose}>
        Close
      </Button>
    </Dialog>
  )
}

const Key = ({ keys, children }: { keys: string[]; children: string }) => (
  <div>
    <dt>
      {keys.map((key, i) => (
        <span key={key}>
          {i > 0 && ' then '}
          <kbd>{key}</kbd>
        </span>
      ))}
    </dt>
    <dd>{children}</dd>
  </div>
)

export function SettingsBar({ onKeys }: { onKeys: () => void }) {
  const [now, save] = useKept(settings)
  function set(part: Partial<Settings>) {
    save((before) => ({ ...before, ...part })) // another tab may have changed the others
    applySettings() // before the page is drawn again, because it changes how dates and addresses are written
  }
  const more = [
    ['contrast', 'Stronger contrast'],
    ['still', 'No motion'],
    ['utc', 'Times in UTC'],
    ['whole', 'Whole addresses'],
  ] as const
  return (
    <div className="settings">
    <div className="row">
      <label className="check">
        Look
        <select value={now.look} onChange={(e) => set({ look: e.target.value as Settings['look'] })}>
          <option value="dark">Dark</option>
          <option value="light">Light</option>
          <option value="device">Same as this device</option>
        </select>
      </label>
      <label className="check">
        <input type="checkbox" checked={now.large} onChange={(e) => set({ large: e.target.checked })} />
        Larger text
      </label>
      <Button quiet onClick={onKeys}>
        Keyboard shortcuts
      </Button>
    </div>
    <details>
      <summary>More settings</summary>
      <div className="row">
        {more.map(([name, label]) => (
          <label key={name} className="check">
            <input type="checkbox" checked={Boolean(now[name])} onChange={(e) => set({ [name]: e.target.checked })} />
            {label}
          </label>
        ))}
      </div>
    </details>
    </div>
  )
}

const watchConnection = (onChange: () => void) => {
  window.addEventListener('online', onChange)
  window.addEventListener('offline', onChange)
  return () => {
    window.removeEventListener('online', onChange)
    window.removeEventListener('offline', onChange)
  }
}

export function Offline() {
  const online = useSyncExternalStore(watchConnection, () => navigator.onLine)
  return (
    <div role="status">
      {!online && (
        <p className="offline">
          <strong>You are offline.</strong> What is on the page may be old, and nothing can be sent until the connection is back.
        </p>
      )}
    </div>
  )
}
