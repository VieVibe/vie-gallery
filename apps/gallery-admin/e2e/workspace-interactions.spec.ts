import { test, expect, type Page } from '@playwright/test'

const galleryId = '33333333-3333-4333-8333-333333333333'
const portrait = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="2400"><rect width="800" height="2400" fill="#c2d7cb"/></svg>')}`

async function mockWorkspace(page: Page, beforeOpen?: (page: Page) => Promise<void>, extraPhotos = 0) {
  const photos = [
    { id: 'photo-one', title: '第一张作品', status: 'READY', thumbnailUrl: portrait },
    { id: 'photo-two', title: '第二张作品', status: 'READY', thumbnailUrl: portrait },
    { id: 'photo-processing', title: '正在处理的作品', status: 'PROCESSING' },
    { id: 'photo-unavailable', title: '暂时失联的作品', status: 'READY', thumbnailUrl: '/unavailable-photo.png' },
    ...Array.from({ length: extraPhotos }, (_, i) => ({
      id: `extra-${i}`, title: `作品 ${i + 5}`, status: 'READY', thumbnailUrl: portrait
    }))
  ].map((photo, index) => ({ ...photo, galleryId, sortOrder: index, cover: index === 0, width: 800, height: 2400, byteSize: 204800 }))
  const orders: string[][] = []
  await page.route('**/unavailable-photo.png', route => route.fulfill({ status: 404, body: '' }))
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname
    if (path === '/api/auth/csrf') return route.fulfill({ json: { token: 'interaction-test' } })
    if (path === '/api/me') return route.fulfill({ json: {
      role: 'OWNER', capabilities: ['GALLERY_READ', 'PHOTO_READ', 'PHOTO_WRITE', 'CONFIG_READ', 'CONFIG_WRITE'],
      user: { displayName: '摄影师', email: 'creator@example.com' }, tenant: { name: '工作室' }
    } })
    if (path === `/api/galleries/${galleryId}`) return route.fulfill({ json: {
      id: galleryId, name: '交互检查', slug: 'interaction-test', visibility: 'PUBLIC', status: 'DRAFT', photoCount: photos.length
    } })
    if (path.endsWith('/photos')) return route.fulfill({ json: photos })
    if (path.endsWith('/photos/order')) {
      orders.push(route.request().postDataJSON().orderedPhotoIds)
      return route.fulfill({ status: 204 })
    }
    if (path.includes('/photo-tasks')) return route.fulfill({ json: { items: [], total: 0, summary: { queued: 0, processing: 0, failed: 0, succeeded: 0, cancelled: 0, cancelRequested: 0 } } })
    if (path.endsWith('/viewer-config')) return route.fulfill({ json: { configJson: '{"presetName":"minimal"}', schemaVersion: 1 } })
    if (path.endsWith('/publish-readiness')) return route.fulfill({ json: { galleryStatus: 'DRAFT', readyPhotoCount: 3, galleryPublishable: true, configDraftChanged: false, blockers: [] } })
    return route.fulfill({ json: {} })
  })
  await beforeOpen?.(page)
  await page.goto(`/app/galleries/${galleryId}`)
  await expect(page.locator('.photo-card')).toHaveCount(photos.length)
  return { orders }
}

test('retry refreshes the task queue even when an older read is still pending', async ({ page }) => {
  let readCount = 0
  let retried = false
  let releaseOlderRead!: () => void
  const olderRead = new Promise<void>(resolve => { releaseOlderRead = resolve })
  await mockWorkspace(page, async page => {
    await page.route('**/api/galleries/*/photo-tasks?**', async route => {
      const queued = retried
      if (++readCount === 2) await olderRead
      return route.fulfill({ json: {
        items: [{ id: 'task-one', filename: '失败照片.jpg', status: queued ? 'QUEUED' : 'FAILED', attempts: 1, maxAttempts: 3 }]
      } })
    })
    await page.route('**/api/photos/tasks/task-one/retry', async route => {
      retried = true
      await route.fulfill({ json: { id: 'task-one', status: 'QUEUED' } })
    })
  })
  const panel = page.locator('.task-panel')
  const disclosure = page.getByText('上传进度与记录', { exact: true })
  if (!(await panel.isVisible())) await disclosure.click()
  await panel.getByText('失败照片.jpg', { exact: true }).waitFor()
  await panel.getByTitle('刷新任务列表').click()
  await expect.poll(() => readCount).toBe(2)
  try {
    const retryResponse = page.waitForResponse(response => response.url().endsWith('/task-one/retry'))
    await panel.getByTitle('重试任务').click()
    await retryResponse
    await page.evaluate(() => new Promise(requestAnimationFrame))
  } finally {
    releaseOlderRead()
  }
  await expect(panel.getByRole('heading', { name: '排队中 · 1' })).toBeVisible({ timeout: 2500 })
})

