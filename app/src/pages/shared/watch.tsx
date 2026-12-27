import { useKept } from './kept'
import { Button } from '../../ui'
import { watched } from './watched'

export { watched }
export const toggleWatch = (id: number) => watched.set((now) => (now.includes(id) ? now.filter((n) => n !== id) : [...now, id]))

export function WatchButton({ id }: { id: number }) {
  const [list] = useKept(watched)
  const on = list.includes(id)
  return (
    <Button quiet aria-pressed={on} aria-label={`Watch bounty ${id}`} onClick={() => toggleWatch(id)}>
      {on ? '★ Watched' : '☆ Watch'}
    </Button>
  )
}
