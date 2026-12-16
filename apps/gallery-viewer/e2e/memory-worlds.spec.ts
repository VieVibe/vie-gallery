import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { VIEWER_PRESETS, SPATIAL_PRESETS } from '@vie/gallery-contracts'
import { mockGallery } from './helpers/mockGallery'

async function photographicGallery(page: Parameters<typeof mockGallery>[0], count = 24) {
  const result = await mockGallery(page, { count, config: VIEWER_PRESETS['memory-life'] })
  const covers = ['coast', 'forest', 'lake', 'stream', 'bamboo', 'courtyard', 'gallery']
  await page.route('**/fixtures/photo-*', async route => {
    const index = Number(route.request().url().match(/photo-(\d+)/)?.[1] ?? 0)
    await route.fulfill({ contentType: 'image/png', body: await readFile(new URL(`../../gallery-admin/public/covers/${covers[index % covers.length]}.png`, import.meta.url)) })
  })
  return result
}

test('three worlds use album photos, respond to actions, pause and reuse source identities', async ({ page }, info) => {
  const { errors } = await photographicGallery(page)
  // This interaction suite is not a GPU throughput or large-viewport benchmark.
  await page.setViewportSize({ width: 1120, height: 704 })
  await page.goto('/g/effects-fixture')
  await expect.poll(() => page.evaluate(() => window.__VIE_VIEWER_DIAGNOSTICS__?.snapshot().renderedPhotos.ready)).toBe(24)
  const ids = await page.evaluate(() => window.__VIE_VIEWER_DIAGNOSTICS__!.photoMeshIds())
  await expect(page.getByRole('navigation', { name: '影像世界' }).getByRole('button')).toHaveCount(3)
  for (const world of SPATIAL_PRESETS) {
    await page.getByRole('navigation', { name: '影像世界' }).getByRole('button', { name: new RegExp(world.label) }).click()
    await expect(page.locator('canvas')).toHaveAttribute('data-world', world.id)
    await expect(page.getByRole('heading', { name: world.title })).toBeVisible()
    await expect.poll(() => page.evaluate(() => window.__VIE_VIEWER_DIAGNOSTICS__!.snapshot().renderedPhotos.ready)).toBe(world.id === 'moment-portal' ? 2 : 24)
    const before = await page.locator('canvas').screenshot()
    await page.getByRole('button', { name: world.action, exact: true }).click()
    await expect(page.getByRole('button', { name: '暂停动效' })).toBeVisible()
    await page.waitForTimeout(650)
    await page.getByRole('button', { name: '暂停动效' }).click()
    // Quality adaptation may reload source images while animation is paused.
    // Compare the settled artwork, not two different texture-loading stages.
    await expect.poll(() => page.evaluate(() => {
      const state = window.__VIE_VIEWER_DIAGNOSTICS__!.snapshot()
      return state.renderedPhotos.ready === state.renderedPhotos.visible && !state.textures.pending && !state.textures.active
    })).toBe(true)
    await page.locator('canvas').evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))))
    const after = await page.locator('canvas').screenshot()
    expect(after.equals(before)).toBe(false)
    const paused = await page.evaluate(() => window.__VIE_VIEWER_DIAGNOSTICS__!.snapshot().world!)
    expect(paused.playing).toBe(false)
    await page.waitForTimeout(180)
    expect(await page.evaluate(() => window.__VIE_VIEWER_DIAGNOSTICS__!.snapshot().world!.elapsed)).toBe(paused.elapsed)
    await page.screenshot({ path: info.outputPath(`${world.id}-desktop.png`) })
    expect(await page.evaluate(() => window.__VIE_VIEWER_DIAGNOSTICS__!.photoMeshIds())).toEqual(ids)
    const metrics = await page.evaluate(() => window.__VIE_VIEWER_DIAGNOSTICS__!.snapshot())
    expect(metrics.textures.resident).toBeLessThanOrEqual(24)
    expect(metrics.drawCalls).toBeLessThan(40)
    await page.getByRole('button', { name: '重新开始', exact: true }).click()
  }
  await page.getByRole('button', { name: '查看当前作品' }).click()
  await expect(page.getByRole('dialog', { name: 'Sample 1', exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '平面展览', exact: true }).click()
  await expect.poll(() => page.evaluate(() => !!window.__VIE_VIEWER_DIAGNOSTICS__)).toBe(false)
  expect(errors).toEqual([])
})

