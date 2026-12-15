import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { mkdir } from 'node:fs/promises'
import { applySpatialPreset, SPATIAL_PRESETS, VIEWER_PRESETS, type SpatialPreset } from '@vie/gallery-contracts'
import { mockGallery } from '../../gallery-viewer/e2e/helpers/mockGallery'

async function studio(page: Page, arrangement: SpatialPreset = 'memory-life') {
  const config = applySpatialPreset(VIEWER_PRESETS['memory-life'], arrangement)
  config.camera.autoRotate = false
  let draft = JSON.stringify(config), saves = 0, failSave = false, failLoad = false
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await mockGallery(page, { config, shared: true, count: 8 })
  const covers = ['coast', 'forest', 'lake', 'stream', 'bamboo', 'courtyard', 'gallery', 'coast']
  await page.context().route('**/fixtures/photo-*', async route => {
    const index = Number(route.request().url().match(/photo-(\d+)/)?.[1] ?? 0)
    const path = new URL(`../public/covers/${covers[index % covers.length]}.png`, import.meta.url)
    await route.fulfill({ contentType: 'image/png', body: await readFile(path) })
  })
  await page.context().route('**/api/public/g/effects-fixture/photos?*', route => route.fulfill({ json: {
    items: covers.map((_, index) => ({ title: ['海岸来信', '林间薄雾', '湖面微光', '溪流慢行', '竹影', '庭院', '光的回廊', '潮汐'][index], width: 1280, height: 720, sortOrder: index,
      thumbnailUrl: `/fixtures/photo-${index}.png`, textureUrl: `/fixtures/photo-${index}.png`, mediumUrl: `/fixtures/photo-${index}.png` })), page: 0, pageSize: 50, total: 8
  } }))
  const gallery = { id: 'studio', slug: 'effects-fixture', name: '山海之间', photoCount: 8, visibility: 'PUBLIC', status: 'DRAFT', createdAt: '2026-10-16T00:00:00Z' }
  await page.route('**/api/me', route => route.fulfill({ json: { role: 'OWNER', capabilities: ['GALLERY_READ', 'PHOTO_READ', 'PHOTO_WRITE', 'CONFIG_READ', 'CONFIG_WRITE', 'PUBLISH'], user: { displayName: '林小满' }, tenant: { name: '山海摄影' } } }))
  await page.route('**/api/auth/csrf', route => route.fulfill({ json: { token: 'studio-csrf' } }))
  await page.route('**/api/galleries/studio', route => route.fulfill({ json: gallery }))
  await page.route('**/api/galleries/studio/photos', route => route.fulfill({ json: covers.map((_, index) => ({ id: `photo-${index}`, galleryId: 'studio', title: `山海手记 ${index + 1}`, sortOrder: index, cover: index === 0, status: 'READY', width: 1280, height: 720, thumbnailUrl: `/fixtures/photo-${index}.png` })) }))
  await page.route('**/api/galleries/studio/photo-tasks**', route => route.fulfill({ json: { items: [], total: 0, summary: {} } }))
  await page.route('**/api/galleries/studio/publish-readiness', route => route.fulfill({ json: { galleryStatus: 'DRAFT', readyPhotoCount: 8, galleryPublishable: true, configDraftChanged: true, blockers: [] } }))
  await page.route('**/api/galleries/studio/preview-token', route => route.fulfill({ json: { token: 'studio-preview', expiresAt: '2099-01-01T00:00:00Z' } }))
  await page.route('**/api/galleries/studio/viewer-config', route => {
    if (route.request().method() === 'PUT') {
      saves++
      if (failSave) return route.fulfill({ status: 503 })
      draft = route.request().postDataJSON().configJson
    }
    if (route.request().method() === 'GET' && failLoad) return route.fulfill({ status: 503 })
    return route.fulfill({ json: { configJson: draft, schemaVersion: 1 } })
  })
  await page.route('**/api/galleries/studio/viewer-config/versions**', route => route.fulfill({ json: { items: [], total: 0 } }))
  return { draft: () => JSON.parse(draft), saves: () => saves, fail: () => { failSave = true }, setLoadFailure: (failing: boolean) => { failLoad = failing }, errors }
}

test('shared gallery navigation and live preview stay discoverable on narrow screens', async ({ page }, info) => {
  await studio(page)
  await page.goto('/app/galleries/studio')
  await expect(page.getByRole('navigation', { name: '展厅导航' }).getByRole('link', { name: '展厅工作区' })).toHaveAttribute('aria-current', 'page')
  await expect(page.locator('.quick-styles')).toBeVisible()
  await page.screenshot({ path: info.outputPath('workspace-desktop.png'), fullPage: true })
  await page.getByRole('link', { name: '设计与实时预览', exact: true }).click()
  await expect(page.getByRole('navigation', { name: '展厅导航' }).getByRole('link', { name: '展厅配置' })).toHaveAttribute('aria-current', 'page')
  for (const width of [1440, 375, 320]) {
    await page.setViewportSize({ width, height: 900 })
    const launch = page.getByRole('button', { name: '打开实时预览', exact: true })
    await expect(launch).toBeVisible()
    await expect(launch).toBeEnabled()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath(`navigation-preview-${width}.png`), fullPage: true })
  }
  await page.getByRole('button', { name: '收起预览', exact: true }).click()
  await expect(page.getByRole('button', { name: '打开实时预览', exact: true })).toBeVisible()
  await page.getByRole('navigation', { name: '展厅导航' }).getByRole('link', { name: '展厅工作区' }).click()
  await expect(page.locator('.quick-styles')).toBeVisible()
  await page.screenshot({ path: info.outputPath('workspace-mobile.png'), fullPage: true })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('mobile independent preview opens from collapsed preview and follows edits', async ({ page }) => {
  await studio(page)
  await page.setViewportSize({ width: 375, height: 900 })
  await page.goto('/app/galleries/studio/config')
  await page.getByRole('button', { name: '收起预览', exact: true }).click()
  const opened = page.waitForEvent('popup')
  await page.getByRole('button', { name: '打开实时预览', exact: true }).click()
  const popup = await opened
  await expect(popup).toHaveURL(/live=config/)
  await expect(popup.locator('canvas')).toHaveAttribute('data-world', 'memory-life')
  await page.getByRole('region', { name: '默认影像世界' }).getByRole('button', { name: /^穿过这一刻/ }).click()
  await expect(popup.locator('canvas')).toHaveAttribute('data-world', 'moment-portal')
  await popup.close()
})

