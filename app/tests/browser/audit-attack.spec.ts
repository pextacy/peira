// Bugs found in the attack builder. Everything here reads the live testnet and sends nothing.
import { expect, test, type Page } from '@playwright/test'
import scenes from '../../../examples/scenes.json' with { type: 'json' }

const { attack } = scenes.find((scene) => scene.name === 'level1')!
const [allow, take] = attack
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const rows = (page: Page) => page.locator('.builder-steps > li')
const pack = (steps: unknown) => Buffer.from(JSON.stringify(steps)).toString('base64url')
const more = (page: Page, step: number, func: string) => page.getByLabel(`More for step ${step}, ${func}`).click()

/** Loads steps from a link. `next` is another link, which stays open above them. */
async function begin(page: Page, steps: unknown[], next?: unknown[]) {
  await page.goto(`./#/levels/1?attack=${pack(steps)}`)
  await button(page, 'Load these steps').click()
  await expect(rows(page)).toHaveCount(steps.length)
  if (!next) return
  await page.goto(`./?next#/levels/1?attack=${pack(next)}`)
  await expect(button(page, 'Load these steps')).toBeVisible()
  await expect(rows(page)).toHaveCount(steps.length)
}

/** Holds back the answers to rehearsals until the returned function is called. */
async function holdRehearsals(page: Page) {
  let go = () => {}
  const free = new Promise<void>((resolve) => (go = resolve))
  const held = { count: 0, go }
  await page.route(/soroban-testnet/, async (route) => {
    if (route.request().postDataJSON()?.method === 'simulateTransaction') {
      held.count++
      await free
    }
    await route.continue()
  })
  return held
}

test.beforeEach(({ page }) => page.route('https://friendbot.stellar.org/**', (route) => route.abort()))

test('18: steps from a link can’t be loaded during a rehearsal', async ({ page }) => {
  await begin(page, attack, [allow])
  const held = await holdRehearsals(page)
  await button(page, 'Rehearse for free').click()
  await expect(button(page, 'Load these steps')).toBeDisabled()
  held.go()
  await expect(page.getByText('It works: the rule broke')).toBeVisible()
  await button(page, 'Load these steps').click()
  await expect(rows(page)).toHaveCount(1)
  await expect(page.getByText('It works: the rule broke')).toHaveCount(0)
})

test('19: steps from a link can’t be loaded while a step is open', async ({ page }) => {
  await begin(page, [allow, allow, take], [allow])
  await button(page, 'Edit step 3, withdraw_for').click()
  await expect(button(page, 'Load these steps')).toBeDisabled()
  await button(page, 'Cancel').click()
  await button(page, 'Load these steps').click()
  await expect(rows(page)).toHaveCount(1)
  await expect(button(page, 'Edit step 1, allow')).toBeVisible()
})

test('20: “Put a step before it” ends when the list changes', async ({ page }) => {
  await begin(page, [allow, allow, take, allow])
  await more(page, 3, 'withdraw_for')
  await button(page, 'Put a step before it').last().click()
  await expect(page.getByRole('heading', { name: 'Add a step before step 3' })).toBeVisible()
  await button(page, 'Remove step 1, allow').click()
  await expect(page.getByRole('heading', { name: 'Add a step', exact: true })).toBeVisible()
})

test('24: no second rehearsal starts by itself while one runs', async ({ page }) => {
  await begin(page, attack)
  await button(page, 'Rehearse for free').click()
  await expect(page.getByText('It works: the rule broke')).toBeVisible()
  await page.getByLabel('Rehearse by itself after every change').check()
  const held = await holdRehearsals(page)
  await more(page, 1, 'allow')
  await button(page, 'Rehearse up to here').click()
  await expect.poll(() => held.count).toBe(1)
  await page.waitForTimeout(1500) // longer than the pause before a rehearsal by itself
  expect(held.count).toBe(1)
  held.go()
  await expect(page.getByText('Only the first step was run')).toBeVisible()
})

test('26: a failed step is named as in the builder', async ({ page }) => {
  await begin(page, attack)
  await more(page, 1, 'allow')
  await button(page, 'Rehearse without it').first().click()
  await expect(page.getByText('Step 1 was left out')).toBeVisible()
  await expect(page.getByText('Step 2, withdraw_for, failed')).toBeVisible()
})

/** Whether the browser would ask before it closes or reloads the tab. */
const asks = (page: Page) => page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })))

