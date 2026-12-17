import { expect, test, type Page } from '@playwright/test'

const path = '/g/art/memory'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const stage = (page: Page) => page.locator('.vie-art')
async function skipIntro(page: Page) {
  await expect(stage(page)).toBeVisible()
  const skip = button(page, '跳过序幕')
  if (await skip.isVisible()) await skip.click()
}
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

test('skipping the opening enters only the butterfly, with no world navigation or session requests', async ({ page }) => {
  const api: string[] = []
  const assets: string[] = []
  await page.route(url => url.pathname.startsWith('/api/'), route => { api.push(route.request().url()); return route.abort() })
  page.on('request', request => assets.push(new URL(request.url()).pathname))
  await page.addInitScript(() => localStorage.setItem('vie:view-mode', '2d'))
  for (let i = 0; i < 2; i++) {
    if (i) await page.reload()
    else await page.goto(path + '?world=photo-symphony&preset=moment-portal')
    await skipIntro(page)
    await expect(stage(page)).toHaveAttribute('data-phase', 'live')
    await expect(stage(page)).toHaveAttribute('data-world', 'memory-life')
    await expect(page.getByRole('heading', { name: '光之生命' })).toBeVisible()
    await expect(button(page, '暂停动效')).toBeVisible()
    await expect(page.getByText(/唤醒记忆|跳过序幕|时间之门|影像交响|切换章节/)).toHaveCount(0)
    await expect(page.getByRole('navigation')).toHaveCount(0)
    const state = await snapshot(page)
    expect(state?.world?.chapters).toHaveLength(1)
    expect(state?.plugins).toEqual(['LightwingStage'])
    expect(state?.focalPrintVisible).toBe(false)
  }
  await button(page, '作品手记').press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(button(page, '作品手记')).toBeFocused()
  expect(assets.some(url => /(?:portal|symphony)(?:-[^/]+)?\.jpg$/.test(url))).toBe(false)
  expect(assets.filter(url => /\/src\/(?:api\/client|albumEntry|plugins\/|scenes\/(?:PhotoArc|PhotoSymphony|MomentPortal))/.test(url))).toEqual([])
  expect(await page.evaluate(() => localStorage.getItem('vie:view-mode'))).toBe('2d')
  expect(api).toEqual([])
})

test('touch, keyboard, pause and immersive actions stay with the same butterfly', async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 540 })
  await page.goto(path)
  await skipIntro(page)
  await expect(stage(page)).toHaveAttribute('data-phase', 'live')
  await button(page, '轻振光翼').click()
  const canvas = stage(page).locator('canvas')
  await canvas.press('Enter')
  await page.mouse.move(570, 230)
  await page.mouse.down()
  await page.mouse.move(635, 200, { steps: 4 })
  await page.mouse.up()
  expect((await snapshot(page))?.world).toMatchObject({ chapter: 0, inspectionLayer: 'combined', arc: false })
  await button(page, '暂停动效').click()
  await expect.poll(async () => (await snapshot(page))?.world?.playing).toBe(false)
  await button(page, '沉浸欣赏').click()
  await page.setViewportSize({ width: 640, height: 320 })
  await expect(button(page, '退出沉浸')).toBeInViewport({ ratio: 1 })
  await page.keyboard.press('Escape')
  await expect(button(page, '沉浸欣赏')).toBeFocused()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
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
  await expect(stage(page)).toHaveAttribute('data-phase', 'live')
  await expect.poll(async () => (await snapshot(page))?.renderedPhotos.ready).toBeGreaterThan(0)
})

test('losing WebGL while examining a layer leaves a usable still and restores a clean stage on retry', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(path)
  await button(page, '解构作品').click()
  await button(page, '线框模型').click()
  await stage(page).locator('canvas.stage').first().evaluate(canvas => {
    canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }))
  })
  await expect(stage(page)).toHaveAttribute('data-phase', 'fallback')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(button(page, '重新尝试')).toBeVisible({ timeout: 2500 })
  await button(page, '重新尝试').click()
  await expect(stage(page)).toHaveAttribute('data-phase', 'live')
  await expect(stage(page).locator('canvas')).toHaveCount(1)
  await button(page, '解构作品').click()
  await expect(button(page, '最终渲染画面')).toHaveAttribute('aria-pressed', 'true')
  await button(page, '返回作品').click()
  await expect(button(page, '解构作品')).toBeFocused()
})

