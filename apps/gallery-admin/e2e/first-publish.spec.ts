import { test, expect } from '@playwright/test'

/**
 * 首发布链路（纯前端 + API mock）：
 * 从未打开过配置页的新相册，在工作台一键发布必须成功——
 * publishAll 需要先静默创建推荐场景草稿，再走配置发布 + 画廊发布。
 */
const GALLERY_ID = '22222222-2222-4222-8222-222222222222'
const draftGallery = {
  id: GALLERY_ID, slug: 'first-publish', name: '首发布空间', visibility: 'PUBLIC',
  status: 'DRAFT', publishedAt: null, coverPhotoId: null, coverThumbnailUrl: null,
  createdAt: '2026-10-07T00:00:00Z', updatedAt: '2026-10-07T00:00:00Z',
  photoCount: 1, failedPhotoCount: 0, processingCount: 0, hasUnpublishedConfig: false
}
const readyPhoto = {
  id: 'photo-1', galleryId: GALLERY_ID, title: '', sortOrder: 0, cover: false, status: 'READY',
  createdAt: '2026-10-07T00:00:00Z', byteSize: 204800, width: 1200, height: 800,
  thumbnailUrl: null, originalUrl: null
}

async function mockWorkspace(page: import('@playwright/test').Page, options: {
  hasConfigDraft: boolean
  gallery?: typeof draftGallery
  capabilities?: string[]
  startUploaded?: boolean
}) {
  const gallery = options.gallery ?? draftGallery
  let uploaded = options.startUploaded ?? false
  let published = false
  let configPublished = false
  let savedConfig: unknown = null
  const calls: string[] = []
  await page.route('**/api/auth/csrf', route => route.fulfill({ json: { token: 'e2e-csrf-token' } }))
  await page.route('**/api/me', route => route.fulfill({
    json: { role: 'OWNER', capabilities: options.capabilities ?? ['GALLERY_READ', 'PHOTO_READ', 'PHOTO_WRITE', 'PUBLISH', 'SHARE_MANAGE', 'CONFIG_READ', 'CONFIG_WRITE'], user: { displayName: '新用户' }, tenant: { name: '首发布工作区' } }
  }))
  await page.route(new RegExp(`/api/galleries/${GALLERY_ID}$`), route =>
    route.fulfill({
      json: published
        ? { ...gallery, status: 'PUBLISHED', publishedAt: '2026-10-07T01:00:00Z' }
        : uploaded ? { ...gallery, photoCount: Math.max(gallery.photoCount, 1) } : gallery
    }))
  await page.route(new RegExp(`/api/galleries/${GALLERY_ID}/photos$`), async route => {
    if (route.request().method() !== 'GET') {
      const headers = route.request().headers()
      if (!headers['idempotency-key']) {
        await route.fulfill({ status: 400, json: { message: 'missing idempotency key' } })
        return
      }
      uploaded = true
      await route.fulfill({
        status: 202,
        json: { batchId: 'e2e-batch', items: [{ filename: 'e2e.png', accepted: true, photoId: 'photo-1', taskId: 'task-1', status: 'QUEUED', error: null }] }
      })
      return
    }
    await route.fulfill({ json: uploaded || gallery.photoCount > 0 ? [readyPhoto] : [] })
  })
  await page.route('**/api/galleries/*/photo-tasks**', route => route.fulfill({
    json: { items: [], page: 0, pageSize: 100, total: 0, summary: { queued: 0, processing: gallery.processingCount, succeeded: uploaded ? 1 : 0, failed: gallery.failedPhotoCount, cancelRequested: 0, cancelled: 0 } }
  }))
  await page.route(new RegExp(`/api/galleries/${GALLERY_ID}/publish-readiness`), route => route.fulfill({
    json: {
      galleryStatus: published ? 'PUBLISHED' : 'DRAFT',
      readyPhotoCount: uploaded || gallery.photoCount > 0 ? 1 : 0,
      galleryPublishable: !published,
      configDraftChanged: !options.hasConfigDraft && !configPublished && !published,
      publishedConfigVersionId: null, draftConfigVersionId: null,
      publishedAt: published ? '2026-10-07T01:00:00Z' : null, lastConfigPublishedAt: null,
      blockers: []
    }
  }))
  await page.route(new RegExp(`/api/galleries/${GALLERY_ID}/viewer-config$`), async route => {
    if (route.request().method() === 'PUT') {
      savedConfig = route.request().postDataJSON()
      calls.push('put-config')
      await route.fulfill({ json: { configJson: (savedConfig as { configJson: string }).configJson, schemaVersion: 1 } })
      return
    }
    if (!options.hasConfigDraft) {
      await route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ message: 'CONFIG_NOT_FOUND' }) })
      return
    }
    await route.fulfill({ json: { configJson: JSON.stringify({ presetName: 'minimal' }), schemaVersion: 1 } })
  })
  await page.route(new RegExp(`/api/galleries/${GALLERY_ID}/viewer-config/publish$`), async route => {
    calls.push('config-publish')
    configPublished = true
    await route.fulfill({ json: { id: 'version-1', versionNumber: '1', title: null, note: null, isCurrent: true, createdAt: '2026-10-07T00:00:00Z' } })
  })
  await page.route(new RegExp(`/api/galleries/${GALLERY_ID}/publish$`), async route => {
    calls.push('gallery-publish')
    published = true
    await route.fulfill({ json: { ...gallery, status: 'PUBLISHED', publishedAt: '2026-10-07T01:00:00Z' } })
  })
  return { calls: () => calls, savedConfig: () => savedConfig }
}

test('publishing a never-configured gallery auto-creates the recommended scene draft first', async ({ page }) => {
  const data = await mockWorkspace(page, { hasConfigDraft: false })
  await page.goto(`/app/galleries/${GALLERY_ID}`)
  await page.getByRole('button', { name: '发布相册', exact: true }).click()
  await expect(page.getByRole('dialog', { name: '分享相册' })).toBeVisible()
  expect(data.calls()).toEqual(['put-config', 'config-publish', 'gallery-publish'])
  const saved = data.savedConfig() as { configJson: string; presetName: string }
  expect(saved.presetName).toBe('memory-life')
  expect(JSON.parse(saved.configJson).layout.params).toMatchObject({ composition: 'curated', arrangement: 'memory-life' })
  expect(JSON.parse(saved.configJson).background.color).toBe('#080d17')
})

