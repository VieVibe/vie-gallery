import { expect, test, type Page } from '@playwright/test'

const path = '/g/art/memory'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const stage = (page: Page) => page.locator('.vie-art')
const editorAsset = /\/g\/assets\/WingEditor-[^/]+\.(js|css)$/
const album = /\/api\/|\/covers\/|\/app(?:\/|$)|AlbumResources|PhotoInstances|TexturePool|albumEntry/
const beforePaint = (page: Page) => page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
function requests(page: Page) {
  const assets: string[] = [], errors: string[] = []
  page.on('request', request => assets.push(new URL(request.url()).pathname))
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
  return { assets, errors }
}

test('production lets signed-out viewers open the editor only on demand and return to the original', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const { assets, errors } = requests(page)
  await page.goto(path + '?wing=edit')
  await expect(stage(page)).toHaveAttribute('data-phase', 'intro')
  await expect(button(page, '改一道翼缘')).toHaveCount(0)
  await button(page, '跳过序幕').click()
  await expect(stage(page)).toHaveAttribute('data-phase', 'live')
  const entry = button(page, '改一道翼缘')
  await expect(entry).toBeInViewport({ ratio: 1 })
  await expect(button(page, '放飞')).toHaveCount(0)
  expect(assets.some(url => editorAsset.test(url))).toBe(false)

  await button(page, '暂停动效').click()
  await entry.click()
  const tip = button(page, '调整翼尖')
  await expect(tip).toBeVisible()
  expect(assets.some(url => editorAsset.test(url) && url.endsWith('.js'))).toBe(true)
  await expect(button(page, '放飞')).toBeDisabled()
  const start = (await tip.boundingBox())!
  const x = start.x + start.width / 2, y = start.y + start.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 36, y - 30, { steps: 4 })
  // Check the handle moved while the pointer is still held.
  await expect.poll(async () => (await tip.boundingBox())!.x).toBeGreaterThan(start.x + 20)
  await page.mouse.up()

  await button(page, '染色').click()
  await button(page, '蔷薇').click()
  await button(page, '成片').click()
  await beforePaint(page)
  const shot = () => page.screenshot({ clip: { x: 780, y: 150, width: 330, height: 330 } })
  const beforeStroke = await shot()
  await button(page, '染色').click()
  await page.mouse.move(907, 305)
  await page.mouse.down()
  await page.mouse.move(1030, 218, { steps: 5 })
  await page.mouse.up()
  await button(page, '成片').click()
  await expect.poll(async () => (await shot()).equals(beforeStroke)).toBe(false)

  await button(page, '试飞').click()
  await expect(button(page, '继续创作')).toBeVisible()
  await button(page, '继续创作').click()
  await button(page, '返回作品').click()
  await expect(entry).toBeFocused()
  await expect(button(page, '播放动效')).toBeVisible()
  await entry.click()
  await button(page,'调整翼尖').press('Shift+ArrowUp')
  await button(page,'放飞').click()
  await expect(page.getByRole('combobox',{name:'选择蝴蝶'})).toHaveValue('1')
  await expect(button(page,'暂停动效')).toBeVisible()
  for (const gesture of ['振翅','回旋','流光']) {
    await button(page,'轻振光翼').click()
    await expect(stage(page)).toHaveAttribute('data-gesture',gesture)
  }
  await button(page,'沉浸欣赏').click()
  await page.mouse.move(820,380)
  await page.mouse.down()
  await page.mouse.move(790,335,{steps:5})
  await page.mouse.up()
  await button(page,'退出沉浸').click()
  await expect(page.getByRole('combobox',{name:'选择蝴蝶'})).toHaveValue('1')
  expect(assets.filter(url => album.test(url))).toEqual([])
  expect(errors).toEqual([])
})

