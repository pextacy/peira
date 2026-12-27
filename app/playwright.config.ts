// Browser tests against the built app and the live testnet. First time: npx playwright install chromium
import { defineConfig, devices } from '@playwright/test'

const port = 4391
const url = `http://localhost:${port}/`
// Not dist/, so a build that is being served or uploaded is left alone.
const built = 'node_modules/.cache/browser-tests/site'

export default defineConfig({
  testDir: 'tests/browser',
  outputDir: 'node_modules/.cache/browser-tests/results',
  fullyParallel: true,
  workers: 3, // the public testnet servers limit how much one address may ask
  retries: 1, // a test that passes only the second time is reported as flaky
  timeout: 60_000,
  expect: { timeout: 30_000 }, // most waiting is for testnet
  reporter: 'list',
  // No traces or videos: a trace would contain the secret keys of the throwaway accounts.
  use: { ...devices['Desktop Chrome'], baseURL: url, trace: 'off', screenshot: 'only-on-failure' },
  webServer: {
    command: `npx vite build --outDir ${built} --emptyOutDir && npx vite preview --outDir ${built} --port ${port} --strictPort`,
    url,
    reuseExistingServer: false,
    timeout: 120_000,
  },
})