test('three worlds save, survive reload and remain usable in narrow layouts', async ({ page }, info) => {
  const data = await studio(page)
  await page.goto('/app/galleries/studio')
  const picker = page.locator('.quick-styles')
  await expect(picker.getByRole('button')).toHaveCount(3)
  for (const world of SPATIAL_PRESETS) {
    await picker.getByRole('button', { name: new RegExp(`^${world.label}`) }).click()
    await expect.poll(() => data.draft().layout.params.arrangement).toBe(world.id)
  }
  await expect(picker.getByRole('status')).toHaveText('风格已保存')
  await page.reload()
  await expect(picker.getByRole('button', { name: /^照片交响/ })).toHaveAttribute('aria-pressed', 'true')
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    const choices = await picker.getByRole('button').evaluateAll(buttons => buttons.map(button => {
      const { x, y, width, height, right } = button.getBoundingClientRect()
      return { x, y, width, height, right, fits: button.scrollWidth <= button.clientWidth }
    }))
    for (const [index, choice] of choices.entries()) {
      expect(choice.y).toBe(choices[0].y)
      expect(Math.abs(choice.width - choices[0].width)).toBeLessThan(1)
      expect(choice.height).toBeGreaterThanOrEqual(44)
      expect(choice.fits).toBe(true)
      expect(choice.right).toBeLessThanOrEqual(width)
      if (index) expect(choice.x).toBeGreaterThanOrEqual(choices[index - 1].right)
    }
  }
  await picker.screenshot({ path: info.outputPath('memory-worlds-picker-mobile.png') })
  expect(data.errors).toEqual([])
})

test('a failed quick save restores the previously selected world', async ({ page }) => {
  const data = await studio(page); data.fail()
  await page.goto('/app/galleries/studio')
  const picker = page.locator('.quick-styles')
  const portal = picker.getByRole('button', { name: /^穿过这一刻/ })
  await expect(portal).toBeEnabled()
  await portal.focus()
  await page.keyboard.press('Enter')
  await expect(picker.getByRole('alert')).toContainText('风格没有保存')
  await expect(portal).toBeFocused({ timeout: 3000 })
  await expect(picker.getByRole('button', { name: /^记忆生命体/ })).toHaveAttribute('aria-pressed', 'true')
  expect(data.draft().layout.params.arrangement).toBe('memory-life')
})

test('a failed quick load announces the error and lets the creator retry', async ({ page }) => {
  const data = await studio(page)
  data.setLoadFailure(true)
  await page.goto('/app/galleries/studio')
  const picker = page.getByRole('region', { name: '选择展示风格' })
  const defaultWorld = picker.getByRole('button', { name: /^记忆生命体/ })
  await expect(picker.getByRole('alert')).toContainText('风格没有载入')
  await expect(defaultWorld).toBeDisabled()

  data.setLoadFailure(false)
  await picker.getByRole('button', { name: '重试载入' }).click()
  await expect(picker.getByRole('alert')).toBeHidden()
  await expect(defaultWorld).toBeEnabled()
  await expect(defaultWorld).toHaveAttribute('aria-pressed', 'true')
})

test('the real embedded preview switches all three worlds without replacing photo identities', async ({ page }, info) => {
  const data = await studio(page)
  await page.goto('/app/galleries/studio/config')
  const picker = page.getByRole('region', { name: '默认影像世界' })
  await expect(picker.getByRole('button')).toHaveCount(3)
  const preview = page.frameLocator('iframe[title="展厅实时预览"]'), canvas = preview.locator('canvas')
  await expect.poll(() => canvas.evaluate(() => window.__VIE_VIEWER_DIAGNOSTICS__?.photoMeshIds().length)).toBe(8)
  const ids = await canvas.evaluate(() => window.__VIE_VIEWER_DIAGNOSTICS__!.photoMeshIds())
  for (const world of SPATIAL_PRESETS) {
    await picker.getByRole('button', { name: new RegExp(`^${world.label}`) }).click()
    await expect.poll(() => data.draft().layout.params.arrangement).toBe(world.id)
    await expect(canvas).toHaveAttribute('data-world', world.id)
    await preview.getByRole('button', { name: world.action, exact: true }).click()
    expect(await canvas.evaluate(() => window.__VIE_VIEWER_DIAGNOSTICS__!.photoMeshIds())).toEqual(ids)
  }
  await preview.getByRole('button', { name: '查看当前作品' }).click()
  await expect(preview.getByRole('dialog')).toBeVisible()
  await preview.getByRole('button', { name: '关闭大图 (Esc)' }).click()
  for (const width of [1440, 768, 390]) {
    await page.setViewportSize({ width, height: 900 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath(`memory-worlds-studio-${width}.png`), fullPage: true })
  }
  await page.getByRole('button', { name: '收起预览', exact: true }).click()
  await expect(page.locator('.live-preview')).toBeHidden()
  await page.getByRole('button', { name: '展开预览', exact: true }).click()
  await expect(page.locator('.live-preview')).toBeVisible()
  expect(data.errors).toEqual([])
})
