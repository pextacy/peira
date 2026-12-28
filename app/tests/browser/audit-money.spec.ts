// Bugs around opening a bounty and changing accounts. Nothing here sends a transaction.
import { expect, test, type Page } from '@playwright/test'
import deployment from '../../../deployments/testnet.json' with { type: 'json' }
import scenes from '../../../examples/scenes.json' with { type: 'json' }
import { fingerprint } from '../../src/chain/encode.ts'
import type { Step } from '../../src/chain/types.ts'
import { openVault } from './openVault.ts'
import { twoValues } from './twoValues.ts'
import { unfold } from './unfold.ts'

const vault = scenes.find((scene) => scene.name === 'vault')!
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const visit = (page: Page, name: string) => page.getByRole('navigation', { name: 'Pages' }).getByRole('link', { name }).click()

// The faucet never answers, so whatever needs test money stops after four tries.
test.beforeEach(({ page }) => page.route('https://friendbot.stellar.org/**', (route) => route.abort()))

test('a try that ends after another form was filled in says nothing about that one', async ({ page }) => {
  test.setTimeout(90_000)
  let asked = 0
  page.on('request', (request) => void (request.url().startsWith('https://friendbot.stellar.org/?addr=') && asked++))
  await page.goto('./#/open')
  await button(page, 'Fill it in').click()
  await page.getByLabel('A throwaway account').check()
  await button(page, 'Try the opening').click()
  await expect(page.getByText('Funding a throwaway account')).toBeVisible()
  await page.evaluate(() => (window.location.hash = '#/open?like=2'))
  await expect(page.getByRole('status').filter({ hasText: 'level1.wasm' })).toBeVisible()
  await expect(button(page, 'Try the opening')).toBeEnabled()
  await expect.poll(() => asked).toBe(4)
  await page.waitForTimeout(8000) // the pause after the last try, and a little more
  await expect(page.getByText('The opening doesn’t work yet')).toHaveCount(0)
  await expect(button(page, 'Try the opening')).toBeEnabled()
})

test('the values of a “Solvent” function are those of the form that was loaded last', async ({ page }) => {
  const load = (round: string) =>
    page.getByLabel('Load an unfinished bounty').setInputFiles({
      name: 'form.json',
      mimeType: 'application/json',
      buffer: Buffer.from(
        JSON.stringify({ peira: 'form', contract: { name: 'two.wasm', code: twoValues().toString('base64') }, ctorTexts: ['5', '10'], rule: 'Solvent', owes: 'owed', owesTexts: [round] }),
      ),
    })
  await page.goto('./#/open')
  await load('1')
  await expect(page.getByLabel('round', { exact: true })).toHaveValue('1')
  await load('2')
  await expect(page.getByLabel('round', { exact: true })).toHaveValue('2')
})

test('accounts can’t be changed while an attack is being sent, and can afterwards', async ({ page }) => {
  await page.goto('./')
  await button(page, 'Break a vault now').click()
  await visit(page, 'Yours')
  await unfold(page, 'Keep them, or start afresh')
  await unfold(page, 'Kept on this device')
  await expect(button(page, 'New accounts')).toBeDisabled()
  await expect(page.getByLabel('Restore a backup')).toBeDisabled()
  await expect(page.getByLabel('Load it from a file')).toBeDisabled()
  await expect(button(page, 'New accounts')).toBeEnabled()
  await expect(page.getByLabel('Load it from a file')).toBeEnabled()
})

test('a sealed attack is still offered on its bounty after the accounts were changed', async ({ page }) => {
  const id = await openVault()
  await page.goto('./#/yours')
  const accounts = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Throwaway accounts' }) })
  const address = async () => (await accounts.getByRole('link').nth(1).getAttribute('href'))!.split('/account/')[1]!
  const hunter = await address()
  const steps = vault.attack as Step[]
  const salt = '5a'.repeat(32)
  const attack = { id, hunter, steps, salt, fingerprint: fingerprint(id, hunter, steps, salt), sealTx: 'ab'.repeat(32), sealLedger: 1 }
  await page.evaluate(([name, text]) => sessionStorage.setItem(name!, text!), [`peira:${deployment.arena.slice(0, 8)}:sealed`, JSON.stringify([attack])])
  await page.reload()
  await unfold(page, 'Keep them, or start afresh')
  await button(page, 'New accounts').click()
  await expect(page.getByText(/^A sealed attack of yours is still waiting\./)).toBeVisible()
  await button(page, 'Make new ones').click()
  await expect.poll(address).not.toBe(hunter)
  await page.goto(`./#/bounty/${id}`)
  await expect(page.getByRole('heading', { name: 'Your sealed attack is waiting' })).toBeVisible()
})

