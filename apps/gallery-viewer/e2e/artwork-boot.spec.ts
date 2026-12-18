import { expect, test } from '@playwright/test'

test.use({ hasTouch: true, viewport: { width: 320, height: 568 }, reducedMotion: 'reduce' })

for (const module of ['main', 'art/entry', 'core/ViewerEngine']) {
  test(`retry fetches a fresh document after losing ${module} during startup`, async ({ page }) => {
    const requests: string[] = []
    const url = '/g/art/memory'
    page.on('request', request => {
      if (request.isNavigationRequest()) requests.push(new URL(request.url()).pathname)
    })
    await page.route(`**/src/${module}.ts*`, route => route.abort(), { times: 1 })
    await page.goto(url, { waitUntil: 'commit' })
    const retry = page.getByRole('button', { name: '重新尝试' })
    await expect(retry).toBeInViewport({ ratio: 1, timeout: 8000 })
    const still = page.getByRole('img', { name: /光翼静帧/ })
    await expect.poll(() => still.evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
    await page.setViewportSize({ width: 568, height: 320 })
    await expect(retry).toBeInViewport({ ratio: 1 })
    await retry.tap()
    await expect(page.locator('.vie-art')).toHaveAttribute('data-phase', 'live')
    expect(requests).toEqual([url, url])
  })
}
