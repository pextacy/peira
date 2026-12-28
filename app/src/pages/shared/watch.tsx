import { useKept } from './kept'
import { Button } from '../../ui'
import { watched } from './watched'

export { watched }
export const toggleWatch = (id: number) => watched.set((now) => (now.includes(id) ? now.filter((n) => n !== id) : [...now, id]))

/** `small`: only the star. */
export function WatchButton({ id, small }: { id: number; small?: boolean }) {
  const [list] = useKept(watched)
  const on = list.includes(id)
  return (
    <Button quiet className={small ? 'star' : undefined} title={small ? 'Watch' : undefined} aria-pressed={on} aria-label={`Watch bounty ${id}`} onClick={() => toggleWatch(id)}>
      {on ? '★' : '☆'}{!small && (on ? ' Watched' : ' Watch')}
    </Button>
  )
}
