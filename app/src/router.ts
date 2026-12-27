// Hash routes, so the app works as plain files on any host.
import { useSyncExternalStore } from 'react'

export type Route =
  | { page: 'home' }
  | { page: 'levels'; level?: number }
  | { page: 'board' }
  | { page: 'bounty'; id: number }
  | { page: 'trial'; id: number }
  | { page: 'open' }
  | { page: 'yours' }
  | { page: 'help' }
  | { page: 'network' }
  | { page: 'missing' }

/** The address without what follows a "?", which changes nothing about which page it is. */
export const pathOf = (hash: string) => hash.split('?', 1)[0]!
export const queryOf = (hash: string) => new URLSearchParams(hash.slice(pathOf(hash).length))

const plain = ['levels', 'board', 'open', 'yours', 'help', 'network'] as const

export function parse(hash: string): Route {
  const [page = '', number, ...rest] = pathOf(hash).replace(/^#?\/?/, '').replace(/\/$/, '').split('/')
  const missing: Route = { page: 'missing' }
  if (rest.length > 0) return missing

  if (number === undefined) {
    if (page === '') return { page: 'home' }
    const found = plain.find((name) => name === page)
    return found ? { page: found } : missing
  }

  if (!/^[1-9]\d{0,9}$/.test(number)) return missing
  const n = Number(number)
  if (page === 'levels') return n <= 3 ? { page, level: n } : missing
  // Ids are u32 in the contract.
  if (page === 'bounty' || page === 'trial') return n <= 0xffffffff ? { page, id: n } : missing
  return missing
}

/** Addresses for links: `<a href={to.bounty(3)}>`. */
export const to = {
  home: '#/',
  levels: '#/levels',
  level: (n: number) => `#/levels/${n}`,
  board: '#/board',
  bounty: (id: number) => `#/bounty/${id}`,
  trial: (id: number) => `#/trial/${id}`,
  open: '#/open',
  /** The form, filled in with the terms of an earlier bounty. */
  openLike: (id: number) => `#/open?like=${id}`,
  yours: '#/yours',
  help: '#/help',
  network: '#/network',
}

/** The whole address of a page here, for sending it to somebody. */
export const fullUrl = (href: string) => new URL(href, window.location.href).href

/** Changes what follows the "?", without a new page and without a new entry in the browser's history. */
export function setQuery(query: URLSearchParams) {
  const text = query.toString()
  window.history.replaceState(null, '', (pathOf(window.location.hash) || '#/') + (text && `?${text}`))
  window.dispatchEvent(new Event('peira:query'))
}

function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange)
  window.addEventListener('peira:query', onChange)
  return () => {
    window.removeEventListener('hashchange', onChange)
    window.removeEventListener('peira:query', onChange)
  }
}

export function useHash(): string {
  return useSyncExternalStore(subscribe, () => window.location.hash)
}
