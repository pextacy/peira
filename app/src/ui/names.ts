import { kept } from '../pages/shared/kept'

/** Names that the visitor gave to addresses, on this device. */
export const addressNames = kept<Record<string, string>>('names', {}, { device: true })
