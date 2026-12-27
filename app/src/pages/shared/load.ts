import { useCallback, useEffect, useRef, useState } from 'react'
import { type Failure, failure } from './failure'

/**
 * Loads something from testnet, and again with `again()`. The last value stays while it loads again
 * or if that fails. `load` must keep its identity between renders.
 */
export function useLoad<T>(load: () => Promise<T>) {
  const [state, setState] = useState<{ value?: T; failed?: Failure; busy: boolean }>({ busy: true })
  const latest = useRef(0)

  const again = useCallback(async () => {
    const nr = ++latest.current
    setState(({ value }) => ({ value, busy: true }))
    const change = await load().then(
      (value) => ({ value }),
      (error: unknown) => ({ failed: failure(error) }),
    )
    if (nr === latest.current) setState(({ value }) => ({ value, ...change, busy: false }))
  }, [load])

  useEffect(() => {
    void again()
    return () => void latest.current++
  }, [again])

  // "Try again" is gone once it worked. A keyboard goes on at the start of the content.
  const { value, failed } = state
  const hadFailed = useRef(false)
  useEffect(() => {
    if (value === undefined) hadFailed.current ||= failed !== undefined
    else if (hadFailed.current) {
      hadFailed.current = false
      if (document.activeElement === document.body) document.querySelector('main')?.focus({ preventScroll: true })
    }
  }, [value, failed])

  return { ...state, again }
}

/** Calls `refresh` every 20 seconds, but only while the tab is visible and `on` is true. */
export function useRefresh(refresh: () => unknown, on: boolean) {
  const current = useRef(refresh)
  current.current = refresh
  useEffect(() => {
    if (!on) return
    const timer = setInterval(() => document.visibilityState === 'visible' && current.current(), 20_000)
    return () => clearInterval(timer)
  }, [on])
}

/** Makes the browser ask before the tab is closed or reloaded. */
export function useStayHere(on: boolean) {
  useEffect(() => {
    if (!on) return
    const ask = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [on])
}
