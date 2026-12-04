import { test, expect, type Page } from '@playwright/test'
import { VIEWER_PRESETS, normalizeViewerConfig } from '@vie/gallery-contracts'
import { mockGallery } from '../../gallery-viewer/e2e/helpers/mockGallery'

async function fixture(page: Page) {
  let draft = JSON.stringify({ ...VIEWER_PRESETS['memory-life'], quality: 'high', visitorAllowDownload: true, extension: { future: 42 } }), saves = 0
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message))
  await mockGallery(page, { config: JSON.parse(draft), shared: true })
  await page.route('**/api/me', route => route.fulfill({ json: { role: 'OWNER', capabilities: ['GALLERY_READ', 'CONFIG_READ', 'CONFIG_WRITE'], user: { displayName: '测试策展人' }, tenant: { name: '配置验收' } } }))
  await page.route('**/api/auth/csrf', route => route.fulfill({ json: { token: 'fixture-csrf' } }))
  await page.route('**/api/galleries/config-fixture', route => route.fulfill({ json: { id: 'config-fixture', slug: 'effects-fixture', name: '配置验收', visibility: 'PUBLIC', status: 'PUBLISHED', createdAt: '2026-10-05T00:00:00Z' } }))
  await page.route('**/api/galleries/config-fixture/publish-readiness', route => route.fulfill({ json: { galleryStatus: 'PUBLISHED', readyPhotoCount: 12, galleryPublishable: true, configDraftChanged: true, publishedAt: '2026-10-05T00:00:00Z', blockers: [] } }))
  await page.route('**/api/galleries/config-fixture/preview-token', route => route.fulfill({ json: { token: 'test-only-preview', expiresAt: '2099-01-01T00:00:00Z' } }))
  await page.route('**/api/galleries/config-fixture/viewer-config', async route => {
    if (route.request().method() === 'PUT') { draft = route.request().postDataJSON().configJson; saves++ }
    await route.fulfill({ json: { configJson: draft, schemaVersion: 1 } })
  })
  await page.route('**/api/galleries/config-fixture/viewer-config/versions**', route => {
    const item = { id: 'version-1', galleryId: 'config-fixture', configJson: draft, schemaVersion: 1, createdAt: '2026-10-07T00:00:00Z', versionNumber: '1', title: null, note: null, isCurrent: true }
    return route.fulfill({ json: route.request().url().includes('/versions?') ? { items: [item], total: 1, page: 0, pageSize: 20 } : item })
  })
  return { draft: () => JSON.parse(draft), saves: () => saves, errors }
}

test('read-only curators inspect worlds and versions without saving or publishing', async ({ page }) => {
  const data = await fixture(page)
  await page.route('**/api/me', route => route.fulfill({ json: { role: 'VIEWER', capabilities: ['GALLERY_READ', 'CONFIG_READ'], user: { displayName: '只读策展人' }, tenant: { name: '配置验收' } } }))
  await page.goto('/app/galleries/config-fixture/config')
  const choices = page.getByRole('region', { name: '默认影像世界' }).getByRole('button')
  await expect(choices).toHaveCount(3)
  for (const button of await choices.all()) await expect(button).toBeDisabled()
  await expect(page.getByRole('button', { name: '保存草稿', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '同步到访客端', exact: true })).toHaveCount(0)
  await page.getByRole('tab', { name: '版本', exact: true }).click()
  await expect(page.getByRole('button', { name: /恢复 v/ })).toHaveCount(0)
  expect(data.saves()).toBe(0)
})

test('editor is usable while the preview token is still pending', async ({ page }) => {
  await fixture(page)
  let release!: () => void
  const pending = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/galleries/config-fixture/preview-token', async route => {
    await pending
    await route.fulfill({ json: { token: 'test-only-preview', expiresAt: '2099-01-01T00:00:00Z' } })
  })
  try {
    await page.goto('/app/galleries/config-fixture/config')
    await page.getByRole('tab', { name: '下载权限', exact: true }).click()
    await expect(page.getByLabel('允许访客下载照片')).toBeEnabled({ timeout: 2000 })
    await expect(page.getByLabel('允许访客下载照片')).toBeChecked()
    release()
    await expect(page.locator('.live-preview')).toHaveClass(/is-ready/)
  } finally { release() }
})


