import { defineConfig } from '@playwright/test'
import { fileURLToPath } from 'node:url'
export default defineConfig({
  testDir: fileURLToPath(new URL('../../apps/gallery-viewer/e2e', import.meta.url)),
  outputDir: fileURLToPath(new URL('../../test-results/taste-viewer', import.meta.url)),
  workers: 1,
  timeout: 60000,
  expect: { timeout: 15000 },
  reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:4173', viewport: { width: 1440, height: 900 }, trace: 'retain-on-failure' },
})
