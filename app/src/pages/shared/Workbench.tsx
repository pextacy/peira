import { useCallback, useEffect, useRef, useState } from 'react'
import { amountsIn, asHunter, changeAmount, readAmountText, StepBuilder, stepProblem, totalSpend } from '../../builder'
import { getSpec, type Inside, maxInstructions, type Moment, type Rehearsal, rehearse, type Rule, type Step } from '../../chain'
import { Arrived, Button, Card, coinCount, coins, Facts, Field, Notice, RecordViews, ruleText, saveFile, Spinner, StepList, time, units } from '../../ui'
import { AttackFromLink, AttackTools } from './AttackTools'
import { Failed, useAction } from './failure'
import { kept, useKept } from './kept'
import { useLoad } from './load'
import { rehearsalReport } from './rehearsalReport'

/** One rehearsal of this tab, small enough to keep. */
interface Past {
  steps: Step[]
  /** Unix seconds. */
  at: number
  broken: boolean
  failedStep: number | null
  /** What each held at the end. */
  end: { hunter: string; target: string; victim: string }
}

interface Result extends Rehearsal {
  steps: Step[]
  /** False if only the first steps were run. */
  whole: boolean
  /** When it ran, in Unix seconds. */
  at: number
  /** The step that was left out on purpose, counted from 0. */
  without?: number
  /** Nobody pressed a button for it, so it takes no focus. */
  auto: boolean
  /** The rehearsal before this one. */
  before?: Past
}

/** How many states can be undone. */
const DEPTH = 50
const autoRehearse = kept('auto-rehearse', false, { device: true })
/** Whether the visitor is in a field to write or choose something. */
const writing = () => document.activeElement?.matches('input:not([type=checkbox], [type=file]), select, textarea') ?? false
const same = (a: Step[], b: Step[]) => JSON.stringify(a) === JSON.stringify(b)

/** An attack being built against bounty `id`, whose contract has the code `target`. It survives a reload under `name`. */
export function useWorkbench(name: string, id: number, target: string, terms: { purse: bigint; rule: Rule; setup: Step[] }) {
  const [steps, setSteps] = useKept(useRef(kept<Step[]>(`steps:${name}`, [], { reload: true })).current)
  const [log, setLog] = useKept(useRef(kept<{ past: Step[][]; future: Step[][] }>(`log:${name}`, { past: [], future: [] })).current)
  const [history, setHistory] = useKept(useRef(kept<Past[]>(`history:${name}`, [], { reload: true })).current)
  const [result, setResult] = useState<Result | null>(null)
  const [shorter, setShorter] = useState<Step[] | null>(null)
  const [editing, setEditing] = useState(false)
  /** Whether somebody pressed a button for the last run. If not, its error takes no focus. */
  const [asked, setAsked] = useState(true)
  const spec = useLoad(useCallback(() => getSpec(target), [target]))
  const { busy, failed, run } = useAction()
  /** Goes up with every run and every change of the steps. The answer of an older run is dropped. */
  const latest = useRef(0)
  const fits = spec.value !== undefined && steps.every((step) => !stepProblem(step, spec.value!.functions))

  function put(next: Step[]) {
    latest.current++
    setSteps(next)
    setResult(null)
    setShorter(null)
  }
  function change(next: Step[]) {
    if (same(next, steps)) return
    setLog(({ past }) => ({ past: [...past, steps].slice(-DEPTH), future: [] }))
    put(next)
  }

  return {
    id, target, terms, steps, spec, failed, setEditing, history, shorter, change, editing, busy, asked,
    /** The last result for these steps, also while one of them is open in the editor. */
    found: result,
    /** Only as long as it belongs to the steps on the screen. */
    shown: editing ? null : result,
    /** The same, if all the steps were run. */
    result: editing || !result?.whole ? null : result,
    rehearsing: busy !== null,
    ready: fits && !editing && steps.length > 0,
    canUndo: log.past.length > 0,
    canRedo: log.future.length > 0,
    undo() {
      setLog(({ past, future }) => ({ past: past.slice(0, -1), future: [steps, ...future] }))
      put(log.past.at(-1)!)
    },
    redo() {
      setLog(({ past, future }) => ({ past: [...past, steps], future: future.slice(1) }))
      put(log.future[0]!)
    },
    forget: () => setHistory([]),
    test({ count = steps.length, without, auto = false }: { count?: number; without?: number; auto?: boolean } = {}) {
      const nr = ++latest.current
      setResult(null)
      setShorter(null)
      setAsked(!auto)
      const some = without === undefined ? steps.slice(0, count) : steps.toSpliced(without, 1)
      return run('rehearse', async () => {
        const found = await rehearse(id, some)
        const { hunter, target: held, victim } = found.moments.at(-1)!
        const past: Past = {
          steps: some, at: Math.floor(Date.now() / 1000), broken: found.broken, failedStep: found.failedStep,
          end: { hunter: String(hunter), target: String(held), victim: String(victim) },
        }
        setHistory((now) => [past, ...now].slice(0, 20))
        if (nr !== latest.current) return
        setResult({ ...found, steps: some, whole: some.length === steps.length, at: past.at, without, auto, before: history[0] })
      })
    },
    /** Leaves out one step after the other, as long as the attack still works. */
    shorten() {
      const nr = ++latest.current
      setAsked(true)
      return run('shorten', async () => {
        let now = steps
        for (let removed = true; removed; ) {
          removed = false
          for (let i = now.length - 1; i >= 0 && now.length > 1; i--) {
            const less = now.toSpliced(i, 1)
            const { broken } = await rehearse(id, less)
            if (nr !== latest.current) return
            if (!broken) continue
            now = less
            removed = true
          }
        }
        setShorter(now)
      })
    },
  }
}

