// The numbers in the names are the order in which the features were added. Everything here reads the live testnet;
// only the last test sends transactions.
import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { unfold } from './unfold.ts'
import deployment from '../../../deployments/testnet.json' with { type: 'json' }
import { fingerprint } from '../../src/chain/encode.ts'
import scenes from '../../../examples/scenes.json' with { type: 'json' }

import type { Step } from '../../src/chain/types.ts'

const vault = scenes.find((scene) => scene.name === 'vault')!
const level1 = scenes.find((scene) => scene.name === 'level1')!
const main = (page: Page) => page.getByRole('main')
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const pack = (steps: unknown) => Buffer.from(JSON.stringify(steps)).toString('base64url')
const copied = (page: Page) => page.evaluate(() => navigator.clipboard.readText())
const rows = (page: Page) => page.locator('.builder-steps > li')

// The dates below are those of this place, wherever the tests run. Not UTC, because one test switches to that.
test.use({ permissions: ['clipboard-read', 'clipboard-write'], timezoneId: 'Europe/Berlin' })

async function saved(page: Page, press: () => Promise<void>) {
  const [download] = await Promise.all([page.waitForEvent('download'), press()])
  return { name: download.suggestedFilename(), content: await readFile(await download.path()) }
}

const json = (value: unknown, name = 'file.json') => ({ name, mimeType: 'application/json', buffer: Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)) })

