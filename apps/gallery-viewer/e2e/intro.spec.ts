import { expect, test, type Page } from '@playwright/test'

const url = '/g/art/memory'
const art = (p:Page) => p.locator('.vie-art')
const btn = (p:Page, name:string) => p.getByRole('button',{name,exact:true})

test('black opening is interactive, short taps do not wake it and holding flies into the same artwork', async ({page}) => {
  const shaderErrors: string[] = []
  page.on('console', message => { if (message.type() === 'error') shaderErrors.push(message.text()) })
  await page.goto(url)
  await expect(art(page)).toHaveAttribute('data-phase','intro')
  await expect(page.getByRole('heading',{name:'VIE',exact:true})).toBeVisible()
  await expect(page.getByText('Everything leaves a trace.',{exact:true})).toBeVisible()
  await expect(page.getByText('万物皆有痕迹。',{exact:true})).toBeVisible()
  await expect(page.locator('.plate')).toHaveCount(0)
  await expect(page.getByRole('heading',{name:'光之生命',exact:true})).toHaveCount(0)
  const wake = btn(page,'按住，唤醒记忆'), skip = btn(page,'跳过序幕')
  await expect(skip).toBeInViewport()
  await wake.click()
  await expect(art(page)).toHaveAttribute('data-phase','intro')
  await page.mouse.move(120,100)
  await wake.hover()
  await page.mouse.down()
  try {
    await expect(wake).toHaveClass(/holding/)
    await expect(art(page)).toHaveAttribute('data-phase','waking')
    await expect(skip).toBeInViewport()
  } finally { await page.mouse.up() }
  await expect(art(page)).toHaveAttribute('data-phase','live')
  await expect(page.getByRole('heading',{name:'光之生命',exact:true})).toBeVisible()
  await expect(btn(page,'解构作品')).toBeVisible()
  expect(shaderErrors).toEqual([])
})

test('hands control to visitors within eight seconds without a gesture and can replay', async ({page}) => {
  await page.goto(url)
  await expect(art(page)).toHaveAttribute('data-phase','intro')
  await expect(art(page)).toHaveAttribute('data-phase','live',{timeout:8000})
  const elapsed = await page.evaluate(() => performance.now())
  expect(elapsed).toBeLessThan(8250) // Allow up to 250 ms for the automation round trip.
  await btn(page,'重播序幕').click()
  await expect(art(page)).toHaveAttribute('data-phase','intro')
  await expect(btn(page,'按住，唤醒记忆')).toBeFocused()
  await page.keyboard.press('Space')
  await expect(art(page)).toHaveAttribute('data-phase','waking')
  await page.keyboard.press('Escape')
  await expect(art(page)).toHaveAttribute('data-phase','live')
  await expect(art(page).locator('canvas')).toBeFocused()
})

test('reduced motion bypasses the flight and still offers real artwork and deconstruction', async ({page}) => {
  await page.emulateMedia({reducedMotion:'reduce'})
  await page.goto(url)
  await expect(art(page)).toHaveAttribute('data-phase','live')
  await expect(btn(page,'重播序幕')).toHaveCount(0)
  await expect(btn(page,'跳过序幕')).toHaveCount(0)
  await expect(btn(page,'解构作品')).toBeVisible()
})

test('skipping during a stalled module request shows a still before the opening deadline and retry reloads', async ({page}) => {
  const engineChunk = /\/src\/art\/LightwingStage\.ts(?:\?|$)/
  let unblock!: () => void
  const pending = new Promise<void>(resolve => { unblock = resolve })
  await page.route(engineChunk, async route => { await pending; await route.continue() }, { times: 1 })
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded' })
    await btn(page, '跳过序幕').click()
    await expect(art(page)).toHaveAttribute('data-phase', 'loading')
    await expect(art(page)).toHaveAttribute('data-phase', 'fallback', { timeout: 8000 })
    await expect(btn(page, '重新尝试')).toBeInViewport()
  } finally { unblock() }
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await Promise.all([page.waitForEvent('load'), btn(page, '重新尝试').click()])
  await expect(art(page)).toHaveAttribute('data-phase', 'live')
  await expect(art(page).locator('canvas')).toHaveCount(1)
})

test.describe('touch opening', () => {
  test.use({hasTouch:true,viewport:{width:320,height:640}})
  test('touch cancellation does not engage the flight; holding can start it and tapping skip returns', async ({page}) => {
    await page.goto(url)
    const wake = btn(page,'按住，唤醒记忆')
    await expect(wake).toBeEnabled()
    await expect(wake).toBeInViewport()
    const cursor = (await wake.boundingBox())!
    const session = await page.context().newCDPSession(page)
    const touchPoints = [{x:cursor.x+cursor.width/2,y:cursor.y+cursor.height/2}]
    await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints})
    await session.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]})
    await expect(wake).not.toHaveClass(/holding/)
    await expect(art(page)).toHaveAttribute('data-phase','intro')
    await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints})
    await expect(art(page)).toHaveAttribute('data-phase','waking')
    await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
    await btn(page,'跳过序幕').tap()
    await expect(art(page)).toHaveAttribute('data-phase','live')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  })
})
