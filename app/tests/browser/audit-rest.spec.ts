// Bugs found in the audit of the board, the network page, the frame and the record, with their numbers.
// Everything here reads the live testnet and sends nothing.
import { expect, test, type Page } from '@playwright/test'
import { unfold } from './unfold.ts'
import deployment from '../../../deployments/testnet.json' with { type: 'json' }
import scenes from '../../../examples/scenes.json' with { type: 'json' }
import { openVault } from './openVault.ts'

const broken = deployment.examples.vault.bounty
const vault = scenes.find((scene) => scene.name === 'vault')!
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const pack = (steps: unknown) => Buffer.from(JSON.stringify(steps)).toString('base64url')
const start = `peira:${deployment.arena.slice(0, 8)}:`
const keep = (page: Page, items: Record<string, unknown>) =>
  page.addInitScript(
    ([start, all]) => {
      for (const [key, value] of Object.entries(all)) localStorage.setItem(start + key, JSON.stringify(value))
    },
    [start, items] as const,
  )
const RPC = 'https://soroban-testnet.stellar.org/**'

test.beforeEach(({ page }) => page.route('https://friendbot.stellar.org/**', (route) => route.abort()))

test('39: "Try again" reads the board again, and says so only if it did', async ({ page }) => {
  await page.goto('./#/board')
  await expect(page.getByText(/^This covers all \d+ bounties ever opened\./)).toBeVisible()
  await page.route(RPC, (route) => route.abort())
  await button(page, 'Read it now').click()
  const error = page.getByText('The bounties couldn’t be read')
  await expect(error).toBeVisible()
  let asked = 0
  page.on('request', (request) => void (request.url().startsWith('https://soroban-testnet') && asked++))
  await button(page, 'Try again').click()
  await expect.poll(() => asked).toBeGreaterThan(0)
  await expect(error).toBeVisible()
  await page.unroute(RPC)
  await button(page, 'Try again').click()
  await expect(error).toHaveCount(0)
})

test('40: bounties that couldn’t be read aren’t said not to fit', async ({ page }) => {
  let pages = 0
  await page.route(RPC, (route) => (route.request().postDataJSON()?.method === 'getLedgerEntries' && ++pages > 1 ? route.abort() : route.continue()))
  await page.goto('./#/board?q=nothing-is-called-this')
  await expect(page.getByText('The bounties couldn’t be read')).toBeVisible()
  await expect(page.getByText(/^No open bounty from \d+ to \d+ fits your choice\. Older ones haven’t been read\.$/)).toBeVisible()
  await expect(page.getByText(/^0 of \d+ fit so far$/)).toBeVisible()
})

test('43: without the news of watched bounties the rest still works', async ({ page }) => {
  await keep(page, { watched: [broken] })
  let asked = 0
  await page.route(/WatchNews.*\.js/, (route) => (asked++, route.abort()))
  await page.goto('./#/help')
  await expect.poll(() => asked).toBeGreaterThan(0)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Board', exact: true })).toBeVisible()
})

test('44, 45: a part of the week isn’t shown or saved as all of it', async ({ page }) => {
  await page.goto('./#/network')
  const activity = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Lately in the arena' }) }).last()
  await expect(activity.getByLabel('Show', { exact: true })).toBeVisible() // the events are here
  test.skip(!(await button(page, 'Read the whole week').isVisible()), 'fewer than 40 events in the last week')
  await expect(activity.getByText('Only from the newest 40 events.')).toBeVisible()
  const [file] = await Promise.all([page.waitForEvent('download'), button(page, 'Save these 40 as CSV').click()])
  expect(file.suggestedFilename()).toBe('peira-activity-newest.csv')
  await button(page, 'Read the whole week').click()
  await expect(activity.getByRole('button', { name: /^Save/ })).toBeDisabled()
  await expect(activity.getByRole('button', { name: 'Save as CSV', exact: true })).toBeEnabled({ timeout: 60_000 })
  await expect(activity.getByText(/^Only from the newest/)).toHaveCount(0)
})