test('preview token failure leaves the editor usable and can be retried', async ({ page }) => {
  const data = await fixture(page)
  await page.route('**/api/galleries/config-fixture/preview-token', route => route.fulfill({ status: 503 }))
  await page.goto('/app/galleries/config-fixture/config')
  await page.getByRole('tab', { name: '下载权限', exact: true }).click()
  await expect(page.getByLabel('允许访客下载照片')).toBeEnabled()
  await expect(page.getByRole('button', { name: '重试连接' })).toBeVisible()
  await page.route('**/api/galleries/config-fixture/preview-token', route => route.fulfill({ json: { token: 'test-only-preview', expiresAt: '2099-01-01T00:00:00Z' } }))
  await page.getByRole('button', { name: '重试连接' }).click()
  await expect(page.locator('.live-preview')).toHaveClass(/is-ready/)
  expect(data.errors).toEqual([])
})


test('late bootstrap updates the running preview engine before acknowledging the draft', async ({ page }) => {
  const data = await fixture(page)
  await page.goto('/app/galleries/config-fixture/config')
  await expect(page.locator('.live-preview')).toHaveClass(/is-ready/)
  const config = data.draft()
  config.layout.params.spacing = 2.2
  await page.evaluate(config => {
    const iframe = document.querySelector<HTMLIFrameElement>('iframe[title="展厅实时预览"]')!
    iframe.contentWindow!.postMessage({ type: 'VIE_PREVIEW_BOOTSTRAP', sequence: 1000001, config }, new URL(iframe.src).origin)
  }, config)
  const frame = page.frameLocator('iframe[title="展厅实时预览"]')
  await expect.poll(() => frame.locator('canvas.webgl-canvas').evaluate(() => window.__VIE_VIEWER_DIAGNOSTICS__?.snapshot().requested.layout.params?.spacing)).toBe(2.2)
  expect(data.errors).toEqual([])
})


test('bootstrap arriving during engine init waits for READY before applying the latest draft', async ({ page }) => {
  const data = await fixture(page)
  const serverConfig = data.draft()
  serverConfig.layout.params.spacing = 2.2
  await page.route('**/api/public/g/effects-fixture/viewer-config', route => route.fulfill({ json: { configJson: JSON.stringify(serverConfig), schemaVersion: 1 } }))
  await page.addInitScript(() => {
    const state = window as typeof window & { heldBootstrap?: MessageEvent; previewEngineCreated?: boolean; bootstrapReceipts?: number }
    if (window.parent === window) {
      state.bootstrapReceipts = 0
      window.addEventListener('message', event => {
        if (event.data?.type === 'VIE_PREVIEW_BOOTSTRAP_APPLIED') state.bootstrapReceipts!++
      })
      return
    }
    window.addEventListener('message', event => {
      if (event.data?.type === 'VIE_PREVIEW_BOOTSTRAP' && !state.previewEngineCreated) {
        event.stopImmediatePropagation()
        state.heldBootstrap = event
      }
    })
    const getContext = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (...args: Parameters<typeof getContext>) {
      const context = Reflect.apply(getContext, this, args)
      if (context && String(args[0]).startsWith('webgl')) state.previewEngineCreated = true
      return context
    } as typeof getContext
  })
  let releasePlugins!: () => void
  const pluginsAllowed = new Promise<void>(resolve => { releasePlugins = resolve })
  await page.route('**/assets/CollectionStagePlugin-*.js', async route => { await pluginsAllowed; await route.continue() })
  try {
    await page.goto('/app/galleries/config-fixture/config')
    await expect.poll(() => page.frames().some(frame => frame.url().includes('/g/effects-fixture'))).toBe(true)
    const viewerFrame = page.frames().find(frame => frame.url().includes('/g/effects-fixture'))!
    await expect.poll(() => viewerFrame.evaluate(() => (window as typeof window & { previewEngineCreated?: boolean }).previewEngineCreated)).toBe(true)
    await viewerFrame.evaluate(() => {
      const event = (window as typeof window & { heldBootstrap?: MessageEvent }).heldBootstrap!
      window.dispatchEvent(new MessageEvent('message', { data: event.data, source: event.source, origin: event.origin }))
    })
    // A same-frame barrier ensures any premature receipt has reached the parent.
    await page.waitForTimeout(100)
    expect(await page.evaluate(() => (window as typeof window & { bootstrapReceipts?: number }).bootstrapReceipts)).toBe(0)
    releasePlugins()
    await expect(page.locator('.live-preview')).toHaveClass(/is-ready/)
    await expect.poll(() => viewerFrame.evaluate(() => window.__VIE_VIEWER_DIAGNOSTICS__?.snapshot().requested.layout.params?.spacing)).toBe(1)
    expect(data.errors).toEqual([])
  } finally { releasePlugins() }
})


