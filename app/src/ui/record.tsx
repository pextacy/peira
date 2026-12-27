import { type CSSProperties, type ReactNode, useEffect, useState } from 'react'
import type { Moment, Step } from '../chain/types'
import { CopyButton } from './actions'
import { BalanceChart } from './Chart'
import { coinCount, coins } from './format'
import { Balance, Button } from './parts'
import { argText } from './words'

/** One call: `give(hunter, hunter, 1,000)`. `children` go on the right, for example buttons. */
export function StepRow({ step, number, children }: { step: Step; number?: number; children?: ReactNode }) {
  return (
    <div className="step">
      {number !== undefined && <span className="step-number">{number}</span>}
      <span className="step-call">
        <span className="step-func">{step.func}</span>(
        {step.args.map((arg, i) => (
          <span key={i}>
            {i > 0 && ', '}
            {argText(arg)}
          </span>
        ))}
        )
      </span>
      {BigInt(step.spend) > 0n && <span className="step-spend">may take {coinCount(step.spend)}</span>}
      {children && <span className="step-actions">{children}</span>}
    </div>
  )
}

/** Numbered steps, each with an optional explanation below it. */
export function StepList({ steps, notes }: { steps: readonly Step[]; notes?: readonly ReactNode[] }) {
  return (
    <ol className="steps">
      {steps.map((step, i) => (
        <li key={i}>
          <StepRow step={step} number={i + 1} />
          {notes?.[i] && <p className="muted">{notes[i]}</p>}
        </li>
      ))}
    </ol>
  )
}

// The fracture, from left to right: [x %, y %, half its width in %].
const edge = [
  [0, 52, 1], [6, 40, 1.5], [9, 47, 3], [17, 42, 2], [21, 68, 4.5], [25, 61, 2.5], [34, 33, 3], [37, 45, 5],
  [46, 38, 2], [50, 64, 3.5], [58, 58, 2], [62, 24, 4], [65, 37, 5.5], [74, 31, 2], [79, 66, 3.5], [83, 57, 2],
  [91, 62, 2.5], [95, 46, 1.5], [100, 50, 1],
]
const upperEdge = edge.map(([x, y, w]) => [x, y - w])
const lowerEdge = edge.map(([x, y, w]) => [x, y + w])
const clip = (points: number[][]) => ({ clipPath: `polygon(${points.map(([x, y]) => `${x}% ${y}%`).join(', ')})` })
const upperStone = clip([[0, 0], [100, 0], ...upperEdge.toReversed()])
const lowerStone = clip([...lowerEdge, [100, 100], [0, 100]])
const gold = [...upperEdge, ...lowerEdge.toReversed()].map((point) => point.join(',')).join(' ')
// Hairlines that run off the main fracture.
const splinters = 'M21 70 L22.5 84 L25 92 M62 22 L64 10 L63.5 2 M79 68 L82 80'

/** The bright line where the rule breaks. Gold means this, and a reward that was paid. Nothing else. */
export function Crack({ children = 'The rule broke here' }: { children?: ReactNode }) {
  return (
    <div className="crack">
      <div className="crack-stone" aria-hidden="true">
        <div className="crack-upper" style={upperStone} />
        <div className="crack-lower" style={lowerStone} />
        <svg viewBox="0 0 100 100" preserveAspectRatio="none">
          <path d={splinters} />
          <polygon points={gold} />
        </svg>
      </div>
      <p className="crack-text">{children}</p>
    </div>
  )
}

/**
 * The record of a trial or a rehearsal: step, balance, step, balance, break.
 * `moments[0]` is before the attack, then one per step that ran. Only the end counts, so the
 * crack is drawn at the step after which the rule stayed broken.
 */
export function TrialRecord({
  steps,
  moments,
  failedStep,
  play,
  brokenText,
}: {
  steps: readonly Step[]
  moments: readonly Moment[]
  /** Counted from 0, as the contract returns it. */
  failedStep?: number | null
  /** Show the steps one after another instead of all at once. */
  play?: boolean
  brokenText?: ReactNode
}) {
  const failed = failedStep ?? undefined
  const stoodUntil = moments.map((m) => m.broken).lastIndexOf(false)
  // An attack with a failed step never counts, whatever it did before that.
  const breakAt = failed === undefined && stoodUntil < moments.length - 1 ? stoodUntil + 1 : undefined
  const late = (i: number) => ({ '--turn': i }) as CSSProperties
  const run = failed === undefined ? steps : steps.slice(0, failed + 1)
  const skipped = steps.length - run.length

  return (
    <ol className={play ? 'record play' : 'record'}>
      {moments[0] && (
        <li className="slab" style={late(0)}>
          <p className="record-start">Before the attack</p>
          <Holdings now={moments[0]} />
        </li>
      )}
      {run.map((step, i) => {
        const now = moments[i + 1]
        const broke = breakAt === i + 1
        const after = breakAt !== undefined && i + 1 > breakAt
        return (
          <li key={i} style={late(i + 1)} className={after ? 'slab shifted' : broke ? 'breaking' : 'slab'}>
            {broke ? (
              <>
                <div className="slab">
                  <StepRow step={step} number={i + 1} />
                </div>
                <Crack>{brokenText}</Crack>
                <div className="slab shifted">{now && <Holdings now={now} before={moments[i]} />}</div>
              </>
            ) : (
              <>
                <StepRow step={step} number={i + 1} />
                {now && <Holdings now={now} before={moments[i]} />}
                {i === failed && <p className="record-failed">This step failed, so the attack stopped here.</p>}
                {now?.broken && !after && <p className="record-note">Broken for a moment, then repaired. Only the end counts.</p>}
              </>
            )}
          </li>
        )
      })}
      {breakAt === undefined && (
        <li className="slab record-end" style={late(run.length + 1)}>
          {failed === undefined ? 'The rule held.' : skipped > 0 ? `${skipped} later ${skipped === 1 ? 'step' : 'steps'} not run. Nothing was broken.` : 'Nothing was broken.'}
        </li>
      )}
    </ol>
  )
}