test('blank taps and drags paint a local light only while motion is enabled', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const { assets, errors } = requests(page)
  await page.addInitScript(() => {
    // Keep the presented pixels readable without requiring app diagnostics.
    const getContext = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (...args: Parameters<typeof getContext>) {
      if (args[0] === 'webgl2') args[1] = { ...args[1], preserveDrawingBuffer: true }
      return getContext.apply(this, args)
    } as typeof getContext
  })
  await page.goto(path)
  await button(page, '跳过序幕').click()
  await expect(stage(page)).toHaveAttribute('data-phase', 'live')
  const canvas = stage(page).locator('canvas.stage')
  const lightAt = (x: number, y: number) => canvas.evaluate((node, [x, y]) => {
    const surface = node as HTMLCanvasElement
    const gl = surface.getContext('webgl2')!
    const size = 9
    const pixels = new Uint8Array(size * size * 4)
    const col = Math.round(gl.drawingBufferWidth * x / surface.clientWidth) - 4
    const row = gl.drawingBufferHeight - Math.round(gl.drawingBufferHeight * y / surface.clientHeight) - 5
    gl.readPixels(col, row, size, size, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
    let red = 0
    for (let i = 0; i < pixels.length; i += 4) red = Math.max(red, pixels[i])
    return red
  }, [x, y])
  const x = 1140, y = 570
  await button(page, '暂停动效').click()
  await beforePaint(page)
  const paused = await lightAt(x, y)
  await page.mouse.click(x, y)
  await beforePaint(page)
  expect(await lightAt(x, y)).toBe(paused)

  await button(page, '播放动效').click()
  await beforePaint(page)
  const blank = await lightAt(x, y)
  await page.mouse.click(x, y)
  await expect.poll(() => lightAt(x, y), { intervals: [30, 60, 100] }).toBeGreaterThan(blank + 95)

  const nextX = 1150, nextY = 470
  const beforeDrag = await lightAt(nextX, nextY)
  await page.mouse.move(1130, 540)
  await page.mouse.down()
  await page.mouse.move(nextX, nextY, { steps: 5 })
  await expect.poll(() => lightAt(nextX, nextY), { intervals: [30, 60, 100] }).toBeGreaterThan(beforeDrag + 95)
  await page.mouse.up()
  expect(assets.filter(url => album.test(url))).toEqual([])
  expect(errors).toEqual([])
})

test.describe('production narrow touch', () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true, reducedMotion: 'reduce' })
  test('coordinates entry restores the comparison and leaves W2 playback intact', async ({ page }) => {
    const { assets, errors } = requests(page)
    await page.goto(path)
    await expect(stage(page)).toHaveAttribute('data-phase', 'live')
    await expect(button(page, '改一道翼缘')).toBeInViewport({ ratio: 1 })
    await button(page, '解构作品').tap()
    await button(page, '数学曲线与原始坐标').tap()
    await button(page, '同帧对照').tap()
    const divider = page.getByRole('slider', { name: '对照分界' })
    await divider.press('ArrowRight')
    const split = await divider.inputValue()
    const entry = button(page, '试着改这条曲线')
    expect(assets.some(url => editorAsset.test(url))).toBe(false)
    await entry.tap()
    await button(page, '调整翼尖').press('ArrowRight')
    await button(page, '看折翼').tap()
    await button(page, '看展开').tap()
    await button(page, '返回坐标').tap()
    await expect(divider).toHaveValue(split)
    await expect(entry).toBeFocused()
    await expect(button(page, '数学曲线与原始坐标')).toHaveAttribute('aria-pressed', 'true')

    await button(page, '打开参数实验').tap()
    await page.getByText('实验码与重置', { exact: true }).tap()
    const code = 'VIE-W2:-15:126:28:32:110:75:1'
    await page.getByRole('textbox', { name: '输入实验码' }).fill(code)
    await button(page, '载入').tap()
    await expect(page.getByRole('textbox', { name: '当前实验码' })).toHaveValue(code)
    await button(page, '回到观看帧').tap()
    await expect(button(page, '数学曲线与原始坐标')).toHaveAttribute('aria-pressed', 'true')
    await entry.tap()
    await button(page,'调整尾翼').press('Shift+ArrowDown')
    await button(page,'放飞').tap()
    await expect(page.getByRole('combobox',{name:'选择蝴蝶'})).toHaveValue('1')
    await expect(button(page,'解构作品')).toBeInViewport()
    await expect(button(page,'轻振光翼')).toHaveCount(0)
    await expect(page.locator('dialog[open]')).toHaveCount(0)
    expect(assets.some(url => editorAsset.test(url))).toBe(true)
    expect(assets.filter(url => album.test(url))).toEqual([])
    expect(errors).toEqual([])
  })
})