test('manual reapply restores the editor draft even when it has not changed', async ({ page }) => {
  const data = await fixture(page)
  await page.goto('/app/galleries/config-fixture/config')
  await expect(page.locator('.live-preview')).toHaveClass(/is-ready/)
  const frame = page.frameLocator('iframe[title="展厅实时预览"]')
  await frame.locator('canvas.webgl-canvas').evaluate(async () => {
    await window.__VIE_VIEWER_DIAGNOSTICS__!.requestConfig({ layout: { params: { spacing: 2.2 } } } as never)
  })
  await page.getByRole('button', { name: '重新应用', exact: true }).click()
  await expect.poll(() => frame.locator('canvas.webgl-canvas').evaluate(() => window.__VIE_VIEWER_DIAGNOSTICS__?.snapshot().requested.layout.params?.spacing)).toBe(1)
  expect(data.errors).toEqual([])
})


test('iframe reload restores the latest editor draft while its save is still in flight', async ({ page }) => {
  const data = await fixture(page)
  const serverDraft = data.draft()
  let releaseSave!: () => void
  const saveAllowed = new Promise<void>(resolve => releaseSave = resolve)
  await page.route('**/api/galleries/config-fixture/viewer-config', async route => {
    if (route.request().method() === 'PUT') await saveAllowed
    await route.fulfill({ json: { configJson: JSON.stringify(serverDraft), schemaVersion: 1 } })
  })
  try {
    await page.goto('/app/galleries/config-fixture/config')
    await expect(page.locator('.live-preview')).toHaveClass(/is-ready/)
    await page.getByRole('tab', { name: '下载权限', exact: true }).click()
    await page.getByLabel('允许访客下载照片').uncheck()
    const frame = page.frameLocator('iframe[title="展厅实时预览"]')
    const spacing = () => frame.locator('canvas.webgl-canvas').evaluate(() => window.__VIE_VIEWER_DIAGNOSTICS__?.snapshot().requested.visitorAllowDownload)
    await expect.poll(spacing).toBe(false)
    const viewerFrame = page.frames().find(candidate => candidate.url().includes('/g/effects-fixture'))!
    await viewerFrame.goto(viewerFrame.url())
    await expect.poll(spacing).toBe(false)
    await expect(page.locator('.live-preview')).toHaveClass(/is-ready/)
    await expect(page.getByLabel('允许访客下载照片')).not.toBeChecked()
    expect(data.saves()).toBe(0)
    expect(data.errors).toEqual([])
  } finally { releaseSave() }
})

test('publishing metadata counts Unicode code points and sends normalized optional fields', async ({ page }) => {
  const data = await fixture(page)
  let request: { title?: string | null; note?: string | null } | null = null
  await page.route('**/api/galleries/config-fixture/viewer-config/publish', async route => {
    request = route.request().postDataJSON()
    await route.fulfill({ json: { id: 'version-2', versionNumber: '2', title: request?.title, note: request?.note, isCurrent: true, createdAt: '2026-10-08T00:00:00Z' } })
  })
  await page.goto('/app/galleries/config-fixture/config')
  await page.getByRole('button', { name: '同步到访客端' }).click()
  await page.getByLabel('版本名称（选填）').fill('春'.repeat(61))
  await expect(page.getByRole('alert').filter({ hasText: '最多 60 个字符' })).toBeVisible()
  await page.getByRole('button', { name: '确认同步' }).click()
  expect(request).toBeNull()

  await page.getByLabel('版本名称（选填）').fill(`  ${'春'.repeat(60)}  `)
  await page.getByLabel('备注（选填）').fill('第一行 😀\n第二行')
  await expect(page.getByRole('alert')).toHaveCount(0)
  await page.getByRole('button', { name: '确认同步' }).click()
  await expect.poll(() => request?.title).toBe('春'.repeat(60))
  expect(request?.note).toBe('第一行 😀\n第二行')
  expect(data.errors).toEqual([])
})


