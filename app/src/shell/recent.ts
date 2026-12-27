import { kept } from '../pages/shared/kept'

/** The bounties opened last on this device, newest first. */
export const recent = kept<number[]>('recent', [], { device: true })

export const remember = (id: number) => recent.get()[0] === id || recent.set((now) => [id, ...now.filter((n) => n !== id)].slice(0, 6))
