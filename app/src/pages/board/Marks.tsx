import type { Bounty } from '../../chain'
import { useKept } from '../shared/kept'
import { notes, progress, states, wasRehearsed } from '../shared/mine'

/** What the visitor has to do with a bounty. */
export function Marks({ bounty: { id, offer }, mine }: { bounty: Bounty; mine: readonly string[] }) {
  const [noted] = useKept(notes)
  const [far] = useKept(states)
  const marks = [
    mine.includes(offer.sponsor) && 'Yours',
    far[id] && progress[far[id]],
    noted[id] && 'With your notes',
    wasRehearsed(id) && 'Rehearsed',
  ].filter(Boolean)
  return marks.length ? <span className="board-marks">{marks.join(' · ')}</span> : null
}