test('48: watching a bounty again doesn’t report what happened before', async ({ page }) => {
  await keep(page, { watched: [], 'watched:known': { [broken]: { status: 'Open', attempts: 0, leavesAt: 0 } } })
  await page.goto(`./#/bounty/${broken}`)
  await button(page, `Watch bounty ${broken}`).click()
  await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), `${start}watched:known`)).toContain('"Broken"')
  await expect(page.getByText(', which you watch,')).toHaveCount(0)
})

test('50: a break isn’t called repaired when a later step failed', async ({ page }) => {
  const steps = [...vault.attack, { func: 'withdraw', args: ['Victim', { Amount: '5' }], spend: '0' }]
  await page.goto(`./#/bounty/${await openVault()}?attack=${pack(steps)}`)
  await button(page, 'Load these steps').click()
  await button(page, 'Rehearse for free').click()
  await expect(page.getByText(`The rule was broken when step ${steps.length} failed.`)).toBeVisible()
  await expect(page.getByText(/then repaired/)).toHaveCount(0)
})

test('round 2, 21, 23: the help finds words typed with a straight apostrophe, and opens a linked answer despite a search', async ({ page }) => {
  await page.goto('./#/help')
  const search = page.getByRole('searchbox')
  await search.fill("can't")
  await expect(page.getByRole('status').filter({ hasText: /^[1-9]\d* questions? and \d+ words?$/ })).toBeVisible()
  await search.fill('trustline')
  await page.evaluate(() => (location.hash = '#/help?question=which-contracts-fit'))
  await expect(page.getByText(/^One contract that works alone/)).toBeVisible()
  await expect(search).toHaveValue('')
})

test('round 2, 22: the board finds a sponsor by the name that it shows', async ({ page }) => {
  await page.goto('./#/board')
  const sponsor = await page.locator('.board-open a[title^="G"]').first().getAttribute('title')
  await keep(page, { names: { [sponsor!]: 'Alice' } })
  await page.goto('./#/board?q=alice')
  await page.reload()
  await expect(page.getByRole('link', { name: /^Alice / }).first()).toBeVisible()
})

