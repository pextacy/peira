// The numbers in the names go on from those in features.spec.ts. Everything here reads the live testnet;
// only the last test sends transactions.
import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { unfold } from './unfold.ts'
import deployment from '../../../deployments/testnet.json' with { type: 'json' }
import scenes from '../../../examples/scenes.json' with { type: 'json' }
import { getWasm } from '../../src/chain/client.ts'
import { fingerprint } from '../../src/chain/encode.ts'
import type { Step } from '../../src/chain/types.ts'
import { openVault } from './openVault.ts'
import { twoValues } from './twoValues.ts'

/** Any account. Its key is never needed. */
const WALLET = 'GAQSPTBLTX7E6U3QOF4MKE2HPYLVMKZMZZYETJMUQFQ5YRDNOHQQY6HD'
const vault = scenes.find((scene) => scene.name === 'vault')!
const main = (page: Page) => page.getByRole('main')
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const card = (page: Page, name: string) => page.locator('section').filter({ has: page.getByRole('heading', { name, exact: true }) }).last()
const pack = (steps: unknown) => Buffer.from(JSON.stringify(steps)).toString('base64url')
const copied = (page: Page) => page.evaluate(() => navigator.clipboard.readText())
const rows = (page: Page) => page.locator('.builder-steps > li')
const json = (value: unknown, name = 'file.json') => ({ name, mimeType: 'application/json', buffer: Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)) })
/** Contract code from testnet, so that nothing has to be built here. */
const deployed = async (name: 'vault' | 'level1') => ({ name: `${name}.wasm`, mimeType: 'application/wasm', buffer: Buffer.from((await getWasm(deployment.wasm[name]))!) })
const more = async (page: Page, step: number, func: string) => page.getByLabel(`More for step ${step}, ${func}`).click()

async function saved(page: Page, press: () => Promise<void>) {
  const [download] = await Promise.all([page.waitForEvent('download'), press()])
  return { name: download.suggestedFilename(), text: await readFile(await download.path(), 'utf8') }
}

/** Puts something on the device before the page is opened. */
const keep = (page: Page, items: Record<string, unknown>) =>
  page.addInitScript(
    ([start, all]) => {
      if (sessionStorage.getItem('test')) return // only once, not after every reload
      sessionStorage.setItem('test', '1')
      for (const [key, value] of Object.entries(all)) localStorage.setItem(start + key, JSON.stringify(value))
    },
    [`peira:${deployment.arena.slice(0, 8)}:`, items] as const,
  )

// The dates below are those of this place, wherever the tests run. Not UTC, because one test switches to that.
test.use({ permissions: ['clipboard-read', 'clipboard-write'], timezoneId: 'Europe/Berlin' })

