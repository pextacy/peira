// Every bounty of the arena, for the few places that need all of them. Read at most every 20 seconds.
import { type Bounty, listBounties } from '../../chain'

/** Enough for a testnet arena. The network archives older ones after about 90 days. */
const MOST = 2000
let last: { at: number; bounties: Promise<Bounty[]> } | null = null

export function allBounties(): Promise<Bounty[]> {
  if (last && Date.now() - last.at < 20_000) return last.bounties
  const bounties = listBounties({ limit: MOST })
  last = { at: Date.now(), bounties }
  bounties.catch(() => (last = null))
  return bounties
}
