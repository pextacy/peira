// Which bounties the board shows, and in which order. The choice lives in the address. No React here.
import { parseAmount, tokenSymbol } from '../../chain/config.ts'
import { exampleOf, titleOf } from '../../chain/examples.ts'
import { plainAmount } from '../../chain/terms.ts'
import type { Bounty } from '../../chain/types.ts'
import { units } from '../../ui/format.ts'
import { ruleName } from '../../ui/words.ts'

export interface Filter {
  q: string
  rule: '' | 'NoProfit' | 'Solvent' | 'Check'
  token: '' | 'XLM' | 'USDC'
  /** Peira's own practice contracts, or everybody else's. */
  code: '' | 'practice' | 'others'
  /** The smallest reward, as typed. */
  min: string
  status: '' | 'Open' | 'Broken' | 'Withdrawn'
  /** Whether the sponsor has announced to leave. */
  notice: '' | 'given' | 'none'
  untried: boolean
  watched: boolean
  /** Without the visitor's own bounties. */
  others: boolean
  /** Also those that the visitor has hidden. */
  hidden: boolean
  sort: 'newest' | 'oldest' | 'reward' | 'attempts'
}

export const everything: Filter = { q: '', rule: '', token: '', code: '', min: '', status: '', notice: '', untried: false, watched: false, others: false, hidden: false, sort: 'newest' }

const choices = {
  rule: ['NoProfit', 'Solvent', 'Check'],
  token: ['XLM', 'USDC'],
  code: ['practice', 'others'],
  status: ['Open', 'Broken', 'Withdrawn'],
  notice: ['given', 'none'],
  sort: ['newest', 'oldest', 'reward', 'attempts'],
}

/** Unknown values are ignored, because anybody can write an address. */
export function readFilter(query: URLSearchParams): Filter {
  const one = (name: keyof typeof choices, otherwise: string) => {
    const value = query.get(name) ?? ''
    return choices[name].includes(value) ? value : otherwise
  }
  return {
    q: (query.get('q') ?? '').slice(0, 100),
    rule: one('rule', '') as Filter['rule'],
    token: one('token', '') as Filter['token'],
    code: one('code', '') as Filter['code'],
    min: (query.get('min') ?? '').slice(0, 30),
    status: one('status', '') as Filter['status'],
    notice: one('notice', '') as Filter['notice'],
    untried: query.get('untried') === '1',
    watched: query.get('watched') === '1',
    others: query.get('others') === '1',
    hidden: query.get('hidden') === '1',
    sort: one('sort', 'newest') as Filter['sort'],
  }
}

export function writeFilter(filter: Filter): URLSearchParams {
  const query = new URLSearchParams()
  for (const [name, value] of Object.entries(filter)) {
    if (value !== everything[name as keyof Filter]) query.set(name, value === true ? '1' : String(value))
  }
  return query
}

/** Whether anything is left out. The order alone leaves nothing out, and neither does an amount that can't be read. */
export const narrows = (filter: Filter) =>
  [...writeFilter({ ...filter, q: filter.q.trim(), min: parseAmount(filter.min) ? filter.min : '', hidden: false }).keys()].some((name) => name !== 'sort')

/** What belongs to the visitor: watched and hidden bounties, and own accounts. */
export interface Own {
  watched: readonly number[]
  hidden: readonly number[]
  accounts: readonly string[]
  /** Names given to addresses, which the board shows instead of them. */
  names?: Readonly<Record<string, string>>
}

const ruleKind = ({ offer: { rule } }: Bounty) => (typeof rule === 'string' ? rule : 'Solvent' in rule ? 'Solvent' : 'Check')

