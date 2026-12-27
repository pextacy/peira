// The only test that sends transactions. It does what a visitor does: one press, and the reward arrives.
import { expect, test } from '@playwright/test'

const HORIZON = 'https://horizon-testnet.stellar.org'

test.describe.configure({ retries: 0, timeout: 240_000 })

test('one press breaks the vault and pays the reward on testnet', async ({ page, request }) => {
  await page.goto('./')
  await page.getByRole('button', { name: 'Break a vault now' }).click()

  // Testnet or its faucet may be slow. Then the page offers to go on, and a visitor would press that.
  const paid = page.getByRole('heading', { name: 'The vault broke. 50 XLM paid.' })
  const again = page.getByRole('button', { name: 'Try again' })
  for (let tries = 0; ; tries++) {
    await expect(paid.or(again)).toBeVisible({ timeout: 100_000 })
    if (await paid.isVisible()) break
    const reason = await page.getByRole('main').getByText('It stopped here').locator('..').innerText()
    test.info().annotations.push({ type: 'stopped', description: reason })
    console.log(`The page stopped and offered to try again: ${reason}`)
    expect(tries, 'the page stopped twice').toBeLessThan(1)
    await again.click()
  }

  // Open, seal and strike each link to their own transaction.
  const links = page.locator('.progress').getByRole('link', { name: 'Transaction' })
  await expect(links).toHaveCount(3)
  const hashes = await links.evaluateAll((all) => all.map((a) => (a as HTMLAnchorElement).href.split('/tx/')[1]))
  expect(new Set(hashes).size).toBe(3)
  await expect(page.getByText('The rule broke here')).toBeVisible()

  // Don't take the page's word for it: ask the network whether the strike paid this hunter.
  const hunter = (await page.getByRole('link', { name: /^G/ }).getAttribute('href'))!.split('/account/')[1]
  await expect(async () => {
    const response = await request.get(`${HORIZON}/transactions/${hashes[2]}/effects`)
    expect(response.ok()).toBe(true)
    const { _embedded } = await response.json()
    expect(_embedded.records).toContainEqual(
      expect.objectContaining({ type: 'account_credited', account: hunter, amount: '50.0000000', asset_type: 'native' }),
    )
  }).toPass({ timeout: 40_000 })

  await page.getByRole('link', { name: /^Trial \d+$/ }).click()
  await expect(page.getByRole('main')).toContainText('The rule broke at step 3 of 3.')
})
