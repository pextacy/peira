import { useEffect } from 'react'

const usable = (element: Element | undefined) =>
  element ? [element, ...element.querySelectorAll('*')].filter((one): one is HTMLElement => one.matches('a[href], button:not(:disabled), summary')) : []

/**
 * A button that is pressed with the keyboard often disappears with its question or its row. The focus then goes to
 * what took its place, or to what stands before it, and not to the top of the page.
 */
export function useKeptFocus() {
  useEffect(() => {
    const listen = (event: MouseEvent) => {
      const pressed = event.target instanceof Element ? event.target.closest('button') : null
      if (!pressed || event.detail !== 0) return // a mouse or a finger
      // Every element around the button, and the place in it that leads to the button.
      const around: { box: Element; at: number }[] = []
      for (let one: Element = pressed; one.parentElement && one.tagName !== 'MAIN'; one = one.parentElement) {
        around.push({ box: one.parentElement, at: [...one.parentElement.children].indexOf(one) })
      }
      setTimeout(() => {
        const lost = !document.activeElement || document.activeElement === document.body || document.activeElement === pressed
        const gone = !pressed.isConnected || (pressed.disabled && pressed.ariaBusy !== 'true')
        if (!lost || !gone) return
        const left = around.find(({ box }) => box.isConnected)
        if (!left) return
        const { children } = left.box
        const next = usable(children[left.at])[0]
        const before = [...children].slice(0, left.at).reverse().map((one) => usable(one).at(-1)).find(Boolean)
        ;(next ?? before)?.focus({ preventScroll: true })
      }, 60)
    }
    document.addEventListener('click', listen, true)
    return () => document.removeEventListener('click', listen, true)
  }, [])
}
