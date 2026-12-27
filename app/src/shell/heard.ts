import type { Bounty } from '../chain/types'
import { kept } from '../pages/shared/kept'

export type Known = Pick<Bounty, 'status' | 'attempts' | 'leavesAt'>
/** How each watched bounty looked when the visitor last heard of it. */
export const known = kept<Record<number, Known>>('watched:known', {}, { device: true })

/** Forgets the others, so that a bounty watched again later doesn’t report what happened in between. */
export function keepKnown(ids: readonly number[]) {
  const others = Object.keys(known.get()).some((id) => !ids.includes(Number(id)))
  if (others) known.set((all) => Object.fromEntries(Object.entries(all).filter(([id]) => ids.includes(Number(id)))))
}
