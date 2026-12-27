import { Fragment, useRef } from 'react'
import type { Example } from '../../chain'
import { Arrived, Button, Card, Prose, StepList } from '../../ui'
import { kept, useKept } from '../shared/kept'
import type { Playable } from '../shared/tryout'

/** One hint for each press. The solution is a press of its own, after the last hint. */
export function Hints({ name, example: { hints, attack, explanation } }: { name: Playable; example: Example }) {
  const [shown, setShown] = useKept(useRef(kept(`hints:${name}`, 0, { reload: true })).current)
  const pressed = useRef(false)
  const Solution = pressed.current ? Arrived : Fragment
  const solved = shown > hints.length

  return (
    <Card title="Hints" aside={<span className="small muted">{Math.min(shown, hints.length)} of {hints.length} shown</span>}>
      {shown === 0 && <p className="muted">Stuck? Each hint says a little more than the one before.</p>}
      <ol className="levels-hints" aria-live="polite">
        {hints.slice(0, shown).map((hint) => (
          <li key={hint}>
            <Prose text={hint} />
          </li>
        ))}
      </ol>
      {!solved && (
        <Button quiet onClick={() => { pressed.current = true; setShown(shown + 1) }}>
          {shown === 0 ? 'Show a hint' : shown < hints.length ? 'Show the next hint' : 'Show the solution'}
        </Button>
      )}
      {solved && (
        <Solution>
          <h3>The solution</h3>
          <StepList steps={attack} />
          <p>
            <Prose text={explanation} />
          </p>
        </Solution>
      )}
    </Card>
  )
}
