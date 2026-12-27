// What can be seen without sending anything. The pages read the live testnet; a rehearsal is only simulated.
import { expect, test, type Page } from '@playwright/test'
import { twoValues } from './twoValues.ts'
import deployment from '../../../deployments/testnet.json' with { type: 'json' }

// The first screen asks the faucet for test money at once. These tests don't need any.
test.beforeEach(({ page }) => page.route('https://friendbot.stellar.org/**', (route) => route.abort()))

const title = (page: Page, name: string | RegExp) => page.getByRole('heading', { level: 1, name })

test('the first screen says what happens and offers one press', async ({ page }) => {
  await page.goto('./')
  await expect(title(page, 'Break it. Get paid.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Break a vault now' })).toBeEnabled()
  await expect(page.getByText('No wallet needed.')).toBeVisible()
  await expect(page.getByText('Testnet only')).toBeVisible()
  await expect(page.getByText('Never post a contract that holds real money.')).toBeVisible()
  await expect(page.getByRole('main').getByRole('listitem')).toHaveText([/deposit\(/, /give\(/, /withdraw\(/])
  await expect(page).toHaveTitle('Break it, get paid · Peira')
})

test('level 1 can be solved with the builder', async ({ page }) => {
  await page.goto('./#/levels/1')
  await expect(title(page, 'Level 1: The helper')).toBeVisible()

  await addStep(page, 'allow', { owner: 'Victim', helper: 'Hunter', amount: '1000' })
  await page.getByRole('button', { name: 'Rehearse for free' }).click()
  await expect(page.getByText('The rule held', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Strike for/ })).toHaveCount(0)

  await addStep(page, 'withdraw_for', { helper: 'Hunter', owner: 'Victim', amount: '1000' })
  await page.getByRole('button', { name: 'Rehearse for free' }).click()
  await expect(page.getByText('It works: the rule broke')).toBeVisible()
  await expect(page.getByText('The rule broke here')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Strike for 50 test XLM' })).toBeEnabled()
})

async function addStep(page: Page, func: string, values: Record<string, string>) {
  await page.getByRole('button', { name: `${func}(` }).click()
  const editor = page.getByRole('group', { name: new RegExp(`: ${func}$`) })
  for (const [name, value] of Object.entries(values)) {
    const field = editor.getByLabel(name, { exact: true })
    if (name === 'amount') await field.fill(value)
    else await field.selectOption(value)
  }
  await editor.getByRole('button', { name: 'Add step' }).click()
  await expect(editor).toHaveCount(0)
}

test('the board lists bounties and leads to one', async ({ page }) => {
  await page.goto('./#/board')
  await expect(title(page, 'The board')).toBeVisible()
  await expect(page.getByText(/^(None of these is open right now\. )?This covers /)).toBeVisible()

  // Anybody may break an open bounty at any time, so this takes whichever comes first.
  const first = page.getByRole('main').getByRole('link', { name: /^(Bounty \d+|See how bounty \d+ was broken)$/ }).first()
  const id = /\d+/.exec(await first.innerText())![0]
  await expect(page.getByRole('main').getByRole('listitem').first()).toContainText(/\d (XLM|USDC)/)
  await first.click()
  await expect(title(page, new RegExp(`^(Bounty|Trial) ${id}\\b`))).toBeVisible()
  await expect(page.getByRole('heading', { name: /rule/i }).first()).toBeVisible()
})

test('a trial page shows the attack, the break and the transactions', async ({ page }) => {
  const { bounty, open_tx, seal_tx, strike_tx } = deployment.examples.vault
  await page.goto(`./#/trial/${bounty}`)
  const main = page.getByRole('main')
  await expect(main).toContainText('The rule broke at step 3 of 3.')
  await expect(main).toContainText('give(hunter, hunter, 1,000)')
  await expect(page.getByText('The rule broke here')).toBeVisible()
  await expect(main).toContainText('At the end the hunter held 2,000 coins, 1,000 more than they came with.')
  for (const tx of [open_tx, seal_tx, strike_tx]) await expect(main.locator(`a[href$="/tx/${tx}"]`)).toBeVisible()
})

test('half-finished constructor values survive a look at another page', async ({ page }) => {
  await page.goto('./#/open')
  await page.getByLabel('Contract code').setInputFiles({ name: 'two.wasm', mimeType: 'application/wasm', buffer: twoValues() })
  await page.getByLabel('limit', { exact: true }).fill('5')
  const todo = page.getByText('Fill in the values for the constructor.')
  await expect(todo).toBeVisible()

  const menu = page.getByRole('navigation')
  await menu.getByRole('link', { name: 'Board' }).click()
  await expect(title(page, 'The board')).toBeVisible()
  await menu.getByRole('link', { name: 'Open a bounty' }).click()
  await expect(page.getByLabel('limit', { exact: true })).toHaveValue('5')
  await expect(todo).toBeVisible()
  await page.getByLabel('share', { exact: true }).fill('10')
  await expect(todo).toHaveCount(0)
})

test('a bad address says so and leads back', async ({ page }) => {
  for (const address of ['nonsense', 'levels/4', 'bounty/0', 'trial/abc', 'trial/1/2']) {
    // The ? makes it a new page each time. Otherwise the last one could still be on the screen.
    await page.goto(`./?${address}#/${address}`)
    await expect(title(page, 'There is no page here'), address).toBeVisible()
  }
  await page.getByRole('link', { name: 'See the open bounties' }).click()
  await expect(title(page, 'The board')).toBeVisible()

  // A good address, but nobody has opened this bounty.
  await page.goto('./#/bounty/4294967295')
  await expect(page.getByText('There is no bounty with this number', { exact: true })).toBeVisible()
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true })

  // Each address, and what is on the page once it has finished loading.
  const pages: [address: string, loaded: string | RegExp][] = [
    ['', 'Break a vault now'],
    ['levels', 'Start level 3'],
    ['levels/1', 'Choose the first step'],
    ['board', /^(None of these is open right now\. )?This covers /],
    ['bounty/1', 'Bounty 1: The vault'],
    ['trial/1', 'Run and paid'],
    ['open', 'Open a bounty'],
    ['nonsense', 'There is no page here'],
  ]
  for (const [address, loaded] of pages) {
    test(`#/${address} doesn’t scroll sideways`, async ({ page }) => {
      await page.goto(`./#/${address}`)
      await expect(page.getByRole('main').getByText(loaded).first()).toBeVisible()
      await noSidewaysScroll(page)
    })
  }

  test('the open step editor doesn’t scroll sideways', async ({ page }) => {
    await page.goto('./#/levels/1')
    await page.getByRole('button', { name: 'withdraw_for(' }).click()
    await expect(page.getByRole('button', { name: 'Add step' })).toBeVisible()
    await noSidewaysScroll(page)
  })
})

async function noSidewaysScroll(page: Page) {
  await page.evaluate(() => document.fonts.ready)
  // Compared with the phone itself, because a mobile browser zooms out if something is wider.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width)
}