test('a ready album can be published from the photo workspace without opening spatial settings', async ({ page }) => {
  const data = await mockWorkspace(page, { hasConfigDraft: false, gallery: draftGallery })
  const configRequests: string[] = []
  page.on('request', request => {
    if (new URL(request.url()).pathname.endsWith('/viewer-config')) configRequests.push(request.method())
  })
  await page.goto(`/app/galleries/${GALLERY_ID}`)
  const publish = page.getByRole('button', { name: '发布相册', exact: true })
  await expect(publish).toBeEnabled()
  await expect(page.getByRole('button', { name: '预览相册' })).toBeEnabled()
  await expect(page.getByRole('region', { name: '选择展示风格' })).toBeVisible()
  expect(configRequests).toEqual(['GET'])
  await publish.click()
  await expect(page.getByRole('dialog', { name: '分享相册' })).toBeVisible()
  expect(data.calls()).toEqual(['put-config', 'config-publish', 'gallery-publish'])
  await expect(page.getByRole('button', { name: '复制链接', exact: true })).toBeEnabled()
})

test('processing and failed photos surface their upload history', async ({ page }) => {
  await mockWorkspace(page, { hasConfigDraft: false, gallery: { ...draftGallery, processingCount: 2 } })
  await page.goto(`/app/galleries/${GALLERY_ID}`)
  await expect(page.getByText('2 张照片处理中', { exact: true })).toBeVisible()

  await mockWorkspace(page, { hasConfigDraft: false, gallery: { ...draftGallery, failedPhotoCount: 1 } })
  await page.goto(`/app/galleries/${GALLERY_ID}`)
  await expect(page.getByText('1 张处理失败', { exact: true })).toBeVisible()
})

test('users without PUBLISH capability have no publish action', async ({ page }) => {
  await mockWorkspace(page, { hasConfigDraft: false, gallery: draftGallery, capabilities: ['GALLERY_READ', 'PHOTO_READ', 'PHOTO_WRITE', 'CONFIG_READ', 'CONFIG_WRITE'] })
  await page.goto(`/app/galleries/${GALLERY_ID}`)
  await expect(page.getByRole('button', { name: '发布相册' })).toHaveCount(0)
})

test('first upload enables publishing without a page reload', async ({ page }) => {
  const data = await mockWorkspace(page, { hasConfigDraft: false, gallery: { ...draftGallery, photoCount: 0 } })
  await page.goto(`/app/galleries/${GALLERY_ID}`)
  const publish = page.getByRole('button', { name: '发布相册', exact: true })
  await expect(publish).toBeDisabled()
  await page.locator('input[type="file"]').setInputFiles([
    { name: 'e2e.png', mimeType: 'image/png', buffer: Buffer.from('a-png-bytes') }
  ])
  await expect(publish).toBeEnabled()
  await publish.click()
  await expect(page.getByRole('dialog', { name: '分享相册' })).toBeVisible()
  await page.getByRole('dialog', { name: '分享相册' }).getByRole('button', { name: '关闭', exact: true }).click()
  expect(data.calls()).toEqual(['put-config', 'config-publish', 'gallery-publish'])
  await expect(page.getByRole('button', { name: '分享', exact: true })).toBeVisible()
})

test('retrying a lost upload receipt reuses its key and only resends the unconfirmed photo', async ({ page }) => {
  await mockWorkspace(page, { hasConfigDraft: true })
  const attempts = { first: [] as string[], second: [] as string[] }
  await page.route(new RegExp(`/api/galleries/${GALLERY_ID}/photos$`), async route => {
    const request = route.request()
    if (request.method() !== 'POST') return route.fallback()
    const file = request.postDataBuffer()!.includes('first-image') ? 'first' : 'second'
    attempts[file].push(request.headers()['idempotency-key'])
    if (file === 'first' && attempts.first.length === 1) return route.abort('connectionreset')
    return route.fallback()
  })
  await page.goto(`/app/galleries/${GALLERY_ID}`)
  const files = ['first-image', 'second-image'].map(content => ({
    name: 'camera.png', mimeType: 'image/png', buffer: Buffer.from(content)
  }))
  await page.locator('input[type="file"]').setInputFiles(files)
  const retry = page.getByRole('button', { name: '重试上传' })
  await retry.click()
  await expect(page.getByText('已加入队列 1 张照片，正在后台处理。')).toBeVisible()
  expect(attempts.first).toHaveLength(2)
  expect(attempts.second).toHaveLength(1)
  expect(attempts.first[0]).toBeTruthy()
  expect(attempts.first[1]).toBe(attempts.first[0])
  expect(attempts.second[0]).not.toBe(attempts.first[0])
  await page.locator('input[type="file"]').setInputFiles(files[0])
  await expect.poll(() => attempts.first.length).toBe(3)
  expect(attempts.first[2]).not.toBe(attempts.first[0])
})

test('all valid photos in a selection larger than 50 reach the upload queue', async ({ page }) => {
  await mockWorkspace(page, { hasConfigDraft: true })
  const keys: string[] = []
  page.on('request', request => {
    if (request.method() === 'POST' && new URL(request.url()).pathname.endsWith('/photos')) {
      keys.push(request.headers()['idempotency-key'])
    }
  })
  await page.goto(`/app/galleries/${GALLERY_ID}`)
  await page.locator('input[type="file"]').setInputFiles(Array.from({ length: 51 }, (_, index) => ({
    name: `photo-${index}.png`, mimeType: 'image/png', buffer: Buffer.from(`image-${index}`)
  })))
  await expect.poll(() => keys.length, { timeout: 7000 }).toBe(51)
  expect(new Set(keys).size).toBe(51)
  await expect(page.getByText('已加入队列 51 张照片，正在后台处理。')).toBeVisible()
})