test('task filters explain empty results and count every finished upload on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 })
  await mockWorkspace(page, async page => {
    await page.route('**/api/galleries/*/photo-tasks?**', route => route.fulfill({ json: { items: [
      { id: 'done', filename: '晨雾.jpg', status: 'SUCCEEDED' },
      { id: 'stopped', filename: '雨滴.jpg', status: 'CANCELLED' },
      { id: 'failed', filename: '山脊.jpg', status: 'FAILED', errorMessage: '文件读取失败' }
    ] } }))
  })
  await page.getByText('上传进度与记录', { exact: true }).click()
  const panel = page.locator('.task-panel')
  const active = panel.getByRole('button', { name: /^进行中/ })
  await active.click()
  await expect(panel.getByRole('status')).toContainText('没有进行中的任务')
  await expect(active).toHaveAttribute('aria-pressed', 'true')

  const finished = panel.getByRole('button', { name: /^已结束\s*3$/ })
  await finished.click()
  await expect(panel.locator('.task-item')).toHaveCount(3)
  const collapse = panel.getByRole('button', { name: '已结束 · 3' })
  await collapse.click()
  await expect(collapse).toHaveAttribute('aria-expanded', 'false')
  await expect(panel.getByText('雨滴.jpg')).toBeHidden()
  await panel.getByRole('button', { name: /^失败\s*1$/ }).click()
  await expect(panel.locator('.task-item')).toHaveCount(1)
  await expect(panel.getByText('文件读取失败')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  for (const button of await panel.getByRole('group', { name: '筛选上传记录' }).getByRole('button').all()) {
    expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  }
})

test('a failed upload still has a selectable request number when clipboard access is denied', async ({ page }) => {
  const requestId = 'upload-01-abcdef0123456789'
  await mockWorkspace(page, async page => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: () => Promise.reject(new Error('clipboard denied')) }
    }))
    await page.route('**/api/galleries/*/photo-tasks?**', route => route.fulfill({ json: { items: [
      { id: 'failed', filename: '山脊.jpg', status: 'FAILED', requestId }
    ] } }))
  })
  await page.getByText('上传进度与记录', { exact: true }).click()
  const task = page.locator('.task-item').filter({ hasText: '山脊.jpg' })
  await task.getByRole('button', { name: /复制/ }).click()
  const number = task.getByRole('textbox', { name: '请求编号' })
  await expect(number).toBeFocused()
  expect(await number.evaluate((input: HTMLInputElement) => input.value.slice(input.selectionStart!, input.selectionEnd!))).toBe(requestId)
  await expect(task.getByRole('status')).toContainText('手动复制')
})

test('a mobile creator can upload and return to the album actions from deep in a collection', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await mockWorkspace(page, undefined, 36)
  await page.locator('.photo-card').nth(24).scrollIntoViewIfNeeded()
  const upload = page.getByRole('button', { name: '上传照片', exact: true })
  await expect(upload).toBeInViewport({ ratio: 1 })
  const chooser = page.waitForEvent('filechooser')
  await upload.focus()
  await page.keyboard.press('Enter')
  await chooser
  const back = page.getByRole('button', { name: '返回相册操作', exact: true })
  await expect(back).toBeInViewport({ ratio: 1 })
  await back.focus()
  await page.keyboard.press('Enter')
  const title = page.getByRole('heading', { name: '交互检查' })
  await expect(title).toBeFocused()
  await expect(title).toBeInViewport()
  await expect(page.getByRole('link', { name: '设计与实时预览', exact: true })).toBeInViewport()
})

test('queued uploads retain a reachable sticky details entrance', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 })
  await mockWorkspace(page, async page => {
    await page.route('**/api/galleries/*/photo-tasks?**', route => route.fulfill({ json: {
      items: [{ id: 'waiting', filename: '排队照片.jpg', status: 'QUEUED' }],
      summary: { queued: 1, processing: 0, failed: 0, succeeded: 0, cancelled: 0, cancelRequested: 0 }
    } }))
  }, 36)
  await page.locator('.photo-card').nth(24).scrollIntoViewIfNeeded()
  const details = page.getByRole('button', { name: '1 项排队中 · 查看进度' })
  await expect(details).toBeInViewport()
  await details.click()
  await expect(page.locator('.task-panel').getByText('排队照片.jpg', { exact: true })).toBeInViewport()
})