function fits(bounty: Bounty, filter: Filter, { watched, hidden, accounts, names }: Own): boolean {
  const { id, offer, attempts, status, leavesAt } = bounty
  const min = parseAmount(filter.min)
  const example = exampleOf(offer.target)
  const q = filter.q.trim().toLowerCase().replace(/^#/, '')
  const words = [offer.sponsor, names?.[offer.sponsor] ?? '', offer.target, titleOf(offer.target) ?? ''].map((word) => word.toLowerCase())
  if (typeof offer.rule === 'object') words.push('Solvent' in offer.rule ? offer.rule.Solvent[0].toLowerCase() : offer.rule.Check)
  return (
    (!q || String(id) === q || (!/^\d{1,9}$/.test(q) && words.some((word) => word.includes(q)))) &&
    (!filter.rule || ruleKind(bounty) === filter.rule) &&
    (!filter.token || tokenSymbol(offer.token) === filter.token) &&
    (!filter.code || (example !== undefined) === (filter.code === 'practice')) &&
    (!filter.untried || attempts === 0) &&
    (!min || offer.reward >= min) &&
    (!filter.status || status === filter.status) &&
    (!filter.notice || (leavesAt > 0) === (filter.notice === 'given')) &&
    (!filter.others || !accounts.includes(offer.sponsor)) &&
    (filter.hidden || !hidden.includes(id)) &&
    (!filter.watched || watched.includes(id))
  )
}

const orders: Record<Filter['sort'], (a: Bounty, b: Bounty) => number> = {
  newest: (a, b) => b.id - a.id,
  oldest: (a, b) => a.id - b.id,
  // Two tokens can't be compared, so each keeps to itself.
  reward: (a, b) =>
    tokenSymbol(b.offer.token).localeCompare(tokenSymbol(a.offer.token)) || Number(b.offer.reward > a.offer.reward) - Number(b.offer.reward < a.offer.reward) || b.id - a.id,
  attempts: (a, b) => a.attempts - b.attempts || b.id - a.id,
}

export const applyFilter = (bounties: readonly Bounty[], filter: Filter, watched: readonly number[], own: Omit<Own, 'watched'> = { hidden: [], accounts: [] }) =>
  bounties.filter((bounty) => fits(bounty, filter, { ...own, watched })).sort(orders[filter.sort])

const rows = (bounties: readonly Bounty[]) =>
  bounties.map((bounty) => {
    const { id, status, attempts, leavesAt, offer } = bounty
    return {
      id, status, attempts,
      reward: plainAmount(offer.reward),
      token: tokenSymbol(offer.token),
      rule: ruleKind(bounty),
      contract: offer.target,
      sponsor: offer.sponsor,
      leaves_at: leavesAt ? new Date(leavesAt * 1000).toISOString() : '',
    }
  })

export const toJson = (bounties: readonly Bounty[]) => JSON.stringify(rows(bounties), null, 2)

export function toCsv(bounties: readonly Bounty[]): string {
  const names = ['id', 'status', 'attempts', 'reward', 'token', 'rule', 'contract', 'sponsor', 'leaves_at'] as const
  // Numbers, addresses and hashes only, so nothing needs quotes.
  return [names.join(','), ...rows(bounties).map((row) => names.map((name) => row[name]).join(','))].join('\n') + '\n'
}

/** The rewards of these bounties together, for each token that occurs. */
export function sums(bounties: readonly Bounty[]): { token: string; sum: bigint }[] {
  const all = new Map<string, bigint>()
  for (const { offer } of bounties) all.set(tokenSymbol(offer.token), (all.get(tokenSymbol(offer.token)) ?? 0n) + offer.reward)
  return [...all].map(([token, sum]) => ({ token, sum })).sort((a, b) => b.token.localeCompare(a.token))
}

/** The list as a table for an issue or a README. `link` gives the address of a bounty. */
export const toMarkdown = (bounties: readonly Bounty[], link: (id: number) => string) =>
  [
    '| Bounty | Status | Reward | Rule | Attempts |',
    '|---|---|---|---|---|',
    ...bounties.map(({ id, status, offer, attempts }) => `| [${id}](${link(id)}) | ${status} | ${units(offer.reward)} test ${tokenSymbol(offer.token)} | ${ruleName(offer.rule)} | ${attempts} |`),
    '',
  ].join('\n')
