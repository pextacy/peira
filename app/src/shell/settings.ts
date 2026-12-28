// How the app looks on this device.
import { kept } from '../pages/shared/kept'
import { style } from '../ui/format'

export interface Settings {
  look: 'dark' | 'light' | 'device'
  large: boolean
  /** Single keys as shortcuts. They can get in the way of speech input, so they can be switched off. */
  keys: boolean
  // Added later, so somebody's saved settings may lack them.
  contrast?: boolean
  still?: boolean
  utc?: boolean
  whole?: boolean
}

export const settings = kept<Settings>('settings', { look: 'light', large: false, keys: true }, { device: true })

const deviceIsLight = window.matchMedia('(prefers-color-scheme: light)')

export function applySettings() {
  const { look, large, contrast, still, utc, whole } = settings.get()
  style.utc = Boolean(utc)
  style.whole = Boolean(whole)
  const light = look === 'light' || (look === 'device' && deviceIsLight.matches)
  const root = document.documentElement
  root.dataset.look = light ? 'light' : 'dark'
  root.dataset.text = large ? 'large' : 'normal'
  root.dataset.contrast = contrast ? 'strong' : 'normal'
  root.dataset.motion = still ? 'none' : 'normal'
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', light ? '#ffffff' : '#0c1230')
}

deviceIsLight.addEventListener('change', applySettings)