test.describe('without test money', () => {
  test.beforeEach(({ page }) => page.route('https://friendbot.stellar.org/**', (route) => (route.request().url().includes('addr=') ? route.abort() : route.continue())))

  test('86 to 89: contrast, no motion, UTC and whole addresses', async ({ page }) => {
    await page.goto(`./#/trial/${deployment.examples.vault.bounty}`)
    await expect(page.getByText(/^24 December.*in ledger/)).toBeVisible()
    const color = () => page.evaluate(() => getComputedStyle(document.documentElement).color)
    const before = await color()
    await page.getByText('Settings', { exact: true }).click()
    await page.getByLabel('Stronger contrast').check()
    expect(await color()).not.toBe(before)
    await page.getByLabel('No motion').check()
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'none')
    await page.getByLabel('Times in UTC').check()
    await expect(page.getByText(/^24 December.* UTC, in ledger/)).toBeVisible()
    await page.getByLabel('Whole addresses').check()
    await expect(card(page, 'Payout').getByRole('link').first()).toHaveText(/^G[A-Z2-7]{55}/)
    await page.reload()
    await expect(page.getByText(/^24 December.* UTC, in ledger/)).toBeVisible()
    expect(await color()).not.toBe(before)
  })

  test('90: a name instead of an address, everywhere', async ({ page }) => {
    await page.goto(`./#/bounty/${deployment.open.vault.bounty}`)
    await button(page, 'Name the sponsor').click()
    await page.getByLabel('Your name for the sponsor').fill('The Peira team')
    await button(page, 'Keep the name').click()
    await expect(card(page, 'The bounty').getByRole('link', { name: 'The Peira team' }).first()).toBeVisible()
    await page.goto('./#/yours')
    await unfold(page, 'Names for addresses')
    await expect(card(page, 'Names for addresses').getByRole('link', { name: 'The Peira team' })).toBeVisible()
    await button(page, 'Forget the name The Peira team').click()
    await page.getByLabel('Address to name').fill(deployment.arena)
    await page.getByLabel('Name for it').fill('Arena')
    await button(page, 'Add the name').click()
    await expect(card(page, 'Names for addresses').getByRole('link')).toHaveText([/^Arena/])
  })

  test('91, 92, 94, 148: going to trials, back to what was open, and shortcuts', async ({ page }) => {
    await page.goto('./#/bounty/2')
    await expect(page.getByRole('heading', { level: 1, name: /^Bounty 2/ })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Bounty 3', exact: true }).first()).toBeVisible()
    await page.keyboard.press('w')
    await expect(button(page, 'Watch bounty 2')).toHaveAttribute('aria-pressed', 'true')
    await page.keyboard.press('j')
    await expect(page).toHaveURL(/#\/bounty\/3$/)
    await expect(button(page, 'Watch bounty 3')).toBeVisible()
    await page.keyboard.press('k')
    await expect(page).toHaveURL(/#\/bounty\/2$/)
    await page.keyboard.press('/')
    const jump = page.getByRole('dialog')
    await expect(jump.getByRole('navigation', { name: 'Lately opened' }).getByRole('link')).toHaveText(['Bounty 2', 'Bounty 3'])
    await page.getByLabel('Number, address or code hash').fill('trial 2')
    await jump.getByRole('button', { name: 'Go', exact: true }).click()
    await expect(page).toHaveURL(/#\/trial\/2$/)
    const others = page.getByRole('navigation', { name: 'Other trials' })
    await expect(others.getByRole('link')).toHaveText(['Trial 1', 'Trial 3'])
    await page.keyboard.press('j')
    await expect(page).toHaveURL(/#\/trial\/3$/)
    await others.getByRole('link', { name: 'Trial 2' }).click()
    await expect(page).toHaveURL(/#\/trial\/2$/)
  })

  test('93: news about a watched bounty, on any page', async ({ page }) => {
    await keep(page, { watched: [1, 2], 'watched:known': { 1: { status: 'Open', attempts: 0, leavesAt: 0 } } })
    await page.goto('./#/help')
    await expect(page.locator('.watch-news li')).toHaveText(['Bounty 1, which you watch, was broken.'])
    await button(page, 'Got it').click()
    await expect(page.locator('.watch-news')).toHaveCount(0)
    await Promise.all([page.waitForResponse((response) => response.url().includes('soroban-testnet')), page.reload()])
    await page.waitForTimeout(500)
    await expect(page.locator('.watch-news')).toHaveCount(0)
  })

  test('95, 96: searching the help, and a link to one answer', async ({ page }) => {
    await page.goto('./#/help')
    await page.getByLabel('Search the questions and words').fill('trustline')
    await expect(page.getByText('0 questions and 1 word')).toBeVisible()
    await page.getByLabel('Search the questions and words').fill('copy my attack')
    await expect(page.locator('main summary')).toHaveCount(1)
    await page.locator('main summary').click()
    await button(page, 'Copy a link to: Can somebody copy my attack?').click()
    const link = await copied(page)
    expect(link).toMatch(/#\/help\?question=can-somebody-copy-my-attack$/)
    await page.goto('./#/board')
    await page.goto(link)
    await expect(page.getByText('Not while it is sealed.')).toBeInViewport()
  })

  test('97 to 104: the network page', async ({ page }) => {
    await page.goto('./#/network')
    await expect(card(page, 'Speed and fees now')).toContainText(/One ledger[\d.]+ seconds on average, over the last 50/)
    await expect(card(page, 'Speed and fees now')).toContainText(/Priority0\.\d+ XLM is usual for contract calls/)
    await expect(page.getByText('Every open reward is covered')).toBeVisible({ timeout: 60_000 })
    const events = page.locator('.network-events li')
    const quiet = page.getByText(/^Nothing (in the last week|of this kind)\.$/)
    await expect(events.first().or(quiet)).toBeVisible()
    await page.getByLabel('Show', { exact: true }).selectOption('struck')
    for (const text of await events.allInnerTexts()) expect(text).toContain('was broken and paid')
    await button(page, 'Read the whole week').click()
    await expect(page.locator('.network-days dt')).toHaveCount(7, { timeout: 60_000 })
    const file = await saved(page, () => card(page, 'Lately in the arena').getByRole('button', { name: 'Save as CSV' }).click())
    const [head, ...lines] = file.text.trim().split('\n')
    expect(head).toBe('time,kind,bounty,transaction')
    // The server remembers about a week. Nothing may have been broken in it.
    if (!(await quiet.isVisible())) expect(lines.length).toBeGreaterThan(0)
    for (const line of lines) expect(line).toMatch(/^\d{4}-\d\d-\d\dT[\d:.]+Z,struck,\d+,[0-9a-f]{64}$/)
    // The bars and the file count the same events, except those from the edge of the seventh day.
    const counted = (await page.locator('.network-days dd').allInnerTexts()).reduce((sum, n) => sum + Number(n), 0)
    expect(counted).toBeLessThanOrEqual(lines.length)
    if (lines.length > 0) expect(counted).toBeGreaterThan(0)
    await expect(page.getByRole('region', { name: 'Bounties by contract' }).getByRole('link', { name: 'The vault', exact: true })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Bounties by rule' }).getByRole('rowheader').first()).toHaveText('No profit')
  })

  test('105 to 110: more ways to narrow the board', async ({ page }) => {
    await page.goto('./#/board')
    const open = page.locator('.board-row')
    await expect(open.first()).toBeVisible()
    await expect(page.getByText(/^This covers all \d+ bounties ever opened\./)).toBeVisible()
    await page.getByText('More choices').click()
    await page.getByLabel('Reward of at least').fill('49')
    await expect(page).toHaveURL(/min=49/)
    for (const text of await open.locator('.reward').allInnerTexts()) expect(Number(text.replace(/[^\d.]/g, ''))).toBeGreaterThanOrEqual(49)
    await page.getByLabel('Reward of at least').fill('')
    await page.getByLabel('Status').selectOption('Broken')
    await expect(page.getByText('No open bounty fits your choice.')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Broken', exact: true })).toBeVisible()
    await page.getByLabel('Status').selectOption('Open')
    await expect(page.getByRole('heading', { name: 'Broken', exact: true })).toHaveCount(0)
    await page.getByLabel('Notice of the sponsor').selectOption('none')
    await expect(open.filter({ hasText: 'The sponsor can take the reward back' })).toHaveCount(0)

    // 110: the choice under a name.
    await page.getByText('Your saved views').click()
    await page.getByLabel('Keep this view as').fill('Safe ones')
    await button(page, 'Keep the view').click()
    await button(page, 'Show all again').click()
    await expect(page).toHaveURL(/#\/board$/)
    await page.reload()
    await page.getByText('Your saved views (1)').click()
    await button(page, 'Safe ones').click()
    await expect(page).toHaveURL(/status=Open&notice=none/)
    await button(page, 'Forget the view Safe ones').click()
    await button(page, 'Show all again').click()

    // 109: out of sight, and back.
    await expect(page).toHaveURL(/#\/board$/)
    // Other tests and visitors open and break bounties meanwhile, so only this one is looked at.
    const id = Number(/\d+/.exec(await open.locator('h3 a').first().innerText())![0])
    const row = open.filter({ has: page.getByRole('link', { name: `Bounty ${id}`, exact: true }) })
    await button(page, `Hide bounty ${id}`).click()
    await expect(row).toHaveCount(0)
    await expect(page.getByText('You have hidden 1 bounty.')).toBeVisible()
    await button(page, 'Show hidden ones too').click()
    await button(page, `Bring bounty ${id} back`).click()
    await expect(page.getByText('You have hidden 0 bounties.')).toBeVisible()
    await expect(row).toBeVisible()
  })

  test('108, 111 to 116, 127: own bounties, a pick, a comparison, a table and marks', async ({ page }) => {
    const id = await openVault()
    await page.goto(`./#/bounty/${id}`)
    await unfold(page, 'Your notes')
    await page.getByLabel('How far you are').selectOption('stuck')
    await page.getByLabel('Notes about this bounty').fill('Try give.')
    await page.goto('./#/board')
    const row = page.locator('.board-row').filter({ has: page.getByRole('link', { name: `Bounty ${id}`, exact: true }) })
    await expect(row).toContainText('Stuck · With your notes')
    await page.getByText('More choices').click()
    await page.getByLabel('Without your own').check()
    await expect(page).toHaveURL(/others=1/)
    await page.getByLabel('Without your own').uncheck()
    await expect(page.locator('.board-sum')).toHaveText(/^\d+ bounties with\s*[\d.,]+ XLM/)

    await page.getByLabel(/^Compare bounty/).nth(0).check()
    await expect(page.getByText('Choose one or two more to compare them')).toBeVisible()
    await page.getByLabel(/^Compare bounty/).nth(1).check()
    const beside = page.getByRole('region', { name: 'The chosen bounties beside each other' })
    await expect(beside.getByRole('columnheader')).toHaveCount(2)
    await expect(beside.getByRole('rowheader')).toHaveCount(7)
    await button(page, 'Stop comparing').click()
    await expect(beside).toHaveCount(0)

    await button(page, 'As a table').click()
    const table = page.getByRole('region', { name: 'Open bounties as a table' })
    await expect(table.getByRole('row').filter({ has: page.getByRole('link', { name: String(id), exact: true }) })).toContainText('Stuck · With your notes')
    await page.getByText('Share or save this list').click()
    await button(page, 'Copy as Markdown').click()
    expect(await copied(page)).toMatch(/^\| Bounty \| Status \| Reward \| Rule \| Attempts \|\n/)
    await button(page, 'Pick one for me').click()
    await expect(page).toHaveURL(/#\/bounty\/\d+$/)
    await expect(page.getByText('Open', { exact: true }).first()).toBeVisible()
  })

  test('117 to 126: more about a bounty', async ({ page }) => {
    const id = await openVault()
    await page.goto(`./#/bounty/${id}`)
    const facts = card(page, 'The bounty')
    await expect(facts).toContainText(/Opened on\d+ \w+ at/)
    await expect(facts).toContainText(/Open for\d+ (day|hour|minute)/)
    await expect(facts).toContainText(/Kept forAbout \d+ days/)
    await unfold(page, 'Also by this sponsor', 'The same contract elsewhere', 'Share or reuse')
    await expect(card(page, 'Also by this sponsor')).toContainText(/\d+ other bount(y|ies): \d+ open, \d+ broken, \d+ withdrawn\./)
    const elsewhere = card(page, 'The same contract elsewhere')
    await expect(elsewhere.getByText(/^(What differs from here|The same terms as here)$/).first()).toBeVisible()
    const differs = elsewhere.getByText('What differs from here').first()
    if (await differs.isVisible()) {
      await differs.click()
      await expect(elsewhere.getByText(`Bounty ${id}:`).first()).toBeVisible()
    }
    await page.getByText('Read the contract’s code').click()
    const scene = card(page, 'Before the attack')
    await expect(scene).toContainText(/Rust1\.\d+\.\d+/)
    await expect(scene).toContainText(/Soroban SDK30\.\d+\.\d+/)
    await expect(scene.getByText('Calls other contracts')).toBeVisible()

    await button(page, 'Copy a summary in Markdown').click()
    expect(await copied(page)).toContain(`## Peira bounty ${id}\n`)
    const badge = await saved(page, () => button(page, 'Save a badge').click())
    expect(badge.name).toBe(`peira-bounty-${id}.svg`)
    expect(badge.text).toMatch(/^<svg xmlns/)
  })

  test('119: every seal of a bounty, and how many accounts', async ({ page }) => {
    // A bounty with more than one attempt, from the network itself.
    await page.goto('./#/board')
    await expect(page.locator('.board-closed li').first()).toBeVisible()
    await page.getByText('More choices').click()
    const file = await (async () => {
      await page.getByText('Share or save this list').click()
      return saved(page, () => button(page, 'Save as JSON').click())
    })()
    const busy = JSON.parse(file.text).find(({ attempts }: { attempts: number }) => attempts > 1)
    test.skip(!busy, 'no bounty has several attempts')
    await page.goto(`./#/bounty/${busy.id}`)
    await expect(page.getByText(/^From (one account|\d+ different accounts)\. One person can have several\.$/)).toBeVisible()
  })

  test('128 to 138: building', async ({ page }) => {
    await page.goto(`./#/bounty/${await openVault()}`)
    // 134: what the victim did.
    await button(page, 'Begin with what the victim did').click()
    await expect(rows(page)).toHaveText([/deposit\(hunter, 1,000\)/])
    // 135: the contract's own comments.
    await page.getByLabel('Show the contract’s comments on them').check()
    await expect(page.locator('.builder-funcs').getByText('Hands part of your balance to somebody else. No coins move.')).toBeVisible()
    // 129: what they held. 138: rehearsed before.
    await button(page, 'Rehearse for free').click()
    await expect(page.getByText('Every step ran, but the rule still holds at the end.')).toBeVisible()
    // 128: a sum.
    await button(page, /^give\(/).click()
    await expect(button(page, 'What the contract had: 2,000')).toBeVisible()
    for (const who of ['from', 'to']) await page.getByLabel(who, { exact: true }).selectOption('Hunter')
    await page.getByLabel('amount', { exact: true }).fill('2 * 500 - 1')
    await expect(page.getByText('= 999', { exact: true })).toBeVisible()
    await button(page, 'Add step').click()
    await expect(rows(page).nth(1)).toHaveText(/give\(hunter, hunter, 999\)/)
    await rows(page).nth(1).getByRole('button', { name: /^Remove/ }).click()
    await expect(page.getByText(/^You rehearsed exactly these steps at [\d:]+ \S+: the rule held\.$/)).toBeVisible()
    await button(page, 'Undo').click()

    // 132: in a row. 131: first and last.
    await more(page, 2, 'give')
    await page.getByLabel(/^How many times to do/).last().fill('3')
    await rows(page).nth(1).getByRole('button', { name: 'times in a row' }).click()
    await expect(rows(page)).toHaveCount(4)
    await more(page, 1, 'deposit')
    await rows(page).first().getByRole('button', { name: 'Put it last' }).click()
    await expect(rows(page)).toHaveText([/give/, /give/, /give/, /deposit/])
    await more(page, 4, 'deposit')
    await rows(page).last().getByRole('button', { name: 'Put it first' }).click()
    await expect(rows(page).first()).toHaveText(/deposit/)

    // 133: one amount everywhere.
    await page.getByText('Change an amount in every step').click()
    await page.getByLabel('Instead of', { exact: true }).selectOption('999')
    await page.getByLabel('Use', { exact: true }).fill('1000 / 2')
    await button(page, 'Change it everywhere').click()
    await expect(rows(page).filter({ hasText: 'give(hunter, hunter, 500)' })).toHaveCount(3)

    // 136, 137: add at the end, and read it as sentences.
    await page.getByText('Save, share or load an attack').click()
    await page.getByLabel('Add loaded steps at the end, instead of replacing the ones above').check()
    await page.getByLabel('Load an attack from text').fill(JSON.stringify(vault.attack.slice(2)))
    await button(page, 'Load the text').click()
    await expect(rows(page)).toHaveCount(5)
    await button(page, 'Copy as sentences').click()
    expect((await copied(page)).split('\n')[4]).toBe('5. The hunter calls withdraw(hunter, 2,000).')
  })

  test('130: usual values for numbers', async ({ page }) => {
    await page.goto('./#/open')
    await page.getByLabel('Contract code').setInputFiles({ name: 'two.wasm', mimeType: 'application/wasm', buffer: twoValues() })
    const usual = page.getByRole('group', { name: 'Usual values for limit' })
    await usual.getByRole('button', { name: 'Largest' }).click()
    await expect(page.getByLabel('limit', { exact: true })).toHaveValue('4294967295')
    await usual.getByRole('button', { name: '0', exact: true }).click()
    await expect(page.getByLabel('limit', { exact: true })).toHaveValue('0')
  })

  test('164: a wallet, and Peira forgets it again', async ({ page }) => {
    // Stands in for the extension Rabet, which offers itself to pages like this.
    await page.addInitScript((publicKey) => Object.assign(window, { rabet: { connect: async () => ({ publicKey }) } }), WALLET)
    await page.goto('./#/yours')
    await unfold(page, 'Send XLM')
    const wallet = card(page, 'Your wallet')
    await wallet.getByRole('button', { name: 'Connect a wallet' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Rabet' }).click()
    await expect(wallet).toContainText(`Connected: ${WALLET.slice(0, 6)}`)
    await expect(page.getByLabel('From', { exact: true }).getByRole('option')).toHaveText(['Your hunter', 'Your sponsor', 'Your wallet'])
    await button(page, 'Disconnect it').click()
    await expect(wallet).toContainText('None connected.')
    await expect(page.getByLabel('From', { exact: true }).getByRole('option')).toHaveText(['Your hunter', 'Your sponsor'])
  })

  test('139 to 147: rehearsing', async ({ page }) => {
    const steps = [vault.attack[0], { func: 'owed', args: ['Hunter'], spend: '0' }, ...vault.attack.slice(1)]
    await page.goto(`./#/bounty/${await openVault()}?attack=${pack(steps)}`)
    await button(page, 'Load these steps').click()
    // 139: without the needless step.
    await more(page, 2, 'owed')
    await button(page, 'Rehearse without it').last().click()
    await expect(page.getByText('Step 2 was left out')).toBeVisible()
    await expect(page.getByText('The attack works without it.')).toBeVisible()

    // 141: which coins moved.
    await page.getByText('What happened inside each step').click()
    const inside = page.locator('.tools-inside > li')
    await expect(inside).toHaveCount(3)
    await expect(inside.nth(0)).toContainText('1,000 coins from the hunter to the contract')
    await expect(inside.nth(1)).toContainText('No coins moved.')
    await expect(inside.nth(2)).toContainText('2,000 coins from the contract to the hunter')
    // 144: the work.
    await page.getByText('What the work consists of').click()
    await expect(page.getByText(/^\d+ looked at, \d+ of them made or changed$/)).toBeVisible()
    // 142: the chart, and its numbers at a step.
    await button(page, 'Chart').click()
    const chart = page.getByRole('img', { name: 'Balances after every step. At the end: Hunter 2,000, Contract 0, Victim 0.' })
    await expect(chart).toBeVisible()
    await expect(chart.getByText('The rule breaks')).toBeVisible()
    await chart.hover({ position: { x: 5, y: 60 } })
    await expect(page.locator('.chart-now')).toHaveText('Start Hunter 1,000 · Contract 1,000 · Victim 0')
    // 143: it plays by itself.
    await button(page, 'One at a time').click()
    await button(page, 'Play').click()
    await expect(page.getByText('The rule is broken here')).toBeVisible()
    await expect(button(page, 'Play')).toBeVisible()
    // 145: a file.
    const file = await saved(page, () => button(page, 'Save this rehearsal').click())
    expect(file.text).toContain('**The rule broke.** Nothing was sent or paid.')

    // 146: the other open bounties with this code, if there are any now.
    const others = card(page, 'The same attack elsewhere')
    if (await others.isVisible()) {
      await button(page, 'Rehearse it there').click()
      await expect(others.getByText(/^Bounty \d+ (Works there too|The rule holds there|Step \d+ fails there)/).first()).toBeVisible({ timeout: 60_000 })
    }

    // 147: forget the list.
    await page.getByText(/^Your last (rehearsal|\d rehearsals)$/).click()
    await button(page, 'Forget them').click()
    await expect(page.getByText(/^Your last (rehearsal|\d rehearsals)$/)).toHaveCount(0)
  })

  test('140: why a step fails', async ({ page }) => {
    const id = await openVault()
    const fails: [Step, string | RegExp][] = [
      [{ func: 'deposit', args: ['Hunter', { Amount: '500' }], spend: '100' }, 'The contract tried to move 500 coins from the hunter to the contract, but this step doesn’t allow exactly that.'],
      [{ func: 'deposit', args: ['Hunter', { Amount: '5000' }], spend: '5000' }, 'The hunter was to pay 5,000 coins, but doesn’t hold that many'],
      [{ func: 'withdraw', args: ['Victim', { Amount: '5' }], spend: '0' }, 'withdraw needs the approval of the victim.'],
      [{ func: 'withdraw', args: ['Hunter', { Amount: '5' }], spend: '0' }, 'The contract stopped itself in withdraw.'],
    ]
    for (const [i, [step, reason]] of fails.entries()) {
      await page.goto(`./?${i}#/bounty/${id}?attack=${pack([step])}`)
      await button(page, 'Load these steps').click()
      await button(page, 'Rehearse for free').click()
      await expect(main(page).getByText(reason).first()).toBeVisible()
    }
  })

  test('149 to 152: using a trial', async ({ page }) => {
    const { bounty } = deployment.examples.vault
    const open = await openVault()
    await page.goto(`./#/trial/${bounty}`)
    await expect(card(page, 'Transactions')).toContainText(/Network fees0\.\d+ XLM for opening, 0\.\d+ XLM for sealing, 0\.\d+ XLM for striking/)
    // 152: a link to one step.
    await button(page, 'One at a time').click()
    await button(page, 'Next step').click()
    await button(page, 'Next step').click()
    await button(page, 'Copy a link to this step').click()
    const link = await copied(page)
    expect(link).toMatch(new RegExp(`#/trial/${bounty}\\?step=2$`))
    await page.goto('./#/help')
    await page.goto(link)
    await expect(page.getByText('2 of 3', { exact: true })).toBeVisible()
    // 150: the Rust test.
    await unfold(page, 'Keep the bug out', 'Use this attack')
    const file = await saved(page, () => button(page, 'Save the test').click())
    expect(file.name).toBe(`peira_${bounty}.rs`)
    expect(file.text).toContain('assert!(broken() != Some(true), "the attack still works");')
    // 149: the same steps against another bounty.
    await page.getByLabel('Number of an open bounty').fill(String(bounty))
    await expect(page.getByText('This one is broken already.')).toBeVisible()
    await page.getByLabel('Number of an open bounty').fill(String(open))
    await button(page, 'Load it there').click()
    await button(page, 'Load these steps').click()
    await expect(rows(page)).toHaveCount(3)
  })

  test('153, 154, 156 to 158: filling in a bounty', async ({ page }) => {
    await page.goto('./#/open')
    await page.getByLabel('Contract code').setInputFiles(await deployed('vault'))
    // 158: others have posted this code.
    await expect(page.getByText(/^There (is an open bounty|are \d+ open bounties) for this code already$/)).toBeVisible()
    // 153: which rule.
    await page.getByText('Not sure which one fits?').click()
    await page.getByLabel('What must never happen?').selectOption('Somebody can’t get their own coins back')
    await button(page, 'Take this rule').click()
    await expect(page.getByLabel('Your own check')).toBeChecked()
    await page.getByLabel('What must never happen?').selectOption('It promises more than it can pay')
    await expect(page.getByText(/^These functions could say what it owes: owed\./)).toBeVisible()
    // 157: another build.
    await page.getByLabel('Contract code').setInputFiles(await deployed('level1'))
    await expect(page.getByText('Compared with the file before')).toBeVisible()
    await expect(page.getByText(/^New: .*withdraw_for/)).toBeVisible()
    await expect(page.getByText(/^Gone: give/)).toBeVisible()
    await page.getByLabel('Contract code').setInputFiles({ ...(await deployed('level1')), name: 'again.wasm' })
    await expect(page.getByText('The same code as before')).toBeVisible()

    // 156, 154: away and back again.
    await page.getByLabel('Reward', { exact: true }).fill('7.5')
    const file = await saved(page, () => button(page, 'Save it unfinished').click())
    await button(page, 'Start over').click()
    await button(page, 'Empty it').click()
    await expect(page.getByRole('heading', { name: '2. The opening scene' })).toHaveCount(0)
    await page.getByLabel('Load an unfinished bounty').setInputFiles(json({ peira: 'form', contract: { name: 'x', code: '!' } }))
    await expect(page.getByText('This file is damaged.')).toBeVisible()
    await page.getByLabel('Load an unfinished bounty').setInputFiles(json(file.text))
    await expect(page.getByLabel('Reward', { exact: true })).toHaveValue('7.5')
    await expect(page.getByLabel('Your own check')).toBeChecked()
    await expect(card(page, '5. Try it, then open it')).toContainText('again.wasm')
  })

  test('160, 161: finding text in the code, saving and wrapping it', async ({ page }) => {
    await page.goto('./#/levels/1')
    await page.getByLabel('Find in the code').first().fill('require_auth')
    await expect(page.locator('.levels-source mark').first()).toBeVisible()
    await page.getByLabel('Find in the code').first().press('Enter')
    await expect(page.getByText(/^1 of \d+, line \d+$/)).toBeVisible()
    await page.getByLabel('Find in the code').first().press('Enter')
    await expect(page.getByText(/^2 of \d+, line \d+$/)).toBeVisible()
    await page.getByLabel('Wrap long lines').first().check()
    await expect(page.locator('.levels-source.wrapped').first()).toBeVisible()
    const file = await saved(page, () => button(page, 'Save the code').first().click())
    expect(file.name).toBe('level1.rs')
    expect(file.text).toMatch(/^#!\[no_std\]/)
    expect(file.text).not.toContain('//!') // it would give the bug away
  })

  test('163, 167: a locked backup, and discarding a sealed attack', async ({ page }) => {
    await page.goto('./#/yours')
    await unfold(page, 'Keep them, or start afresh')
    await page.getByLabel('Password for the backup').fill('four plain words')
    const locked = await saved(page, () => button(page, 'Save a backup').click())
    expect(JSON.parse(locked.text)).toMatchObject({ peira: 'locked' })
    expect(locked.text).not.toMatch(/"S[A-Z2-7]{55}"/)
    await page.getByLabel('Restore a backup').setInputFiles(json(locked.text))
    await page.getByLabel('Password of this file').fill('wrong')
    await button(page, 'Unlock it').click()
    await expect(page.getByText('The password is wrong, or the file is damaged.')).toBeVisible()
    await page.getByLabel('Password of this file').fill('four plain words')
    await button(page, 'Unlock it').click()
    await expect(page.getByText('two accounts and 0 sealed attacks.')).toBeVisible()
    await button(page, 'Keep the ones here').click()

    await page.getByLabel('Password for the backup').fill('')
    const plain = JSON.parse((await saved(page, () => button(page, 'Save a backup').click())).text)
    const hunter = (await card(page, 'Throwaway accounts').getByRole('link').nth(1).getAttribute('href'))!.split('/account/')[1]!
    const salt = '5a'.repeat(32)
    const steps = vault.attack as Step[]
    plain.sealed = [{ id: 1, hunter, steps, salt, fingerprint: fingerprint(1, hunter, steps, salt), sealTx: '', sealLedger: 1 }]
    await page.getByLabel('Restore a backup').setInputFiles(json(plain))
    await button(page, 'Replace them').click()
    await button(page, 'Discard the attack on bounty 1').click()
    await button(page, 'Discard it for good').click()
    await expect(page.getByRole('heading', { name: 'Sealed, but not paid yet' })).toHaveCount(0)
    await page.reload()
    await expect(page.getByRole('heading', { name: 'Throwaway accounts' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Sealed, but not paid yet' })).toHaveCount(0)
  })

  test('168 to 170: what the device keeps, as a file and away', async ({ page }) => {
    await keep(page, { notes: { 1: 'Mine' }, watched: [1], names: { [deployment.arena]: 'Arena' } })
    await page.goto('./#/yours')
    await unfold(page, 'Kept on this device')
    const kept = card(page, 'Kept on this device')
    await expect(kept).toContainText('Names for addresses, Notes about bounties, Watched bounties.')
    const file = await saved(page, () => button(page, 'Save it to a file').click())
    expect(file.text).not.toMatch(/"S[A-Z2-7]{55}"/)
    await button(page, 'Delete it').click()
    await button(page, 'Delete all of it').click()
    await expect(kept).toContainText('Nothing yet.')
    await unfold(page, 'Kept on this device')
    const value = JSON.parse(file.text)
    await page.getByLabel('Load it from a file').setInputFiles(json({ ...value, items: { ...value.items, watched: ['x'] } }))
    await expect(page.getByText('This part of the file is damaged: Watched bounties')).toBeVisible()
    await page.getByLabel('Load it from a file').setInputFiles(json(file.text))
    await button(page, 'Use the file').click()
    await expect(kept).toContainText('Notes about bounties')
    await page.goto('./#/bounty/1')
    // Notes that are there are shown at once.
    await expect(page.getByLabel('Notes about this bounty')).toBeVisible()
    await expect(page.getByLabel('Notes about this bounty')).toHaveValue('Mine')
  })

  test.describe('on a phone', () => {
    test.use({ viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true })
    for (const [address, loaded] of [
      ['help?question=what-does-it-cost', 'Trustline'],
      ['network', 'Every open reward is covered'],
      ['yours', 'Names for addresses'],
      ['board?min=1&hidden=1', 'Read it now'],
      [`bounty/${deployment.open.vault.bounty}`, 'Also by this sponsor'],
      ['trial/1?step=2', 'Keep the bug out'],
      ['levels/3', 'Find in the code'],
    ]) {
      test(`#/${address} doesn’t scroll sideways, also with whole addresses`, async ({ page }) => {
        await keep(page, { settings: { look: 'light', large: true, keys: true, whole: true, contrast: true }, 'board:table': true, comments: true })
        await page.goto(`./#/${address}`)
        await expect(main(page).getByText(loaded, { exact: true }).first()).toBeVisible({ timeout: 60_000 })
        await page.locator('details').evaluateAll((all) => all.forEach((one) => ((one as HTMLDetailsElement).open = true)))
        await page.evaluate(() => document.fonts.ready)
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
      })
    }
  })
})

test('155, 159, 165, 166: with test money', async ({ page }) => {
  test.setTimeout(300_000)
  // 155, 159: before the reward is locked. Nothing is opened here.
  await page.goto('./#/open')
  await button(page, 'Fill it in').click()
  await page.getByLabel('A throwaway account').check()
  await expect(page.getByText('holds 10,000 XLM')).toBeVisible({ timeout: 90_000 })
  await button(page, 'Try the opening').click()
  await expect(page.getByText(/^Your account holds [\d.,]+ XLM now\. About 9,98\d(\.\d+)? are left after the opening\.$/)).toBeVisible({ timeout: 90_000 })
  await page.getByText('Open it from the command line instead').click()
  await expect(page.getByLabel('Command that opens this bounty')).toContainText(`--id ${deployment.arena} --source-account YOUR_ACCOUNT -- open --offer '{"sponsor":"G`)

  // 165: from the sponsor to the hunter, whom nobody has used yet. 166: it is listed.
  await page.getByRole('navigation', { name: 'Pages' }).getByRole('link', { name: 'Yours' }).click()
  const accounts = card(page, 'Throwaway accounts')
  await expect(accounts.getByText('Not on the network yet')).toHaveCount(1)
  const hunter = (await accounts.getByRole('link').nth(1).getAttribute('href'))!.split('/account/')[1]!
  await unfold(page, 'Send XLM')
  await page.getByLabel('From', { exact: true }).selectOption('sponsor')
  await page.getByLabel('To this account').fill('GABC')
  await expect(page.getByText('The address of an account starts with G and has 56 characters.')).toBeVisible()
  await page.getByLabel('To this account').fill(hunter)
  await page.getByLabel('Amount in XLM').fill('25')
  await button(page, 'Send it').click()
  await expect(page.getByText('Sent', { exact: true })).toBeVisible({ timeout: 90_000 })
  await expect(accounts.getByText('25', { exact: true })).toBeVisible()
  await page.getByText('Last transactions of your hunter').click()
  await expect(accounts.locator('.tools-list li').first()).toContainText('Something outside the arena')
})
