// "Try it now" and the levels: the visitor plays both sides. There is one run per example, kept
// outside the page, so that it goes on while the visitor looks at another page.
import { ArenaError, type ExampleName, type OnProgress, type Phase, type Resume, type Step, tryItNow, type TryOut } from '../../chain'
import { to } from '../../router'
import { Progress, type ProgressItem } from '../../ui'
import { forgetBounties } from './everything'
import { Failed, type Failure, failure } from './failure'
import { type Kept, kept } from './kept'

export type Playable = Exclude<ExampleName, 'fixed'>

export interface Run {
  state: 'idle' | 'running' | 'paid' | 'failed'
  /** The phase that runs now, or the one that failed. */
  phase: Phase
  /** Confirmed transactions so far. */
  txs: Partial<Record<Phase, string>>
  payout?: TryOut
  /** From the press until the payout was confirmed. Not known if an earlier press began it: its strike may have paid already. */
  seconds?: number
  failed?: Failure
  /** The bounty that a failed run has opened already. The next try goes on with it. */
  resume?: Resume
}

const idle: Run = { state: 'idle', phase: 'funding', txs: {} }
const run = (name: Playable) => kept(`run:${name}`, idle)
export const runs: Record<Playable, Kept<Run>> = {
  vault: run('vault'),
  level1: run('level1'),
  level2: run('level2'),
  level3: run('level3'),
}

/** The levels this tab has solved, with the number of the bounty. */
export const solved = kept<Partial<Record<Playable, number>>>('solved', {}, { reload: true })

/** Forgets the last result, but not a bounty that is still open. */
export const reset = (name: Playable) => runs[name].set(({ resume }) => ({ ...idle, resume }))

export async function start(name: Playable, steps: Step[]) {
  const { get, set } = runs[name]
  if (get().state === 'running') return
  const pressed = performance.now()
  const goesOn = get().resume !== undefined
  reset(name)
  set((now) => ({ ...now, state: 'running' }))

  const onProgress: OnProgress = ({ phase, tx, bounty }) => {
    if (tx) forgetBounties()
    set((now) => ({
      ...now,
      phase,
      txs: tx ? { ...now.txs, [phase]: tx } : now.txs,
      resume: phase === 'open' && tx && bounty ? { bounty, openTx: tx } : now.resume,
    }))
  }
  // The browser asks before the tab is closed or reloaded, whichever page the visitor looks at.
  const ask = (event: BeforeUnloadEvent) => event.preventDefault()
  window.addEventListener('beforeunload', ask)
  try {
    const payout = await tryItNow(onProgress, name, steps, get().resume)
    const seconds = goesOn ? undefined : Math.round((performance.now() - pressed) / 1000)
    set((now) => ({ ...now, state: 'paid', payout, seconds, resume: undefined }))
    solved.set((now) => ({ ...now, [name]: payout.bounty }))
  } catch (error) {
    const failed = failure(error)
    set((now) => ({ ...now, state: 'failed', failed, resume: resumeAfter(now, failed) }))
  } finally {
    window.removeEventListener('beforeunload', ask)
  }
}

function resumeAfter({ phase, resume }: Run, { code, tx }: Failure): Resume | undefined {
  // Somebody else was faster, so the next try needs a new bounty.
  if (code === ArenaError.Closed) return undefined
  return phase === 'open' && tx ? { openTx: tx } : resume
}

const stages: { phase: Phase; label: string; note: string }[] = [
  { phase: 'funding', label: 'Get test money', note: 'For your two throwaway accounts, a sponsor and a hunter.' },
  { phase: 'open', label: 'The sponsor opens a bounty', note: 'This locks 50 test XLM. Nobody can change its terms now.' },
  { phase: 'seal', label: 'The hunter seals the attack', note: 'Only a fingerprint of the attack is recorded on Stellar, so the attack stays hidden until the strike.' },
  { phase: 'strike', label: 'Stellar runs the attack, checks the rule and pays', note: 'All in one transaction.' },
]

/** How far the run is, and why it stopped. */
export function Stages({ run: { state, phase: at, txs, failed, resume } }: { run: Run }) {
  // Waiting for the seal to count belongs to the strike.
  const now = stages.findIndex(({ phase }) => phase === (at === 'wait' ? 'strike' : at))
  const items = stages.map(({ phase, label, note }, i): ProgressItem => ({
    label,
    tx: txs[phase],
    note: at === 'wait' && i === now ? 'A seal counts a few seconds later, once Stellar has moved on to its next round.' : note,
    state: state === 'paid' || i < now || txs[phase] ? 'done' : i > now ? 'waiting' : state === 'failed' ? 'failed' : 'now',
  }))
  return (
    <>
      <Progress items={items} />
      <Failed title="It stopped here" failure={failed}>
        <p>
          {resume?.bounty ? (
            <>
              <a href={to.bounty(resume.bounty)}>Bounty {resume.bounty}</a> is open already. Trying again goes on with it.
            </>
          ) : (
            `Trying again ${resume ? 'looks for the bounty first' : 'opens a new bounty'}.`
          )}
        </p>
      </Failed>
    </>
  )
}
