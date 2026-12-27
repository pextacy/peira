import { useEffect, useState } from 'react'
import { type Bounty, readBounties } from '../chain'
import { kept, useKept } from '../pages/shared/kept'
import { to } from '../router'
import { Button } from '../ui'

type Known = Pick<Bounty, 'status' | 'attempts' | 'leavesAt'>
/** How each watched bounty looked when the visitor last heard of it. */
const known = kept<Record<number, Known>>('watched:known', {}, { device: true })

/** What changed, in a few words. The most important change only. */
function news(was: Known, { status, attempts, leavesAt }: Known): string | null {
  if (status !== was.status) return status === 'Broken' ? 'was broken' : 'was withdrawn'
  if (leavesAt > 0 && was.leavesAt === 0) return 'got notice from its sponsor'
  const more = attempts - was.attempts
  return more > 0 ? `got ${more === 1 ? 'a new attempt' : `${more} new attempts`}` : null
}

/** Says on every page when a watched bounty changed. Looks once a minute, while the tab is visible. */
export default function WatchNews({ ids }: { ids: number[] }) {
  const [before, setKnown] = useKept(known)
  const [now, setNow] = useState<Bounty[]>([])
  const wanted = ids.join()

  useEffect(() => {
    let current = true
    const look = () =>
      readBounties(wanted.split(',').map(Number)).then(
        (found) => {
          if (!current) return
          setNow(found)
          // What is watched since now is no news yet.
          const fresh = found.filter(({ id }) => !known.get()[id])
          if (fresh.length) hear(fresh)
        },
        () => {}, // The next look may work.
      )
    void look()
    const timer = setInterval(() => document.visibilityState === 'visible' && look(), 60_000)
    return () => {
      current = false
      clearInterval(timer)
    }
  }, [wanted])

  const hear = (bounties: Bounty[]) =>
    setKnown((all) => ({ ...all, ...Object.fromEntries(bounties.map(({ id, status, attempts, leavesAt }) => [id, { status, attempts, leavesAt }])) }))

  const changed = now.flatMap((bounty) => {
    const text = ids.includes(bounty.id) && before[bounty.id] ? news(before[bounty.id]!, bounty) : null
    return text ? [{ bounty, text }] : []
  })
  return (
    <div role="status">
      {changed.length > 0 && (
        <div className="watch-news">
          <ul>
            {changed.map(({ bounty: { id, status }, text }) => (
              <li key={id}>
                <a href={status === 'Broken' ? to.trial(id) : to.bounty(id)}>Bounty {id}</a>, which you watch, {text}.
              </li>
            ))}
          </ul>
          <Button quiet onClick={() => hear(changed.map(({ bounty }) => bounty))}>
            Got it
          </Button>
        </div>
      )}
    </div>
  )
}