type Bench = ReturnType<typeof useWorkbench>

/** Build and rehearse. `locked` while the attack is being sent, `quiet` once something else is the main button. */
export function Workbench({ bench, locked, quiet }: { bench: Bench; locked: boolean; quiet?: boolean }) {
  const { steps, spec, result, found, shown, rehearsing, failed, editing, ready, terms } = bench
  const [auto, setAuto] = useKept(autoRehearse)
  const still = locked || rehearsing || editing
  useKeys(bench, still)

  const current = useRef(bench)
  current.current = bench
  // A short wait, because several changes often follow each other. A run that was asked for in the meantime goes first.
  useEffect(() => {
    if (!auto || !ready || locked || shown) return
    let waiting = false
    const go = () => {
      // A run switches off the fields of the builder, so it waits until the visitor has left the field.
      waiting = writing()
      if (!waiting && !current.current.rehearsing) void current.current.test({ auto: true })
    }
    let timer = setTimeout(go, 700)
    const left = () => {
      if (!waiting) return
      clearTimeout(timer)
      timer = setTimeout(go, 700)
    }
    document.addEventListener('focusout', left)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('focusout', left)
    }
  }, [auto, ready, locked, shown, steps])

  const spend = totalSpend(steps)
  return (
    <>
      <Card title="Your attack">
        <p>
          Choose what the hunter does, step by step. Then rehearse it as often as you like: it runs on a fresh copy, it is
          free, and nothing is recorded.
        </p>
        {!locked && <AttackFromLink disabled={still} onLoad={bench.change} />}
        {!spec.value && spec.busy && <Spinner label="Reading the contract’s functions" />}
        {!spec.value && (
          <Failed title="The contract’s functions couldn’t be read" failure={spec.failed}>
            <Button quiet onClick={spec.again}>
              Try again
            </Button>
          </Failed>
        )}
        {spec.value && (
          <>
            <StepBuilder
              funcs={spec.value.functions}
              steps={steps}
              onChange={bench.change}
              onEditing={bench.setEditing}
              disabled={locked || rehearsing}
              purse={terms.purse}
              onRehearseTo={(count) => bench.test({ count })}
              onRehearseWithout={(without) => bench.test({ without })}
              held={bench.history[0]?.end}
            />
            {steps.length === 0 && terms.setup.length > 0 && !still && (
              <div className="row">
                <Button quiet onClick={() => bench.change(asHunter(terms.setup))}>
                  Begin with what the victim did
                </Button>
                <span className="small muted">The steps of the opening scene, done by the hunter.</span>
              </div>
            )}
            {(steps.length > 0 || bench.canUndo || bench.canRedo) && (
              <div className="row" role="group" aria-label="Changes">
                <Button quiet disabled={still || !bench.canUndo} onClick={bench.undo}>
                  Undo
                </Button>
                <Button quiet disabled={still || !bench.canRedo} onClick={bench.redo}>
                  Redo
                </Button>
                <Button quiet disabled={still || steps.length === 0} onClick={() => bench.change([])}>
                  Remove all
                </Button>
              </div>
            )}
            {steps.length > 0 && (
              <p className="small muted">
                These steps let the contract take up to {coinCount(spend)}. The hunter starts with {coins(terms.purse)}
                {spend > terms.purse ? ', so some have to come back in between.' : '.'}
              </p>
            )}
            {!still && <SameAsBefore steps={steps} shown={shown !== null} history={bench.history} />}
            {editing && steps.length > 0 && <p className="small muted">Save or cancel the open step before you rehearse.</p>}
            {steps.length > 0 && (
              <Button quiet={quiet || result?.broken} busy={rehearsing} disabled={locked || !ready} onClick={() => bench.test()}>
                {bench.busy === 'shorten' ? 'Leaving out steps' : rehearsing ? 'Rehearsing' : 'Rehearse for free'}
              </Button>
            )}
            <label className="check">
              <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} />
              Rehearse by itself after every change
            </label>
            <p className="small muted">The testnet server that runs a rehearsal sees your steps. Other visitors don’t.</p>
            {/* They stay during a rehearsal, so that nothing typed in them is lost. */}
            {!locked && !editing && (
              <>
                <ChangeAmount steps={steps} disabled={rehearsing} onChange={bench.change} />
                <AttackTools steps={steps} target={bench.target} disabled={rehearsing} onLoad={bench.change} />
                <History history={bench.history} disabled={rehearsing} onLoad={bench.change} onForget={bench.forget} />
              </>
            )}
          </>
        )}
      </Card>

      {failed && !bench.asked && <Failed title="The rehearsal didn’t run" failure={failed} />}
      {failed && bench.asked && (
        <Arrived scroll="nearest">
          <Failed title="The rehearsal didn’t run" failure={failed} />
        </Arrived>
      )}
      {/* Only hidden while a step is edited: a result takes the focus once, not again after the editor. */}
      {found && (
        <div hidden={editing}>
          {found.auto ? (
            <Outcome bench={bench} result={found} locked={locked} />
          ) : (
            <Arrived scroll="nearest">
              <Outcome bench={bench} result={found} locked={locked} />
            </Arrived>
          )}
        </div>
      )}
    </>
  )
}