test('round 2, 12: the browser asks before a running try-out is closed', async ({ page }) => {
  let go = () => {}
  const free = new Promise<void>((resolve) => (go = resolve))
  await page.route('https://friendbot.stellar.org/**', async (route) => {
    await free
    await route.abort()
  })
  await page.goto('./')
  await expect(button(page, 'Break a vault now')).toBeVisible()
  expect(await asks(page)).toBe(false)
  await button(page, 'Break a vault now').click()
  await expect(button(page, 'Breaking the vault')).toBeVisible()
  expect(await asks(page)).toBe(true)
  // Also from another page of the app.
  await page.goto('./#/levels/1')
  await expect(page.getByRole('heading', { name: 'Your attack' })).toBeVisible()
  expect(await asks(page)).toBe(true)
  go()
  await page.goto('./#/')
  await expect(page.getByText('It stopped here')).toBeVisible()
  expect(await asks(page)).toBe(false)
})

test('round 2, 14: a rehearsal by itself waits until a field is left, and typed text stays', async ({ page }) => {
  await begin(page, [allow, ...attack])
  await page.getByText('Save, share or load an attack').click()
  const held = await holdRehearsals(page)
  const name = page.getByLabel('Keep it under a name')
  await page.getByLabel('Load an attack from text').fill('not lost')
  // Ticking it starts the pause. Then the visitor goes on in a field.
  await page.getByLabel('Rehearse by itself after every change').check()
  await name.pressSequentially('my working attack', { delay: 60 })
  await page.waitForTimeout(1000) // together longer than the pause before a rehearsal by itself
  expect(held.count).toBe(0)
  await expect(name).toBeFocused()
  await name.press('Tab')
  await expect.poll(() => held.count).toBe(1)
  await expect(name).toHaveValue('my working attack')
  await expect(page.getByLabel('Load an attack from text')).toHaveValue('not lost')
  await expect(button(page, 'Load the text')).toBeDisabled()
  held.go()
  await expect(page.getByText('It works: the rule broke')).toBeVisible()
  await expect(name).toHaveValue('my working attack')
  await expect(button(page, 'Load the text')).toBeEnabled()
})

test('round 2, 15: an old result doesn’t take the focus after the editor', async ({ page }) => {
  await begin(page, attack)
  await button(page, 'Rehearse for free').click()
  const result = page.getByText('It works: the rule broke')
  await expect(result).toBeVisible()
  for (const end of ['Cancel', 'Save step']) {
    await button(page, 'Edit step 1, allow').click()
    await expect(result).toBeHidden()
    await button(page, end).click()
    await expect(result).toBeVisible()
    await expect(button(page, 'Edit step 1, allow')).toBeFocused()
  }
})

test('round 2, 30: only a rehearsal that was asked for takes the focus when it fails', async ({ page }) => {
  await begin(page, attack)
  await page.getByText('Save, share or load an attack').click()
  let go = () => {}
  let count = 0
  const free = new Promise<void>((resolve) => (go = resolve))
  await page.route(/soroban-testnet/, async (route) => {
    if (route.request().postDataJSON()?.method !== 'simulateTransaction') return route.continue()
    count++
    await free
    await route.abort()
  })
  await page.getByLabel('Rehearse by itself after every change').check()
  await expect.poll(() => count).toBe(1)
  const name = page.getByLabel('Keep it under a name')
  await name.fill('go on')
  go()
  const error = page.getByText('The rehearsal didn’t run')
  await expect(error).toBeVisible()
  await expect(name).toBeFocused()
  await button(page, 'Rehearse for free').click()
  await expect(error).toBeHidden()
  await expect(error).toBeVisible()
  await expect(page.locator('.target:focus').getByText('The rehearsal didn’t run')).toBeVisible()
})

test('round 2, 47: a rule that can stay without an answer is explained when it holds', async ({ page }) => {
  const explained = page.getByText('gives no answer, that counts as holding too.')
  const rehearse = async (level: number, step: unknown) => {
    await page.goto(`./?${level}#/levels/${level}?attack=${pack([step])}`)
    await button(page, 'Load these steps').click()
    await button(page, 'Rehearse for free').click()
    await expect(page.getByText('The rule held', { exact: true })).toBeVisible()
  }
  await rehearse(2, scenes.find((scene) => scene.name === 'level2')!.attack[0])
  await expect(explained).toBeVisible()
  // “No profit” only compares balances, so it always has an answer.
  await rehearse(1, allow)
  await expect(explained).toHaveCount(0)
})