test('publishing a new preset cannot skip the version when legacy readiness says unchanged', async ({ page }) => {
  const data = await fixture(page)
  const previous = JSON.stringify(VIEWER_PRESETS['moment-portal'])
  let draft = previous, published = previous, publishes = 0
  await page.route('**/api/galleries/config-fixture/preview-token', route => route.fulfill({ status: 503 }))
  await page.route('**/api/galleries/config-fixture/viewer-config', async route => {
    if (route.request().method() === 'PUT') draft = route.request().postDataJSON().configJson
    await route.fulfill({ json: { configJson: draft, publishedConfigJson: previous, publishedVersionId: 'version-1', lastPublishedAt: null, schemaVersion: 1 } })
  })
  await page.route('**/api/galleries/config-fixture/viewer-config/versions**', route => {
    const version = { id: publishes ? 'version-2' : 'version-1', galleryId: 'config-fixture', configJson: published, schemaVersion: 1,
      createdAt: '2026-10-07T00:00:00Z', versionNumber: publishes ? '2' : '1', title: null, note: null, isCurrent: true }
    return route.fulfill({ json: route.request().url().includes('/versions?') ? { items: [version], total: 1, page: 0, pageSize: 20 } : version })
  })
  await page.route('**/api/galleries/config-fixture/publish-readiness', route => route.fulfill({ json: {
    galleryStatus: 'PUBLISHED', readyPhotoCount: 17, galleryPublishable: true, configDraftChanged: false,
    publishedConfigVersionId: 'version-1', lastConfigPublishedAt: null, blockers: []
  } }))
  await page.route('**/api/galleries/config-fixture/viewer-config/publish', route => {
    publishes++; published = draft
    return route.fulfill({ json: { id: 'version-2', versionNumber: '2', createdAt: '2026-10-15T09:30:00Z' } })
  })
  await page.goto('/app/galleries/config-fixture/config')
  await page.getByRole('tab', { name: '影像世界', exact: true }).click()
  await page.getByRole('button', { name: /^照片交响/ }).click()
  await page.getByRole('button', { name: '同步到访客端', exact: true }).click()
  await page.getByRole('button', { name: '确认同步', exact: true }).click()
  await expect.poll(() => publishes).toBe(1)
  expect(JSON.parse(published).presetName).toBe('photo-symphony')
  expect(JSON.parse(published).particles.enabled).toBe(false)
  await expect(page.getByText('已发布 v2', { exact: true })).toBeVisible()
  const successToast = page.locator('.toast-card').filter({ hasText: '配置已同步到访客端。' })
  await successToast.getByRole('button', { name: '关闭', exact: true }).click()
  await expect(successToast).toHaveCount(0)
  await page.getByRole('button', { name: '同步到访客端', exact: true }).click()
  await page.getByRole('button', { name: '发布展厅', exact: true }).click()
  await expect(page.getByText('配置已同步到访客端。', { exact: true })).toBeVisible()
  expect(publishes).toBe(1)
  expect(data.errors).toEqual([])
})


test('draft and publish states are explicit, and a draft gallery can go live in one click from config', async ({ page }) => {
  let draft = JSON.stringify({ ...VIEWER_PRESETS['memory-life'] })
  const calls: string[] = []
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await mockGallery(page, { config: JSON.parse(draft) })
  await page.route('**/api/me', route => route.fulfill({ json: { role: 'OWNER', capabilities: ['GALLERY_READ', 'CONFIG_READ', 'CONFIG_WRITE', 'PUBLISH'], user: { displayName: '测试策展人' }, tenant: { name: '配置验收' } } }))
  await page.route('**/api/auth/csrf', route => route.fulfill({ json: { token: 'fixture-csrf' } }))
  await page.route('**/api/galleries/config-fixture', route => route.fulfill({ json: { id: 'config-fixture', slug: 'effects-fixture', name: '配置验收', visibility: 'PUBLIC', status: 'DRAFT', createdAt: '2026-10-05T00:00:00Z' } }))
  await page.route('**/api/galleries/config-fixture/publish-readiness', route => route.fulfill({ json: { galleryStatus: 'DRAFT', readyPhotoCount: 12, galleryPublishable: true, configDraftChanged: true, publishedAt: null, blockers: [] } }))
  await page.route('**/api/galleries/config-fixture/preview-token', route => route.fulfill({ json: { token: 'test-only-preview', expiresAt: '2099-01-01T00:00:00Z' } }))
  await page.route('**/api/galleries/config-fixture/viewer-config', async route => {
    if (route.request().method() === 'PUT') { draft = route.request().postDataJSON().configJson; calls.push('save-draft') }
    await route.fulfill({ json: { configJson: draft, schemaVersion: 1 } })
  })
  const publishedVersion = () => ({
    id: 'version-1', galleryId: 'config-fixture', versionNumber: '1', title: '历史版本 v1', note: null,
    configJson: draft, presetName: 'film-gallery', schemaVersion: 1,
    createdAt: '2026-10-07T00:00:00Z', createdByUserId: null, isCurrent: true
  })
  await page.route('**/api/galleries/config-fixture/viewer-config/versions?*', route => route.fulfill({ json: { items: [publishedVersion()], page: 0, pageSize: 20, total: 1 } }))
  await page.route('**/api/galleries/config-fixture/viewer-config/versions/version-1', route => route.fulfill({ json: publishedVersion() }))
  // 注意：Playwright 后注册的路由优先匹配，publish 路由必须注册在 viewer-config 之后
  await page.route('**/api/galleries/config-fixture/viewer-config/publish', async route => {
    calls.push('config-publish')
    await route.fulfill({ json: publishedVersion() })
  })
  await page.route(new RegExp('/api/galleries/config-fixture/publish$'), async route => {
    calls.push('gallery-publish')
    await route.fulfill({ json: { id: 'config-fixture', status: 'PUBLISHED' } })
  })
  await page.goto('/app/galleries/config-fixture/config')
  await expect(page.getByText('尚未发布')).toBeVisible()
  const publishButton = page.getByRole('button', { name: '发布展厅' })
  await expect(publishButton).toBeVisible()
  await publishButton.click()
  await page.getByRole('button', { name: '确认发布' }).click()
  await expect(page.getByText(/已发布 v1/)).toBeVisible()
  // 按钮切回“同步到访客端”意味着画廊发布（第二步）也已完成，避免在配置同步与画廊发布之间断言 calls
  await expect(page.getByRole('button', { name: '同步到访客端' })).toBeVisible()
  expect(calls).toEqual(['config-publish', 'gallery-publish'])
  expect(errors).toEqual([])
})


