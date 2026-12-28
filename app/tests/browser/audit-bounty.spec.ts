// The pages of a bounty and of a trial when a public server is slow or silent. Nothing here sends a transaction.
import { expect, test, type Page } from '@playwright/test'
import { unfold } from './unfold.ts'
import deployment from '../../../deployments/testnet.json' with { type: 'json' }
import scenes from '../../../examples/scenes.json' with { type: 'json' }
import { openVault } from './openVault.ts'

const { bounty } = deployment.examples.vault
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

/** The arena can still be read, but nobody knows any transactions. `silent.on = false` ends it. */
async function silence(page: Page) {
  const silent = { on: true }
  await page.route('**/*', (route) => {
    const body = route.request().postData() ?? ''
    const asks = /"method":"(getHealth|getEvents)"/.test(body) || /\/accounts\/G\w+\/transactions/.test(route.request().url())
    return silent.on && asks ? route.fulfill({ status: 429, body: '{}' }) : route.fallback()
  })
  return silent
}

test('27: a failed lookup is not called "no longer available"', async ({ page }) => {
  const silent = await silence(page)
  await page.goto(`./#/bounty/${bounty}`)
  await expect(page.getByText('couldn’t be looked up').first()).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText(/no longer available/i)).toHaveCount(0)
  silent.on = false
  await button(page, 'Try again').click()
  await expect(button(page, 'Try again')).toHaveCount(0, { timeout: 30_000 })
})

test('35: a report waits for the transactions', async ({ page }) => {
  let go = () => {}
  const gate = new Promise<void>((done) => (go = done))
  await page.route('**/*', async (route) => {
    if (/"method":"(getHealth|getEvents)"/.test(route.request().postData() ?? '')) await gate
    await route.fallback()
  })
  await page.goto(`./#/trial/${bounty}`)
  await expect(button(page, 'Save a report')).toBeDisabled()
  await expect(button(page, 'Save the data')).toBeDisabled()
  go()
  await expect(button(page, 'Save a report')).toBeEnabled({ timeout: 30_000 })
  await expect(button(page, 'Save the data')).toBeEnabled()
})

test('36: the bounty is asked for when the button is pressed', async ({ page }) => {
  const open = await openVault()
  await page.goto(`./#/trial/${bounty}`)
  await unfold(page, 'Use this attack')
  const field = page.getByLabel('Number of an open bounty')
  await field.fill('999999999')
  await button(page, 'Load it there').click()
  await expect(page.getByText('There is no bounty with this number.')).toBeVisible()
  await field.fill('twelve')
  await expect(page.getByText('Write the number of a bounty, for example 12.')).toBeVisible()
  await expect(button(page, 'Load it there')).toBeDisabled()
  await field.fill(String(open))
  await button(page, 'Load it there').click()
  await expect(page).toHaveURL(new RegExp(`#/bounty/${open}\\?attack=`))
})

// The page goes on asking, so a question can be on its way when a test is over.
test.afterEach(({ page }) => page.unrouteAll({ behavior: 'ignoreErrors' }))

/** Until `closed.on`, the server answers as usual. Then every open bounty that it is asked for is withdrawn. */
async function withdrawals(page: Page) {
  const closed = { on: false }
  // A symbol in XDR: its length, then its letters, filled up to a multiple of 4 bytes.
  const from = '000000044f70656e'
  const into = '0000000957697468647261776e000000'
  await page.route(/soroban-testnet/, async (route) => {
    if (!closed.on || route.request().postDataJSON()?.method !== 'getLedgerEntries') return route.fallback()
    const answer = await (await route.fetch()).json()
    for (const entry of answer.result?.entries ?? []) entry.xdr = Buffer.from(Buffer.from(entry.xdr, 'base64').toString('hex').replace(from, into), 'hex').toString('base64')
    await route.fulfill({ json: answer })
  })
  return closed
}

test('r2-31: a bounty that closes leaves the focus with whoever is writing', async ({ page }) => {
  const closed = await withdrawals(page)
  await page.goto(`./#/bounty/${await openVault()}`)
  await unfold(page, 'Your notes')
  const notes = page.getByLabel('Notes about this bounty')
  await notes.fill('I will ')
  closed.on = true
  await expect(page.getByRole('heading', { name: 'The sponsor took the reward back' })).toBeVisible()
  await expect(notes).toBeFocused()
  await expect(page.getByRole('status').filter({ hasText: 'This bounty is closed now.' })).toHaveCount(1)
  await page.keyboard.type('go')
  await expect(notes).toHaveValue('I will go')
  await expect(page).toHaveURL(/#\/bounty\/\d+$/)
})

test('r2-31: otherwise the news takes the focus', async ({ page }) => {
  const closed = await withdrawals(page)
  await page.goto(`./#/bounty/${await openVault()}`)
  await expect(page.getByRole('heading', { name: 'Your notes' })).toBeVisible()
  closed.on = true
  await expect(page.locator('.target:focus').getByRole('heading', { name: 'The sponsor took the reward back' })).toBeVisible()
  await expect(page.getByText('This bounty is closed now.')).toHaveCount(0)
})

test('r2-33: the focus stays in "Get paid" when an account is chosen and changed', async ({ page }) => {
  await page.route('https://friendbot.stellar.org/**', (route) => route.abort())
  const { attack } = scenes.find((scene) => scene.name === 'vault')!
  await page.goto(`./#/bounty/${await openVault()}?attack=${Buffer.from(JSON.stringify(attack)).toString('base64url')}`)
  await button(page, 'Load these steps').click()
  await button(page, 'Rehearse for free').click()
  await button(page, 'Use a throwaway account').press('Enter')
  await expect(page.getByText('Paid to your throwaway account')).toBeFocused()
  await expect(button(page, 'Change')).toBeEnabled()
  await button(page, 'Change').press('Enter')
  await expect(page.getByRole('heading', { name: 'Who gets the reward?' })).toBeFocused()
})
