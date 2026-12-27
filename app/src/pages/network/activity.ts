// Counting what happened in the arena. No React here.
import { exampleOf } from '../../chain/examples.ts'
import type { ArenaEvent } from '../../chain/network.ts'
import type { Bounty } from '../../chain/types.ts'
import { ruleName } from '../../ui/words.ts'

/** Events of each day, oldest first, also for days without any. `day` names the day of a moment. */
export function perDay(events: readonly ArenaEvent[], day: (at: number) => string, now: number, days = 7): { day: string; count: number }[] {
  const counts = new Map<string, number>()
  for (let i = days - 1; i >= 0; i--) counts.set(day(now - i * 86_400), 0)
  for (const { at } of events) {
    const name = day(at)
    if (counts.has(name)) counts.set(name, counts.get(name)! + 1)
  }
  return [...counts].map(([name, count]) => ({ day: name, count }))
}

export const eventsCsv = (events: readonly ArenaEvent[]) =>
  ['time,kind,bounty,transaction', ...events.map(({ at, kind, bounty, tx }) => `${new Date(at * 1000).toISOString()},${kind},${bounty},${tx}`)].join('\n') + '\n'

export interface Group {
  name: string
  /** The hash of the code, for a link to the board. */
  hash?: string
  bounties: number
  open: number
  broken: number
  attempts: number
}

function group(bounties: readonly Bounty[], key: (bounty: Bounty) => string): Map<string, Group> {
  const groups = new Map<string, Group>()
  for (const bounty of bounties) {
    const name = key(bounty)
    const now = groups.get(name) ?? { name, bounties: 0, open: 0, broken: 0, attempts: 0 }
    now.bounties++
    now.attempts += bounty.attempts
    if (bounty.status === 'Open') now.open++
    if (bounty.status === 'Broken') now.broken++
    groups.set(name, now)
  }
  return groups
}

const largest = (groups: Iterable<Group>) => [...groups].sort((a, b) => b.bounties - a.bounties || a.name.localeCompare(b.name))

export const byContract = (bounties: readonly Bounty[]) =>
  largest(group(bounties, ({ offer }) => offer.target).values()).map((one) => ({ ...one, hash: one.name, name: exampleOf(one.name)?.title ?? one.name.slice(0, 8) }))

export const byRule = (bounties: readonly Bounty[]) => largest(group(bounties, ({ offer }) => ruleName(offer.rule)).values())
