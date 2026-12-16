import { expect, test, type Page } from '@playwright/test'

const path = '/g/art/memory'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const stage = (page: Page) => page.locator('.vie-art')
const snapshot = (page: Page) => page.evaluate(() => window.__VIE_VIEWER_DIAGNOSTICS__?.snapshot())

test('the individual art and memory slugs still use album access checks without loading the artwork', async ({ page }) => {
  const spatialRequests: string[] = []
  page.on('request', request => {
    const url = new URL(request.url())
    if (/\/(?:covers|artwork)\/|\/(?:ViewerEngine|three(?:\.module)?)\.(?:ts|js)$/.test(url.pathname)) spatialRequests.push(url.pathname)
  })
  for (const slug of ['art', 'memory']) {
    await page.route(`**/api/public/g/${slug}`, route => route.fulfill({ json: {
      slug, title: slug, visibility: 'PASSWORD', accessState: 'PASSWORD_REQUIRED', cover: null, photoCount: 1
    } }))
    await page.goto(`/g/${slug}`)
    await expect(page.getByLabel('访问密码', { exact: true })).toBeVisible()
    await expect(stage(page)).toHaveCount(0)
  }
  expect(spatialRequests).toEqual([])
})

test('a direct visit supports keyboard entry, replay and notes independently of album data', async ({ page }) => {
  const requests: string[] = []
  await page.route(url => url.pathname.startsWith('/api/'), route => {
    requests.push(route.request().url())
    return route.abort()
  })
  await page.addInitScript(() => localStorage.setItem('vie:view-mode', '2d'))
  await page.goto(path)
  await expect(stage(page)).toHaveAttribute('data-phase', 'idle')
  await expect(stage(page).locator('canvas')).toBeVisible()
  await expect.poll(async () => (await snapshot(page))?.renderedPhotos.ready).toBeGreaterThan(0)
  const ids = await page.evaluate(() => window.__VIE_VIEWER_DIAGNOSTICS__!.photoMeshIds())
  await button(page, '跳过序幕').press('Enter')
  await expect(stage(page)).toHaveAttribute('data-phase', 'live')
  await button(page, '重播序幕').press('Space')
  await expect(stage(page)).toHaveAttribute('data-phase', 'idle')
  await button(page, '唤醒记忆').press('Enter')
  await expect(stage(page)).toHaveAttribute('data-phase', 'waking')
  await button(page, '跳过序幕').press('Space')
  await expect(stage(page)).toHaveAttribute('data-phase', 'live')
  expect(await page.evaluate(() => window.__VIE_VIEWER_DIAGNOSTICS__!.photoMeshIds())).toEqual(ids)
  const notes = button(page, '作品手记')
  await notes.press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(notes).toBeFocused()
  expect(await page.evaluate(() => localStorage.getItem('vie:view-mode'))).toBe('2d')
  expect(requests).toEqual([])
})

test.describe('touch artwork', () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 640 } })
  test('a tap completes the opening, with playback and immersive controls reachable after rotating', async ({ page }) => {
    await page.goto(path)
    await expect(stage(page)).toHaveAttribute('data-phase', 'idle')
    await expect(button(page, '唤醒记忆')).toBeInViewport({ ratio: 1 })
    await button(page, '唤醒记忆').tap()
    await expect(stage(page)).toHaveAttribute('data-phase', 'live', { timeout: 8000 })
    await button(page, '暂停动效').tap()
    await expect.poll(async () => (await snapshot(page))?.world?.playing).toBe(false)
    await expect(button(page, '播放动效')).toBeInViewport()
    await button(page, '作品手记').tap()
    await button(page, '关闭手记').tap()
    await button(page, '沉浸欣赏').tap()
    await page.setViewportSize({ width: 640, height: 320 })
    await expect(button(page, '退出沉浸')).toBeInViewport({ ratio: 1 })
    await button(page, '退出沉浸').tap()
    await expect(button(page, '沉浸欣赏')).toBeInViewport()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  })
})

