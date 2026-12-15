import { expect, test } from '@playwright/test'
import { mockGallery } from './helpers/mockGallery'

test('a pointer tap gives the album temporary background feedback and respects reduced motion', async ({ page }) => {
  await mockGallery(page, { defaultView: true })
  await page.goto('/g/effects-fixture')
  const header = page.locator('.exhibition-header')
  await expect(header).toHaveCSS('background-image', /radial-gradient/)
  const thumbnails = page.getByRole('button', { name: '缩略图', exact: true })
  await thumbnails.click()
  await expect(thumbnails).toHaveAttribute('aria-pressed', 'true')
  const ripple = page.locator('#album-photos > .surface-ripple')
  await expect(ripple).toHaveCSS('pointer-events', 'none')
  await expect(ripple).toHaveAttribute('aria-hidden', 'true')
  await expect(ripple).toHaveCount(0)

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.getByRole('button', { name: '画册', exact: true }).click()
  await expect(ripple).toHaveCount(0)
  await expect(header).toHaveCSS('animation-name', 'none')
})

test('new visitors see the chosen cover and can start reading without starting WebGL', async ({ page }) => {
  await mockGallery(page, { defaultView: true })
  await page.route('**/api/public/g/effects-fixture', route => route.fulfill({
    json: {
      slug: 'effects-fixture', title: '山海之间', visibility: 'PUBLIC', accessState: 'READY', photoCount: 12,
      cover: { url: '/fixtures/photo-4.svg', width: 900, height: 600 }
    }
  }))
  await page.goto('/g/effects-fixture')
  await expect(page.getByRole('heading', { name: '山海之间' })).toBeVisible()
  await expect(page.locator('.album-cover img')).toHaveAttribute('src', '/fixtures/photo-4.svg')
  await expect(page.locator('.webgl-canvas')).toHaveCount(0)
  expect(await page.evaluate(() => performance.getEntriesByName('viewer:engine-module-ready').length)).toBe(0)

  const start = page.getByRole('button', { name: '开始浏览', exact: true })
  await start.click()
  const photo = page.getByRole('dialog')
  await expect(photo).toBeVisible()
  await expect(photo).toHaveAccessibleName('Sample 1')
  await page.keyboard.press('ArrowRight')
  await expect(photo).toContainText('Sample 2')
  await page.keyboard.press('Escape')
  await expect(start).toBeFocused()
})

test.describe('touch-first album discovery', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })

  test('a visible open cue explains that a photo can be viewed before it is tapped', async ({ page }) => {
    await mockGallery(page, { defaultView: true })
    await page.goto('/g/effects-fixture')
    const cue = page.locator('.photo-card').first().locator('.open-photo')
    await expect(cue).toBeVisible()
    await expect.poll(() => cue.evaluate(element => Number.parseFloat(getComputedStyle(element).opacity))).toBeGreaterThan(.5)
  })
})

test('visitors can read photos before the authored scene arrives and only load WebGL on demand', async ({ page }) => {
  await mockGallery(page, { defaultView: true, config: {
    layout: { mode: 'helix', params: { composition: 'curated', arrangement: 'fold' } },
    visitorAllowDownload: true
  } })
  let releaseConfig!: () => void
  const pendingConfig = new Promise<void>(resolve => { releaseConfig = resolve })
  let engineRequests = 0
  page.on('request', request => {
    const path = new URL(request.url()).pathname
    if (/\/(?:ViewerEngine|three(?:\.module)?)(?:-[^/]+)?\.(?:js|ts)$/.test(path)) engineRequests++
  })
  await page.route('**/api/public/g/effects-fixture/viewer-config', async route => {
    await pendingConfig
    await route.fallback()
  })
  try {
    await page.goto('/g/effects-fixture')
    await page.getByRole('button', { name: '开始浏览', exact: true }).click({ timeout: 3500 })
    const dialog = page.getByRole('dialog', { name: 'Sample 1' })
    await expect(dialog).toBeVisible()
    await expect(dialog.getByRole('link', { name: '下载照片' })).toHaveCount(0)
    releaseConfig()
    await expect(dialog.getByRole('link', { name: '下载照片' })).toBeVisible()
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: '开始浏览', exact: true }).click()
    await expect(dialog).toBeVisible()
    expect(engineRequests).toBe(0)
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: '进入影像世界', exact: true }).click()
    await expect(page.getByRole('button', { name: '查看当前作品' })).toBeVisible()
    const stage = await page.evaluate(() => window.__VIE_VIEWER_DIAGNOSTICS__?.snapshot().requested.layout.params)
    expect(stage?.arrangement).toBe('fold')
    expect(engineRequests).toBeGreaterThan(0)
  } finally {
    releaseConfig()
  }
})