test('invalid selected files remain visible until the user clears the notice', async ({ page }) => {
  await mockWorkspace(page, { hasConfigDraft: true })
  await page.goto(`/app/galleries/${GALLERY_ID}`)
  await page.locator('input[type="file"]').setInputFiles([
    { name: 'valid.png', mimeType: 'image/png', buffer: Buffer.from('image') },
    { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('notes') },
    { name: 'archive.pdf', mimeType: 'application/pdf', buffer: Buffer.from('pdf') }
  ])
  await page.getByText('2 个文件未上传', { exact: true }).click({ timeout: 3000 })
  await expect(page.getByText('notes.txt 不是支持的 JPG、PNG 或 WebP 图片', { exact: true })).toBeVisible()
  await expect(page.getByText('archive.pdf 不是支持的 JPG、PNG 或 WebP 图片')).toBeVisible()
  await expect(page.getByText('已加入队列 1 张照片，正在后台处理。')).toBeVisible()
  await page.getByRole('button', { name: '清除未上传文件提醒' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByText('2 个文件未上传', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: '照片 1' })).toBeFocused()
})

test('unconfirmed photos can be retried or dismissed individually', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await mockWorkspace(page, { hasConfigDraft: true })
  const attempts = { first: [] as string[], second: [] as string[] }
  await page.route(new RegExp(`/api/galleries/${GALLERY_ID}/photos$`), async route => {
    const request = route.request()
    if (request.method() !== 'POST') return route.fallback()
    const file = request.postDataBuffer()!.includes('first-image') ? 'first' : 'second'
    attempts[file].push(request.headers()['idempotency-key'])
    if (attempts[file].length === 1) return route.abort('connectionreset')
    return route.fallback()
  })
  await page.goto(`/app/galleries/${GALLERY_ID}`)
  await page.locator('input[type="file"]').setInputFiles([
    { name: 'first.png', mimeType: 'image/png', buffer: Buffer.from('first-image') },
    { name: 'second.png', mimeType: 'image/png', buffer: Buffer.from('second-image') }
  ])
  await expect(page.getByText('已加入队列 0 张，2 张未确认上传，请查看明细。')).toBeVisible({ timeout: 3000 })
  await page.getByText('2 张照片未确认上传', { exact: true }).click()
  await expect(page.getByText('忽略提醒不会删除已上传的照片；重新选择文件上传可能产生重复。')).toBeVisible({ timeout: 3000 })
  await page.screenshot({ path: testInfo.outputPath('upload-feedback-mobile.png'), fullPage: true })
  await page.getByRole('button', { name: '重试上传 first.png' }).click()
  await expect(page.getByText('1 张照片未确认上传', { exact: true })).toBeVisible()
  await expect.poll(() => attempts.first.length).toBe(2)
  expect(attempts.first[1]).toBe(attempts.first[0])
  expect(attempts.second).toHaveLength(1)
  await page.getByRole('button', { name: '忽略 second.png 的上传提醒' }).click()
  await expect(page.getByText('1 张照片未确认上传', { exact: true })).toHaveCount(0)
})

test('leaving during an upload requires confirmation and a dropped file is not silently ignored', async ({ page }) => {
  await mockWorkspace(page, { hasConfigDraft: true })
  let releaseUploads!: () => void
  const pendingUploads = new Promise<void>(resolve => { releaseUploads = resolve })
  let started = 0
  await page.route(new RegExp(`/api/galleries/${GALLERY_ID}/photos$`), async route => {
    if (route.request().method() !== 'POST') return route.fallback()
    started++
    await pendingUploads
    return route.fallback()
  })
  try {
    await page.goto(`/app/galleries/${GALLERY_ID}`)
    await page.locator('input[type="file"]').setInputFiles(Array.from({ length: 4 }, (_, index) => ({
      name: `photo-${index}.png`, mimeType: 'image/png', buffer: Buffer.from('image')
    })))
    await expect.poll(() => started).toBe(3)
    const transfer = await page.evaluateHandle(() => {
      const data = new DataTransfer()
      data.items.add(new File(['extra'], 'extra.png', { type: 'image/png' }))
      return data
    })
    await page.getByRole('button', { name: '上传照片' }).dispatchEvent('drop', { dataTransfer: transfer })
    await expect(page.getByText('照片正在上传，请等待完成后再添加。')).toBeVisible({ timeout: 3000 })
    let confirmation = ''
    page.once('dialog', async dialog => { confirmation = dialog.message(); await dialog.dismiss() })
    await page.getByRole('link', { name: '我的空间' }).click()
    await expect.poll(() => confirmation, { timeout: 3000 }).toContain('照片仍在上传')
    await expect(page).toHaveURL(new RegExp(`/app/galleries/${GALLERY_ID}$`))
    page.once('dialog', dialog => dialog.accept())
    await page.getByRole('link', { name: '我的空间' }).click()
    await expect(page).toHaveURL(/\/$/)
  } finally {
    releaseUploads()
  }
})

test('cancelling logout during upload keeps the session and queue intact', async ({ page }) => {
  await mockWorkspace(page, { hasConfigDraft: true })
  let releaseUpload!: () => void
  const pendingUpload = new Promise<void>(resolve => { releaseUpload = resolve })
  let started = false
  let logoutCalls = 0
  await page.route('**/api/auth/logout', route => { logoutCalls++; return route.fulfill({ status: 204 }) })
  await page.route(new RegExp(`/api/galleries/${GALLERY_ID}/photos$`), async route => {
    if (route.request().method() !== 'POST') return route.fallback()
    started = true
    await pendingUpload
    return route.fallback()
  })
  try {
    await page.goto(`/app/galleries/${GALLERY_ID}`)
    await page.locator('input[type="file"]').setInputFiles({
      name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from('image')
    })
    await expect.poll(() => started).toBe(true)
    let confirmation = ''
    page.once('dialog', async dialog => { confirmation = dialog.message(); await dialog.dismiss() })
    await page.getByRole('button', { name: '账户菜单' }).click()
    await page.getByRole('button', { name: '退出登录' }).click()
    await expect.poll(() => confirmation, { timeout: 3000 }).toContain('照片仍在上传')
    expect(logoutCalls).toBe(0)
    await expect(page).toHaveURL(new RegExp(`/app/galleries/${GALLERY_ID}$`))
  } finally {
    releaseUpload()
  }
})