test('configuration publishing checks fresh access blockers before creating a version', async ({ page }) => {
  await fixture(page)
  let versionPublishCalls = 0
  await page.route('**/api/galleries/config-fixture/preview-token', route => route.fulfill({ status: 503 }))
  await page.route('**/api/galleries/config-fixture/publish-readiness', route => route.fulfill({ json: { galleryStatus: 'DRAFT', readyPhotoCount: 12, galleryPublishable: false, configDraftChanged: true, publishedAt: null, blockers: [{ code: 'PASSWORD_REQUIRED', message: '请先设置展厅访问密码，再发布展厅。' }] } }))
  await page.route('**/api/galleries/config-fixture/viewer-config/publish', route => { versionPublishCalls++; return route.fulfill({ status: 500 }) })
  await page.goto('/app/galleries/config-fixture/config')
  await page.getByRole('button', { name: '同步到访客端' }).click()
  await page.getByRole('button', { name: '确认同步' }).click()
  await expect(page.getByText('请先设置展厅访问密码，再发布展厅。')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '发布展厅', exact: true })).toBeVisible()
  expect(versionPublishCalls).toBe(0)
})


test('configuration sections support keyboard tab navigation', async ({ page }) => {
  await fixture(page)
  await page.route('**/api/galleries/config-fixture/preview-token', route => route.fulfill({ status: 503 }))
  await page.goto('/app/galleries/config-fixture/config')
  await page.getByRole('tab', { name: '影像世界', exact: true }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('tab', { name: '下载权限', exact: true })).toBeFocused()
  await expect(page.getByRole('tabpanel', { name: '下载权限', exact: true })).toBeVisible()
  await page.keyboard.press('End')
  await expect(page.getByRole('tab', { name: '版本', exact: true })).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('Home')
  await expect(page.getByRole('tab', { name: '影像世界', exact: true })).toBeFocused()
})


test('creator previews ignore visitor 2D preferences without overwriting them', async ({ page }) => {
  const data = await fixture(page)
  await page.context().addInitScript(() => {
    localStorage.setItem('vie:view-mode', '2d')
    localStorage.setItem('vie-gallery-viewer-preference', JSON.stringify({ background: { mode: 'solid', color: '#ff0000' }, layout: { mode: 'random' } }))
  })
  await page.goto('/app/galleries/config-fixture/config')
  const frame = page.frameLocator('iframe[title="展厅实时预览"]')
  await expect(page.locator('.live-preview')).toHaveClass(/is-ready/)
  await expect(frame.locator('canvas.webgl-canvas')).toBeVisible()
  const requested = await frame.locator('canvas').evaluate(() => window.__VIE_VIEWER_DIAGNOSTICS__!.snapshot().requested)
  expect(requested.background).toEqual(normalizeViewerConfig(data.draft()).config.background)
  expect(requested.layout).toEqual(data.draft().layout)
  expect(await frame.locator('canvas').evaluate(() => localStorage.getItem('vie:view-mode'))).toBe('2d')
  expect(data.errors).toEqual([])
})