test('a scene outage leaves the album readable and can be retried without refetching the photos', async ({ page }) => {
  await mockGallery(page, { defaultView: true })
  await page.setViewportSize({ width: 320, height: 740 })
  let configRequests = 0
  let photoRequests = 0
  await page.route('**/api/public/g/effects-fixture/photos?**', route => {
    photoRequests++
    return route.fallback()
  })
  await page.route('**/api/public/g/effects-fixture/viewer-config', route =>
    ++configRequests === 1 ? route.fulfill({ status: 503, json: { code: 'UNAVAILABLE' } }) : route.fallback())
  await page.goto('/g/effects-fixture')
  const retry = page.getByRole('button', { name: '重试影像世界', exact: true })
  await expect(retry).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  await page.getByRole('button', { name: '开始浏览', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Sample 1' })).toBeVisible()
  await page.keyboard.press('Escape')
  await retry.click()
  await expect(page.getByRole('button', { name: '查看当前作品' })).toBeVisible()
  expect(configRequests).toBe(2)
  expect(photoRequests).toBe(1)
})

test('a stalled scene read becomes retryable without leaving the photo reader', async ({ page }) => {
  await mockGallery(page, { defaultView: true })
  await page.clock.install()
  let finishConfig!: () => void
  const pendingConfig = new Promise<void>(resolve => { finishConfig = resolve })
  await page.route('**/api/public/g/effects-fixture/viewer-config', async route => {
    await pendingConfig
    await route.abort().catch(() => {})
  })
  try {
    await page.goto('/g/effects-fixture', { waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: '开始浏览', exact: true }).click()
    const reader = page.getByRole('dialog', { name: 'Sample 1' })
    await expect(reader).toBeVisible()
    await page.clock.fastForward(12_000)
    await expect(reader).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('button', { name: '重试影像世界', exact: true })).toBeVisible({ timeout: 2500 })
  } finally {
    finishConfig()
  }
})

test('revocation during a pending scene read closes a private album that was already open', async ({ page }) => {
  await mockGallery(page, { defaultView: true })
  await page.route('**/api/public/g/effects-fixture', route => route.fulfill({ json: {
    slug: 'effects-fixture', title: '私人相册', visibility: 'PRIVATE', accessState: 'READY', photoCount: 12
  } }))
  let revoke!: () => void
  const pending = new Promise<void>(resolve => { revoke = resolve })
  await page.route('**/api/public/g/effects-fixture/viewer-config', async route => {
    await pending
    await route.fulfill({ status: 404, json: { code: 'SHARE_LINK_REVOKED' } })
  })
  try {
    await page.goto('/g/effects-fixture#s=visitor-link')
    await page.getByRole('button', { name: '开始浏览', exact: true }).click({ timeout: 3500 })
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await expect(dialog.getByRole('link', { name: '下载照片' })).toHaveCount(0)
    revoke()
    await expect(page.getByRole('heading', { name: '请使用分享链接进入' })).toBeVisible()
    await expect(dialog).toHaveCount(0)
    await expect(page.locator('.photo-wall')).toHaveCount(0)
  } finally {
    revoke()
  }
})

test('the cover is visible while the first photo page and scene config are pending', async ({ page }) => {
  await mockGallery(page, { defaultView: true })
  let releaseDetails!: () => void
  const details = new Promise<void>(resolve => { releaseDetails = resolve })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.route('**/api/public/g/effects-fixture', route => route.fulfill({
    json: {
      slug: 'effects-fixture', title: '山海之间', visibility: 'PUBLIC', accessState: 'READY', photoCount: 12,
      cover: { url: '/fixtures/photo-4.svg', width: 1200, height: 800,
        previewUrl: '/fixtures/photo-4-small.svg', previewWidth: 480,
        displayUrl: '/fixtures/photo-4-display.svg', displayWidth: 960 }
    }
  }))
  await page.route('**/api/public/g/effects-fixture/*', async route => {
    await details
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/viewer-config')) return route.fallback()
    return route.fulfill({ json: { items: [{
      title: '岸边', width: 1200, height: 800, sortOrder: 0,
      thumbnailUrl: '/fixtures/photo-0.svg', previewUrl: '/fixtures/photo-0-small.svg'
    }], page: 0, pageSize: 50, total: 12 } })
  })

  try {
    await page.goto('/g/effects-fixture', { waitUntil: 'domcontentloaded' })
    const cover = page.locator('.album-cover img')
    await expect.poll(() => cover.evaluateAll(nodes => {
      const img = nodes[0] as HTMLImageElement | undefined
      return img?.complete && img.naturalWidth > 0 ? new URL(img.currentSrc).pathname : null
    }), { timeout: 5000 }).toBe('/fixtures/photo-4-small.svg')
    await expect(page.getByRole('button', { name: '开始浏览' })).toBeDisabled()
    await expect(page.getByRole('status').filter({ hasText: '正在加载照片' })).toBeVisible({ timeout: 1500 })
    const firstCover = await cover.elementHandle()
    releaseDetails()
    await expect(page.getByRole('button', { name: '开始浏览' })).toBeEnabled()
    await expect(page.getByRole('status').filter({ hasText: '正在加载照片' })).toHaveCount(0)
    expect(await cover.evaluate((image, original) => image === original, firstCover)).toBe(true)
    const photo = page.getByRole('button', { name: '查看照片 1：岸边' })
    await expect(photo.locator('img')).toHaveAttribute('src', '/fixtures/photo-0-small.svg')
    await photo.click()
    await expect(page.getByRole('dialog').locator('.main-image')).toHaveAttribute('src', '/fixtures/photo-0.svg')
  } finally {
    releaseDetails()
  }
})

test('a tall cover and a long album title keep the first action in view on a short phone', async ({ page }) => {
  await mockGallery(page, { defaultView: true })
  await page.setViewportSize({ width: 320, height: 568 })
  await page.route('**/api/public/g/effects-fixture', route => route.fulfill({ json: {
    slug: 'effects-fixture', title: '从清晨的林间薄雾走到海边等落日与晚潮再循着灯塔的微光慢慢走回那条旧路', visibility: 'PUBLIC', accessState: 'READY', photoCount: 12,
    cover: { url: '/fixtures/photo-0.svg', width: 500, height: 1000 }
  } }))
  await page.goto('/g/effects-fixture')
  const cover = page.locator('.album-cover img')
  const start = page.getByRole('button', { name: '开始浏览' })
  await expect(start).toBeEnabled()
  await expect(cover).toHaveCSS('object-fit', 'contain')
  const bounds = (await start.boundingBox())!
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(568)
})

test('albums without a dedicated cover show useful feedback while waiting for the first photos', async ({ page }) => {
  await mockGallery(page, { defaultView: true })
  let releasePhotos!: () => void
  const pending = new Promise<void>(resolve => { releasePhotos = resolve })
  await page.route('**/api/public/g/effects-fixture/photos?**', async route => {
    await pending
    await route.fallback()
  })

  try {
    await page.goto('/g/effects-fixture', { waitUntil: 'domcontentloaded' })
    await expect(page.getByRole('heading', { name: 'Effects fixture' })).toBeVisible({ timeout: 3000 })
    await expect(page.getByRole('status').filter({ hasText: '正在加载照片' })).toBeVisible()
    await expect(page.getByText('封面暂不可用')).toHaveCount(0)
    releasePhotos()
    await expect(page.getByRole('button', { name: '开始浏览' })).toBeEnabled()
    await expect(page.locator('.album-cover img')).toHaveAttribute('src', '/fixtures/photo-0.svg')
  } finally {
    releasePhotos()
  }
})

test('the mobile cover tries the larger WebP when the small one is broken', async ({ page }) => {
  await mockGallery(page, { defaultView: true })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.route('**/api/public/g/effects-fixture', route => route.fulfill({ json: {
    slug: 'effects-fixture', title: '山海之间', visibility: 'PUBLIC', accessState: 'READY', photoCount: 12,
    cover: { url: '/fixtures/photo-4.svg', width: 1200, height: 800,
      previewUrl: '/fixtures/broken-preview.webp', previewWidth: 480,
      displayUrl: '/fixtures/photo-4-display.svg', displayWidth: 960 }
  } }))
  await page.route('**/fixtures/broken-preview.webp', route => route.fulfill({ contentType: 'image/webp', body: 'Invalid image' }))
  await page.goto('/g/effects-fixture')
  const cover = page.locator('.album-cover img')
  await expect.poll(() => cover.evaluateAll(nodes => {
    const img = nodes[0] as HTMLImageElement | undefined
    return img?.complete && img.naturalWidth > 0 ? new URL(img.currentSrc).pathname : null
  }), { timeout: 5000 }).toBe('/fixtures/photo-4-display.svg')
})

test('mixed photos keep their order and album navigation preserves the share fragment', async ({ page }) => {
  await mockGallery(page, { defaultView: true })
  await page.route('**/api/public/g/effects-fixture/photos?**', route => route.fulfill({
    json: {
      items: [
        { title: '岸边', width: 0, height: 0, sortOrder: 0, thumbnailUrl: '/fixtures/photo-0.svg' },
        { title: '潮汐', width: 2400, height: 900, sortOrder: 1, thumbnailUrl: '/fixtures/photo-1.svg' },
        { title: '灯塔', width: 600, height: 900, sortOrder: 2, thumbnailUrl: '/fixtures/photo-2.svg' },
        { title: '礁石', width: 600, height: 900, sortOrder: 3, thumbnailUrl: '/fixtures/photo-3.svg' }
      ],
      page: 0, pageSize: 50, total: 4
    }
  }))
  await page.goto('/g/effects-fixture#s=visitor-link')
  await expect(page.locator('.photo-caption')).toHaveText(['岸边', '潮汐', '灯塔', '礁石'])
  const pano = page.getByRole('button', { name: '查看照片 2：潮汐' })
  const landscape = page.getByRole('button', { name: '查看照片 1：岸边' })
  expect((await pano.boundingBox())!.width).toBeGreaterThan((await landscape.boundingBox())!.width)
  await page.setViewportSize({ width: 320, height: 700 })
  await page.getByRole('button', { name: '查看全部' }).click()
  await expect(page.getByRole('heading', { name: '全部照片' })).toBeFocused()
  await expect(page).toHaveURL(/#s=visitor-link$/)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await expect(pano.locator('img')).toHaveCSS('object-fit', 'contain')
})

test('the enlarged photo reader continues across the next page of an album', async ({ page }) => {
  await mockGallery(page, { count: 51, defaultView: true })
  await page.goto('/g/effects-fixture')
  await page.getByRole('button', { name: '查看照片 50：Sample 50' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.locator('.photo-indicator')).toContainText(/50\s*\/\s*51/)
  await page.keyboard.press('ArrowRight')
  await expect(dialog).toHaveAccessibleName('Sample 51')
  await expect(dialog.getByRole('button', { name: '下一张' })).toBeDisabled()
})

test('the reader makes a pending next page explicit instead of leaving the next control inert', async ({ page }) => {
  await mockGallery(page, { count: 51, defaultView: true })
  let releaseNextPage!: () => void
  const nextPage = new Promise<void>(resolve => { releaseNextPage = resolve })
  await page.route('**/api/public/g/effects-fixture/photos?**', async route => {
    if (new URL(route.request().url()).searchParams.get('page') !== '1') return route.fallback()
    await nextPage
    await route.fallback()
  })

  try {
    await page.goto('/g/effects-fixture')
    await page.getByRole('button', { name: '查看照片 50：Sample 50' }).click()
    const dialog = page.getByRole('dialog')
    const next = dialog.getByRole('button', { name: '下一张' })
    await next.click()
    await expect(dialog.getByText('正在加载下一张…')).toBeVisible()
    await expect(next).toBeDisabled()
    releaseNextPage()
    await expect(dialog).toHaveAccessibleName('Sample 51')
  } finally {
    releaseNextPage()
  }
})

test('the reader can retry a failed next page without losing keyboard focus', async ({ page }) => {
  await mockGallery(page, { count: 51, defaultView: true })
  let failNextPage = true
  await page.route('**/api/public/g/effects-fixture/photos?**', async route => {
    if (new URL(route.request().url()).searchParams.get('page') !== '1' || !failNextPage) return route.fallback()
    failNextPage = false
    await route.fulfill({ status: 500, json: { message: '照片暂时不可用' } })
  })

  await page.goto('/g/effects-fixture')
  await page.getByRole('button', { name: '查看照片 50：Sample 50' }).click()
  const dialog = page.getByRole('dialog')
  const next = dialog.getByRole('button', { name: '下一张' })
  await next.focus()
  await page.keyboard.press('Enter')
  await expect(dialog.getByRole('status')).toContainText(/加载失败/)
  await expect(next).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(dialog).toHaveAccessibleName('Sample 51')
})

test('the thumbnail index fits a phone, keeps reading order and focuses newly loaded photos', async ({ page }) => {
  await mockGallery(page, { count: 51, defaultView: true })
  await page.setViewportSize({ width: 320, height: 720 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/g/effects-fixture#s=visitor-link')
  await page.getByRole('button', { name: '查看全部' }).click()
  const album = page.getByRole('button', { name: '画册', exact: true })
  const thumbnails = page.getByRole('button', { name: '缩略图', exact: true })
  await expect(album).toHaveAttribute('aria-pressed', 'true')
  await thumbnails.focus()
  await page.keyboard.press('Enter')
  await expect(thumbnails).toHaveAttribute('aria-pressed', 'true')
  const first = page.getByRole('button', { name: '查看照片 1：Sample 1', exact: true })
  const second = page.getByRole('button', { name: '查看照片 2：Sample 2', exact: true })
  expect((await first.boundingBox())!.y).toBe((await second.boundingBox())!.y)
  await second.click()
  await expect(page.getByRole('dialog')).toHaveAccessibleName('Sample 2')
  await page.keyboard.press('Escape')
  await expect(second).toBeFocused()
  await page.getByRole('button', { name: '加载更多 · 还有 1 张' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: '查看照片 51：Sample 51' })).toBeFocused()
  await expect(thumbnails).toHaveAttribute('aria-pressed', 'true')
  await album.click()
  expect((await second.boundingBox())!.y).toBeGreaterThan((await first.boundingBox())!.y)
  await page.getByRole('button', { name: '回到封面', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Effects fixture' })).toBeFocused()
  expect(await page.evaluate(() => scrollY)).toBe(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await expect(page).toHaveURL(/#s=visitor-link$/)
})

for (const width of [320, 1280]) {
  test(`changing layouts mid-album keeps the reading position at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 720 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await mockGallery(page, { count: 50, defaultView: true })
    await page.goto('/g/effects-fixture#s=visitor-link')
    const photo = page.locator('.photo-row').nth(7).getByRole('button').first()
    await photo.evaluate(card => window.scrollBy({ top: card.getBoundingClientRect().top - 100, behavior: 'instant' }))

    const layout = page.getByRole('group', { name: '照片排列方式' })
    const thumbnails = layout.getByRole('button', { name: '缩略图' })
    await expect(thumbnails).toBeInViewport({ ratio: 1, timeout: 3000 })
    const bounds = (await thumbnails.boundingBox())!
    await page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)
    await expect(thumbnails).toHaveAttribute('aria-pressed', 'true')
    const toolbar = (await layout.boundingBox())!
    const after = (await photo.boundingBox())!
    expect(after.y).toBeGreaterThanOrEqual(toolbar.y + toolbar.height)
    expect(after.y).toBeLessThan(toolbar.y + toolbar.height + 70)
    await expect(page).toHaveURL(/#s=visitor-link$/)

    const album = layout.getByRole('button', { name: '画册' })
    await page.keyboard.press('Shift+Tab')
    await expect(album).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(album).toHaveAttribute('aria-pressed', 'true')
    const restored = (await photo.boundingBox())!
    expect(restored.y).toBeGreaterThanOrEqual(toolbar.y + toolbar.height)
    expect(restored.y).toBeLessThan(toolbar.y + toolbar.height + 70)
  })
}

test('the album page control pauses input while loading and restores keyboard reading to the new work', async ({ page }) => {
  await mockGallery(page, { count: 51, defaultView: true })
  let releaseNextPage!: () => void
  const nextPage = new Promise<void>(resolve => { releaseNextPage = resolve })
  await page.route('**/api/public/g/effects-fixture/photos?**', async route => {
    if (new URL(route.request().url()).searchParams.get('page') !== '1') return route.fallback()
    await nextPage
    await route.fallback()
  })

  try {
    await page.goto('/g/effects-fixture')
    const more = page.locator('button.album-more')
    await more.focus()
    await page.keyboard.press('Enter')
    await expect(more).toHaveText('正在加载…')
    await expect(more).toBeDisabled()
    await expect(more).toBeFocused()
    releaseNextPage()
    await expect(page.getByRole('button', { name: '查看照片 51：Sample 51' })).toBeFocused()
  } finally {
    releaseNextPage()
  }
})

test('loading another album page leaves focus where the visitor moved it', async ({ page }) => {
  await mockGallery(page, { count: 51, defaultView: true })
  let releaseNextPage!: () => void
  const nextPage = new Promise<void>(resolve => { releaseNextPage = resolve })
  await page.route('**/api/public/g/effects-fixture/photos?**', async route => {
    if (new URL(route.request().url()).searchParams.get('page') !== '1') return route.fallback()
    await nextPage
    await route.fallback()
  })

  try {
    await page.goto('/g/effects-fixture')
    const more = page.locator('button.album-more')
    await more.focus()
    await page.keyboard.press('Enter')
    await expect(more).toBeDisabled()
    const backToCover = page.getByRole('button', { name: '回到封面', exact: true })
    await backToCover.focus()
    releaseNextPage()
    await expect(page.getByRole('button', { name: '查看照片 51：Sample 51' })).toBeVisible()
    await expect(backToCover).toBeFocused({ timeout: 3000 })
  } finally {
    releaseNextPage()
  }
})

test('returning from spatial viewing restores the album layout and reading position', async ({ page }) => {
  await mockGallery(page, { defaultView: true, count: 24 })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/g/effects-fixture')
  await page.getByRole('button', { name: '查看全部' }).click()
  const indexStart = await page.evaluate(() => scrollY)
  const thumbnailLayout = page.getByRole('button', { name: '缩略图', exact: true })
  await thumbnailLayout.click()
  const photo = page.getByRole('button', { name: '查看照片 24：Sample 24' })
  await photo.scrollIntoViewIfNeeded()
  const position = await page.evaluate(() => scrollY)
  expect(position).toBeGreaterThan(indexStart)

  const enter = page.getByRole('button', { name: '进入影像世界', exact: true })
  const bounds = (await enter.boundingBox())!
  expect(bounds.y).toBeGreaterThanOrEqual(0)
  // Locator clicks scroll sticky elements into view before dispatching the pointer.
  await page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)
  await expect(page.locator('.webgl-canvas')).toBeVisible()
  await page.getByRole('button', { name: '平面展览', exact: true }).click()
  await expect(thumbnailLayout).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(position)
})

test('an expired private link during pagination returns to the share-link prompt', async ({ page }) => {
  await mockGallery(page, { count: 51, defaultView: true })
  await page.route('**/api/public/g/effects-fixture', route => route.fulfill({ json: {
    slug: 'effects-fixture', title: '私人相册', visibility: 'PRIVATE', accessState: 'READY', photoCount: 51
  } }))
  await page.route('**/api/public/g/effects-fixture/photos?**', route => {
    if (new URL(route.request().url()).searchParams.get('page') === '0') return route.fallback()
    return route.fulfill({ status: 404, json: { code: 'SHARE_LINK_EXPIRED' } })
  })
  await page.goto('/g/effects-fixture#s=shared-fixture')
  await page.getByRole('button', { name: '加载更多 · 还有 1 张', exact: true }).click()
  await expect(page.getByRole('heading', { name: '请使用分享链接进入' })).toBeVisible({ timeout: 2500 })
  await expect(page.getByRole('button', { name: '查看照片 1：Sample 1' })).toHaveCount(0)
})

test('desktop album gives the cover most of the opening and keeps controls beside it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await mockGallery(page, { defaultView: true })
  await page.goto('/g/effects-fixture')
  const opening = page.locator('.album-opening')
  const cover = page.locator('.album-cover')
  const intro = page.locator('.album-intro')
  await expect(cover.locator('img')).toHaveCSS('object-fit', 'contain')
  const [outer, image, text] = await Promise.all([opening.boundingBox(), cover.boundingBox(), intro.boundingBox()])
  expect(image!.width).toBeGreaterThan(outer!.width * .64)
  expect(text!.x + text!.width).toBeLessThan(image!.x)
  expect(text!.y).toBeLessThan(image!.y + image!.height)
  await expect(page.getByRole('button', { name: '开始浏览', exact: true })).toBeVisible()
})

test('long album names remain in the document flow instead of escaping above the cover', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 600 })
  await mockGallery(page, { defaultView: true })
  const title = '山'.repeat(160)
  await page.route('**/api/public/g/effects-fixture', route => route.fulfill({ json: {
    slug: 'effects-fixture', title, visibility: 'PUBLIC', accessState: 'READY', photoCount: 12,
    cover: { url: '/fixtures/photo-4.svg', width: 900, height: 600 }
  } }))
  await page.goto('/g/effects-fixture')
  const heading = page.getByRole('heading', { name: title })
  await expect(heading).toBeVisible()
  const [image, headingBox] = await Promise.all([page.locator('.album-cover').boundingBox(), heading.boundingBox()])
  expect(headingBox!.y).toBeGreaterThanOrEqual(image!.y)
  await heading.scrollIntoViewIfNeeded()
  await expect(page.getByRole('button', { name: '开始浏览', exact: true })).toBeVisible()
})

test('a portrait cover keeps the album title beside the photo', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await mockGallery(page, { defaultView: true })
  await page.route('**/api/public/g/effects-fixture', route => route.fulfill({ json: {
    slug: 'effects-fixture', title: '山'.repeat(24), visibility: 'PUBLIC', accessState: 'READY', photoCount: 12,
    cover: { url: '/fixtures/photo-0.svg', width: 600, height: 900 }
  } }))
  await page.goto('/g/effects-fixture')
  const [cover, intro] = await Promise.all([page.locator('.album-cover').boundingBox(), page.locator('.album-intro').boundingBox()])
  expect(intro!.x + intro!.width).toBeLessThan(cover!.x)
  await expect(page.getByRole('button', { name: '开始浏览', exact: true })).toBeInViewport()
})

test('a medium-length title stays within a short desktop cover', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 400 })
  await mockGallery(page, { defaultView: true })
  const title = '山'.repeat(24)
  await page.route('**/api/public/g/effects-fixture', route => route.fulfill({ json: {
    slug: 'effects-fixture', title, visibility: 'PUBLIC', accessState: 'READY', photoCount: 12,
    cover: { url: '/fixtures/photo-4.svg', width: 900, height: 600 }
  } }))
  await page.goto('/g/effects-fixture')
  const [cover, intro] = await Promise.all([page.locator('.album-cover').boundingBox(), page.locator('.album-intro').boundingBox()])
  expect(intro!.y).toBeGreaterThanOrEqual(cover!.y)
  await expect(page.getByRole('button', { name: '开始浏览', exact: true })).toBeInViewport()
})

test('slideshow waits for loaded photos and stops when the visitor takes control', async ({ page }) => {
  await mockGallery(page, { defaultView: true, count: 5 })
  await page.goto('/g/effects-fixture')
  await page.getByRole('button', { name: /从第 2 张开始/ }).click()
  const reader = page.getByRole('dialog')
  await expect(reader).toHaveAccessibleName('Sample 2')
  await reader.getByRole('button', { name: '播放幻灯片' }).click()
  await reader.getByRole('button', { name: /每张停留 5 秒/ }).click()
  await reader.getByRole('button', { name: /每张停留 8 秒/ }).click()
  await expect(reader).toHaveAccessibleName('Sample 3', { timeout: 6000 })
  await page.keyboard.press('ArrowRight')
  await expect(reader).toHaveAccessibleName('Sample 4')
  await expect(reader.getByRole('button', { name: '播放幻灯片' })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '继续看第 4 张' }).click()
  await expect(reader).toHaveAccessibleName('Sample 4')
})