test('changing albums stops the old queue and preserves a new upload', async ({ page }) => {
  await mockWorkspace(page, { hasConfigDraft: true })
  const otherGalleryId = '33333333-3333-4333-8333-333333333333'
  let releaseOld!: () => void
  let releaseNew!: () => void
  const oldPending = new Promise<void>(resolve => { releaseOld = resolve })
  const newPending = new Promise<void>(resolve => { releaseNew = resolve })
  let oldStarted = 0
  let newStarted = 0
  await page.route(new RegExp(`/api/galleries/${GALLERY_ID}/photos$`), async route => {
    if (route.request().method() !== 'POST') return route.fallback()
    oldStarted++
    await oldPending
    return route.fallback()
  })
  await page.route(new RegExp(`/api/galleries/${otherGalleryId}$`), route =>
    route.fulfill({ json: { ...draftGallery, id: otherGalleryId, name: '第二个相册' } }))
  await page.route(new RegExp(`/api/galleries/${otherGalleryId}/photos$`), async route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: [{ ...readyPhoto, galleryId: otherGalleryId }] })
    newStarted++
    await newPending
    return route.fulfill({ status: 202, json: { items: [{ accepted: true, photoId: 'new-photo', taskId: 'new-task' }] } })
  })
  try {
    await page.goto(`/app/galleries/${GALLERY_ID}`)
    await page.locator('input[type="file"]').setInputFiles(Array.from({ length: 4 }, (_, index) => ({
      name: `old-${index}.png`, mimeType: 'image/png', buffer: Buffer.from('image')
    })))
    await expect.poll(() => oldStarted).toBe(3)
    page.once('dialog', dialog => dialog.accept())
    await page.evaluate(async id => {
      const app = (document.querySelector('#app') as HTMLElement & { __vue_app__: { config: { globalProperties: { $router: { push: (path: string) => Promise<unknown> } } } } }).__vue_app__
      await app.config.globalProperties.$router.push(`/galleries/${id}`)
    }, otherGalleryId)
    await expect(page.getByRole('heading', { name: '第二个相册' })).toBeVisible()
    await page.locator('input[type="file"]').setInputFiles({ name: 'new.png', mimeType: 'image/png', buffer: Buffer.from('new') })
    await expect.poll(() => newStarted, { timeout: 3000 }).toBe(1)
    releaseOld()
    await page.waitForTimeout(500)
    expect(oldStarted).toBe(3)
    await expect(page.getByRole('button', { name: '上传照片' })).toHaveAttribute('aria-disabled', 'true')
    releaseNew()
    await expect(page.getByText('已加入队列 1 张照片，正在后台处理。')).toBeVisible()
  } finally {
    releaseOld()
    releaseNew()
  }
})

test('returning to an album does not revive the previous visit’s upload result', async ({ page }) => {
  await mockWorkspace(page, { hasConfigDraft: true })
  const otherGalleryId = '33333333-3333-4333-8333-333333333333'
  let releaseUploads!: () => void
  const pendingUploads = new Promise<void>(resolve => { releaseUploads = resolve })
  let started = 0
  let completed = 0
  await page.route(new RegExp(`/api/galleries/${GALLERY_ID}/photos$`), async route => {
    if (route.request().method() !== 'POST') return route.fallback()
    started++
    await pendingUploads
    completed++
    return route.fallback()
  })
  await page.route(new RegExp(`/api/galleries/${otherGalleryId}$`), route =>
    route.fulfill({ json: { ...draftGallery, id: otherGalleryId, name: '第二个相册' } }))
  await page.route(new RegExp(`/api/galleries/${otherGalleryId}/photos$`), route => route.fulfill({ json: [] }))
  async function changeAlbum(id: string) {
    await page.evaluate(async target => {
      const app = (document.querySelector('#app') as HTMLElement & { __vue_app__: { config: { globalProperties: { $router: { push: (path: string) => Promise<unknown> } } } } }).__vue_app__
      await app.config.globalProperties.$router.push(`/galleries/${target}`)
    }, id)
  }
  try {
    await page.goto(`/app/galleries/${GALLERY_ID}`)
    await page.locator('input[type="file"]').setInputFiles(Array.from({ length: 4 }, (_, index) => ({
      name: `old-${index}.png`, mimeType: 'image/png', buffer: Buffer.from('image')
    })))
    await expect.poll(() => started).toBe(3)
    page.once('dialog', dialog => dialog.accept())
    await changeAlbum(otherGalleryId)
    await changeAlbum(GALLERY_ID)
    await expect(page.getByRole('heading', { name: '首发布空间' })).toBeVisible()
    await page.evaluate(() => {
      const messages: string[] = []
      ;(window as unknown as { uploadToastLog: string[] }).uploadToastLog = messages
      new MutationObserver(() => {
        document.querySelectorAll('.toast-message').forEach(node => messages.push(node.textContent || ''))
      }).observe(document.body, { childList: true, subtree: true })
    })
    releaseUploads()
    await expect.poll(() => completed).toBe(3)
    await page.waitForTimeout(3000)
    const messages = await page.evaluate(() => (window as unknown as { uploadToastLog: string[] }).uploadToastLog)
    expect(messages).not.toContain('已加入队列 3 张照片，正在后台处理。')
    expect(started).toBe(3)
  } finally {
    releaseUploads()
  }
})

