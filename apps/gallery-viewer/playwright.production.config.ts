import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  // Production and compatibility runs must not clean up one another's traces.
  outputDir: '../../.cache/viewer-production/test-results',
  testDir: './e2e', testMatch: '**/*.production.spec.ts', workers: 1, timeout: 60000,
  expect: { timeout: 15000 }, reporter: 'list',
  use: { ...devices['Desktop Chrome'], baseURL: 'http://127.0.0.1:15176', trace: 'retain-on-failure' },
  webServer: { command: 'npm run build && npm run preview -- --host 127.0.0.1 --port 15176 --strictPort',
    env: { VITE_LEGACY_GALLERY_TEST_BUILD: 'false' }, url: 'http://127.0.0.1:15176/g/art/memory',
    reuseExistingServer: false, timeout: 120000 }
})
