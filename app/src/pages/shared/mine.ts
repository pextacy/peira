// What the visitor keeps about single bounties, on this device.
import { load } from '../../chain/storage'
import { kept } from './kept'

export const notes = kept<Record<number, string>>('notes', {}, { device: true })

export const progress = { looking: 'Looking at it', stuck: 'Stuck', done: 'Done with it' }
export type ProgressName = keyof typeof progress
export const states = kept<Record<number, ProgressName>>('states', {}, { device: true })

/** Whether this tab has rehearsed against this bounty (see useWorkbench). */
export const wasRehearsed = (id: number) => (load<unknown[]>(`history:${id}`)?.length ?? 0) > 0