test('unconfirmed uploads warn before leaving and can be explicitly dismissed', async ({ page }) => {
  await mockWorkspace(page, { hasConfigDraft: true })
  await page.route(new RegExp(`/api/galleries/${GALLERY_ID}/photos$`), route =>
    route.request().method() === 'POST' ? route.abort('connectionreset') : route.fallback())
  await page.goto(`/app/galleries/${GALLERY_ID}`)
  await page.locator('input[type="file"]').setInputFiles({ name: 'shore.png', mimeType: 'image/png', buffer: Buffer.from('image') })
  await page.getByText('1 张照片未确认上传', { exact: true }).click()
  expect(await page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })))).toBe(true)
  let confirmation = ''
  page.once('dialog', async dialog => { confirmation = dialog.message(); await dialog.dismiss() })
  await page.getByRole('link', { name: '我的空间' }).click()
  expect(confirmation).toContain('未确认上传')
  await expect(page).toHaveURL(new RegExp(`/app/galleries/${GALLERY_ID}$`))
  await page.getByRole('button', { name: '忽略 shore.png 的上传提醒' }).click()
  expect(await page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })))).toBe(false)
  await page.getByRole('link', { name: '我的空间' }).click()
  await expect(page).toHaveURL(/\/$/)
})

test('leaving warns about both an active upload and earlier unconfirmed files', async ({ page }) => {
  await mockWorkspace(page, { hasConfigDraft: true })
  let releaseUpload!: () => void
  const pendingUpload = new Promise<void>(resolve => { releaseUpload = resolve })
  let attempts = 0
  await page.route(new RegExp(`/api/galleries/${GALLERY_ID}/photos$`), async route => {
    if (route.request().method() !== 'POST') return route.fallback()
    attempts++
    if (attempts === 1) return route.abort('connectionreset')
    await pendingUpload
    return route.fallback()
  })
  try {
    await page.goto(`/app/galleries/${GALLERY_ID}`)
    await page.locator('input[type="file"]').setInputFiles({ name: 'first.png', mimeType: 'image/png', buffer: Buffer.from('first') })
    await expect(page.getByText('1 张照片未确认上传', { exact: true })).toBeVisible()
    await page.locator('input[type="file"]').setInputFiles({ name: 'second.png', mimeType: 'image/png', buffer: Buffer.from('second') })
    await expect.poll(() => attempts).toBe(2)
    let confirmation = ''
    page.once('dialog', async dialog => { confirmation = dialog.message(); await dialog.dismiss() })
    await page.getByRole('link', { name: '我的空间' }).click()
    expect(confirmation).toContain('照片仍在上传')
    expect(confirmation).toContain('未确认上传')
    await expect(page).toHaveURL(new RegExp(`/app/galleries/${GALLERY_ID}$`))
  } finally {
    releaseUpload()
  }
})

test('upload issues remain available when refreshing the album fails', async ({ page }) => {
  await mockWorkspace(page, { hasConfigDraft: true })
  let uploadAttempted = false
  await page.route(new RegExp(`/api/galleries/${GALLERY_ID}$`), route =>
    uploadAttempted ? route.fulfill({ status: 503, json: { message: '相册暂时无法加载' } }) : route.fallback())
  await page.route(new RegExp(`/api/galleries/${GALLERY_ID}/photos$`), route => {
    if (route.request().method() !== 'POST') return route.fallback()
    uploadAttempted = true
    return route.abort('connectionreset')
  })
  await page.goto(`/app/galleries/${GALLERY_ID}`)
  await page.locator('input[type="file"]').setInputFiles([
    { name: 'shore.png', mimeType: 'image/png', buffer: Buffer.from('image') },
    { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('notes') }
  ])
  await expect(page.getByRole('heading', { name: '加载相册失败' })).toBeVisible()
  await page.getByText('1 个文件未上传', { exact: true }).click({ timeout: 3000 })
  await expect(page.getByText('notes.txt 不是支持的 JPG、PNG 或 WebP 图片', { exact: true })).toBeVisible()
  await page.getByText('1 张照片未确认上传', { exact: true }).click()
  await expect(page.getByText(/shore.png · 网络连接异常/)).toBeVisible()
  await page.getByRole('button', { name: '清除未上传文件提醒' }).click()
  await page.getByRole('button', { name: '忽略 shore.png 的上传提醒' }).click()
  await expect(page.getByText('1 张照片未确认上传', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: '加载相册失败' })).toBeFocused()
})

test('same-named failures have distinct actions and keep keyboard focus', async ({ page }) => {
  await mockWorkspace(page, { hasConfigDraft: true })
  await page.route(new RegExp(`/api/galleries/${GALLERY_ID}/photos$`), route =>
    route.request().method() === 'POST' ? route.abort('connectionreset') : route.fallback())
  await page.goto(`/app/galleries/${GALLERY_ID}`)
  const images = await page.evaluate(() => ['red', 'blue'].map(color => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 4
    const context = canvas.getContext('2d')!
    context.fillStyle = color
    context.fillRect(0, 0, 4, 4)
    return canvas.toDataURL('image/png').split(',')[1]
  }))
  await page.locator('input[type="file"]').setInputFiles([
    { name: 'camera.png', mimeType: 'image/png', buffer: Buffer.from(images[0], 'base64') },
    { name: 'camera.png', mimeType: 'image/png', buffer: Buffer.from(images[1], 'base64') }
  ])
  await page.getByText('2 张照片未确认上传', { exact: true }).click()
  const first = page.getByRole('button', { name: '忽略 camera.png 的上传提醒，第 1 项' })
  const second = page.getByRole('button', { name: '忽略 camera.png 的上传提醒，第 2 项' })
  await expect(first).toBeVisible({ timeout: 3000 })
  await expect(second).toBeVisible()
  await expect(page.getByText(/^第 1 项 ·/)).toBeVisible()
  await expect(page.getByText(/^第 2 项 ·/)).toBeVisible()
  const firstPreview = page.getByRole('img', { name: '第 1 项照片预览' })
  const secondPreview = page.getByRole('img', { name: '第 2 项照片预览' })
  await expect(firstPreview).toBeVisible()
  await expect(secondPreview).toBeVisible()
  await expect.poll(() => firstPreview.evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  expect(await firstPreview.getAttribute('src')).not.toBe(await secondPreview.getAttribute('src'))
  await expect(firstPreview).toHaveCSS('object-fit', 'contain')
  await first.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: '重试上传 camera.png，第 1 项' })).toBeFocused()
  await page.getByRole('button', { name: '忽略 camera.png 的上传提醒，第 1 项' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: '照片 1' })).toBeFocused()
})

