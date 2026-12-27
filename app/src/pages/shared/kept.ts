// State that outlives its page: a visitor who looks at another page meanwhile finds it again.
import { useSyncExternalStore } from 'react'
import { load, save } from '../../chain/storage' // not the whole folder: the frame of the app needs this, and the Stellar SDK is large

const values = new Map<string, unknown>()
const listeners = new Set<() => void>()

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

type Next<T> = T | ((now: T) => T)

export interface Kept<T> {
  get(): T
  set(next: Next<T>): void
}

/**
 * Lasts until the page is reloaded; with `reload` until the tab is closed; with `device` until the
 * visitor clears the browser's data. The last two must be plain JSON.
 */
export function kept<T>(key: string, initial: T, { reload = false, device = false } = {}): Kept<T> {
  const place = device ? 'device' : reload ? 'tab' : null
  const get = () => {
    if (!values.has(key)) values.set(key, (place && load<T>(key, place)) || initial)
    return values.get(key) as T
  }
  const set = (next: Next<T>) => {
    // Another tab may have changed what belongs to the whole device.
    if (device) values.delete(key)
    const value = typeof next === 'function' ? (next as (now: T) => T)(get()) : next
    values.set(key, value)
    if (place) save(key, value, place)
    listeners.forEach((listener) => listener())
  }
  return { get, set }
}

/** Like useState. */
export function useKept<T>({ get, set }: Kept<T>) {
  return [useSyncExternalStore(subscribe, get), set] as const
}
