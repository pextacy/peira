// Amounts written as a sum: "2 * 1000 + 1", "max", "2^64 - 1". No React here.
// Whole numbers only; a division drops the rest, as in Rust.

const LARGEST = 2n ** 127n - 1n
const NAMES: Record<string, bigint> = { max: LARGEST, min: -LARGEST - 1n }
/** Far beyond every amount, so that nothing grows without end on the way. */
const TOO_LARGE = 2n ** 300n

/** Whether this is more than a plain number. */
export const isSum = (text: string) => /[a-z*/^()+]|\d\s*[-−]/i.test(text)

/** The value, or null if it can't be computed. */
export function readSum(text: string): bigint | null {
  if (text.length > 200) return null
  const parts = text.replaceAll('−', '-').match(/\d{1,3}(?:,\d{3})+(?!\d)|\d+|[a-z]+|[-+*/^()]|\S/gi) ?? []
  let at = 0

  function sum(): bigint {
    let value = product()
    while (parts[at] === '+' || parts[at] === '-') value = parts[at++] === '+' ? fit(value + product()) : fit(value - product())
    return value
  }
  function product(): bigint {
    let value = sign()
    while (parts[at] === '*' || parts[at] === '/') {
      const times = parts[at++] === '*'
      const next = sign()
      if (!times && next === 0n) throw new Error('division by zero')
      value = fit(times ? value * next : value / next)
    }
    return value
  }
  function sign(): bigint {
    if (parts[at] !== '-') return power()
    at++
    return -sign()
  }
  function power(): bigint {
    const base = single()
    if (parts[at] !== '^') return base
    at++
    const exponent = sign()
    if (exponent < 0n || exponent > 300n) throw new Error('exponent')
    let value = 1n
    for (let i = 0n; i < exponent; i++) value = fit(value * base)
    return value
  }
  function single(): bigint {
    const part = parts[at++]
    if (part === '(') {
      const value = sum()
      if (parts[at++] !== ')') throw new Error('bracket')
      return value
    }
    if (part && /^\d/.test(part)) return fit(BigInt(part.replaceAll(',', '')))
    const named = part && Object.hasOwn(NAMES, part.toLowerCase()) ? NAMES[part.toLowerCase()] : undefined
    if (named === undefined) throw new Error('unknown')
    return named
  }
  function fit(value: bigint): bigint {
    if (value > TOO_LARGE || value < -TOO_LARGE) throw new Error('too large')
    return value
  }

  try {
    const value = sum()
    return at === parts.length ? value : null
  } catch {
    return null
  }
}
