// Every bounty of the arena, for the few places that need all of them. Read at most every 20 seconds.
import { listBounties } from '../../chain/client.ts'
import type { Bounty } from '../../chain/types.ts'

let last: { at: number; bounties: Promise<Bounty[]> } | null = null

export function allBounties(): Promise<Bounty[]> {
  if (last && Date.now() - last.at < 20_000) return last.bounties
  const bounties = listBounties({ limit: Infinity })
  last = { at: Date.now(), bounties }
  bounties.catch(() => {
    if (last?.bounties === bounties) last = null
  })
  return bounties
}

/** Call this after a transaction that changed a bounty, so that the next page reads them again. */
export const forgetBounties = () => void (last = null)
