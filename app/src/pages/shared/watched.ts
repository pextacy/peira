import { kept } from './kept'

/** The bounties that the visitor follows on this device. */
export const watched = kept<number[]>('watched', [], { device: true })
