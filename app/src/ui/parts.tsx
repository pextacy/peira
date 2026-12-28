import { Ghost } from './emblem'
import { useEffect, useId, useRef, type AnchorHTMLAttributes, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { addressUrl, txUrl } from '../chain/config'
import { useKept } from '../pages/shared/kept'
import { coins, short, style, units } from './format'
import { addressNames } from './names'

const cx = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ')

// ---- Page ----

/** Every page starts with this: one h1, one short lead, then the content. */
export function Page({ title, lead, art, begin, children }: { title: ReactNode; lead?: ReactNode; /** Only the first screen: a picture beside the title, and what stands below the lead. */ art?: ReactNode; begin?: ReactNode; children?: ReactNode }) {
  return (
    <div className="page">
      <div className={cx('page-head', art !== undefined && 'with-art')}>
        <h1>{title}</h1>
        {lead && <p className="lead">{lead}</p>}
        {begin}
        {art ?? <Ghost />}
      </div>
      {children}
    </div>
  )
}

export function Card({ title, aside, children }: { title?: ReactNode; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="card">
      {(title || aside) && (
        <div className="card-head">
          {title && <h2>{title}</h2>}
          {aside}
        </div>
      )}
      {children}
    </section>
  )
}

/** A card that begins closed: for what only some visitors need. `count` stands beside its title. */
export function Fold({ title, count, open, children }: { title: string; count?: number; open?: boolean; children: ReactNode }) {
  return (
    <section className="card fold">
      <details open={open}>
        <summary>
          <h2>{title}</h2>
          {count !== undefined && <span className="muted">{count}</span>}
        </summary>
        <div className="stack">{children}</div>
      </details>
    </section>
  )
}

/** A list of facts: `<Facts items={[['Reward', <Reward …/>], ['Attempts', 3]]} />` */
export function Facts({ items }: { items: [label: string, value: ReactNode][] }) {
  return (
    <dl className="facts">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  )
}

/**
 * Takes the keyboard focus when it appears, because the button that led here is busy or gone.
 * With `scroll` the page moves there too.
 */
export function Arrived({ scroll, children }: { scroll?: ScrollLogicalPosition; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    box.current?.focus({ preventScroll: true })
    if (scroll) box.current?.scrollIntoView({ block: scroll })
  }, [])
  return (
    <div ref={box} tabIndex={-1} className="stack target">
      {children}
    </div>
  )
}

/** Text from examples/scenes.json or a contract’s comments, where names from the code stand between backticks. */
export function Prose({ text }: { text: string }) {
  return text.split('`').map((part, i) => (i % 2 ? <code key={i}>{part}</code> : part))
}

// ---- Buttons ----

type Look = { quiet?: boolean; big?: boolean }

export function Button({
  quiet,
  big,
  busy,
  disabled,
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & Look & { busy?: boolean }) {
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={cx('button', quiet && 'quiet', big && 'big', className)}
    >
      {busy && <span className="wheel" aria-hidden="true" />}
      {children}
    </button>
  )
}

/** Looks like a button, goes to a page. */
export function ButtonLink({
  quiet,
  big,
  className,
  ...rest
}: AnchorHTMLAttributes<HTMLAnchorElement> & Look & { href: string }) {
  return <a {...rest} className={cx('button', quiet && 'quiet', big && 'big', className)} />
}

// ---- Forms ----

type Control = { id: string; 'aria-describedby'?: string; 'aria-invalid'?: true }

/** Label, hint and error for one control: `<Field label="Reward">{(p) => <input {...p} … />}</Field>` */
export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: ReactNode
  hint?: ReactNode
  error?: ReactNode
  children: (control: Control) => ReactNode
}) {
  const id = useId()
  const describedBy = cx(hint ? `${id}-hint` : false, error ? `${id}-error` : false)
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {hint && (
        <p className="field-hint" id={`${id}-hint`}>
          {hint}
        </p>
      )}
      {children({ id, 'aria-describedby': describedBy || undefined, 'aria-invalid': error ? true : undefined })}
      {error && (
        <p className="field-error" id={`${id}-error`}>
          {error}
        </p>
      )}
    </div>
  )
}