/** Ctrl or ⌘ with Enter rehearses, with Z it undoes. In a field, Z belongs to the field. */
function useKeys(bench: Bench, still: boolean) {
  const onKey = (event: KeyboardEvent) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || still || document.querySelector('dialog[open]')) return
    const inField = event.target instanceof HTMLElement && event.target.matches('input, textarea, select')
    if (event.key === 'Enter' && bench.ready) void bench.test()
    else if (event.key.toLowerCase() === 'z' && !inField && !event.shiftKey && bench.canUndo) bench.undo()
    else if (event.key.toLowerCase() === 'z' && !inField && event.shiftKey && bench.canRedo) bench.redo()
    else return
    event.preventDefault()
  }
  const current = useRef(onKey)
  current.current = onKey
  useEffect(() => {
    const listen = (event: KeyboardEvent) => current.current(event)
    window.addEventListener('keydown', listen)
    return () => window.removeEventListener('keydown', listen)
  }, [])
}

function Outcome({ bench, result, locked }: { bench: Bench; result: Result; locked: boolean }) {
  const { steps, whole, at, without, broken, moments, failedStep, before, inside } = result
  const { shorter, terms } = bench
  return (
    <div className="stack">
      <Verdict result={result} rule={terms.rule} />
      {!whole && (
        <Notice title={without !== undefined ? `Step ${without + 1} was left out` : `Only the first ${steps.length === 1 ? 'step was' : `${steps.length} steps were`} run`}>
          {without !== undefined && <p>The record below numbers only the steps that ran.</p>}
          {broken && (
            <>
              <p>{without !== undefined ? 'The attack works without it.' : 'They are enough. The later steps aren’t needed.'}</p>
              <Button quiet disabled={locked || bench.rehearsing} onClick={() => bench.change(steps)}>
                Keep only these
              </Button>
            </>
          )}
        </Notice>
      )}
      <RecordViews key={bench.history[0]?.at} steps={steps} moments={moments} failedStep={failedStep} play />
      <Distance end={moments.at(-1)!} terms={terms} failed={failedStep !== null} />
      <InsideSteps inside={inside} />
      <Cost result={result} />
      <div className="row">
        <Button
          quiet
          onClick={() => saveFile(`peira-rehearsal-${bench.id}.md`, rehearsalReport({ id: bench.id, rule: ruleText(terms.rule), steps, moments, failedStep, broken, inside }, new Date(at * 1000)), 'text/markdown')}
        >
          Save this rehearsal
        </Button>
      </div>
      {before && <Compared now={moments.at(-1)!} before={before} />}
      {whole && broken && steps.length > 1 && !shorter && (
        <div className="row">
          <Button quiet busy={bench.busy === 'shorten'} disabled={locked || bench.rehearsing} onClick={bench.shorten}>
            Leave out steps it doesn’t need
          </Button>
          <span className="small muted">Rehearses it again without each step.</span>
        </div>
      )}
      {shorter && shorter.length === steps.length && (
        <Arrived>
          <Notice kind="done" title="Every step is needed">
            <p>Without any one of them the rule holds, or a step fails.</p>
          </Notice>
        </Arrived>
      )}
      {shorter && shorter.length < steps.length && (
        <Arrived>
          <Notice kind="done" title={`${shorter.length} of the ${steps.length} steps are enough`}>
            <StepList steps={shorter} />
            <Button quiet disabled={locked} onClick={() => bench.change(shorter)}>
              Use the shorter attack
            </Button>
          </Notice>
        </Arrived>
      )}
    </div>
  )
}

