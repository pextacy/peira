import { useEffect, useRef } from 'react'
import { useKept } from '../pages/shared/kept'
import { settings } from './settings'

const typing = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || target.matches('input, select, textarea'))

/** Single keys, unless the visitor switched them off, writes something or has a window open. `onKey` returns whether it used the key. */
export function useShortcuts(onKey: (key: string) => boolean) {
  const [{ keys }] = useKept(settings)
  const current = useRef(onKey)
  current.current = onKey
  useEffect(() => {
    if (!keys) return
    const listen = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || typing(event.target) || document.querySelector('dialog[open]')) return
      if (current.current(event.key)) event.preventDefault()
    }
    window.addEventListener('keydown', listen)
    return () => window.removeEventListener('keydown', listen)
  }, [keys])
}