test('unconfirmed files retain their selection order and original positions', async ({ page }) => {
  await mockWorkspace(page, { hasConfigDraft: true })
  await page.route(new RegExp(`/api/galleries/${GALLERY_ID}/photos$`), async route => {
    if (route.request().method() !== 'POST') return route.fallback()
    const body = route.request().postDataBuffer()!
    if (body.includes('second-file')) {
      await new Promise(resolve => setTimeout(resolve, 250))
      return route.abort('connectionreset')
    }
    if (body.includes('third-file')) return route.abort('connectionreset')
    return route.fallback()
  })
  await page.goto(`/app/galleries/${GALLERY_ID}`)
  await page.locator('input[type="file"]').setInputFiles([
    { name: 'first.png', mimeType: 'image/png', buffer: Buffer.from('first-file') },
    { name: 'second.png', mimeType: 'image/png', buffer: Buffer.from('second-file') },
    { name: 'third.png', mimeType: 'image/png', buffer: Buffer.from('third-file') }
  ])
  await page.getByText('2 张照片未确认上传', { exact: true }).click()
  const rows = page.locator('.upload-failures li')
  await expect(rows.nth(0)).toContainText('second.png')
  await expect(rows.nth(0)).toContainText('选择时第 2 张')
  await expect(rows.nth(1)).toContainText('third.png')
  await expect(rows.nth(1)).toContainText('选择时第 3 张')
})

test('unconfirmed upload notices remain accessible after a session expires', async ({ page }) => {
  await mockWorkspace(page, { hasConfigDraft: true })
  let uploadAttempted = false
  await page.route(new RegExp(`/api/galleries/${GALLERY_ID}$`), route =>
    uploadAttempted ? route.fulfill({ status: 401, json: { message: '请先登录' } }) : route.fallback())
  await page.route(new RegExp(`/api/galleries/${GALLERY_ID}/photos$`), route => {
    if (route.request().method() !== 'POST') return route.fallback()
    uploadAttempted = true
    return route.abort('connectionreset')
  })
  await page.goto(`/app/galleries/${GALLERY_ID}`)
  page.once('dialog', dialog => dialog.dismiss())
  await page.locator('input[type="file"]').setInputFiles([
    { name: 'shore.png', mimeType: 'image/png', buffer: Buffer.from('image') },
    { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('notes') }
  ])
  await expect(page.getByRole('heading', { name: '请先登录' })).toBeVisible()
  await page.getByText('1 个文件未上传', { exact: true }).click({ timeout: 3000 })
  await expect(page.getByText('notes.txt 不是支持的 JPG、PNG 或 WebP 图片', { exact: true })).toBeVisible()
  await page.getByText('1 张照片未确认上传', { exact: true }).click()
  await expect(page.getByRole('button', { name: '重试上传', exact: true })).toBeDisabled()
  await page.getByRole('button', { name: '忽略 shore.png 的上传提醒' }).click()
  await expect(page.getByText('1 张照片未确认上传', { exact: true })).toHaveCount(0)
})

test('focus follows the last retry into the album error screen', async ({ page }) => {
  await mockWorkspace(page, { hasConfigDraft: true })
  let attempts = 0
  await page.route(new RegExp(`/api/galleries/${GALLERY_ID}$`), route =>
    attempts >= 2 ? route.fulfill({ status: 503, json: { message: '相册暂时无法加载' } }) : route.fallback())
  await page.route(new RegExp(`/api/galleries/${GALLERY_ID}/photos$`), async route => {
    if (route.request().method() !== 'POST') return route.fallback()
    attempts++
    if (attempts === 2) await new Promise(resolve => setTimeout(resolve, 200))
    return route.abort('connectionreset')
  })
  await page.goto(`/app/galleries/${GALLERY_ID}`)
  await page.locator('input[type="file"]').setInputFiles({ name: 'shore.png', mimeType: 'image/png', buffer: Buffer.from('image') })
  await page.getByText('1 张照片未确认上传', { exact: true }).click()
  await page.getByRole('button', { name: '重试上传 shore.png' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: '照片 1' })).toBeFocused()
  await expect(page.getByRole('heading', { name: '加载相册失败' })).toBeFocused()
})

test('focus follows a remaining upload action into the album error screen', async ({ page }) => {
  await mockWorkspace(page, { hasConfigDraft: true })
  let attempts = 0
  await page.route(new RegExp(`/api/galleries/${GALLERY_ID}$`), route =>
    attempts >= 3 ? route.fulfill({ status: 503, json: { message: '相册暂时无法加载' } }) : route.fallback())
  await page.route(new RegExp(`/api/galleries/${GALLERY_ID}/photos$`), async route => {
    if (route.request().method() !== 'POST') return route.fallback()
    attempts++
    if (attempts === 3) await new Promise(resolve => setTimeout(resolve, 200))
    return route.abort('connectionreset')
  })
  await page.goto(`/app/galleries/${GALLERY_ID}`)
  await page.locator('input[type="file"]').setInputFiles([
    { name: 'first.png', mimeType: 'image/png', buffer: Buffer.from('first') },
    { name: 'second.png', mimeType: 'image/png', buffer: Buffer.from('second') }
  ])
  await page.getByText('2 张照片未确认上传', { exact: true }).click()
  await page.getByRole('button', { name: '重试上传 first.png' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: '忽略 second.png 的上传提醒' })).toBeFocused()
  await expect(page.getByRole('heading', { name: '加载相册失败' })).toBeFocused()
})

