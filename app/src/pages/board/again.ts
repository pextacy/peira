// Reading the board again. The number of bounties and their records come from separate requests, and either
// answer can be a moment old. No React here.
import type { Bounty } from '../../chain/types.ts'

/** So many of the newest numbers are asked for again while they are missing from the list. */
const RECENT = 100

/** The open ones, whatever is new since `before`, and recent ones that weren’t found. A closed bounty never changes. */
export function toAskAgain(bounties: readonly Bounty[], before: number, newest: number, oldest: number): number[] {
  const known = new Set(bounties.map(({ id }) => id))
  const ids = bounties.filter(({ status }) => status === 'Open').map(({ id }) => id)
  for (let id = Math.max(1, oldest, Math.min(before, newest - RECENT) + 1); id <= newest; id++) if (!known.has(id)) ids.push(id)
  return ids
}

/** Every bounty once, as last read, the newest first. */
export const merge = (old: readonly Bounty[], fresh: readonly Bounty[]): Bounty[] =>
  [...new Map([...old, ...fresh].map((bounty) => [bounty.id, bounty])).values()].sort((a, b) => b.id - a.id)
