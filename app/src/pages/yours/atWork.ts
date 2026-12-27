// Whether something is being sent, on whatever page it was started. A reload would cut it off.
import { allSealed, type Bounty } from '../../chain'
import { recent } from '../../shell/recent'
import { keptRun } from '../open/run'
import type { Failure } from '../shared/failure'
import { kept, useKept } from '../shared/kept'
import { runs } from '../shared/tryout'

/** The payment of the card "Send test XLM", and how the last one ended: `tx` if it arrived. */
export const paying = kept<{ busy: boolean; tx?: string; failed?: Failure }>('yours:paying', { busy: false })

/** Sponsor.tsx is announcing a withdrawal, or taking the reward back. */
export const leaving = kept('sponsor:sending', false)

/** What Hunt.tsx keeps while it seals and strikes. It says `failed` once it has stopped. */
const hunting = (id: number) => {
  const sending = kept<{ failed?: Failure } | null>(`sending:${id}`, null).get()
  return sending !== null && !sending.failed
}

/** `all` are the bounties known so far. The ones opened last count also before they are loaded. */
export function useAtWork(all: Bounty[] = []): boolean {
  const get = () =>
    paying.get().busy ||
    leaving.get() ||
    keptRun.get().at === 'opening' ||
    Object.values(runs).some((run) => run.get().state === 'running') ||
    [...recent.get(), ...all.map(({ id }) => id)].some(hunting)
  return useKept({ get, set: () => {} })[0]
}

/** The sealed attacks of this tab, always as they are now: whatever seals or strikes also changes something kept. */
export function useSealed() {
  // As text, because the list is a new one each time.
  const [text] = useKept({ get: () => JSON.stringify(allSealed()), set: () => {} })
  return JSON.parse(text) as ReturnType<typeof allSealed>
}