// ---- Messages ----

/** `error` is read out at once, `done` politely, `info` is plain content. */
export function Notice({
  kind = 'info',
  title,
  children,
}: {
  kind?: 'info' | 'done' | 'error'
  title?: ReactNode
  children?: ReactNode
}) {
  const role = { info: undefined, done: 'status', error: 'alert' }[kind]
  return (
    <div className={`notice ${kind}`} role={role}>
      {title && <p className="notice-title">{title}</p>}
      {children}
    </div>
  )
}

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <p className="spinner" role="status">
      <span className="wheel" aria-hidden="true" />
      {label}
    </p>
  )
}

export type ProgressItem = {
  label: ReactNode
  state: 'waiting' | 'now' | 'done' | 'failed'
  /** Transaction hash, linked when present. */
  tx?: string
  /** A short extra line. The reason of a failure goes into a `Notice` instead. */
  note?: ReactNode
}

/** What is happening right now, for work that takes several transactions. */
export function Progress({ items }: { items: ProgressItem[] }) {
  const words = { waiting: 'Not started', now: 'Running', done: 'Done', failed: 'Failed' }
  return (
    <ol className="progress" aria-live="polite">
      {items.map(({ label, state, tx, note }, i) => (
        <li key={i} className={state}>
          <span className="progress-mark" aria-hidden="true">
            {state === 'now' ? <span className="wheel" /> : { waiting: '', done: '✓', failed: '×' }[state]}
          </span>
          <span className="progress-text">
            {label} <span className="hidden">({words[state]})</span>
            {note && <span className="progress-note">{note}</span>}
          </span>
          {tx && <TxLink hash={tx} />}
        </li>
      ))}
    </ol>
  )
}

// ---- Links to the ledger ----

function Outside({ href, className, title, children }: { href: string; className?: string; title?: string; children: ReactNode }) {
  return (
    <a href={href} className={className} title={title} target="_blank" rel="noreferrer">
      {children}
      <span aria-hidden="true"> ↗</span>
      <span className="hidden"> (opens the explorer in a new tab)</span>
    </a>
  )
}

export function TxLink({ hash, children }: { hash: string; children?: ReactNode }) {
  return <Outside href={txUrl(hash)}>{children ?? 'Transaction'}</Outside>
}

/** An account (G…) or a contract (C…). Shows the name that the visitor gave it, or the address, unless given other text. */
export function AddressLink({ address, children }: { address: string; children?: ReactNode }) {
  const [names] = useKept(addressNames)
  const name = names[address]
  return (
    <Outside href={addressUrl(address)} className={children || name ? undefined : 'mono address'} title={address}>
      {children ?? name ?? (style.whole ? address : short(address))}
    </Outside>
  )
}

// ---- Amounts and states ----

/** Real testnet tokens, given in units of 0.0000001: `<Reward amount={500000000n} token="XLM" />` */
export function Reward({
  amount,
  token,
  big,
  paid,
}: {
  amount: bigint | string
  token: string
  big?: boolean
  /** Gold, once it has arrived. */
  paid?: boolean
}) {
  return (
    <span className={cx('reward', big && 'big', paid && 'paid')}>
      {units(amount)} <span className="reward-token">{token}</span>
    </span>
  )
}

/** Play-money coins inside a trial, with the change since the moment before. */
export function Balance({ who, amount, before }: { who: ReactNode; amount: bigint; before?: bigint }) {
  const change = before === undefined ? 0n : amount - before
  return (
    <span className={cx('balance', change !== 0n && 'changed')}>
      <span className="balance-who">{who}</span>{' '}
      <span className="balance-amount">{coins(amount)}</span>{' '}
      {change !== 0n && (
        <span className="balance-change">
          {change > 0n ? '+' : '−'}
          {coins(change > 0n ? change : -change)}
        </span>
      )}
    </span>
  )
}

export function StatusTag({ status, leaving }: { status: 'Open' | 'Broken' | 'Withdrawn'; leaving?: boolean }) {
  const text = status === 'Open' && leaving ? 'Open, leaving soon' : status
  return <span className={`tag ${status.toLowerCase()}`}>{text}</span>
}