function Verdict({ result: { steps, failedStep, broken, whole, without, inside }, rule }: { result: Result; rule: Rule }) {
  if (failedStep !== null) {
    const reason = inside[failedStep]?.reason
    // As in the builder, which still shows the step that was left out.
    const number = failedStep + (without !== undefined && failedStep >= without ? 2 : 1)
    return (
      <Notice kind="done" title={without === undefined ? `Step ${number} failed` : `Step ${number}, ${steps[failedStep]!.func}, failed`}>
        <p>{reason ?? 'The contract or the coin refused it. Check the amounts, and how many coins the contract may take.'}</p>
      </Notice>
    )
  }
  return (
    <Notice kind="done" title={broken ? 'It works: the rule broke' : 'The rule held'}>
      <p>
        {broken
          ? 'This was only a rehearsal, so nothing has been paid yet.'
          : `${whole ? 'Every step' : 'These steps'} ran, but the rule still holds at the end. Compare the balances below with what you expected.`}
      </p>
      {!broken && rule !== 'NoProfit' && (
        <p>If the rule’s own function fails or gives no answer, that counts as holding too. Then smaller amounts or fewer steps may work.</p>
      )}
    </Notice>
  )
}

/** How far the hunter is from breaking "no profit". The other two rules have no such number. */
function Distance({ end, terms: { purse, rule }, failed }: { end: Moment; terms: Bench['terms']; failed: boolean }) {
  if (rule !== 'NoProfit' || failed) return null
  const profit = end.hunter - purse
  return (
    <p>
      The hunter ended with {coinCount(end.hunter)}
      {profit > 0n && `, ${coins(profit)} more than they came with.`}
      {profit === 0n && ', exactly what they came with. One more would break the rule.'}
      {profit < 0n && `, ${coins(-profit)} fewer than they came with. The rule breaks from ${coins(purse + 1n)} on.`}
    </p>
  )
}

function Cost({ result: { fee, instructions, work } }: { result: Result }) {
  const { value: most } = useLoad(maxInstructions)
  // Rounded up to a hundredth of an XLM.
  const xlm = units(((fee + 99_999n) / 100_000n) * 100_000n)
  return (
    <>
    <p className="small muted">
      For this much work the network asks about {xlm} test XLM. A real strike costs more, because it also pays for storing the
      record: on Peira’s practice contracts it was 0.17 to 0.29.
      {most && ` It uses ${Math.max(1, Math.round((instructions / most) * 100))}% of the computing that fits into one transaction.`}
    </p>
    <details>
      <summary>What the work consists of</summary>
      <Facts
        items={[
          ['Computing', `${work.instructions.toLocaleString('en-US')} instructions${most ? ` of at most ${most.toLocaleString('en-US')}` : ''}`],
          ['Records', `${work.reads} looked at, ${work.writes} of them made or changed`],
          ['Written', `${(work.writeBytes / 1024).toFixed(1)} KiB`],
        ]}
      />
    </details>
    </>
  )
}

