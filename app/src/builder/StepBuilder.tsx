import { useEffect, useRef, useState } from 'react'
import { MAX_STEPS } from '../chain/config'
import type { FuncSpec, Step } from '../chain/types'
import { kept, useKept } from '../pages/shared/kept'
import { Button, Field, Notice, Prose, StepRow } from '../ui'
import { explain, type Held } from './ArgsBuilder'
import { moveStep, repeatStep } from './change'
import { StepEditor } from './StepEditor'
import { callable, stepProblem, type Actor } from './values'
import './builder.css'

export type { Held }

const withComments = kept('comments', false, { device: true })

/** Builds the steps of an attack, or of an opening scene, from a contract's own functions. */
export function StepBuilder({
  funcs,
  steps,
  onChange,
  actor = 'Hunter',
  disabled,
  onEditing,
  purse,
  onRehearseTo,
  onRehearseWithout,
  held,
}: {
  funcs: FuncSpec[]
  steps: Step[]
  onChange: (steps: Step[]) => void
  /** Who carries out the steps. "Victim" for the opening scene. */
  actor?: Actor
  /** While the steps are being sent. */
  disabled?: boolean
  /** Whether a step is open in the editor. It isn’t part of `steps` until it is saved. */
  onEditing?: (editing: boolean) => void
  /** The coins that everybody starts with. */
  purse?: bigint
  /** Runs only the first `count` steps. */
  onRehearseTo?: (count: number) => void
  /** Runs all steps but this one, counted from 0. */
  onRehearseWithout?: (at: number) => void
  held?: Held
}) {
  // `at` is the place in the list. A new step pushes the one that is there down.
  const [opened, setOpen] = useState<{ at: number; func: FuncSpec; isNew: boolean } | null>(null)
  /** Where the next new step goes, if not at the end. */
  const [before, setBefore] = useState<number | null>(null)
  // It is only a number, so it means another step as soon as the list changes.
  useEffect(() => setBefore(null), [steps])
  const place = before !== null && before < steps.length ? before : steps.length
  const [search, setSearch] = useState('')
  const [comments, setComments] = useKept(withComments)
  // The page may have changed the steps or the contract in the meantime.
  const fits = opened && (opened.at < steps.length || (opened.isNew && opened.at === steps.length))
  const open = opened && fits && funcs.some((f) => f.name === opened.func.name) ? opened : null
  const editing = open !== null
  useEffect(() => void onEditing?.(editing), [editing])
  const [said, setSaid] = useState('')
  const root = useRef<HTMLFieldSetElement>(null)
  const focus = useRef<string[]>([])

  // Buttons come and go, so the keyboard focus has to be put where people expect it.
  useEffect(() => {
    for (const name of focus.current.splice(0)) {
      const found = root.current?.querySelector<HTMLElement>(`[data-focus="${name}"]:not(:disabled)`)
      if (found) return found.focus()
    }
  })

  function edit(at: number, func: FuncSpec, isNew = false) {
    focus.current = ['editor']
    setSaid('')
    setOpen({ at, func, isNew })
  }

  function close(at: number) {
    focus.current = [`edit-${at}`, 'add']
    setOpen(null)
  }

  function save(at: number, step: Step, isNew: boolean) {
    onChange(isNew ? steps.toSpliced(at, 0, step) : steps.with(at, step))
    close(at)
    setBefore(null)
    setSearch('')
    if (isNew) focus.current = ['add']
    setSaid(`Step ${at + 1}, ${step.func}, ${isNew ? 'added' : 'saved'}.`)
  }

  function move(from: number, by: 1 | -1) {
    const to = from + by
    onChange(steps.with(from, steps[to]).with(to, steps[from]))
    focus.current = by < 0 ? [`up-${to}`, `down-${to}`] : [`down-${to}`, `up-${to}`]
    setSaid(`${steps[from].func} is now step ${to + 1} of ${steps.length}.`)
  }

  function moveTo(at: number, to: number) {
    onChange(moveStep(steps, at, to))
    focus.current = [`edit-${to}`, 'add']
    setSaid(`${steps[at].func} is now step ${to + 1} of ${steps.length}.`)
  }

  function repeat(at: number, times: number) {
    const next = repeatStep(steps, at, times, MAX_STEPS)
    onChange(next)
    focus.current = [`edit-${at}`, 'add']
    setSaid(`Step ${at + 1}, ${steps[at].func}, is now there ${next.length - steps.length + 1} times.`)
  }

  function duplicate(at: number) {
    onChange(steps.toSpliced(at + 1, 0, steps[at]))
    focus.current = [`edit-${at + 1}`, 'add']
    setSaid(`Step ${at + 1}, ${steps[at].func}, duplicated.`)
  }

  function insertBefore(at: number) {
    focus.current = ['add']
    setBefore(at)
    setSaid(`Choose a step to put before step ${at + 1}.`)
  }

  function remove(at: number) {
    onChange(steps.filter((_, i) => i !== at))
    focus.current = [`remove-${at}`, `remove-${at - 1}`, 'add']
    setSaid(`Step ${at + 1}, ${steps[at].func}, removed.`)
  }

  const editor = open && (
    <StepEditor
      key={`${open.at} ${open.func.name} ${open.isNew}`}
      func={open.func}
      step={open.isNew ? undefined : steps[open.at]}
      number={open.at + 1}
      actor={actor}
      purse={purse}
      held={held}
      onSave={(step) => save(open.at, step, open.isNew)}
      onCancel={() => close(open.at)}
    />
  )
  const usable = callable(funcs).filter((f) => f.usable)
  const matching = usable.filter((f) => f.name.toLowerCase().includes(search.trim().toLowerCase()))
  const unusable = callable(funcs).filter((f) => !f.usable)

  return (
    <fieldset className="builder" disabled={disabled} ref={root}>
      <legend className="hidden">{actor === 'Hunter' ? 'Steps of the attack' : 'Steps of the opening scene'}</legend>
      <p className="hidden" role="status">
        {said}
      </p>

      {steps.length > 0 && (
        <ol className="builder-steps">
          {steps.map((step, i) => {
            const func = usable.find((f) => f.name === step.func)
            const problem = stepProblem(step, funcs)
            const name = `step ${i + 1}, ${step.func}`
            if (open?.at === i && !open.isNew) return <li key={i}>{editor}</li>
            return (
              <li key={i}>
                {open?.at === i && editor}
                <StepRow step={step} number={i + 1}>
                  {!open && (
                    <>
                      {steps.length > 1 && (
                        <>
                          <Button quiet data-focus={`up-${i}`} aria-label={`Move ${name}, up`} disabled={i === 0} onClick={() => move(i, -1)}>
                            ↑
                          </Button>
                          <Button quiet data-focus={`down-${i}`} aria-label={`Move ${name}, down`} disabled={i === steps.length - 1} onClick={() => move(i, 1)}>
                            ↓
                          </Button>
                        </>
                      )}
                      {func && (
                        <Button quiet data-focus={`edit-${i}`} aria-label={`Edit ${name}`} onClick={() => edit(i, func)}>
                          Edit
                        </Button>
                      )}
                      <Button quiet data-focus={`remove-${i}`} aria-label={`Remove ${name}`} onClick={() => remove(i)}>
                        Remove
                      </Button>
                      <details className="builder-more">
                        <summary aria-label={`More for ${name}`}>More</summary>
                        <div className="row">
                          {steps.length < MAX_STEPS && (
                            <>
                              <Button quiet onClick={() => duplicate(i)}>
                                Duplicate
                              </Button>
                              <Button quiet onClick={() => insertBefore(i)}>
                                Put a step before it
                              </Button>
                              <Repeat most={MAX_STEPS - steps.length + 1} name={name} onRepeat={(times) => repeat(i, times)} />
                            </>
                          )}
                          {i > 1 && (
                            <Button quiet onClick={() => moveTo(i, 0)}>
                              Put it first
                            </Button>
                          )}
                          {i < steps.length - 2 && (
                            <Button quiet onClick={() => moveTo(i, steps.length - 1)}>
                              Put it last
                            </Button>
                          )}
                          {onRehearseTo && !problem && i < steps.length - 1 && (
                            <Button quiet onClick={() => onRehearseTo(i + 1)}>
                              Rehearse up to here
                            </Button>
                          )}
                          {onRehearseWithout && steps.length > 1 && (
                            <Button quiet onClick={() => onRehearseWithout(i)}>
                              Rehearse without it
                            </Button>
                          )}
                        </div>
                      </details>
                    </>
                  )}
                </StepRow>
                {problem && <p className="field-error">{problem}</p>}
              </li>
            )
          })}
        </ol>
      )}

      {open?.isNew && open.at === steps.length && editor}

      {!open && steps.length < MAX_STEPS && usable.length > 0 && (
        <div className="builder-add">
          <h3 tabIndex={-1} data-focus="add">
            {steps.length === 0 ? 'Choose the first step' : place < steps.length ? `Add a step before step ${place + 1}` : 'Add a step'}
          </h3>
          <p className="small muted">
            These are the contract’s own functions. The {actor.toLowerCase()} calls them one after another.{' '}
            {steps.length === 0 ? `At most ${MAX_STEPS} steps.` : `${steps.length} of ${MAX_STEPS} steps used.`}
          </p>
          {place < steps.length && (
            <Button quiet className="builder-suggest" onClick={() => setBefore(null)}>
              Add it at the end instead
            </Button>
          )}
          {usable.length > 5 && (
            <Field label="Find a function">
              {(p) => <input {...p} type="search" value={search} autoComplete="off" spellCheck={false} onChange={(e) => setSearch(e.target.value)} />}
            </Field>
          )}
          {matching.length === 0 && <p>No function has “{search.trim()}” in its name.</p>}
          {usable.some((f) => f.doc) && (
            <label className="check small">
              <input type="checkbox" checked={comments} onChange={(e) => setComments(e.target.checked)} />
              Show the contract’s comments on them
            </label>
          )}
          <ul className={comments ? 'builder-funcs with-comments' : 'builder-funcs'}>
            {matching.map((f) => (
              <li key={f.name}>
                <Button quiet onClick={() => edit(place, f, true)}>
                  <span>
                    {f.name}
                    <span className="builder-params">({f.params.map((p) => p.name).join(', ')})</span>
                  </span>
                </Button>
                {comments && f.doc && (
                  <p className="small muted builder-doc">
                    <Prose text={f.doc} />
                  </p>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {!open && steps.length >= MAX_STEPS && (
        <p className="muted" tabIndex={-1} data-focus="add">
          That is {steps.length} steps, and {MAX_STEPS} is the most that fits. Remove one to add another.
        </p>
      )}

      {usable.length === 0 && (
        <Notice title="No function can be used here">
          <p>
            {unusable.length === 0
              ? 'This contract has no public functions.'
              : 'Every function of this contract needs a value that Peira can’t fill in.'}
          </p>
        </Notice>
      )}

      {!open && unusable.length > 0 && (
        <details className="builder-unusable">
          <summary>
            {unusable.length} {unusable.length === 1 ? 'function' : 'functions'} can’t be a step
          </summary>
          <ul>
            {unusable.map((f) => (
              <li key={f.name}>
                <strong>{f.name}</strong>: {explain(f.params.filter((p) => p.accepts === null))}
              </li>
            ))}
          </ul>
        </details>
      )}
    </fieldset>
  )
}

function Repeat({ most, name, onRepeat }: { most: number; name: string; onRepeat: (times: number) => void }) {
  const [times, setTimes] = useState('3')
  const n = Number(times)
  const fine = /^\d{1,2}$/.test(times.trim()) && n >= 2 && n <= most
  return (
    <span className="builder-repeat">
      <input value={times} inputMode="numeric" aria-label={`How many times to do ${name}`} aria-invalid={fine ? undefined : true} autoComplete="off" onChange={(e) => setTimes(e.target.value)} />
      <Button quiet disabled={!fine} title={fine ? undefined : `From 2 to ${most}`} onClick={() => onRepeat(n)}>
        times in a row
      </Button>
    </span>
  )
}