test('round 2, 36, 66: a setting keeps those of another tab, and the board follows the choice of UTC', async ({ page, context }) => {
  await page.goto('./#/help')
  const other = await context.newPage()
  await other.goto('./#/help')
  await other.getByText('Settings', { exact: true }).click()
  await other.getByLabel('Larger text').check()
  await page.getByText('Settings', { exact: true }).click()
  await page.getByLabel('Look').selectOption('dark')
  await other.reload()
  await other.getByText('Settings', { exact: true }).click()
  await expect(other.getByLabel('Larger text')).toBeChecked()
  await expect(other.getByLabel('Look')).toHaveValue('dark')
  await page.getByLabel('Times in UTC').check()
  await page.goto('./#/board')
  await expect(page.getByText(/^Read at \d\d:\d\d:\d\d UTC\./)).toBeVisible()
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 320, height: 800 }, hasTouch: true })

  test('51, 53: large amounts fit', async ({ page }) => {
    await page.goto(`./#/trial/${broken}`)
    await expect(page.locator('.holdings').first()).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    const rows = () => page.locator('.holdings').first().evaluate((one) => new Set([...one.children].map((child) => child.getBoundingClientRect().top)).size)
    expect(await rows()).toBe(1) // ordinary numbers stay side by side
    for (const amount of ['100,000', '1,000,000', '85,070,591,730,234,615,865,843,651,857,942,052,863']) {
      const overlap = await page.locator('.holdings').evaluateAll((all, amount) => {
        for (const one of all) for (const number of one.querySelectorAll('.balance-amount')) number.textContent = amount
        const boxes = all.map((one) =>
          [...one.querySelectorAll('.balance-amount')].map((number) => {
            const range = document.createRange()
            range.selectNodeContents(number)
            return range.getBoundingClientRect()
          }),
        )
        return boxes.some((row) => row.some((a, i) => a.right > innerWidth || row.some((b, k) => k > i && a.right > b.left && b.right > a.left && a.bottom > b.top && b.bottom > a.top)))
      }, amount)
      expect(overlap, amount).toBe(false)
    }
    await page.locator('.reward.big').first().evaluate((one) => (one.firstChild!.textContent = '12,345.1234567 '))
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  })

  test('round 2, 24 to 27: long words don’t make a page wider or a row tall', async ({ page }) => {
    const width = () => page.evaluate(() => document.documentElement.scrollWidth)
    await keep(page, { settings: { look: 'dark', large: true, keys: true }, views: { open_solvent_bounties_above_50_XLM: 'rule=Solvent' } })
    await page.goto('./#/network')
    const arena = page.locator('.network-list li').filter({ hasText: 'The contract that runs the attacks' })
    await expect(arena).toBeVisible()
    expect((await arena.boundingBox())!.height).toBeLessThan(400)
    await page.goto('./#/levels/1')
    await expect(page.locator('.steps').first()).toBeVisible()
    expect(await width()).toBeLessThanOrEqual(320)
    // The same parts with the longest number, and a notice with a long file name.
    await page.locator('.steps').first().evaluate((steps) => {
      const long = '170,141,183,460,469,231,731,687,303,715,884,105,727'
      steps.querySelector('.step-call')!.textContent = `deposit(hunter, ${long})`
      const spend = document.createElement('span')
      spend.className = 'step-spend'
      spend.textContent = `may take ${long} coins`
      steps.querySelector('.step')!.append(spend)
      const builder = steps.cloneNode(true) as HTMLElement
      builder.className = 'builder-steps'
      const notice = document.createElement('div')
      notice.className = 'notice'
      notice.innerHTML = '<p class="notice-title">soroban_liquidity_pool_contract.optimized.wasm is different code</p>'
      steps.after(builder, notice)
    })
    expect(await width()).toBeLessThanOrEqual(320)
    await page.goto('./#/board')
    await page.getByText('More choices').click()
    await page.getByText('Your saved views').click()
    await expect(page.getByText('open_solvent_bounties_above_50_XLM')).toBeVisible()
    expect(await width()).toBeLessThanOrEqual(320)
  })

  test('52: a tapped step in the chart stays', async ({ page }) => {
    await page.goto(`./#/trial/${broken}`)
    await button(page, 'Chart').click()
    await page.getByRole('img', { name: /^Balances after every step/ }).tap({ position: { x: 5, y: 40 } })
    await page.waitForTimeout(300) // the values used to be there only until the finger lifted
    expect(await page.locator('.chart-now').innerText()).toContain('Start Hunter')
  })
})

test('33: the keyboard keeps its place when a pressed button disappears', async ({ page }) => {
  const place = () => page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent)
  await page.goto('./#/yours')
  await unfold(page, 'Keep them, or start afresh')
  await button(page, 'New accounts').press('Enter')
  await button(page, 'Keep the old ones').press('Enter')
  await expect.poll(place).toBe('New accounts')

  await page.goto('./#/board')
  await expect(page.getByText(/^This covers all \d+ bounties ever opened\./)).toBeVisible()
  await page.getByText('More choices').click()
  const next = await page.locator('.board-row').nth(1).getByRole('heading').getByRole('link').innerText()
  await page.locator('.board-row').first().getByRole('button', { name: /^Hide bounty/ }).press('Enter')
  await expect.poll(place).toBe(next)

  await page.goto(`./#/trial/${broken}`)
  await button(page, 'One at a time').press('Enter')
  for (let i = 0; i < 3; i++) await button(page, 'Next step').press('Enter')
  await expect.poll(place).toBe('Step back')
})
