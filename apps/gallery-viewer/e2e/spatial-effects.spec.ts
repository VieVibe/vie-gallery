import { test, expect, type Page } from '@playwright/test'
import { readFile, writeFile } from 'node:fs/promises'
import { SPATIAL_PRESETS, VIEWER_PRESETS } from '@vie/gallery-contracts'
import { mockGallery } from './helpers/mockGallery'

async function settlePhotos(page: Page) {
  await expect.poll(() => page.evaluate(() => {
    const s = window.__VIE_VIEWER_DIAGNOSTICS__?.snapshot()
    return s && s.renderedPhotos.ready === s.renderedPhotos.visible && !s.textures.pending && !s.textures.active
  })).toBe(true)
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))))
}

test('combined effects keep photos readable, pause and stay within the render budget', async ({ page }, info) => {
  test.setTimeout(90000)
  const { errors } = await mockGallery(page, { count: 24, config: { ...VIEWER_PRESETS['memory-life'], quality: 'mid' } })
  const covers = ['coast', 'forest', 'lake', 'stream', 'bamboo', 'courtyard', 'gallery']
  await page.route('**/fixtures/photo-*', async route => {
    const index = Number(route.request().url().match(/photo-(\d+)/)?.[1] ?? 0)
    await route.fulfill({ contentType: 'image/png', body: await readFile(new URL(`../../gallery-admin/public/covers/${covers[index % covers.length]}.png`, import.meta.url)) })
  })
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.goto('/g/effects-fixture')
  const measurements = []
  for (const world of SPATIAL_PRESETS) {
    await page.getByRole('navigation', { name: '影像世界' }).getByRole('button', { name: new RegExp(world.label) }).click()
    await settlePhotos(page)
    await page.screenshot({ path: info.outputPath(`${world.id}-initial.png`) })
    await page.evaluate(() => window.__VIE_VIEWER_DIAGNOSTICS__!.drainFrames())
    await page.getByRole('button', { name: world.action, exact: true }).click()
    await page.waitForTimeout(500)
    await page.getByRole('button', { name: '暂停动效' }).click()
    // Adaptive quality can replace textures after pausing; compare settled photographs.
    await settlePhotos(page)
    await page.screenshot({ path: info.outputPath(`${world.id}-peak.png`) })
    let compared = false
    for (let attempt = 0; attempt < 3; attempt++) {
      await settlePhotos(page)
      const before = await page.evaluate(() => window.__VIE_VIEWER_DIAGNOSTICS__!.snapshot())
      const still = await page.locator('canvas').screenshot()
      await page.waitForTimeout(180)
      const afterPause = await page.locator('canvas').screenshot()
      const after = await page.evaluate(() => window.__VIE_VIEWER_DIAGNOSTICS__!.snapshot())
      expect(after.world!.elapsed).toBe(before.world!.elapsed)
      // A quality step can begin after the ready check. Retry only that resource change,
      // never a mismatching image rendered at the same settled quality.
      if (before.effectiveQuality !== after.effectiveQuality || after.textures.pending || after.textures.active) continue
      expect(afterPause.equals(still)).toBe(true)
      compared = true
      break
    }
    expect(compared).toBe(true)
    await page.getByRole('button', { name: '继续动效' }).click()
    await page.waitForTimeout(2600)
    await page.getByRole('button', { name: '暂停动效' }).click()
    await page.screenshot({ path: info.outputPath(`${world.id}-settled.png`) })
    const result = await page.evaluate(() => ({ snapshot: window.__VIE_VIEWER_DIAGNOSTICS__!.snapshot(), frames: window.__VIE_VIEWER_DIAGNOSTICS__!.drainFrames() }))
    expect(result.snapshot.drawCalls).toBeLessThan(40)
    expect(result.snapshot.textures.resident).toBeLessThanOrEqual(24)
    measurements.push({ world: world.id, ...result })
    if (world.id === 'photo-symphony') {
      await page.getByRole('button', { name: '继续动效' }).click()
      await page.mouse.move(950, 520); await page.mouse.down()
      await page.mouse.move(1050, 580, { steps: 8 })
      await page.waitForTimeout(250); await page.mouse.up()
      await page.getByRole('button', { name: '暂停动效' }).click()
      await settlePhotos(page)
      const handPaused = await page.locator('canvas').screenshot()
      await page.mouse.move(650, 420); await page.waitForTimeout(100)
      expect((await page.locator('canvas').screenshot()).equals(handPaused)).toBe(true)
    }
    for (const width of [375, 390]) {
      await page.setViewportSize({ width, height: 844 })
      await page.getByRole('button', { name: '重新开始', exact: true }).click()
      await page.getByRole('button', { name: world.action, exact: true }).click()
      await page.waitForTimeout(500)
      await page.getByRole('button', { name: '暂停动效' }).click()
      await page.screenshot({ path: info.outputPath(`${world.id}-${width}-peak.png`) })
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    }
    await page.setViewportSize({ width: 1440, height: 960 })
  }
  await info.attach('render-measurements', { body: JSON.stringify(measurements, null, 2), contentType: 'application/json' })
  await writeFile(info.outputPath('render-measurements.json'), JSON.stringify(measurements, null, 2))
  expect(errors).toEqual([])
})

test('repeated effect bursts release their GPU geometry when switching worlds', async ({ page }) => {
  const { errors } = await mockGallery(page, { count: 24, config: { ...VIEWER_PRESETS['memory-life'], quality: 'mid' } })
  await page.goto('/g/effects-fixture')
  const geometryCounts = new Map<string, number>()
  for (let round = 0; round < 3; round++) {
    for (const world of SPATIAL_PRESETS) {
      await page.getByRole('navigation', { name: '影像世界' }).getByRole('button', { name: new RegExp(world.label) }).click()
      await settlePhotos(page)
      await page.getByRole('button', { name: world.action, exact: true }).click()
      await page.waitForTimeout(350)
      const s = await page.evaluate(() => window.__VIE_VIEWER_DIAGNOSTICS__!.snapshot())
      expect(s.drawCalls).toBeLessThan(40)
      expect(s.textures.resident).toBeLessThanOrEqual(24)
      if (round) expect(s.geometryCount).toBe(geometryCounts.get(world.id))
      geometryCounts.set(world.id, s.geometryCount)
    }
  }
  expect(errors).toEqual([])
})

test('unavailable WebGL leaves the album readable without starting an effect world', async ({ page }) => {
  await mockGallery(page, { config: VIEWER_PRESETS['memory-life'] })
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (...args: Parameters<typeof getContext>) {
      if (String(args[0]).startsWith('webgl')) return null
      return getContext.apply(this, args)
    } as typeof getContext
  })
  await page.goto('/g/effects-fixture')
  await expect(page.getByText('当前设备无法使用 3D，已切换到经典画廊，照片仍可正常浏览。', { exact: true })).toBeVisible()
  await expect(page.locator('.webgl-canvas')).toHaveCount(0)
  await expect(page.locator('img').first()).toBeVisible()
  expect(await page.evaluate(() => !!window.__VIE_VIEWER_DIAGNOSTICS__)).toBe(false)
})
