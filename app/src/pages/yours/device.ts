// What this device keeps, as a file: notes, names, saved attacks, choices. No accounts and no keys.
import { ARENA, checkSteps, deviceItems, PeiraError, save } from '../../chain'

type Check = (value: any) => boolean
const isMap = (value: any, fine: Check) => typeof value === 'object' && value !== null && !Array.isArray(value) && Object.values(value).every(fine)
const isText: Check = (value) => typeof value === 'string' && value.length <= 5000
const isYes: Check = (value) => typeof value === 'boolean'
const isId: Check = (value) => Number.isInteger(value) && value >= 0
const ids: Check = (value) => Array.isArray(value) && value.every(isId)
const texts: Check = (value) => isMap(value, isText)
const drafts: Check = (value) =>
  Array.isArray(value) &&
  value.every((one) => {
    try {
      return isText(one.name) && /^[0-9a-f]{64}$/.test(one.target) && isId(one.at) && checkSteps(one.steps).length > 0
    } catch {
      return false
    }
  })

/** What may be in such a file, in the words of the page. Everything else is left out. */
const parts: Record<string, { name: string; fine: Check }> = {
  notes: { name: 'Notes about bounties', fine: texts },
  states: { name: 'How far you are with bounties', fine: (value) => isMap(value, (one) => ['looking', 'stuck', 'done'].includes(one)) },
  names: { name: 'Names for addresses', fine: texts },
  drafts: { name: 'Saved attacks', fine: drafts },
  views: { name: 'Saved views of the board', fine: texts },
  watched: { name: 'Watched bounties', fine: ids },
  hidden: { name: 'Hidden bounties', fine: ids },
  recent: { name: 'Bounties opened lately', fine: ids },
  seen: { name: 'Your last visit to the board', fine: isId },
  settings: { name: 'Settings', fine: (value) => isMap(value, () => true) && ['device', 'light', 'dark'].includes(value.look) },
  'auto-rehearse': { name: 'Rehearse by itself', fine: isYes },
  'board:table': { name: 'The board as a table', fine: isYes },
  comments: { name: 'Comments of functions', fine: isYes },
  wrap: { name: 'Wrapped code', fine: isYes },
}

/** What is kept at the moment, for the list on the page. */
export const keptParts = () => deviceItems().flatMap(([key]) => (parts[key] ? [parts[key].name] : []))

export const writeDevice = () =>
  JSON.stringify({ peira: 'device', arena: ARENA, items: Object.fromEntries(deviceItems().filter(([key]) => parts[key]).map(([key, text]) => [key, JSON.parse(text)])) }, null, 2)

/** Checks the whole file before anything of it is used. */
export function readDevice(text: string): Record<string, unknown> {
  let value: any
  try {
    value = JSON.parse(text)
  } catch {
    value = null
  }
  if (value?.peira !== 'device') throw new PeiraError('This file doesn’t hold what a device keeps for Peira.')
  if (value.arena !== ARENA) throw new PeiraError('This file belongs to another arena, so its bounties aren’t here.')
  const items = Object.entries(value.items ?? {}).filter(([key]) => Object.hasOwn(parts, key))
  const wrong = items.find(([key, item]) => !parts[key]!.fine(item))
  if (wrong) throw new PeiraError(`This part of the file is damaged: ${parts[wrong[0]]!.name}`)
  return Object.fromEntries(items)
}

export const names = (items: Record<string, unknown>) => Object.keys(items).map((key) => parts[key]!.name)

export const keepItems = (items: Record<string, unknown>) => Object.entries(items).forEach(([key, value]) => save(key, value, 'device'))
