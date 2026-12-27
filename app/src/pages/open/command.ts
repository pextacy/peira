// The opening from the command line. No React here.
import { ARENA } from '../../chain/config.ts'
import type { Offer } from '../../chain/types.ts'

/** null if a name in it could mean something to a shell. `source` is one of the visitor's own accounts. */
export function openCommand(offer: Offer, source = 'YOUR_ACCOUNT'): string | null {
  const names = offer.setup.map(({ func }) => func)
  if (typeof offer.rule === 'object' && 'Solvent' in offer.rule) names.push(offer.rule.Solvent[0])
  if (!names.every((name) => /^\w{1,32}$/.test(name))) return null
  const json = JSON.stringify(offer, (_, value) => (typeof value === 'bigint' ? String(value) : value))
  return `stellar contract invoke --network testnet --id ${ARENA} --source-account ${source} -- open --offer '${json}'`
}
