/** Two choices of the visitor (shell/settings.ts) that change how everything is written. */
export const style = { utc: false, whole: false }

/** Whole coins of a trial's play money: 1000 → "1,000". */
export function coins(amount: bigint | string | number): string {
  return BigInt(amount).toLocaleString('en-US')
}

/** Beside the axis of the chart, where little fits: 1000 → "1,000", 25000 → "25K", 2.5e21 → "2.5E21". */
export const tick = (n: number) =>
  n < 10_000 ? n.toLocaleString('en-US') : new Intl.NumberFormat('en-US', n < 1e15 ? { notation: 'compact' } : { notation: 'scientific', maximumFractionDigits: 1 }).format(n)

/** With the word: "1,000 coins", "1 coin". */
export const coinCount = (amount: bigint | string | number) => `${coins(amount)} ${BigInt(amount) === 1n ? 'coin' : 'coins'}`

/** Testnet tokens, which have 7 decimals: 500000000 → "50". */
export function units(amount: bigint | string | number): string {
  const n = BigInt(amount)
  const size = n < 0n ? -n : n
  const rest = (size % 10_000_000n).toString().padStart(7, '0').replace(/0+$/, '')
  return `${n < 0n ? '−' : ''}${coins(size / 10_000_000n)}${rest && `.${rest}`}`
}

/** Unix seconds → "25 December, 14:05 GMT+3", in the visitor's own time zone or in UTC. */
export const date = (seconds: number) =>
  new Date(seconds * 1000).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
    timeZone: style.utc ? 'UTC' : undefined,
  })

/** Unix seconds → "14:05:30 GMT+3", in the same zone as `date`. */
export const time = (seconds: number) =>
  new Date(seconds * 1000).toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    timeZoneName: 'short',
    timeZone: style.utc ? 'UTC' : undefined,
  })

/** "2 days 3 hours", "5 minutes", "less than a minute" */
export function span(seconds: number): string {
  const minutes = Math.floor(Math.max(0, seconds) / 60)
  const parts: [number, string][] = [
    [Math.floor(minutes / 1440), 'day'],
    [Math.floor(minutes / 60) % 24, 'hour'],
    [minutes % 60, 'minute'],
  ]
  const from = parts.findIndex(([n]) => n > 0)
  if (from < 0) return 'less than a minute'
  return parts.slice(from, from + 2).filter(([n]) => n > 0).map(([n, word]) => `${n} ${word}${n === 1 ? '' : 's'}`).join(' ')
}

/** "3 hours ago" */
export const ago = (seconds: number, now = Date.now() / 1000) => `${span(now - seconds)} ago`

/** "CBAMJL…F423" */
export function short(text: string, start = 6, end = 4): string {
  return text.length <= start + end + 1 ? text : `${text.slice(0, start)}…${text.slice(-end)}`
}
