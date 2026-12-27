// Bugs in the chain folder that need a real browser. Nothing here sends a transaction.
import { expect, test } from '@playwright/test'

test('closing the window of Albedo while connecting ends the waiting', async ({ page, context }) => {
  await context.route('https://albedo.link/**', (route) => route.fulfill({ contentType: 'text/html', body: 'Albedo' }))
  await page.goto('./#/yours')
  await page.getByRole('button', { name: 'Connect a wallet' }).click()
  const opened = page.waitForEvent('popup')
  await page.getByRole('dialog').getByRole('button', { name: /Albedo/ }).click()
  await (await opened).close()
  await expect(page.getByRole('dialog').getByText('The wallet’s window didn’t open or was closed. Allow pop-ups')).toBeVisible()
  await expect(page.getByRole('dialog').getByRole('button', { name: /Albedo/ })).toBeEnabled()
})