test('keyboard focus returns to the visible pinned toolbar after a bulk retry', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 600 })
  await mockWorkspace(page, { hasConfigDraft: true })
  await page.route(new RegExp(`/api/galleries/${GALLERY_ID}/photos$`), route =>
    route.request().method() === 'POST' ? route.abort('connectionreset') : route.fallback())
  await page.goto(`/app/galleries/${GALLERY_ID}`)
  await page.locator('input[type="file"]').setInputFiles(Array.from({ length: 10 }, (_, index) => ({
    name: `photo-${index}.png`, mimeType: 'image/png', buffer: Buffer.from('image')
  })))
  await page.getByText('10 张照片未确认上传', { exact: true }).click()
  const retry = page.getByRole('button', { name: '重试上传', exact: true })
  await retry.scrollIntoViewIfNeeded()
  const returnButton = page.getByRole('button', { name: '返回相册操作' })
  await expect(returnButton).toBeVisible()
  await retry.focus()
  await page.keyboard.press('Enter')
  await expect.poll(() => page.evaluate(() => {
    const focused = document.activeElement as HTMLElement | null
    return focused?.id === 'workspace-photos-title' || focused?.getAttribute('aria-label') === '返回相册操作'
  })).toBe(true)
  await expect(page.locator(':focus')).toBeVisible()
})

test('an incomplete upload receipt offers retry without leaving a queued task', async ({ page }) => {
  await mockWorkspace(page, { hasConfigDraft: true })
  await page.route(new RegExp(`/api/galleries/${GALLERY_ID}/photos$`), route =>
    route.request().method() === 'POST' ? route.fulfill({ status: 202, json: { items: [] } }) : route.fallback())
  await page.goto(`/app/galleries/${GALLERY_ID}`)
  await page.locator('input[type="file"]').setInputFiles({
    name: 'shore.png', mimeType: 'image/png', buffer: Buffer.from('image')
  })
  await expect(page.getByRole('button', { name: '重试上传' })).toBeEnabled()
  await page.getByText('1 张照片未确认上传', { exact: true }).click()
  await expect(page.getByText('shore.png · 未收到完整的上传回执，请重试。')).toBeVisible()
  await page.getByText('上传进度与记录', { exact: true }).click()
  await expect(page.locator('.task-panel .summary-chip.queued strong')).toHaveText('0')
  await expect(page.locator('.task-panel .task-item')).toHaveCount(0)
})

test('the task list recovers when the first refresh after uploading fails', async ({ page }) => {
  await mockWorkspace(page, { hasConfigDraft: true, gallery: { ...draftGallery, photoCount: 0 } })
  let uploaded = false
  let failedRead = false
  await page.route(new RegExp(`/api/galleries/${GALLERY_ID}/photos$`), route => {
    if (route.request().method() === 'POST') uploaded = true
    return route.fallback()
  })
  await page.route('**/api/galleries/*/photo-tasks**', route => {
    if (!uploaded) return route.fallback()
    if (!failedRead) {
      failedRead = true
      return route.fulfill({ status: 503, json: { message: '暂时无法读取队列' } })
    }
    return route.fulfill({ json: { items: [{ id: 'task-1', filename: 'shore.png', status: 'SUCCEEDED' }] } })
  })
  await page.goto(`/app/galleries/${GALLERY_ID}`)
  await page.locator('input[type="file"]').setInputFiles({
    name: 'shore.png', mimeType: 'image/png', buffer: Buffer.from('image')
  })
  await expect(page.getByText('已加入队列 1 张照片，正在后台处理。')).toBeVisible()
  await page.getByText('上传进度与记录', { exact: true }).click()
  await expect(page.locator('.task-panel .task-item')).toContainText('shore.png', { timeout: 8000 })
})

test('publishing becomes available when the first photo finishes while another is still processing', async ({ page }) => {
  await mockWorkspace(page, { hasConfigDraft: true, gallery: { ...draftGallery, photoCount: 0 } })
  let taskReads = 0
  let uploadCount = 0
  let ready = false
  let releaseFirstRead!: () => void
  const firstRead = new Promise<void>(resolve => { releaseFirstRead = resolve })
  const secondPhoto = { ...readyPhoto, id: 'photo-2', status: 'PROCESSING', sortOrder: 1 }
  await page.route('**/api/galleries/*/photo-tasks**', async route => {
    if (++taskReads === 1) {
      await firstRead
      return route.fulfill({ json: { items: [], summary: {} } })
    }
    ready = taskReads > 2
    return route.fulfill({ json: {
      items: [
        { id: 'task-1', photoId: 'photo-1', filename: 'first.png', status: ready ? 'SUCCEEDED' : 'PROCESSING' },
        { id: 'task-2', photoId: 'photo-2', filename: 'second.png', status: 'PROCESSING' }
      ],
      summary: { processing: ready ? 1 : 2, succeeded: ready ? 1 : 0 }
    } })
  })
  await page.route(new RegExp(`/api/galleries/${GALLERY_ID}/photos$`), route => {
    if (route.request().method() === 'POST') {
      const number = ++uploadCount
      return route.fulfill({ status: 202, json: { items: [{ accepted: true, photoId: `photo-${number}`, taskId: `task-${number}` }] } })
    }
    return route.fulfill({ json: uploadCount ? [{ ...readyPhoto, status: ready ? 'READY' : 'PROCESSING' }, secondPhoto] : [] })
  })
  await page.route('**/api/galleries/*/publish-readiness', route => route.fulfill({ json: {
    galleryStatus: 'DRAFT', readyPhotoCount: ready ? 1 : 0, galleryPublishable: ready, configDraftChanged: false,
    blockers: ready ? [] : [{ code: 'NO_READY_PHOTOS', message: '照片处理中' }]
  } }))
  await page.goto(`/app/galleries/${GALLERY_ID}`)
  await expect.poll(() => taskReads).toBe(1)
  const publish = page.getByRole('button', { name: '发布相册', exact: true })
  await expect(publish).toBeDisabled()
  try {
    await page.locator('input[type="file"]').setInputFiles(['first.png', 'second.png'].map(name => ({
      name, mimeType: 'image/png', buffer: Buffer.from('png-data')
    })))
    await expect.poll(() => uploadCount).toBe(2)
    await expect(page.getByText('已加入处理队列', { exact: true })).toBeVisible()
  } finally { releaseFirstRead() }
  await expect(publish).toBeEnabled({ timeout: 12_000 })
})

