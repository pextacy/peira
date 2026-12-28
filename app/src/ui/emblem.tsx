// The mark of Peira: a stone in three pieces with a gold core. While a vault is being
// attacked the large one is whole, cracks a little with every transaction, and opens when the rule breaks.
import { useEffect, useRef, useState } from 'react'

type Shape = [x: number, y: number][]

const open: Record<'left' | 'right' | 'below' | 'core', Shape> = {
  left: [[29.39, 2], [31.54, 12.34], [19.46, 28.31], [4.41, 39.06], [4.2, 16.33]],
  right: [[38.91, 4.76], [59.8, 16.44], [59.8, 46.33], [40.14, 26.37], [37.68, 15.82]],
  below: [[27.96, 38.66], [49.66, 46.23], [52.22, 50.33], [32.05, 62], [5.53, 46.54], [16.59, 40.5]],
  core: [[33.69, 15.21], [38.09, 29.24], [51.1, 42.96], [28.67, 35.99], [13.42, 37.32], [23.45, 29.44]],
}
/** The same corners while the stone is whole. The pieces meet at its cracks, and nothing of the core shows. */
const whole: typeof open = {
  left: [[32.05, 0.8], [33.4, 13], [30.6, 30.2], [4.2, 46.3], [4.2, 16.5]],
  right: [[32.05, 0.8], [59.8, 16.5], [59.8, 46.3], [30.6, 30.2], [33.4, 13]],
  below: [[30.6, 30.2], [46, 38.7], [59.8, 46.3], [32.05, 62], [4.2, 46.3], [17, 38.5]],
  core: [[30.6, 30.2], [30.6, 30.2], [30.6, 30.2], [30.6, 30.2], [30.6, 30.2], [30.6, 30.2]],
}

const points = (part: keyof typeof open, at: number) =>
  open[part].map(([x, y], i) => whole[part][i]!.map((from, axis) => (from + ((axis ? y : x) - from) * at).toFixed(2)).join(' ')).join(' ')

const Pieces = ({ at }: { at: number }) => (
  <>
    {(['left', 'right', 'below'] as const).map((part) => (
      <polygon key={part} points={points(part, at)} />
    ))}
    {/* Gold means that the rule broke, so the first cracks show none. */}
    {at > 0.4 && <polygon className="mark-core" points={points('core', at)} />}
  </>
)

/** The same as a solid: three sides that catch the light differently, and a cut stone inside. */
const Solid = ({ at }: { at: number }) => {
  const core = open.core.map(([x, y], i) => whole.core[i]!.map((from, axis) => from + ((axis ? y : x) - from) * at))
  const middle = [30.6 + at, 30.2 + 3 * at]
  const facet = (...corners: number[]) => [...corners.map((i) => core[i]!), middle].map((point) => point.map((n) => n.toFixed(2)).join(' ')).join(' ')
  return (
    <>
      {(['left', 'right', 'below'] as const).map((part) => (
        <polygon key={part} className={`side ${part}`} points={points(part, at)} />
      ))}
      {at > 0.4 && (
        <g className="core">
          <polygon points={facet(5, 0, 1)} />
          <polygon points={facet(1, 2, 3)} />
          <polygon points={facet(3, 4, 5)} />
        </g>
      )}
    </>
  )
}

/** Only its outline, large and faint, behind a title. */
export function Ghost() {
  return (
    <svg className="ghost" viewBox="0 0 64 64" aria-hidden="true">
      {(['left', 'right', 'below', 'core'] as const).map((part) => (
        <polygon key={part} points={points(part, 1)} />
      ))}
    </svg>
  )
}

export function Mark() {
  return (
    <svg className="mark" viewBox="0 0 64 64" aria-hidden="true">
      <Pieces at={1} />
    </svg>
  )
}

/** `to`: 0 is whole, 1 is broken open. A change is played, unless the visitor wants no motion. */
export function Emblem({ to }: { to: number }) {
  const [at, setAt] = useState(to)
  const now = useRef(to)
  useEffect(() => {
    const from = now.current
    if (from === to) return
    const still = document.documentElement.dataset.motion === 'none' || window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const begin = performance.now()
    let frame = 0
    const draw = (time: number) => {
      const part = still ? 1 : Math.min(1, Math.max(0, (time - begin) / 700))
      now.current = from + (to - from) * (1 - (1 - part) ** 4) // quick at first, like something that gives way
      setAt(now.current)
      if (part < 1) frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [to])
  return (
    <svg className={to === 1 ? 'emblem open' : 'emblem'} viewBox="0 0 64 64" aria-hidden="true">
      <Solid at={at} />
    </svg>
  )
}
