import { test, expect } from '@playwright/test'
import { VIEWER_PRESETS } from '@vie/gallery-contracts'
import { mockGallery } from './helpers/mockGallery'

test('quality reduces world texture budgets while preserving requested configuration', async ({ page }) => {
  const { errors } = await mockGallery(page, { config: { ...VIEWER_PRESETS['moment-portal'], quality: 'high' } })
  await page.setViewportSize({ width: 1600, height: 900 })
  await page.goto('/g/effects-fixture')
  await expect.poll(() => page.evaluate(() => window.__VIE_VIEWER_DIAGNOSTICS__?.snapshot().effectiveQuality)).toBe('high')
  const requested = await page.evaluate(() => window.__VIE_VIEWER_DIAGNOSTICS__!.snapshot().requested)
  const start = await page.evaluate(() => performance.now() + 10000)
  for (const [offset, tier, maxEdge] of [[0, 'mid', 1024], [12, 'low', 512]] as const) {
    await page.evaluate(({ start, offset }) => {
      for (let i = 0; i < 3; i++) window.__VIE_VIEWER_DIAGNOSTICS__!.sampleQuality({ nowMs: start + (offset + i) * 1000, fps: 25, idle: false, hidden: false, loading: false, transitioning: false, contextLost: false })
    }, { start, offset })
    await expect.poll(() => page.evaluate(() => window.__VIE_VIEWER_DIAGNOSTICS__!.snapshot().effectiveQuality)).toBe(tier)
    await expect.poll(() => page.evaluate(() => window.__VIE_VIEWER_DIAGNOSTICS__!.snapshot().textures.budget.maxEdge)).toBe(maxEdge)
    const snapshot = await page.evaluate(() => window.__VIE_VIEWER_DIAGNOSTICS__!.snapshot())
    expect(snapshot.requested).toEqual(requested)
    expect(snapshot.textures.resident).toBeLessThanOrEqual(24)
    expect(snapshot.textures.bytes).toBeLessThanOrEqual(snapshot.textures.budget.bytes)
  }
  const buffer = () => page.locator('canvas').evaluate((canvas: HTMLCanvasElement) => [canvas.width, canvas.height, canvas.clientWidth, canvas.clientHeight])
  await expect.poll(buffer).toEqual([1280, 720, 1600, 900])
  await page.setViewportSize({ width: 390, height: 844 })
  await expect.poll(buffer).toEqual([390, 844, 390, 844])
  expect(errors).toEqual([])
})

test('idle windows do not lower manual low quality; five active bad windows provide a usable fallback', async ({ page }) => {
  const { errors } = await mockGallery(page, { config: { quality: 'low', particles: { enabled: false } } })
  await page.goto('/g/effects-fixture')
  await expect.poll(() => page.evaluate(() => window.__VIE_VIEWER_DIAGNOSTICS__?.snapshot().effectiveQuality)).toBe('low')
  await page.evaluate(() => {
    const api = window.__VIE_VIEWER_DIAGNOSTICS__!, start = performance.now() + 1000
    for (let i = 0; i < 10; i++) api.sampleQuality({ nowMs: start + i * 1000, fps: 10, idle: true, hidden: false, loading: false, transitioning: false, contextLost: false })
  })
  expect(await page.evaluate(() => !!window.__VIE_VIEWER_DIAGNOSTICS__)).toBe(true)
  await page.evaluate(() => {
    const api = window.__VIE_VIEWER_DIAGNOSTICS__!, start = performance.now() + 20000
    for (let i = 0; i < 5; i++) api.sampleQuality({ nowMs: start + i * 1000, fps: 10, idle: false, hidden: false, loading: false, transitioning: false, contextLost: false })
  })
  await expect(page.getByText('已优化显示效果，继续使用经典画廊浏览。', { exact: true })).toBeVisible()
  await expect.poll(() => page.evaluate(() => !!window.__VIE_VIEWER_DIAGNOSTICS__)).toBe(false)
  await expect(page.locator('img').first()).toBeVisible()
  expect(errors).toEqual([])
})