function Compared({ now, before }: { now: Moment; before: Past }) {
  const rows = [
    ['Hunter', now.hunter, BigInt(before.end.hunter)],
    ['Contract', now.target, BigInt(before.end.target)],
    ['Victim', now.victim, BigInt(before.end.victim)],
  ] as const
  return (
    <details>
      <summary>Compare with the rehearsal before</summary>
      <div className="table-box" tabIndex={0} role="region" aria-label="This rehearsal and the one before">
        <table>
          <thead>
            <tr>
              <th scope="col">At the end</th>
              <th scope="col">Before</th>
              <th scope="col">Now</th>
              <th scope="col">Change</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([who, is, was]) => (
              <tr key={who}>
                <th scope="row">{who}</th>
                <td>{coins(was)}</td>
                <td>{coins(is)}</td>
                <td>{is === was ? 'None' : `${is > was ? '+' : '−'}${coins(is > was ? is - was : was - is)}`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="small muted">The one before: {pastText(before)}</p>
    </details>
  )
}

const pastText = ({ steps, broken, failedStep }: Past) =>
  `${steps.map((step) => step.func).join(', ')}. ${failedStep !== null ? `Step ${failedStep + 1} failed` : broken ? 'The rule broke' : 'The rule held'}.`

function History({ history, disabled, onLoad, onForget }: { history: Past[]; disabled: boolean; onLoad: (steps: Step[]) => void; onForget: () => void }) {
  if (history.length === 0) return null
  return (
    <details>
      <summary>
        Your last {history.length === 1 ? 'rehearsal' : `${history.length} rehearsals`}
      </summary>
      <ol className="tools-list">
        {history.map((past, i) => (
          <li key={history.length - i}>
            <span>
              {pastText(past)} <span className="small muted">{time(past.at)}</span>
            </span>
            <Button quiet disabled={disabled} aria-label={`Bring back these steps: ${pastText(past)}`} onClick={() => onLoad(past.steps)}>
              Bring back
            </Button>
          </li>
        ))}
      </ol>
      <Button quiet onClick={onForget}>
        Forget them
      </Button>
    </details>
  )
}

/** Saves a rehearsal that was made already. */
function SameAsBefore({ steps, shown, history }: { steps: Step[]; shown: boolean; history: Past[] }) {
  const past = !shown && steps.length > 0 && history.find((one) => same(one.steps, steps))
  if (!past) return null
  const end = past.failedStep !== null ? `step ${past.failedStep + 1} failed` : past.broken ? 'the rule broke' : 'the rule held'
  return (
    <p className="small">
      You rehearsed exactly these steps at {time(past.at)}: {end}.
    </p>
  )
}

function ChangeAmount({ steps, disabled, onChange }: { steps: Step[]; disabled: boolean; onChange: (steps: Step[]) => void }) {
  const amounts = amountsIn(steps)
  const [chosen, setFrom] = useState('')
  const [text, setText] = useState('')
  if (amounts.length === 0) return null
  const from = amounts.includes(chosen) ? chosen : amounts[0]!
  const { value, error } = readAmountText(text)
  return (
    <details>
      <summary>Change an amount in every step</summary>
      <div className="tools-name">
        <Field label="Instead of">
          {(p) => (
            <select {...p} value={from} onChange={(e) => setFrom(e.target.value)}>
              {amounts.map((amount) => (
                <option key={amount} value={amount}>
                  {coins(amount)}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Use" error={text.trim() ? error : undefined}>
          {(p) => <input {...p} value={text} autoComplete="off" onChange={(e) => setText(e.target.value)} />}
        </Field>
        <Button
          quiet
          disabled={disabled || value === undefined}
          onClick={() => {
            onChange(changeAmount(steps, from, value!))
            setText('')
          }}
        >
          Change it everywhere
        </Button>
      </div>
      <p className="small muted">In the values, and in the coins that the contract may take.</p>
    </details>
  )
}

/** Which coins moved in each step, and whom the contract called. */
function InsideSteps({ inside }: { inside: Inside[] }) {
  if (inside.length === 0) return null
  const name = (who: string) => (who === 'hunter' || who === 'victim' || who === 'contract' || who === 'coin' ? `the ${who}` : who === 'somebody else' ? who : `the ${who}`)
  return (
    <details>
      <summary>What happened inside each step</summary>
      <ol className="tools-list tools-inside">
        {inside.map(({ func, moves, calls, reason }, i) => (
          <li key={i}>
            <strong>
              {i + 1}. {func}
            </strong>
            <div className="small">
              {moves.map(({ from, to, amount }, k) => (
                <p key={k}>
                  {coinCount(amount)} from {name(from)} to {name(to)}
                </p>
              ))}
              {!reason && moves.length === 0 && <p>No coins moved.</p>}
              {reason && <p>Failed, so everything it did was undone.</p>}
              {calls.length > 0 && <p className="muted">The contract called: {calls.map((call) => `${call.func} (${call.to})`).join(', ')}</p>}
            </div>
          </li>
        ))}
      </ol>
    </details>
  )
}
