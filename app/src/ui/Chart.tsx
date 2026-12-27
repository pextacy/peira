import { type PointerEvent, useState } from 'react'
import type { Moment, Step } from '../chain/types'
import { coins } from './format'

const people = [
  ['hunter', 'Hunter'],
  ['target', 'Contract'],
  ['victim', 'Victim'],
] as const
const W = 640
const H = 260
const LEFT = 64
const RIGHT = 16
const TOP = 26
const BOTTOM = 34

/** 1,000 → "1,000", 25,000 → "25K". */
const tick = (n: number) => (n < 10_000 ? n.toLocaleString('en-US') : new Intl.NumberFormat('en-US', { notation: 'compact' }).format(n))

/** A round number at or above the largest balance. */
function roundUp(n: number): number {
  const size = 10 ** Math.floor(Math.log10(Math.max(1, n)))
  return [1, 2, 4, 5, 8, 10].map((m) => m * size).find((m) => m >= n)!
}

/** Who holds how much after every step. The same numbers are in the table view. */
export function BalanceChart({ steps, moments, breakAt }: { steps: readonly Step[]; moments: readonly Moment[]; breakAt?: number }) {
  const [at, setAt] = useState<number | null>(null)
  const top = roundUp(Math.max(...moments.flatMap((m) => people.map(([key]) => Number(m[key])))))
  const x = (i: number) => LEFT + (moments.length === 1 ? 0 : (i / (moments.length - 1)) * (W - LEFT - RIGHT))
  const y = (n: bigint | number) => H - BOTTOM - (Number(n) / top) * (H - TOP - BOTTOM)
  const name = (i: number) => (i === 0 ? 'Start' : `${i}. ${steps[i - 1]?.func ?? ''}`)

  function find(event: PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    const place = (((event.clientX - box.left) / box.width) * W - LEFT) / (W - LEFT - RIGHT)
    setAt(Math.min(moments.length - 1, Math.max(0, Math.round(place * (moments.length - 1)))))
  }
  const now = at === null ? null : moments[at]

  return (
    <div className="chart">
      <ul className="chart-legend">
        {people.map(([key, who]) => (
          <li key={key}>
            <span className={`chart-key ${key}`} aria-hidden="true" /> {who}
          </li>
        ))}
      </ul>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Balances after every step. At the end: ${people.map(([key, who]) => `${who} ${coins(moments.at(-1)![key])}`).join(', ')}.`}
        onPointerMove={find}
        onPointerDown={find}
        onPointerLeave={() => setAt(null)}
      >
        {[0, top / 2, top].map((n) => (
          <g key={n}>
            <line className="chart-grid" x1={LEFT} x2={W - RIGHT} y1={y(n)} y2={y(n)} />
            <text x={LEFT - 10} y={y(n) + 4} textAnchor="end">
              {tick(n)}
            </text>
          </g>
        ))}
        {moments.map((_, i) => (
          <text key={i} x={x(i)} y={H - 10} textAnchor={i === 0 ? 'start' : i === moments.length - 1 ? 'end' : 'middle'}>
            {i === 0 ? 'Start' : i}
          </text>
        ))}
        {breakAt !== undefined && (
          <g className="chart-break">
            <line x1={x(breakAt)} x2={x(breakAt)} y1={TOP - 6} y2={H - BOTTOM} />
            <text x={x(breakAt)} y={14} textAnchor={breakAt === moments.length - 1 ? 'end' : 'middle'}>
              The rule breaks
            </text>
          </g>
        )}
        {at !== null && <line className="chart-at" x1={x(at)} x2={x(at)} y1={TOP} y2={H - BOTTOM} />}
        {people.map(([key]) => (
          <g key={key} className={`chart-line ${key}`}>
            <polyline points={moments.map((m, i) => `${x(i)},${y(m[key])}`).join(' ')} />
            {moments.map((m, i) => (
              <circle key={i} cx={x(i)} cy={y(m[key])} r={i === at ? 6 : 4} />
            ))}
          </g>
        ))}
      </svg>
      <p className="small chart-now">
        {now ? (
          <>
            <strong>{name(at!)}</strong> {people.map(([key, who]) => `${who} ${coins(now[key])}`).join(' · ')}
          </>
        ) : (
          <span className="muted">Coins after each step. Point at a step to read it, or choose the table.</span>
        )}
      </p>
    </div>
  )
}
