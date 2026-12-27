// How far the opening is. Kept outside the page, so that a look at another one doesn't lose it.
import type { Offer } from '../../chain'
import type { Failure } from '../shared/failure'
import { kept } from '../shared/kept'
import type { Done } from './Opened'

/** `pending`: the transaction was sent and may still arrive. */
export type NotOpened = Failure & { pending?: boolean }

export type Run =
  | { at: 'form'; failure?: NotOpened }
  | { at: 'trying'; doing: string }
  /** The opening worked in a simulation, with exactly this offer. */
  | { at: 'ready'; offer: Offer; fee: bigint; failure?: NotOpened }
  | { at: 'opening'; offer: Offer; fee: bigint }
  | { at: 'open'; done: Done }

export const keptRun = kept<Run>('open:run', { at: 'form' })