test.describe('without test money', () => {
  test.beforeEach(({ page }) => page.route('https://friendbot.stellar.org/**', (route) => (route.request().url().includes('addr=') ? route.abort() : route.continue())))

  test('1, 2: look and text size, also after a reload', async ({ page }) => {
    await page.goto('./#/help')
    const root = page.locator('html')
    await expect(root).toHaveAttribute('data-look', 'light')
    await page.getByText('Settings', { exact: true }).click()
    await page.getByLabel('Look').selectOption('dark')
    await page.getByLabel('Larger text').check()
    await page.reload()
    await page.getByText('Settings', { exact: true }).click()
    await expect(root).toHaveAttribute('data-look', 'dark')
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe('20.8px')
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.getByLabel('Look').selectOption('device')
    await expect(root).toHaveAttribute('data-look', 'dark')
    await page.emulateMedia({ colorScheme: 'light' })
    await expect(root).toHaveAttribute('data-look', 'light')
  })

  test('3, 4: shortcuts, and going to a bounty', async ({ page }) => {
    await page.goto('./#/help')
    await expect(page.getByRole('heading', { level: 1, name: 'How it works' })).toBeVisible()
    await page.keyboard.press('?')
    const keys = page.getByRole('dialog', { name: 'Keyboard shortcuts' })
    await expect(keys).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(keys).toHaveCount(0)
    await page.keyboard.press('g')
    await page.keyboard.press('l')
    await expect(page).toHaveURL(/#\/levels$/)

    await page.keyboard.press('/')
    await page.getByLabel('Number, address or code hash').fill('1')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { level: 1, name: 'Bounty 1: The vault' })).toBeVisible()
    await button(page, 'Go to…').click()
    await page.getByLabel('Number, address or code hash').fill(deployment.wasm.level2)
    await button(page, 'Go').click()
    await expect(page.getByLabel('Search')).toHaveValue(deployment.wasm.level2)

    // Switched off, they do nothing.
    await page.getByText('Settings', { exact: true }).click()
    await button(page, 'Keyboard shortcuts').click()
    await page.getByLabel('Use the single-key shortcuts').uncheck()
    await button(page, 'Close').click()
    await page.keyboard.press('?')
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  test('5: a lost connection is said', async ({ page, context }) => {
    await page.goto('./#/help')
    await expect(page.getByText('You are offline.')).toHaveCount(0)
    await context.setOffline(true)
    await expect(page.getByText('You are offline.')).toBeVisible()
    await context.setOffline(false)
    await expect(page.getByText('You are offline.')).toHaveCount(0)
  })

  test('6, 7: how it works, questions and words', async ({ page }) => {
    await page.goto('./')
    await page.getByRole('navigation').getByRole('link', { name: 'How it works' }).click()
    await page.getByText('Can somebody copy my attack?').click()
    await expect(page.getByText('Not while it is sealed.')).toBeVisible()
    await expect(page.getByRole('term').filter({ hasText: 'Trustline' })).toBeVisible()
  })

  test('8, 9, 10, 11: the network page', async ({ page }) => {
    await page.goto('./#/network')
    await expect(page.getByText('Every server answers')).toBeVisible()
    await expect(page.getByText(/^Ledger [\d,]+, [\d,]+ ms$/)).toBeVisible()
    await expect(page.getByText('All 9 contracts match')).toBeVisible()
    // The server remembers about a week. Nothing may have happened in it.
    const event = page.locator('.network-events li').first()
    await expect(event.or(page.getByText('Nothing in the last week.'))).toBeVisible()
    if (await event.isVisible()) await expect(event).toContainText(/Bounty \d+ (was|got) .* ago/)
    await expect(page.locator('.facts').filter({ hasText: 'Paid out' })).toContainText(/Broken\d+.*Paid out[\d,.]+ XLM/)
  })

  test('12 to 18: the board narrowed down, by itself and from a link', async ({ page }) => {
    await page.goto('./#/board')
    const total = page.getByText(/^\d+ of \d+ fit$/)
    await page.getByLabel('Search').fill(String(deployment.examples.level2.bounty))
    await expect(total).toHaveText(/^1 of/)
    await expect(main(page).getByRole('link', { name: `See how bounty ${deployment.examples.level2.bounty} was broken` })).toBeVisible()
    await button(page, 'Show all again').click()
    await expect(total).toHaveCount(0)

    await page.getByText('More choices').click()
    await page.getByLabel('Rule').selectOption('Solvent')
    await expect(page.locator('.board-open').getByText(/^No profit/)).toHaveCount(0)
    await expect(page).toHaveURL(/#\/board\?rule=Solvent$/)
    await page.getByLabel('Token').selectOption('USDC')
    await expect(page).toHaveURL(/rule=Solvent&token=USDC$/)
    await page.getByLabel('Rule').selectOption('')
    await expect(main(page).getByText(/^[\d.,]+ XLM$/)).toHaveCount(0)

    await page.goto('./?again#/board?code=practice&untried=1&sort=oldest')
    await expect(page.getByLabel('Contracts')).toHaveValue('practice')
    await expect(page.getByLabel('Without attempts')).toBeChecked()
    await expect(page.getByLabel('Order')).toHaveValue('oldest')
    await expect(total).toBeVisible()
    for (const text of await page.locator('.board-row').allInnerTexts()) expect(text).toContain('No attempts yet')
    const ids = (await page.locator('.board-row h3 a').allInnerTexts()).map((text) => Number(text.split(' ')[1]))
    expect(ids).toEqual(ids.toSorted((a, b) => a - b))

    await page.getByText('Share or save this list').click()
    await button(page, 'Copy a link to this view').click()
    expect(await copied(page)).toMatch(/#\/board\?code=practice&untried=1&sort=oldest$/)
    // The menu leads to the whole board again.
    await page.getByRole('navigation').getByRole('link', { name: 'Board' }).click()
    await expect(page.getByLabel('Contracts')).toHaveValue('')
  })

  test('19, 20, 21: watched bounties, and what is new', async ({ page }) => {
    // As if the last visit had been when there was only one bounty.
    await page.addInitScript((name) => localStorage.getItem(name) ?? localStorage.setItem(name, '1'), `peira:${deployment.arena.slice(0, 8)}:seen`)
    await page.goto('./#/bounty/2')
    await button(page, 'Watch bounty 2').click()
    await page.goto('./#/board')
    await expect(page.getByText('New since your last visit').first()).toBeVisible()
    await page.getByText('More choices').click()
    await page.getByLabel('Only watched').check()
    await expect(page.getByText(/^1 of \d+ fit$/)).toBeVisible()
    await page.reload()
    await expect(page.getByText(/^1 of \d+ fit$/)).toBeVisible()
    await button(page, 'Show all again').click()
    await expect(page.locator('.board-row').first()).toBeVisible()
    await expect(page.getByText('New since your last visit')).toHaveCount(0)
  })

  test('22, 23, 24: the list as a file, and read again', async ({ page }) => {
    await page.goto('./#/board?q=1')
    await page.getByText('More choices').click()
    await page.getByText('Share or save this list').click()
    const csv = await saved(page, () => button(page, 'Save as CSV').click())
    expect(csv.name).toBe('peira-bounties.csv')
    expect(csv.content.toString()).toMatch(/^id,status,.*\n1,Broken,\d+,50,XLM,NoProfit,/)
    const list = JSON.parse((await saved(page, () => button(page, 'Save as JSON').click())).content.toString())
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ id: 1, status: 'Broken', contract: deployment.wasm.vault })
    // The list goes on to the very first bounty by itself, also without a choice.
    await button(page, 'Show all again').click()
    await page.reload()
    await expect(page.getByText(/^This covers all \d+ bounties ever opened\./)).toBeVisible()
    const time = page.getByText(/^Read at \d\d:\d\d:\d\d \S+\. It is read again/)
    const before = await time.innerText()
    await page.waitForTimeout(1100)
    await button(page, 'Read it now').click()
    await expect(time).not.toHaveText(before)
  })

  test('25 to 29, 32 to 34, 36: around a bounty', async ({ page }) => {
    await page.goto('./#/bounty/2')
    await button(page, 'Copy the link').click()
    expect(await copied(page)).toMatch(/#\/bounty\/2$/)
    await expect(page.getByRole('navigation', { name: 'Other bounties' }).getByRole('link')).toHaveText(['Bounty 1', 'Bounty 3'])

    await page.getByText('Read the contract’s code').click()
    await expect(page.getByText('allow(owner: Address, helper: Address, amount: i128)')).toBeVisible()
    const code = await saved(page, () => button(page, 'Save the compiled code').click())
    expect(code.name).toBe(`contract-${deployment.wasm.level1.slice(0, 8)}.wasm`)
    const compare = page.getByLabel('Compare with your file')
    await compare.setInputFiles({ name: 'mine.wasm', mimeType: 'application/wasm', buffer: code.content })
    await expect(page.getByText('mine.wasm is this code')).toBeVisible()
    await compare.setInputFiles({ name: 'other.wasm', mimeType: 'application/wasm', buffer: Buffer.from('x') })
    await expect(page.getByText('other.wasm is different code')).toBeVisible()

    await unfold(page, 'The same contract elsewhere', 'Share or reuse', 'Your notes')
    const same = page.locator('section').filter({ has: page.getByRole('heading', { name: 'The same contract elsewhere' }) })
    // Only five are shown, and anybody can open more.
    await expect(same.getByRole('link', { name: /^Bounty \d+$/ }).first()).toBeVisible()

    await page.getByLabel('Notes about this bounty').fill('Look at allow.')
    const terms = await saved(page, () => button(page, 'Save the terms to a file').click())
    await page.reload()
    await expect(page.getByLabel('Notes about this bounty')).toHaveValue('Look at allow.')

    // 33: the same terms in the form.
    await unfold(page, 'Share or reuse')
    await page.getByRole('link', { name: 'Open a bounty like this' }).click()
    await expect(page.getByRole('status').filter({ hasText: 'level1.wasm' })).toBeVisible()
    await expect(page.getByLabel('Reward', { exact: true })).toHaveValue('50')
    await expect(page.locator('.builder-steps')).toContainText('deposit(victim, 1,000)')
    await expect(page).toHaveURL(/#\/open$/)

    // 34: and from the file.
    const changed = { ...JSON.parse(terms.content.toString()), reward: '2.5' }
    await page.getByLabel('Load saved terms').setInputFiles(json(changed))
    await expect(page.getByLabel('Reward', { exact: true })).toHaveValue('2.5')
    await page.getByLabel('Load saved terms').setInputFiles(json({ hello: 1 }))
    await expect(page.getByText('This file doesn’t hold the terms of a bounty.')).toBeVisible()
  })

  test('37 to 50: building an attack', async ({ page }) => {
    await page.goto('./#/levels/1')
    // 47: search among six functions.
    await page.getByLabel('Find a function').fill('withdraw')
    await expect(page.locator('.builder-funcs').getByRole('button')).toHaveCount(2)
    await page.getByLabel('Find a function').fill('deposit')
    await button(page, /^deposit\(/).click()
    // 48: usual values.
    await page.getByRole('group', { name: 'Usual values for amount' }).getByRole('button', { name: 'Half' }).click()
    await expect(page.getByLabel('amount', { exact: true })).toHaveValue('500')
    await button(page, 'Add step').click()
    await expect(rows(page)).toHaveCount(1)

    // 39: duplicate. 49: the budget follows.
    await page.getByLabel('More for step 1, deposit').click()
    await button(page, 'Duplicate').click()
    await expect(rows(page)).toHaveCount(2)
    await button(page, 'Edit step 2, deposit').click()
    await page.getByRole('group', { name: 'Usual values for amount' }).getByRole('button', { name: 'All', exact: true }).click()
    await button(page, 'Save step').click()
    await expect(page.getByText('take up to 1,500 coins. The hunter starts with 1,000, so some have to come back in between.')).toBeVisible()

    // 40: put a step before another.
    await page.getByLabel('More for step 1, deposit').click()
    await rows(page).first().getByRole('button', { name: 'Put a step before it' }).click()
    await expect(page.getByRole('heading', { name: 'Add a step before step 1' })).toBeVisible()
    await button(page, /^saved\(/).click()
    await button(page, 'Add step').click()
    await expect(rows(page)).toHaveText([/saved\(/, /deposit\(hunter, 500\)/, /deposit\(hunter, 1,000\)/])

    // 37, 38, 41: undo, redo, remove all.
    await button(page, 'Undo').click()
    await expect(rows(page)).toHaveCount(2)
    await button(page, 'Redo').click()
    await expect(rows(page)).toHaveCount(3)
    await button(page, 'Remove all').click()
    await expect(rows(page)).toHaveCount(0)
    await page.keyboard.press('Control+z')
    await expect(rows(page)).toHaveCount(3)

    // 42 to 46, 50: text, files, names and links.
    const tools = page.getByText('Save, share or load an attack')
    await tools.click()
    await button(page, 'Copy as text').click()
    expect(JSON.parse(await copied(page))).toHaveLength(3)
    const file = await saved(page, () => button(page, 'Save to a file').click())
    expect(JSON.parse(file.content.toString())).toHaveLength(3)
    await page.getByLabel('Keep it under a name').fill('First idea')
    await button(page, 'Keep').click()
    await button(page, 'Copy a link with the attack').click()
    expect(await copied(page)).toContain('#/levels/1?attack=')

    await page.getByLabel('Load an attack from text').fill(JSON.stringify(level1.attack))
    await button(page, 'Load the text').click()
    await expect(rows(page)).toHaveText([/allow\(/, /withdraw_for\(/])
    await page.getByLabel('Load a file').setInputFiles(json(file.content.toString()))
    await expect(rows(page)).toHaveCount(3)
    await page.getByLabel('Load an attack from text').fill('[{"func":"a b","args":[]}]')
    await button(page, 'Load the text').click()
    await expect(page.getByText('Step 1 can’t be read: it needs the name of a function.')).toBeVisible()
    await button(page, 'Remove all').click()
    await page.reload()
    await tools.click()
    await button(page, 'Load First idea').click()
    await expect(rows(page)).toHaveCount(3)
    await button(page, 'Delete First idea').click()
    await expect(button(page, 'Load First idea')).toHaveCount(0)

    await page.goto(`./?link#/levels/1?attack=${pack(level1.attack)}`)
    await expect(page.getByText('This link brings an attack')).toBeVisible()
    await button(page, 'Load these steps').click()
    await expect(rows(page)).toHaveText([/allow\(/, /withdraw_for\(/])
    await expect(page).toHaveURL(/#\/levels\/1$/)
    await page.goto('./?broken#/levels/1?attack=abc')
    await expect(page.getByText('The attack in this link can’t be read', { exact: true })).toBeVisible()
  })

  test('51 to 60: rehearsing', async ({ page }) => {
    // A needless step in the middle of the known attack on the vault.
    const steps = [vault.attack[0], { func: 'owed', args: ['Hunter'], spend: '0' }, ...vault.attack.slice(1)]
    await page.goto(`./#/bounty/${deployment.open.vault.bounty}?attack=${pack(steps)}`)
    // Somebody may have broken this bounty. Then there is no builder on its page.
    await expect(page.getByRole('heading', { name: 'The rule', exact: true })).toBeVisible()
    test.skip(!(await page.getByText('This link brings an attack').isVisible()), 'the open vault bounty is closed')
    await button(page, 'Load these steps').click()

    // 51: only the beginning. 54: how far it is from breaking.
    await page.getByLabel('More for step 1, deposit').click()
    await button(page, 'Rehearse up to here').click()
    await expect(page.getByText('Only the first step was run')).toBeVisible()
    await expect(page.getByText('The hunter ended with 0 coins, 1,000 fewer than they came with. The rule breaks from 1,001 on.')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Get paid' })).toHaveCount(0)

    // Ctrl with Enter rehearses all of it. 55: what it costs.
    await page.keyboard.press('Control+Enter')
    await expect(page.getByText('It works: the rule broke')).toBeVisible()
    await expect(page.getByText(/asks about 0\.\d+ XLM\..* It uses \d+% of the computing/)).toBeVisible()
    // 53: against the one before.
    await page.getByText('Compare with the rehearsal before').click()
    await expect(page.getByRole('region', { name: 'This rehearsal and the one before' }).getByRole('row', { name: /^Hunter/ })).toHaveText('Hunter02,000+2,000')

    // 59, 60: the other two forms.
    await button(page, 'Table').click()
    await expect(page.getByRole('region', { name: 'Balances after every step' }).getByRole('row')).toHaveCount(6)
    await button(page, 'One at a time').click()
    for (let i = 0; i < 4; i++) await button(page, 'Next step').click()
    await expect(page.getByText('The rule is broken here')).toBeVisible()
    await expect(button(page, 'Next step')).toBeDisabled()

    // 35: the same from the command line.
    await page.getByText('Rehearse it from the command line').click()
    await expect(page.getByLabel('Command that rehearses this attack')).toContainText(`--id ${deployment.open.vault.bounty} --steps '[{"func":"deposit"`)

    // 57: leave out what isn't needed.
    await button(page, 'Leave out steps it doesn’t need').click()
    await expect(page.getByText('3 of the 4 steps are enough')).toBeVisible()
    await button(page, 'Use the shorter attack').click()
    await expect(rows(page)).toHaveCount(3)

    // 58: by itself after a change. 52: bring back an earlier one.
    await page.getByLabel('Rehearse by itself after every change').check()
    await expect(page.getByText('It works: the rule broke')).toBeVisible()
    await page.getByText(/^Your last \d rehearsals$/).click()
    await button(page, /^Bring back these steps: deposit, owed, give, withdraw/).first().click()
    await expect(rows(page)).toHaveCount(4)
  })

  test('61 to 66: a trial can be checked and kept', async ({ page }) => {
    const { bounty, strike_tx } = deployment.examples.vault
    await page.goto(`./#/trial/${bounty}`)
    await button(page, 'Run the attack again').click()
    await expect(page.getByText('The same result again')).toBeVisible()
    await button(page, 'Check the seal').click()
    await expect(page.getByText('The seal fits')).toBeVisible()
    await expect(page.getByText(/^24 December.*, in ledger 6,412,335$/)).toBeVisible()
    await expect(page.getByText('It held for')).toBeVisible()
    const report = await saved(page, () => button(page, 'Save a report').click())
    expect(report.name).toBe(`peira-trial-${bounty}.md`)
    expect(report.content.toString()).toContain(strike_tx)
    const data = JSON.parse((await saved(page, () => button(page, 'Save the data').click())).content.toString())
    expect(data).toMatchObject({ bounty, transactions: { strike: strike_tx } })
    expect(data.steps).toEqual(vault.attack)
    await page.evaluate(() => (window.print = () => (document.title = 'printed')))
    await button(page, 'Print').click()
    await expect(page).toHaveTitle('printed')
    await page.emulateMedia({ media: 'print' })
    await expect(page.getByRole('navigation')).toBeHidden()
    await expect(page.getByText('The rule broke here')).toBeVisible()
  })

  test('67 to 73: ways to start a bounty', async ({ page }) => {
    await page.goto('./#/open')
    await page.getByLabel('One of Peira’s practice contracts').selectOption('level3')
    await button(page, 'Fill it in').click()
    await expect(page.getByLabel('Your own check')).toBeChecked()
    await expect(page.locator('.builder-steps')).toContainText('stake(victim, 500)')
    // 72: the template for a check.
    const lib = await saved(page, () => button(page, 'Save a template (lib.rs)').click())
    expect(lib.content.toString()).toContain('pub fn broken(env: Env, coin: Address')
    expect((await saved(page, () => button(page, 'Save its Cargo.toml').click())).content.toString()).toContain('soroban-sdk')

    // 73: a reload loses nothing.
    await page.getByLabel('Reward', { exact: true }).fill('12')
    await page.reload()
    await expect(page.getByLabel('Reward', { exact: true })).toHaveValue('12')
    await expect(page.getByRole('status').filter({ hasText: 'level3.wasm' })).toBeVisible()
    await expect(page.getByRole('status').filter({ hasText: 'checker.wasm' })).toBeVisible()

    // 68: code by its hash, or by the address of a contract. 70: what fits.
    await page.getByText('No file at hand? Start another way').click() // closed, because the form is filled in
    const place = page.getByLabel('Code that is on the network already')
    await place.fill(deployment.arena)
    await button(page, 'Use this code').click()
    await expect(page.getByText('Doesn’t fit. It needs a value that Peira can’t fill in.')).toBeVisible()
    await place.fill('hello')
    await button(page, 'Use this code').click()
    await expect(page.getByText(/^Enter a contract address that starts with C/)).toBeVisible()
    await place.fill(deployment.wasm.level2)
    await button(page, 'Use this code').click()
    await expect(page.getByText('All three. For “solvent”: refund_of, total_owed')).toBeVisible()
    await expect(page.getByText(/^\d+\.\d KiB of at most 128$/)).toBeVisible()

    // 71: a scene to begin with.
    await place.fill(deployment.wasm.vault)
    await button(page, 'Use this code').click()
    await button(page, 'Let the victim deposit all their coins').click()
    await expect(page.locator('.builder-steps')).toContainText('deposit(victim, 1,000)may take 1,000 coins')

    // 69: drop a file.
    const code = await page.evaluate(() => sessionStorage.getItem('peira:open:contract'))
    const data = await page.evaluateHandle((text) => {
      const transfer = new DataTransfer()
      transfer.items.add(new File([Uint8Array.from(atob(JSON.parse(text!).code), (c) => c.charCodeAt(0))], 'dropped.wasm'))
      return transfer
    }, code)
    await page.locator('.open-drop').first().dispatchEvent('drop', { dataTransfer: data })
    await expect(page.getByRole('status').filter({ hasText: 'dropped.wasm' })).toBeVisible()
  })

  test('78, 79: normal use and the source of a level', async ({ page }) => {
    await page.goto('./#/levels/2')
    await button(page, 'Show normal use').click()
    await expect(page.getByText('The rule held.')).toBeVisible()
    const source = page.getByRole('region', { name: 'Source code of The auction' })
    expect(await source.evaluate((box) => box.scrollTop)).toBe(0)
    await page.getByRole('group', { name: 'Go to a function' }).first().getByRole('button', { name: 'total_owed' }).click()
    expect(await source.evaluate((box) => box.scrollTop)).toBeGreaterThan(100)
    await button(page, 'Copy the code').click()
    expect(await copied(page)).toContain('pub fn total_owed')
    expect(await copied(page)).not.toContain('//!')
  })

  test('80: the vault’s code on the first screen', async ({ page }) => {
    await page.goto('./')
    await page.getByText('Read its code').click()
    await expect(page.getByRole('region', { name: 'Source code of the vault' })).toContainText('pub fn give')
  })

  test('84, 85: a backup, new accounts, and back again', async ({ page }) => {
    await page.goto('./#/yours')
    const accounts = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Throwaway accounts' }) })
    const address = () => accounts.getByRole('link').first().getAttribute('href')
    await expect(accounts.getByText('Not on the network yet').first()).toBeVisible()
    const first = await address()
    await unfold(page, 'Keep them, or start afresh')
    const backup = await saved(page, () => button(page, 'Save a backup').click())
    await button(page, 'New accounts').click()
    await button(page, 'Make new ones').click()
    await expect.poll(address).not.toBe(first)
    // The page has begun again.
    await unfold(page, 'Keep them, or start afresh')
    // With an attack that was sealed on level 1's first bounty, which has been broken since.
    const file = JSON.parse(backup.content.toString())
    const hunter = first!.split('/account/')[1]!
    const salt = '5a'.repeat(32)
    const id = deployment.examples.level1.bounty
    file.sealed = [{ id, hunter, steps: level1.attack, salt, fingerprint: fingerprint(id, hunter, level1.attack as Step[], salt), sealTx: '', sealLedger: 1 }]
    await page.getByLabel('Restore a backup').setInputFiles(json(file))
    await expect(page.getByText('two accounts and 1 sealed attack.')).toBeVisible()
    await button(page, 'Replace them').click()
    await expect.poll(address).toBe(first)
    const waiting = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Sealed, but not paid yet' }) })
    await expect(waiting).toContainText('Bounty 2 allow, withdraw_forToo late, it is broken')
    await unfold(page, 'Keep them, or start afresh')
    await page.getByLabel('Restore a backup').setInputFiles(json({ peira: 'backup' }))
    await expect(page.getByText('This backup belongs to another arena, so its bounties aren’t here.')).toBeVisible()
  })

  test.describe('on a phone', () => {
    test.use({ viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true })
    for (const [address, loaded] of [
      ['help', 'Trustline'],
      ['network', 'All 9 contracts match'],
      ['yours', 'Bounties you opened'],
      ['board?sort=reward', 'Read it now'],
      [`levels/1?attack=${pack(level1.attack)}`, 'Load these steps'],
    ]) {
      test(`#/${address.slice(0, 20)} doesn’t scroll sideways`, async ({ page }) => {
        await page.goto(`./#/${address}`)
        await expect(main(page).getByText(loaded, { exact: true }).first()).toBeVisible()
        await page.locator('details').evaluateAll((all) => all.forEach((one) => ((one as HTMLDetailsElement).open = true)))
        await page.evaluate(() => document.fonts.ready)
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
      })
    }
  })
})

test('30, 31, 74 to 76, 81 to 83: a bounty from the opening to the payout', async ({ page }) => {
  test.setTimeout(300_000)
  await page.goto('./#/open')
  await button(page, 'Fill it in').click()
  await page.getByLabel('Reward', { exact: true }).fill('3')
  await page.getByLabel('A throwaway account').check()
  await expect(page.getByText('holds 10,000 XLM')).toBeVisible({ timeout: 90_000 })
  await button(page, 'Try the opening').click()
  // 74: the fee before anything is signed.
  await expect(page.getByText(/^The network fee is about 0\.\d+ XLM/)).toBeVisible({ timeout: 90_000 })
  const terms = await saved(page, () => button(page, 'Save the terms to a file').click())
  expect(JSON.parse(terms.content.toString())).toMatchObject({ target: deployment.wasm.vault, reward: '3' })
  await button(page, 'Open and lock 3 XLM').click()

  // 75: something to pass on.
  const opened = page.getByRole('heading', { level: 1, name: /^Bounty \d+ is open$/ })
  await expect(opened).toBeVisible({ timeout: 120_000 })
  const id = Number(/\d+/.exec(await opened.innerText())![0])
  await button(page, 'Copy this text').click()
  expect(await copied(page)).toContain('Break this contract and get paid 3 XLM (test money).')
  await button(page, 'Copy a link for your README').click()
  expect(await copied(page)).toMatch(new RegExp(`^\\[Peira bounty ${id}: 3 XLM on Stellar testnet\\]\\(.*#/bounty/${id}\\)$`))

  // 30, 31: notice, the time that is left, and a reminder.
  await page.getByRole('link', { name: 'Go to the bounty' }).click()
  await button(page, 'Announce the withdrawal').click()
  await expect(page.getByText(/^(1 day|23 hours( 59 minutes)?) left$/)).toBeVisible({ timeout: 90_000 })
  const reminder = await saved(page, () => button(page, 'Save a reminder for your calendar').click())
  expect(reminder.content.toString()).toContain(`SUMMARY:Peira: the sponsor of bounty ${id} can leave`)

  await page.evaluate((hash) => (window.location.hash = hash), `#/bounty/${id}?attack=${pack(vault.attack)}`)
  await button(page, 'Load these steps').click()
  await button(page, 'Rehearse for free').click()
  await button(page, 'Use a throwaway account').click()
  await button(page, 'Seal and strike').click({ timeout: 90_000 })
  await expect(page.getByText('You broke it. You are paid.')).toBeVisible({ timeout: 120_000 })

  // 81 to 83: both sides are remembered.
  await page.getByRole('navigation', { name: 'Pages' }).getByRole('link', { name: 'Yours' }).click()
  const card = (name: string) => page.locator('section').filter({ has: page.getByRole('heading', { name, exact: true }) })
  await expect(async () => {
    await page.reload()
    await expect(card('Bounties you opened')).toContainText(`Bounty ${id} Broken`, { timeout: 8000 })
    await expect(card('Bounties you broke')).toContainText(/Paid to you:\s*3 XLM/, { timeout: 8000 })
  }).toPass({ timeout: 60_000 })
  await expect(card('Throwaway accounts')).toContainText(/XLM10,00[12]\.\d+/)
})

test('77, 162: the attack that broke the vault fails on the repaired one, and which line was moved', async ({ page }) => {
  test.setTimeout(240_000)
  await page.goto('./')
  await button(page, 'Break a vault now').click()
  await expect(page.getByRole('heading', { name: 'The vault broke. 50 XLM paid.' })).toBeVisible({ timeout: 200_000 })
  await button(page, 'Try it on the repaired vault').click()
  await expect(page.getByText('This step failed, so the attack stopped here.')).toBeVisible()
  const changed = page.getByRole('region', { name: 'Lines that differ in the repaired vault' })
  const line = 'let t = Self::owed(env.clone(), to.clone());'
  await expect(changed.locator('.gone')).toHaveText([new RegExp(`^− +${line.replace(/[().]/g, '\\$&')}`)])
  await expect(changed.locator('.new')).toHaveText([new RegExp(`^\\+ +${line.replace(/[().]/g, '\\$&')}`)])
})