test('reduced motion opens directly on a still scene and keeps each world silent and usable', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(path)
  await expect(stage(page)).toHaveAttribute('data-phase', 'live')
  await expect(button(page, '唤醒记忆')).toBeHidden()
  for (const [name, id] of [['时间之门', 'moment-portal'], ['影像交响', 'photo-symphony'], ['光之生命', 'memory-life']]) {
    await button(page, name).click()
    await expect.poll(async () => (await snapshot(page))?.requested.layout.params?.arrangement).toBe(id)
    await expect.poll(async () => (await snapshot(page))?.renderedPhotos.ready).toBeGreaterThan(0)
    const state = (await snapshot(page))!
    expect(state.world).toMatchObject({ playing: false, sound: false })
    expect(state.textures.resident).toBeLessThanOrEqual(24)
    expect(state.textures.bytes).toBeLessThanOrEqual(state.textures.budget.bytes)
  }
})

test('when WebGL is unavailable the static artwork offers a working retry', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (...args: Parameters<typeof original>) {
      if (String(args[0]).startsWith('webgl') && !sessionStorage.getItem('allow-webgl')) return null
      return original.apply(this, args)
    } as typeof original
  })
  await page.goto(path)
  await expect(stage(page)).toHaveAttribute('data-phase', 'fallback')
  await page.evaluate(() => sessionStorage.setItem('allow-webgl', '1'))
  await button(page, '重新尝试').click()
  await expect(stage(page)).toHaveAttribute('data-phase', 'idle')
  await expect.poll(async () => (await snapshot(page))?.renderedPhotos.ready).toBeGreaterThan(0)
})

test('refresh, holding the wing and cancelled touch keep controls available; music is opt-in', async ({ page }) => {
  await page.goto(path)
  await page.reload()
  await expect(stage(page)).toHaveAttribute('data-phase', 'idle')
  const wing = page.locator('.prologue')
  await page.mouse.move(650, 300)
  await page.mouse.down()
  await expect(stage(page)).toHaveAttribute('data-phase', 'waking')
  await page.mouse.up()
  await page.keyboard.press('Escape')
  await expect(stage(page)).toHaveAttribute('data-phase', 'live')
  await page.locator('[aria-label="重播序幕"]').click()
  await wing.dispatchEvent('pointerdown', { pointerType: 'touch', isPrimary: true, button: 0 })
  await wing.dispatchEvent('pointercancel', { pointerType: 'touch', isPrimary: true })
  await expect(stage(page)).toHaveAttribute('data-phase', 'live')
  for (const name of ['时间之门', '影像交响']) {
    await button(page, name).click()
    await expect(button(page, name)).toHaveAttribute('aria-current', 'true')
    await expect(button(page, name)).toBeEnabled()
    await expect.poll(async () => (await snapshot(page))?.world?.sound).toBe(false)
    await button(page, '暂停动效').click()
    await page.locator('select').selectOption('1')
    await expect(page.locator('select')).toHaveValue('1')
  }
  await button(page, '开启声音').click()
  await expect.poll(async () => (await snapshot(page))?.world?.sound).toBe(true)
  await button(page, '光之生命').click()
  await expect.poll(async () => (await snapshot(page))?.world?.sound).toBe(false)
})

test('standalone worlds keep the stage free of album focal prints after playback and gestures', async ({ page }) => {
  await page.goto(path)
  await expect(stage(page)).toHaveAttribute('data-phase', 'idle')
  await button(page, '跳过序幕').click()
  for (const name of ['影像交响', '光之生命']) {
    await button(page, name).click()
    await expect(button(page, name)).toBeEnabled()
    await expect(button(page, name)).toHaveAttribute('aria-current', 'true')
    await expect.poll(async () => (await snapshot(page))?.renderedPhotos.ready).toBeGreaterThan(0)
    await page.locator('select').selectOption('1')
    const watch = async (seconds: number) => {
      const elapsed = (await snapshot(page))!.world!.elapsed
      await expect.poll(async () => {
        const state = (await snapshot(page))!
        expect(state.focalPrintVisible).toBe(false)
        expect(state.world?.arc).toBe(false)
        return state.world?.elapsed
      }, { timeout: 17000, intervals: [90, 150] }).toBeGreaterThan(elapsed + seconds)
    }
    await watch(5)
    await page.locator('.perform').click()
    await watch(2)
    const canvas = stage(page).locator('canvas')
    await canvas.click({ position: { x: 500, y: 220 } })
    await canvas.press('Enter')
    await watch(2)
    await expect(page.locator('dialog[open]')).toHaveCount(0)
  }
})
