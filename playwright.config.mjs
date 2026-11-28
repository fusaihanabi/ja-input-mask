import { defineConfig } from '@playwright/test'

const port = process.env.MASK_DEMO_PORT ?? '4173'
export default defineConfig({
  testDir: './test/browser',
  fullyParallel: true,
  workers: 3,
  use: { baseURL: `http://127.0.0.1:${port}` },
  projects: ['chromium', 'firefox', 'webkit'].map((browserName) => ({ name: browserName, use: { browserName } })),
  webServer: { command: 'node scripts/serve-demo.mjs', url: `http://127.0.0.1:${port}`, reuseExistingServer: false },
})