const views = { steps: 'Step by step', one: 'One at a time', chart: 'Chart', table: 'Table' }

type ViewProps = Parameters<typeof TrialRecord>[0] & {
  /** Begin with the view of one step at a time, at this step. */
  start?: number
  /** The address of one step, if it has one. */
  linkTo?: (step: number) => string
}

/** The step after which the rule stayed broken, counted from 1. undefined if the attack failed or the rule held. */
export function breakOf(moments: readonly Moment[], failedStep?: number | null): number | undefined {
  const stood = moments.map((m) => m.broken).lastIndexOf(false)
  return failedStep == null && stood < moments.length - 1 ? stood + 1 : undefined
}

/** The same record in four forms: all steps, one step at a time, a chart, or the balances as a table. */
export function RecordViews({ start, linkTo, ...props }: ViewProps) {
  const [view, setView] = useState<keyof typeof views>(start === undefined ? 'steps' : 'one')
  return (
    <div className="stack">
      <div className="row record-views" role="group" aria-label="How to show the record">
        {Object.entries(views).map(([name, text]) => (
          <Button key={name} quiet aria-pressed={view === name} onClick={() => setView(name as keyof typeof views)}>
            {text}
          </Button>
        ))}
      </div>
      {view === 'steps' && <TrialRecord {...props} />}
      {view === 'one' && <OneAtATime {...props} start={start} linkTo={linkTo} />}
      {view === 'chart' && <BalanceChart steps={props.steps} moments={props.moments} breakAt={breakOf(props.moments, props.failedStep)} />}
      {view === 'table' && <RecordTable {...props} />}
    </div>
  )
}

const stateText = (moment: Moment) => (moment.broken ? 'The rule is broken here' : 'The rule holds here')

function OneAtATime({ steps, moments, failedStep, start = 0, linkTo }: ViewProps) {
  // A step that failed left no balances behind.
  const last = failedStep ?? moments.length - 1
  const [at, setAt] = useState(Math.min(start, last))
  const [playing, setPlaying] = useState(false)
  useEffect(() => {
    if (!playing) return
    const timer = setTimeout(() => (at < last ? setAt(at + 1) : setPlaying(false)), 1200)
    return () => clearTimeout(timer)
  }, [playing, at, last])
  const go = (to: number) => {
    setPlaying(false)
    setAt(to)
  }
  const step = steps[at - 1]
  const now = moments[at]
  return (
    <div className="stack">
      <div className="slab" role="status">
        {step ? <StepRow step={step} number={at} /> : <p className="record-start">Before the attack</p>}
        {now && <Holdings now={now} before={moments[at - 1]} />}
        {now && <p className={now.broken ? 'record-broken' : 'record-note'}>{stateText(now)}</p>}
      </div>
      <div className="row">
        <Button quiet disabled={at === 0} onClick={() => go(at - 1)}>
          Step back
        </Button>
        <Button quiet disabled={at >= last} onClick={() => go(at + 1)}>
          Next step
        </Button>
        <Button
          quiet
          disabled={last === 0}
          onClick={() => {
            if (!playing && at === last) setAt(0)
            setPlaying(!playing)
          }}
        >
          {playing ? 'Pause' : 'Play'}
        </Button>
        <span className="muted">
          {at} of {last}
        </span>
        {linkTo && <CopyButton text={() => linkTo(at)}>Copy a link to this step</CopyButton>}
      </div>
      {failedStep != null && at === last && <p>After this, step {failedStep + 1} failed, so the attack stopped.</p>}
    </div>
  )
}

function RecordTable({ steps, moments, failedStep }: Parameters<typeof TrialRecord>[0]) {
  return (
    <div className="table-box" tabIndex={0} role="region" aria-label="Balances after every step">
      <table>
        <thead>
          <tr>
            <th scope="col">After</th>
            <th scope="col">Hunter</th>
            <th scope="col">Contract</th>
            <th scope="col">Victim</th>
            <th scope="col">Rule</th>
          </tr>
        </thead>
        <tbody>
          {moments.map((moment, i) => (
            <tr key={i}>
              <th scope="row">{i === 0 ? 'The opening scene' : `${i}. ${steps[i - 1]?.func}`}</th>
              <td>{coins(moment.hunter)}</td>
              <td>{coins(moment.target)}</td>
              <td>{coins(moment.victim)}</td>
              <td className={moment.broken ? 'record-broken' : undefined}>{moment.broken ? 'Broken' : 'Holds'}</td>
            </tr>
          ))}
          {failedStep != null && (
            <tr>
              <th scope="row">
                {failedStep + 1}. {steps[failedStep]?.func}
              </th>
              <td colSpan={4}>Failed</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}

function Holdings({ now, before }: { now: Moment; before?: Moment }) {
  return (
    <p className="holdings">
      <Balance who="Hunter" amount={now.hunter} before={before?.hunter} />
      <Balance who="Contract" amount={now.target} before={before?.target} />
      <Balance who="Victim" amount={now.victim} before={before?.victim} />
    </p>
  )
}