test('artwork deconstruction compares distinct layers of one frame and returns to the same drawing', async ({ page }) => {
  const api: string[] = []
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.route(url => url.pathname.startsWith('/api/'), route => { api.push(route.request().url()); return route.abort() })
  await page.goto(path)
  await skipIntro(page)
  await expect(stage(page)).toHaveAttribute('data-phase', 'live')
  const open = button(page, '解构作品')
  await open.click()
  const panel = page.getByRole('dialog', { name: '解构作品' })
  await expect(panel).toBeVisible()
  await button(page, '暂停解构').click()
  const frozen = (await snapshot(page))!.world!.elapsed
  const rendering = () => page.screenshot({ clip: { x: 610, y: 180, width: 600, height: 460 } })
  const waitForFrame = () => page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  await waitForFrame()
  const initial = await rendering()
  const layers = []
  for (const [text, layer] of [['光影与材质','material'], ['几何结构','geometry'], ['线框模型','wireframe'], ['粒子运动轨迹','trajectories'], ['数学曲线与原始坐标','coordinates']]) {
    await button(page, text).click()
    await expect(button(page, text)).toHaveAttribute('aria-pressed', 'true')
    expect((await snapshot(page))!.world).toMatchObject({ elapsed: frozen, inspectionLayer: layer })
    await waitForFrame()
    await page.locator('.dissolve').evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)))
    layers.push(await rendering())
  }
  expect(layers.every((image, i) => !image.equals(initial) && layers.slice(0, i).every(other => !image.equals(other)))).toBe(true)
  await page.evaluate(() => {
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }))
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))
  })
  expect((await snapshot(page))!.world).toMatchObject({ elapsed: frozen, inspectionLayer: 'coordinates' })
  await button(page, '最终渲染画面').click()
  await waitForFrame()
  await page.locator('.dissolve').evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)))
  expect((await rendering()).equals(initial)).toBe(true)
  await button(page, '技术实现').click()
  await expect(panel.locator('pre')).toContainText('instanceMatrix')
  await expect(panel).toContainText('CPU 提交')
  await button(page, '粒子运动轨迹').click()
  await expect(panel.locator('pre')).toContainText('drift(')
  await page.keyboard.press('Escape')
  await expect(panel).toBeHidden()
  await expect(open).toBeFocused()
  await expect.poll(async () => (await snapshot(page))?.world?.inspectionLayer).toBe('combined')
  await expect.poll(async () => (await snapshot(page))!.world!.elapsed).toBeGreaterThan(frozen)
  expect(api).toEqual([])
})

test('guided deconstruction advances, pauses on manual input and restores a paused butterfly', async ({ page }) => {
  await page.goto(path)
  await skipIntro(page)
  await button(page, '暂停动效').click()
  await button(page, '解构作品').click()
  const frozen = (await snapshot(page))!.world!.elapsed
  await expect(button(page, '光影与材质')).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('ArrowRight')
  await expect(button(page, '几何结构')).toHaveAttribute('aria-pressed', 'true')
  await expect(button(page, '继续解构')).toBeVisible()
  await page.keyboard.press('ArrowLeft')
  await expect(button(page, '光影与材质')).toHaveAttribute('aria-pressed', 'true')
  await button(page, '返回作品').click()
  await expect.poll(async () => (await snapshot(page))?.world).toMatchObject({
    inspectionLayer: 'combined', playing: false, elapsed: frozen
  })
})