test('a browser that keeps nothing says so, and leaves the accounts alone', async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('blocked', 'QuotaExceededError')
    }
  })
  await page.goto('./#/yours')
  await unfold(page, 'Keep them, or start afresh')
  await button(page, 'New accounts').click()
  await button(page, 'Make new ones').click()
  await expect(page.getByText('This browser doesn’t let Peira keep anything, so this can’t be done here.')).toBeVisible()
  await expect(page.getByText('Not changed')).toBeVisible()
})

const RPC = 'https://soroban-testnet.stellar.org/**'
const WALLET = 'GAQSPTBLTX7E6U3QOF4MKE2HPYLVMKZMZZYETJMUQFQ5YRDNOHQQY6HD'
/** Stands in for the extension Rabet. */
const rabet = (page: Page) => page.addInitScript((publicKey) => Object.assign(window, { rabet: { connect: async () => ({ publicKey }) } }), WALLET)

test('the result of a payment is still there after a look at another page', async ({ page }) => {
  await page.goto('./#/yours')
  let go = () => {}
  const gate = new Promise<void>((done) => (go = done))
  await page.route(RPC, async (route) => {
    await gate
    await route.fallback()
  })
  await unfold(page, 'Send XLM')
  await page.getByLabel('To this account').fill(WALLET)
  await button(page, 'Send it').click()
  await visit(page, 'Board')
  await visit(page, 'Yours')
  await expect(button(page, 'Send it')).toBeDisabled()
  go()
  // The new account holds nothing, so this is refused before anything is sent.
  await expect(page.getByText('Nothing was sent')).toBeVisible()
  await page.getByLabel('To this account').fill(WALLET)
  await expect(button(page, 'Send it')).toBeEnabled()
})

test('test XLM isn’t sent from a wallet that was disconnected', async ({ page }) => {
  await rabet(page)
  await page.goto('./#/yours')
  await button(page, 'Connect a wallet').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Rabet' }).click()
  await unfold(page, 'Send XLM')
  const from = page.getByLabel('From', { exact: true })
  await from.selectOption('Your wallet')
  await button(page, 'Disconnect it').click()
  await expect(from).toHaveValue('hunter')
  await page.getByLabel('To this account').fill(WALLET)
  await button(page, 'Send it').click()
  await expect(page.getByText('The account doesn’t hold that much. It has to keep 2 XLM.')).toBeVisible()
})

test('Yours says what couldn’t be read, and reads it again', async ({ page }) => {
  await page.route(RPC, (route) => route.abort())
  await page.goto('./#/yours')
  const balances = page.getByText('The balances couldn’t be read')
  await expect(balances).toHaveCount(2)
  await expect(page.getByText('Couldn’t be read.', { exact: true })).toHaveCount(2)
  await expect(page.getByText('Looking through the bounties')).toHaveCount(0)
  await page.unroute(RPC)
  const accounts = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Throwaway accounts' }) })
  await accounts.getByRole('button', { name: 'Try again' }).first().click()
  await expect(balances).toHaveCount(1)
  await expect(accounts.getByRole('button', { name: 'Get 10,000 XLM' })).toBeVisible()
})

test('terms that arrive late change nothing on another page', async ({ page }) => {
  let go = () => {}
  const gate = new Promise<void>((done) => (go = done))
  let asked = 0
  await page.route(RPC, async (route) => {
    asked++
    await gate
    await route.fallback()
  })
  await page.goto('./#/open?like=1')
  await expect(page.getByText('Filling in the terms of bounty 1')).toBeVisible()
  await expect.poll(() => asked).toBeGreaterThan(0)
  await page.evaluate(() => (window.location.hash = '#/board?q=abc'))
  await expect(page.getByRole('heading', { level: 1 })).not.toHaveText('Open a bounty')
  go()
  await page.waitForTimeout(5000)
  await expect(page).toHaveURL(/#\/board\?q=abc$/)
})

test('a balance that couldn’t be read can be read again', async ({ page }) => {
  await rabet(page)
  await page.goto('./#/open?like=1')
  await expect(page.getByText('vault.wasm').first()).toBeVisible()
  await page.route(RPC, (route) => route.abort())
  await page.getByLabel('My wallet').check()
  await button(page, 'Connect a wallet').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Rabet' }).click()
  const unread = page.getByText('The balance couldn’t be read')
  await expect(unread).toBeVisible()
  await page.unroute(RPC)
  await button(page, 'Try again').click()
  await expect(unread).toHaveCount(0)
  await expect(page.getByText(/^(holds [\d.,]+ XLM|can’t hold XLM yet)$/)).toBeVisible()
})
