// The hunters of this tab, so that a reload loses no sealed attack.
import { sealedAttacks, throwaway } from '../../chain'
import { kept } from '../shared/kept'

/** After a reload no wallet is connected, so its address has to be remembered to find its seals. */
const wallets = kept<string[]>('hunters', [], { reload: true })

export const rememberHunter = (address: string) => wallets.set((known) => [...new Set([...known, address])])

/** Every account that hunted in this tab. */
export const myHunters = () => [throwaway('hunter').address, ...wallets.get()]

/** Sealed here, but not struck yet. */
export const waitingAttacks = (id: number) => sealedAttacks(id, myHunters())