test.describe('lightwing touch', () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 640 } })
  test('pinching a still wing magnifies it temporarily and cancellation restores the frame', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto(path)
    await expect(stage(page)).toHaveAttribute('data-phase', 'live')
    await expect.poll(async () => (await snapshot(page))?.renderedPhotos.ready).toBe(7)
    const session = await page.context().newCDPSession(page)
    const points = (spread: number) => [{ x: 160 - spread, y: 316, id: 1 }, { x: 160 + spread, y: 316, id: 2 }]
    const wing = () => page.screenshot({ clip: { x: 20, y: 200, width: 280, height: 240 } })
    const original = await wing()
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(42) })
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(78) })
    await expect.poll(async () => (await wing()).equals(original)).toBe(false)
    await session.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
    await expect.poll(async () => (await wing()).equals(original)).toBe(true)
    expect((await snapshot(page))?.world).toMatchObject({ playing: false, elapsed: 0 })
  })

  test('artwork deconstruction is usable on a narrow touch screen with reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto(path)
    await skipIntro(page)
    await expect(stage(page)).toHaveAttribute('data-phase', 'live')
    await button(page, '解构作品').tap()
    await expect(button(page, '几何结构')).toBeInViewport({ ratio: 1 })
    await button(page, '光影与材质').tap()
    await expect(button(page, '光影与材质')).toHaveAttribute('aria-pressed', 'true')
    await button(page, '数学曲线与原始坐标').tap()
    await page.setViewportSize({ width: 844, height: 390 })
    await expect(button(page, '返回作品')).toBeInViewport({ ratio: 1 })
    await page.setViewportSize({ width: 320, height: 568 })
    await expect(button(page, '数学曲线与原始坐标')).toHaveAttribute('aria-pressed', 'true')
    expect((await snapshot(page))?.world).toMatchObject({ inspectionLayer: 'coordinates', elapsed: 0 })
    await button(page, '技术实现').tap()
    await expect(page.locator('#tech .formula')).toBeInViewport()
    await expect(page.locator('#tech pre')).toContainText('texture2D')
    await expect(page.locator('#tech')).toContainText('原始 (')
    await expect(button(page, '暂停解构')).toHaveCount(0)
    await button(page, '收起实现').tap()
    await button(page, '打开参数实验').tap()
    const slider = page.getByRole('slider', { name: '转角' })
    await expect(slider).toBeInViewport({ ratio: 1 })
    await slider.press('End')
    await expect(slider).toHaveValue('30')
    await expect(page.getByRole('textbox', { name: '当前实验码' })).toBeHidden()
    await page.getByText('实验码与重置', { exact: true }).tap()
    await expect(page.getByRole('textbox', { name: '当前实验码' })).toHaveValue('VIE-W1:30:100')
    await button(page, '返回作品').tap()
    await expect(button(page, '解构作品')).toBeFocused()
    await expect.poll(async () => (await snapshot(page))?.world).toMatchObject({ playing: false, inspectionLayer: 'combined' })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  })
})

test('wing experiment codes reproduce the fixed frame across tabs without changing the paused work', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 760 }, reducedMotion: 'reduce' })
  try {
    async function visit(page: Page) {
      await page.goto(path)
      await skipIntro(page)
      await expect(stage(page)).toHaveAttribute('data-phase', 'live')
      await expect.poll(async () => (await snapshot(page))?.renderedPhotos.ready).toBe(7)
      await button(page, '解构作品').click()
    }
    async function paint(page: Page) {
      await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
      return page.screenshot({ clip: { x: 490, y: 140, width: 675, height: 470 } })
    }
    const page = await ctx.newPage()
    await visit(page)
    const original = await paint(page)
    await button(page, '打开参数实验').click()
    const base = await paint(page)
    await page.getByRole('slider', { name: /转角/ }).press('End')
    await page.getByRole('slider', { name: /光丝亮度/ }).press('Home')
    await page.getByText('实验码与重置', { exact: true }).click()
    const code = page.getByRole('textbox', { name: '当前实验码' })
    await expect(code).toHaveValue('VIE-W1:30:60')
    const custom = await paint(page)
    expect(custom.equals(base)).toBe(false)
    await button(page, '线框模型').click()
    expect((await paint(page)).equals(custom)).toBe(false)
    await button(page, '最终渲染画面').click()
    const peer = await ctx.newPage()
    await visit(peer)
    await button(peer, '打开参数实验').click()
    await peer.getByText('实验码与重置', { exact: true }).click()
    const load = peer.getByRole('textbox', { name: '输入实验码' })
    await load.fill('VIE-W1:55:60')
    await button(peer, '载入').click()
    await expect(peer.getByRole('status')).toContainText('实验码无效')
    await load.fill('VIE-W1:30:60')
    await button(peer, '载入').click()
    await expect(peer.getByRole('textbox', { name: '当前实验码' })).toHaveValue('VIE-W1:30:60')
    expect((await paint(peer)).equals(custom)).toBe(true)
    await peer.close()
    await button(page, '重置').click()
    await expect(code).toHaveValue('VIE-W1:0:100')
    expect((await paint(page)).equals(base)).toBe(true)
    await button(page, '回到观看帧').click()
    expect((await paint(page)).equals(original)).toBe(true)
    await button(page, '返回作品').click()
    await expect(button(page, '解构作品')).toBeFocused()
    expect(await page.evaluate(() => Object.keys(localStorage).some(key => /wing|study/i.test(key)))).toBe(false)
  } finally { await ctx.close() }
})