test('all three worlds fit a narrow phone and reduced motion leaves explicit actions usable', async ({ page }, info) => {
  const { errors } = await photographicGallery(page, 12)
  await page.setViewportSize({ width: 320, height: 740 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/g/effects-fixture')
  for (const world of SPATIAL_PRESETS) {
    await page.getByRole('navigation', { name: '影像世界' }).getByRole('button', { name: new RegExp(world.label) }).click()
    await expect(page.locator('canvas')).toHaveAttribute('data-world', world.id)
    await expect.poll(() => page.evaluate(() => window.__VIE_VIEWER_DIAGNOSTICS__!.snapshot().renderedPhotos.ready)).toBe(world.id === 'moment-portal' ? 2 : 12)
    await page.getByRole('button', { name: world.action, exact: true }).click()
    if (world.id === 'moment-portal') await expect(page.getByRole('button', { name: '查看当前作品' })).toContainText('Sample 2')
    await expect(page.getByRole('button', { name: '暂停动效' })).toHaveCount(0)
    for (const selector of ['.world-switcher', '.world-actions', '.world-sources']) {
      const bounds = (await page.locator(selector).boundingBox())!
      expect(bounds.x).toBeGreaterThanOrEqual(0); expect(bounds.x + bounds.width).toBeLessThanOrEqual(320)
      expect(bounds.y + bounds.height).toBeLessThanOrEqual(740)
    }
    const still = await page.locator('canvas').screenshot()
    await page.waitForTimeout(200)
    expect((await page.locator('canvas').screenshot()).equals(still)).toBe(true)
    await page.screenshot({ path: info.outputPath(`${world.id}-mobile.png`) })
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  expect(errors).toEqual([])
})

test('published legacy shares map to the new world and local switching preserves credentials', async ({ page }) => {
  const { errors } = await mockGallery(page, { config: { layout: { params: { composition: 'curated', arrangement: 'fold' } } } })
  const writes: string[] = [], credentials: string[] = []
  page.on('request', request => { if (request.method() !== 'GET') writes.push(request.url()); if (request.url().includes('/api/public/')) credentials.push(request.headers()['x-share-token']) })
  await page.goto('/g/effects-fixture?layout=random#s=private-share')
  await expect(page.locator('canvas')).toHaveAttribute('data-world', 'moment-portal')
  await page.getByRole('navigation', { name: '影像世界' }).getByRole('button', { name: /照片交响/ }).click()
  await expect(page.locator('canvas')).toHaveAttribute('data-world', 'photo-symphony')
  expect(new URL(page.url()).hash).toBe('#s=private-share')
  expect(writes).toEqual([])
  expect(credentials.every(token => token === 'private-share')).toBe(true)
  await page.getByRole('button', { name: '分享', exact: true }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  expect(errors).toEqual([])
})

test('creator preview starts with the album and opens its published world on demand', async ({ page }) => {
  await mockGallery(page, { config: VIEWER_PRESETS['photo-symphony'] })
  await page.goto('/g/effects-fixture?preview=author-token')
  await expect(page.locator('canvas')).toHaveCount(0)
  await page.getByRole('button', { name: '进入影像世界', exact: true }).click()
  await expect(page.locator('canvas')).toHaveAttribute('data-world', 'photo-symphony')
  await expect(page.getByRole('button', { name: '开启声音' })).toHaveAttribute('aria-pressed', 'false')
  await page.getByRole('button', { name: '开启声音' }).click()
  await expect(page.getByRole('button', { name: '声音已开启' })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('navigation', { name: '影像世界' }).getByRole('button', { name: /记忆生命体/ }).click()
  await expect(page.getByRole('button', { name: /声音/ })).toHaveCount(0)
})

test('portal holds the last photo during a failed page and continues its next chapter on retry', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await mockGallery(page, { count: 51, config: VIEWER_PRESETS['moment-portal'] })
  let requests = 0
  await page.route('**/api/public/g/effects-fixture/photos?*', route => {
    if (new URL(route.request().url()).searchParams.get('page') === '1' && ++requests === 1) {
      return route.fulfill({ status: 503, json: { message: 'Fixture page unavailable' } })
    }
    return route.fallback()
  })
  await page.goto('/g/effects-fixture')
  const current = page.getByRole('button', { name: '查看当前作品' })
  const nextGroup = page.getByRole('button', { name: /下一组回忆/ })
  await nextGroup.click()
  await expect(current).toContainText('Sample 25')
  await nextGroup.click()
  await expect(current).toContainText('Sample 49')
  await page.locator('canvas').press('ArrowRight')
  await expect(current).toContainText('Sample 50')
  const cross = page.getByRole('button', { name: SPATIAL_PRESETS.find(world => world.id === 'moment-portal')!.action, exact: true })
  await cross.click()
  await expect(page.locator('.world-status')).toContainText('再次穿越可重试')
  await expect(current).toContainText('Sample 50')
  await cross.click()
  await expect(current).toContainText('Sample 51')
  await expect(page.locator('.world-status')).toContainText('折纸长廊')
  expect(requests).toBe(2)
})

test('arc browsing preserves the selected work across drag, worlds, the reader, and pages', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const { errors } = await mockGallery(page, { count: 51, config: VIEWER_PRESETS['memory-life'] })
  await page.goto('/g/effects-fixture')
  await page.getByRole('button', { name: '环幕看图' }).click()
  await expect(page.locator('.arc-open')).toContainText('Sample 1')
  await page.mouse.move(260, 410)
  await page.mouse.down()
  await page.mouse.move(96, 410, { steps: 4 })
  await page.mouse.up()
  await expect(page.locator('.arc-open')).toContainText('Sample 2')
  await expect.poll(() => page.evaluate(() => window.__VIE_VIEWER_DIAGNOSTICS__!.snapshot().renderedPhotos.ready)).toBe(4)
  await page.mouse.click(195, 400)
  const reader = page.getByRole('dialog')
  await expect(reader).toHaveAccessibleName('Sample 2')
  await page.keyboard.press('End')
  await expect(reader).toHaveAccessibleName('Sample 50')
  await page.keyboard.press('Escape')
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('.arc-open')).toContainText('Sample 51')
  await expect(page.locator('.arc-note')).toContainText('51 / 51')
  await page.keyboard.press('Escape')
  await page.getByRole('navigation', { name: '影像世界' }).getByRole('button', { name: /照片交响/ }).click()
  await expect(page.locator('canvas')).toHaveAttribute('data-world', 'photo-symphony')
  await expect(page.locator('.world-photo-open')).toContainText('Sample 51')
  await page.getByRole('button', { name: '平面展览' }).click()
  await page.getByRole('button', { name: '继续看第 51 张' }).click()
  await expect(reader).toHaveAccessibleName('Sample 51')
  expect(errors).toEqual([])
})

test('all worlds allow direct chapter choice without advancing the photo in reduced motion', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await mockGallery(page, { count: 3 })
  await page.goto('/g/effects-fixture')
  for (const world of SPATIAL_PRESETS) {
    await page.getByRole('navigation', { name: '影像世界' }).getByRole('button', { name: new RegExp(world.label) }).click()
    const picker = page.getByLabel('切换章节')
    await expect(picker.locator('option')).toHaveCount(6)
    await picker.selectOption('4')
    await expect.poll(() => page.evaluate(() => window.__VIE_VIEWER_DIAGNOSTICS__!.snapshot().world?.chapter)).toBe(4)
    await expect(page.locator('.world-photo-open')).toContainText('Sample 1')
    await expect(page.locator('.arc-enter')).toBeInViewport()
    await expect(page.getByRole('button', { name: '暂停动效' })).toHaveCount(0)
  }
})

test('a still stage sleeps until a photo, resize, or immersive action changes the frame', async ({ page }) => {
  const { errors } = await photographicGallery(page, 3)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/g/effects-fixture')
  await expect.poll(() => page.evaluate(() => window.__VIE_VIEWER_DIAGNOSTICS__?.snapshot().renderedPhotos.ready)).toBe(3)
  const frames = () => page.evaluate(async () => {
    for (let i = 0; i < 8; i++) await new Promise(requestAnimationFrame)
    return window.__VIE_VIEWER_DIAGNOSTICS__!.drainFrames().length
  })
  await frames()
  expect(await frames()).toBe(0)
  await page.getByRole('button', { name: '下一张作品' }).click()
  await expect(page.locator('.world-photo-open')).toContainText('Sample 2')
  expect(await frames()).toBeGreaterThan(0)
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await frames()).toBeGreaterThan(0)
  await page.getByRole('button', { name: '沉浸欣赏', exact: true }).click()
  expect(await frames()).toBeGreaterThan(0)
  expect(await frames()).toBe(0)
  expect(errors).toEqual([])
})

test('an ordinary album keeps the foreground print in its symphony world', async ({ page }) => {
  await photographicGallery(page, 7)
  await page.goto('/g/effects-fixture')
  const symphony = SPATIAL_PRESETS.find(preset => preset.id === 'photo-symphony')!
  await page.getByRole('navigation', { name: '影像世界' }).getByRole('button', { name: new RegExp(symphony.label) }).click()
  await expect(page.locator('canvas')).toHaveAttribute('data-world', 'photo-symphony')
  await expect.poll(() => page.evaluate(() => window.__VIE_VIEWER_DIAGNOSTICS__!.snapshot().renderedPhotos.ready)).toBe(7)
  await page.getByRole('button', { name: symphony.action, exact: true }).click()
  await expect.poll(() => page.evaluate(() => window.__VIE_VIEWER_DIAGNOSTICS__!.snapshot().focalPrintVisible), { intervals: [75, 150] }).toBe(true)
})
