import { test } from '@playwright/test'
import deployment from '../../../deployments/testnet.json' with { type: 'json' }
import { listBounties } from '../../src/chain/client.ts'
import { offerOf } from '../../src/chain/examples.ts'
import type { Offer } from '../../src/chain/types.ts'

let found: Promise<number | undefined> | undefined
/** An open bounty with the vault's own scene and rule. Anybody can break one at any time, and without one the test is skipped. */
export async function openVault(): Promise<number> {
  const terms = ({ ctor, setup, purse, rule }: Offer) => JSON.stringify([ctor, setup, String(purse), rule])
  const wanted = terms(offerOf('vault', '', 1n))
  found ??= listBounties({ limit: 2000 }).then(
    (all) => all.findLast(({ status, offer }) => status === 'Open' && offer.target === deployment.wasm.vault && terms(offer) === wanted)?.id,
  )
  const id = await found
  test.skip(id === undefined, 'no bounty on the vault is open')
  return id!
}
