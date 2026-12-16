import { defineConfig, devices } from '@playwright/test'

const port = Number(process.env.ADMIN_TEST_PORT || 4173)
const localOrigin = 'http://127.0.0.1:' + port

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? 'list' : 'html',
  use: {
    baseURL: process.env.ADMIN_URL || localOrigin,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure'
  },
  // e2e 需要同域双应用（/app/ 管理端 + /g/ 访客预览 iframe），
  // viewer dist 须以 VITE_VIEWER_DIAGNOSTICS=true 构建，见 quality.yml admin-smoke。
  webServer: process.env.CI
    ? {
        command: 'node e2e/prod-shape-static-server.mjs ' + port,
        url: localOrigin + '/app/',
        reuseExistingServer: false,
        timeout: 120_000
      }
    : undefined,
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] }
    }
  ]
})
