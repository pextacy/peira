import type { Page } from '@playwright/test'

/** Opens cards that begin closed, unless they are open. */
export async function unfold(page: Page, ...titles: string[]) {
  for (const title of titles) {
    const card = page.locator('.fold > details').filter({ has: page.getByRole('heading', { name: title }) })
    if ((await card.getAttribute('open')) === null) await card.locator('> summary').click()
  }
}