test('private publication opens sharing and can create and reuse a visitor link', async ({ page }) => {
  await mockWorkspace(page, { hasConfigDraft: true, gallery: { ...draftGallery, visibility: 'PRIVATE' } })
  let created = 0
  await page.route('**/api/galleries/*/share-links', route => {
    if (route.request().method() === 'POST') {
      created++
      expect(Date.parse(route.request().postDataJSON().expiresAt) - Date.now()).toBeGreaterThan(29 * 86_400_000)
      return route.fulfill({ status: 201, json: { id: 'link-1', rawToken: 'visitor-token' } })
    }
    const legacy = { id: 'legacy-link', status: 'ACTIVE', expiresAt: null }
    return route.fulfill({ json: created ? [legacy, {
      id: 'link-1', status: 'ACTIVE', expiresAt: null, shortUrl: 'https://example.test/s/album-link'
    }] : [legacy] })
  })
  await page.route('**/api/share-links/link-1/short-url', route => route.fulfill({ json: {
    shortCode: 'album-link', shortUrl: 'https://example.test/s/album-link'
  } }))
  await page.goto(`/app/galleries/${GALLERY_ID}`)
  await page.getByRole('button', { name: '发布相册', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '分享相册' })
  await dialog.getByRole('button', { name: '生成分享链接' }).click()
  await expect(dialog.getByRole('textbox', { name: '相册链接' })).toHaveValue('https://example.test/s/album-link')
  await page.reload()
  await page.getByRole('button', { name: '分享', exact: true }).click()
  await expect(dialog.getByRole('button', { name: '复制链接' })).toBeEnabled()
  expect(created).toBe(1)
})

test('preview opens the authorized album in a tab that has no opener', async ({ page, context }) => {
  await mockWorkspace(page, { hasConfigDraft: true })
  await page.route('**/api/galleries/*/preview-token', route => route.fulfill({ json: {
    token: 'creator-preview-token', expiresAt: '2026-11-23T12:00:00Z'
  } }))
  await context.route('**/g/first-publish?preview=creator-preview-token', route => route.fulfill({
    contentType: 'text/html; charset=utf-8', body: '<h1>访客相册预览</h1>'
  }))
  await page.goto(`/app/galleries/${GALLERY_ID}`)
  const openedPage = context.waitForEvent('page')
  await page.getByRole('button', { name: '预览相册' }).click()
  const popup = await openedPage
  await expect(popup.getByRole('heading', { name: '访客相册预览' })).toBeVisible()
  expect(await popup.evaluate(() => window.opener)).toBeNull()
  await expect(page.getByText('浏览器拦截了新窗口', { exact: false })).toHaveCount(0)
})

test('gallery retry after config succeeds does not publish another config version', async ({ page }) => {
  const data = await mockWorkspace(page, { hasConfigDraft: false })
  let galleryAttempts = 0
  await page.route(new RegExp(`/api/galleries/${GALLERY_ID}/publish$`), async route => {
    galleryAttempts++
    if (galleryAttempts === 1) {
      await route.fulfill({ status: 500, json: { message: '服务暂时不可用' } })
      return
    }
    await route.fallback()
  })
  await page.goto(`/app/galleries/${GALLERY_ID}`)
  await page.getByRole('button', { name: '发布相册', exact: true }).click()
  await expect(page.getByRole('alert').filter({ hasText: /配置版本 v1 已生效，相册发布失败/ })).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('button', { name: '刷新发布状态' }).click()
  await page.getByRole('button', { name: '发布相册', exact: true }).click()
  await expect(page.getByRole('dialog', { name: '分享相册' })).toBeVisible()
  expect(data.calls().filter(call => call === 'config-publish')).toHaveLength(1)
  expect(galleryAttempts).toBe(2)
})

test('a failed readiness refresh disables publishing until the status recovers', async ({ page }) => {
  const data = await mockWorkspace(page, { hasConfigDraft: true })
  await page.goto(`/app/galleries/${GALLERY_ID}`)
  const publish = page.getByRole('button', { name: '发布相册', exact: true })
  await expect(publish).toBeEnabled()
  let readinessUnavailable = true
  await page.route(new RegExp(`/api/galleries/${GALLERY_ID}/publish-readiness`), route => readinessUnavailable ? route.fulfill({ status: 503, json: { message: '状态服务暂时不可用' } }) : route.fallback())
  await page.getByRole('button', { name: '相册选项' }).click()
  await page.locator('.workspace-menu').getByRole('button', { name: '刷新发布状态' }).click()
  await expect(page.getByRole('alert').filter({ hasText: '状态服务暂时不可用' })).toBeVisible()
  await expect(publish).toBeDisabled()
  expect(data.calls()).toEqual([])
  readinessUnavailable = false
  await page.locator('.workspace-notice').getByRole('button', { name: '刷新发布状态' }).click()
  await expect(publish).toBeEnabled()
})

test('password draft can reach its access settings before publishing', async ({ page }) => {
  await mockWorkspace(page, { hasConfigDraft: true, gallery: { ...draftGallery, visibility: 'PASSWORD' } })
  await page.route(new RegExp(`/api/galleries/${GALLERY_ID}/publish-readiness`), route => route.fulfill({ json: { galleryStatus: 'DRAFT', readyPhotoCount: 1, galleryPublishable: false, configDraftChanged: false, blockers: [{ code: 'PASSWORD_REQUIRED', message: '请先设置展厅访问密码，再发布展厅。' }] } }))
  await page.route('**/api/galleries/*/share-links**', route => route.fulfill({ json: [] }))
  await page.goto(`/app/galleries/${GALLERY_ID}`)
  await expect(page.getByRole('button', { name: '发布相册', exact: true })).toBeDisabled()
  await page.getByRole('button', { name: '访问与分享设置' }).click()
  await expect(page.getByRole('dialog', { name: '相册访问设置' })).toBeVisible()
  await expect(page.getByLabel('相册访问密码')).toBeVisible()
})