test('a failed thumbnail has a fallback in both editing views', async ({ page }) => {
  await mockWorkspace(page)
  const card = page.locator('.photo-card').filter({ hasText: '暂时失联的作品' })
  await expect(card.getByText('缩略图不可用')).toBeVisible()
  await expect(card.locator('img')).toHaveCount(0)
  await page.getByRole('button', { name: '列表视图' }).click()
  const row = page.locator('.photo-list-row').filter({ hasText: '暂时失联的作品' })
  await expect(row.getByTitle('缩略图不可用')).toBeVisible()
  await expect(row.locator('img')).toHaveCount(0)
})

test('switching layouts preserves the search, status filter and selected photo', async ({ page }) => {
  await mockWorkspace(page)
  const ready = page.getByRole('button', { name: /^已就绪/ })
  const search = page.getByRole('searchbox', { name: '搜索照片标题' })
  await ready.click()
  await search.fill('张作品')
  await page.locator('.photo-card').first().getByRole('button', { name: '选中照片' }).click()

  await page.getByRole('button', { name: '列表视图' }).click()
  await expect(search).toHaveValue('张作品')
  await expect(ready).toHaveAttribute('aria-pressed', 'true')
  const rows = page.locator('.photo-list-row')
  await expect(rows).toHaveCount(2)
  await expect(rows.filter({ hasText: '第一张作品' }).getByRole('button', { name: '取消选择' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.batch-selected-badge')).toHaveText('1')

  await page.keyboard.press('g')
  await expect(page.locator('.photo-card')).toHaveCount(2)
  await expect(page.locator('.batch-selected-badge')).toHaveText('1')
})

test('filtered photo previews follow the results and the cover opens the full album', async ({ page }) => {
  await mockWorkspace(page)
  await page.getByRole('button', { name: /^已就绪/ }).click()
  await page.locator('.photo-card').filter({ hasText: '第二张作品' }).click()
  const dialog = page.getByRole('dialog', { name: '照片大图', exact: true })
  await expect(dialog.locator('.index-total')).toHaveText('3')
  await expect(dialog.getByRole('button', { name: '后移', exact: true })).toBeHidden()
  await page.keyboard.press('ArrowRight')
  await expect(dialog.locator('.photo-title')).toContainText('暂时失联的作品')
  await expect(dialog.getByRole('button', { name: '下一张', exact: true })).toBeDisabled()
  await page.keyboard.press('Escape')

  await page.getByRole('button', { name: '查看相册封面' }).click()
  await expect(dialog.locator('.photo-title')).toContainText('第一张作品')
  await expect(dialog.locator('.index-total')).toHaveText('4')
  await expect(dialog.getByRole('button', { name: '后移', exact: true })).toBeVisible()
})

test('clearing an empty photo search returns keyboard focus to the search field', async ({ page }) => {
  await mockWorkspace(page)
  const search = page.getByRole('searchbox', { name: '搜索照片标题' })
  await search.fill('不存在的标题')
  await expect(page.getByRole('heading', { name: '没有符合筛选条件的照片' })).toBeVisible()
  await page.getByRole('button', { name: '清除筛选', exact: true }).click()
  await expect(search).toBeFocused()
  await expect(page.locator('.photo-card')).toHaveCount(4)
})

test('keyboard help traps focus, pauses workspace shortcuts and restores the trigger', async ({ page }) => {
  await mockWorkspace(page)
  const trigger = page.getByRole('button', { name: '键盘快捷键', exact: true })
  await trigger.click()
  const dialog = page.getByRole('dialog', { name: '键盘快捷键', exact: true })
  const close = dialog.getByRole('button', { name: '关闭', exact: true })
  await expect(close).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(close).toBeFocused()
  await page.keyboard.press('l')
  await expect(page.locator('.photos-masonry-grid')).toBeVisible()
  await expect(page.locator('.photo-rows')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(trigger).toBeFocused()
})

test('moving a photo keeps its lightbox open on the same work and fits a portrait inside the viewport', async ({ page }) => {
  const { orders } = await mockWorkspace(page)
  await page.locator('.photo-card').nth(1).click()
  const dialog = page.getByRole('dialog', { name: '照片大图', exact: true })
  await expect(dialog.getByRole('img', { name: '第二张作品', exact: true })).toBeVisible()
  await dialog.getByRole('button', { name: '前移', exact: true }).click()
  await expect(dialog.locator('.photo-title')).toContainText('第二张作品')
  await expect(dialog.locator('.index-current')).toHaveText('1')
  await expect.poll(() => orders.length).toBe(1)
  expect(orders[0]).toEqual(['photo-two', 'photo-one', 'photo-processing', 'photo-unavailable'])
  await expect(dialog.getByRole('button', { name: '上一张', exact: true })).toBeDisabled()
  const bounds = await dialog.getByRole('img', { name: '第二张作品', exact: true }).boundingBox()
  expect(bounds).not.toBeNull()
  expect(bounds!.y).toBeGreaterThanOrEqual(0)
  expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(page.viewportSize()!.height)
})

test('nested deletion preserves the lightbox focus and scroll lock until all dialogs close', async ({ page }) => {
  await mockWorkspace(page)
  const initialOverflow = await page.evaluate(() => document.body.style.overflow)
  const trigger = page.locator('.photo-card').first()
  await trigger.focus()
  await page.keyboard.press('Enter')
  const lightbox = page.getByRole('dialog', { name: '照片大图', exact: true })
  const remove = lightbox.getByRole('button', { name: '删除', exact: true })
  await remove.click()
  const confirm = page.getByRole('dialog', { name: '确认删除此照片？', exact: true })
  await expect(confirm).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(confirm).toBeHidden()
  await expect(lightbox).toBeVisible()
  await expect(remove).toBeFocused()
  expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden')
  await page.keyboard.press('Escape')
  await expect(lightbox).toBeHidden()
  await expect(trigger).toBeFocused()
  expect(await page.evaluate(() => document.body.style.overflow)).toBe(initialOverflow)
})

test('unavailable previews explain processing and image failures without a broken image', async ({ page }) => {
  await mockWorkspace(page)
  await page.locator('.photo-card').nth(2).click()
  const dialog = page.getByRole('dialog', { name: '照片大图', exact: true })
  await expect(dialog.getByRole('status')).toContainText('照片正在处理中')
  await expect(dialog.locator('img')).toHaveCount(0)
  await page.keyboard.press('ArrowRight')
  await expect(dialog.getByRole('status')).toContainText('照片未能加载')
  await expect(dialog.getByRole('button', { name: '重新加载', exact: true })).toBeVisible()
  await expect(dialog.locator('img')).toHaveCount(0)
})

test('range selection and synchronized comparison work across layouts and restore focus', async ({ page }) => {
  await mockWorkspace(page, undefined, 4)
  const checks = page.locator('.select-btn')
  await checks.nth(4).click()
  await checks.nth(6).click({ modifiers: ['Shift'] })
  await expect(page.locator('.select-btn.is-checked')).toHaveCount(3)
  const compare = page.getByRole('button', { name: '对比选片' })
  await compare.click()
  const dialog = page.getByRole('dialog', { name: '对比选片' })
  await expect(dialog.locator('figure')).toHaveCount(3)
  await dialog.getByRole('button', { name: '同步放大' }).click()
  await page.keyboard.press('ArrowRight')
  await expect(dialog.locator('.print.zoom img')).toHaveCount(3)
  expect(await dialog.locator('.print img').evaluateAll(images => images.every(image => (image as HTMLElement).style.transformOrigin === '60% 50%'))).toBe(true)
  await page.setViewportSize({ width: 320, height: 740 })
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
  await page.keyboard.press('Escape')
  await expect(compare).toBeFocused()
  await page.keyboard.press('l')
  await expect(page.locator('.row-select[aria-pressed=true]')).toHaveCount(3)
  await page.locator('.row-select').nth(2).click()
  await expect(compare).toHaveCount(0)
})

test('frame filtering works with title search and removes hidden selections', async ({ page }) => {
  await mockWorkspace(page)
  await page.locator('.select-btn').first().click()
  await page.getByLabel('照片画幅').selectOption('square')
  await expect(page.locator('.photo-card')).toHaveCount(0)
  await expect(page.getByRole('group', { name: '照片批量操作' })).toHaveCount(0)
  await page.getByLabel('照片画幅').selectOption('portrait')
  await page.keyboard.press('/')
  await expect(page.getByLabel('搜索照片标题')).toBeFocused()
  await page.keyboard.type('1')
  await page.getByLabel('搜索照片标题').fill('第二张')
  await expect(page.locator('.photo-card')).toHaveCount(1)
  await page.getByRole('button', { name: '清除筛选' }).click()
  await expect(page.getByLabel('照片画幅')).toHaveValue('all')
  await expect(page.locator('.photo-card')).toHaveCount(4)
})
