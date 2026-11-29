import test from 'node:test'
import assert from 'node:assert/strict'
import { toRaw } from 'vue'
import { useViewerState } from '../src/composables/useViewerState'
import { createDefaultViewerConfig } from '@vie/gallery-contracts'

test('public retries fetch the latest published scene after a runtime snapshot was applied', async () => {
  const oldWindow = globalThis.window, oldFetch = globalThis.fetch
  Object.assign(globalThis, { window: { location: { search: '?t=visitor-link', hash: '' } } })
  let configurations = 0
  globalThis.fetch = async (url, init) => {
    const path = String(url)
    if (path.endsWith('/viewer-config')) {
      configurations++
      assert.equal(init?.cache, 'no-store')
      assert.equal((init?.headers as Record<string, string>)['X-Share-Token'], 'visitor-link')
      return Response.json({ configJson: JSON.stringify({
        layout: { mode: configurations === 1 ? 'spiral' : 'helix' },
        camera: { autoRotate: configurations > 1 }, effects: { photoFloat: configurations > 1 }
      }) })
    }
    if (path.includes('/photos')) return Response.json({ items: [], page: 0, pageSize: 50, total: 0 })
    return Response.json({ accessState: 'READY' })
  }
  try {
    const viewer = useViewerState('shared')
    await viewer.initialize()
    viewer.setAppliedConfigSnapshot(toRaw(viewer.viewerConfig.value!))
    await viewer.retry()
    assert.equal(configurations, 2)
    assert.equal(viewer.viewerConfig.value?.layout.mode, 'helix')
    assert.equal(viewer.viewerConfig.value?.camera.autoRotate, true)
    assert.equal(viewer.viewerConfig.value?.effects.photoFloat, true)
  } finally { globalThis.fetch = oldFetch; globalThis.window = oldWindow }
})

test('a failed config read in a creator preview is retryable and cannot become a default scene', async () => {
  const oldWindow = globalThis.window, oldFetch = globalThis.fetch
  Object.assign(globalThis, { window: { location: { search: '', hash: '' } } })
  let failed = true
  globalThis.fetch = async url => {
    const path = String(url)
    if (path.endsWith('/viewer-config')) return failed
      ? Response.json({ code: 'UNAVAILABLE' }, { status: 503 })
      : Response.json({ configJson: '{"presetName":"ocean-breeze","camera":{"autoRotate":true}}' })
    if (path.includes('/photos')) return Response.json({ items: [], page: 0, pageSize: 50, total: 0 })
    return Response.json({ accessState: 'READY' })
  }
  try {
    const viewer = useViewerState('shared', { waitForConfig: true })
    await viewer.initialize()
    assert.equal(viewer.state.value, 'error')
    assert.equal(viewer.viewerConfig.value, null)
    failed = false
    await viewer.retry()
    assert.equal(viewer.state.value, 'empty')
    assert.equal(viewer.viewerConfig.value?.presetName, 'ocean-breeze')
    assert.equal(viewer.viewerConfig.value?.camera.autoRotate, true)
  } finally { globalThis.fetch = oldFetch; globalThis.window = oldWindow }
})

for (const update of ['bootstrap', 'applied'] as const) test(`photos finishing cannot replace a newer ${update} draft`, async () => {
  const oldWindow = globalThis.window, oldFetch = globalThis.fetch
  Object.assign(globalThis, { window: { location: { search: '?embed=preview', hash: '' }, setTimeout, clearTimeout } })
  let finishPhotos!: (response: Response) => void
  globalThis.fetch = async url => String(url).includes('/photos')
    ? new Promise<Response>(resolve => { finishPhotos = resolve })
    : Response.json({ accessState: 'READY' })
  try {
    const viewer = useViewerState('fixture', { isPreviewEmbed: () => true }), config = createDefaultViewerConfig()
    const loading = viewer.initialize()
    viewer.setConfigSnapshot({ ...config, quality: 'high' })
    for (let i = 0; i < 100 && !finishPhotos; i++) await Promise.resolve()
    assert.equal(typeof finishPhotos, 'function')
    await new Promise(resolve => setTimeout(resolve, 0))
    if (update === 'bootstrap') viewer.setConfigSnapshot({ ...config, quality: 'low' })
    else viewer.setAppliedConfigSnapshot({ ...config, quality: 'low' })
    finishPhotos(Response.json({ items: [], page: 0, pageSize: 50, total: 0 }))
    await loading
    assert.equal(viewer.viewerConfig.value?.quality, 'low')
  } finally { globalThis.fetch = oldFetch; globalThis.window = oldWindow }
})
test('unlock reloads current configuration and expiry revokes photos and download permission', async () => {
  const oldWindow = globalThis.window, oldFetch = globalThis.fetch
  Object.assign(globalThis, { window: { location: { search: '', hash: '' } } })
  let unlocked = false, expired = false, configurations = 0
  globalThis.fetch = async url => {
    const path = String(url)
    if (path === '/api/auth/csrf') return Response.json({ token: 'fixture-csrf' })
    if (path.endsWith('/unlock')) { unlocked = true; return Response.json({ unlocked: true }) }
    if (path.includes('/photos')) return expired ? Response.json({ code: 'PUBLIC_SESSION_EXPIRED' }, { status: 401 }) : Response.json({ items: [{ title: 'private', width: 100, height: 100, thumbnailUrl: null, sortOrder: 0 }], page: 0, pageSize: 1, total: 2 })
    if (path.endsWith('/viewer-config')) { configurations++; return Response.json({ configJson: JSON.stringify({ visitorAllowDownload: true }) }) }
    return Response.json({ title: 'private', accessState: unlocked ? 'READY' : 'PASSWORD_REQUIRED', visibility: 'PASSWORD' })
  }
  try {
    const viewer = useViewerState('private')
    await viewer.initialize(); assert.equal(configurations, 0); assert.equal(viewer.allowDownload.value, false)
    assert.equal(await viewer.unlock('fixture-password'), true)
    assert.equal(configurations, 1); assert.equal(viewer.allowDownload.value, true)
    assert.equal(viewer.gallery.value?.accessState, 'READY')
    expired = true; await viewer.loadMore()
    assert.equal(viewer.state.value, 'password_prompt'); assert.equal(viewer.allowDownload.value, false)
    assert.equal(viewer.photos.value.length, 0)
  } finally { globalThis.fetch = oldFetch; globalThis.window = oldWindow }
})

for (const firstLoad of ['initialize', 'unlock'] as const) test(`late EMPTY ${firstLoad} cannot clear a newer ready configuration`, async () => {
  const oldWindow = globalThis.window, oldFetch = globalThis.fetch
  Object.assign(globalThis, { window: { location: { search: '', hash: '' } } })
  let finish!: (response: Response) => void, galleryRequests = 0, configRequests = 0
  globalThis.fetch = async url => {
    const path = String(url)
    if (path === '/api/auth/csrf') return Response.json({ token: 'fixture-csrf' })
    if (path.endsWith('/unlock')) return Response.json({ unlocked: true })
    if (path.endsWith('/viewer-config')) return ++configRequests === 1
      ? new Promise<Response>(resolve => finish = resolve)
      : Response.json({ configJson: '{"quality":"low","visitorAllowDownload":true}' })
    if (path.includes('/photos')) return Response.json({ items: [{ title: 'current', thumbnailUrl: null, width: 100, height: 100, sortOrder: 0 }], page: 0, pageSize: 50, total: 1 })
    return Response.json({ accessState: ++galleryRequests === 1 ? 'EMPTY' : 'READY' })
  }
  try {
    const viewer = useViewerState('fixture')
    const first = firstLoad === 'initialize' ? viewer.initialize() : viewer.unlock('fixture-password')
    for (let i = 0; i < 100 && !finish; i++) await Promise.resolve()
    assert.equal(typeof finish, 'function')
    await viewer.initialize()
    finish(Response.json({ configJson: '{"quality":"high"}' })); await first
    assert.equal(viewer.state.value, 'ready')
    assert.equal(viewer.viewerConfig.value?.quality, 'low')
    assert.equal(viewer.allowDownload.value, true)
    assert.equal(viewer.photos.value[0].title, 'current')
  } finally { globalThis.fetch = oldFetch; globalThis.window = oldWindow }
})

test('preview retries use the latest applied draft and reopen the snapshot gate for the new cycle', async () => {
  const oldWindow = globalThis.window, oldFetch = globalThis.fetch
  Object.assign(globalThis, { window: { location: { search: '?preview=fixture&embed=preview', hash: '' } } })
  let configs = 0, finishGallery!: (response: Response) => void, delayGallery = false
  globalThis.fetch = async url => {
    const path = String(url)
    if (path.endsWith('/viewer-config')) { configs++; return Response.json({ configJson: '{"quality":"low"}' }) }
    if (path.includes('/photos')) return Response.json({ items: [], page: 0, pageSize: 50, total: 0 })
    return delayGallery ? new Promise<Response>(resolve => finishGallery = resolve) : Response.json({ accessState: 'READY' })
  }
  try {
    const viewer = useViewerState('fixture'), config = createDefaultViewerConfig()
    assert.equal(viewer.setConfigSnapshot({ ...config, quality: 'high' }), true)
    await viewer.initialize()
    viewer.viewerConfig.value = { ...config, quality: 'mid' }
    await viewer.retry()
    assert.equal(viewer.viewerConfig.value?.quality, 'mid')
    delayGallery = true
    const retry = viewer.retry()
    assert.equal(viewer.setConfigSnapshot({ ...config, quality: 'low' }), true)
    finishGallery(Response.json({ accessState: 'READY' })); await retry
    assert.equal(viewer.viewerConfig.value?.quality, 'low')
    assert.equal(configs, 0)
  } finally { globalThis.fetch = oldFetch; globalThis.window = oldWindow }
})

test('preview session expiry and unlock preserve the latest successfully applied draft', async () => {
  const oldWindow = globalThis.window, oldFetch = globalThis.fetch
  Object.assign(globalThis, { window: { location: { search: '?preview=fixture&embed=preview', hash: '' } } })
  let expired = false, configs = 0
  globalThis.fetch = async url => {
    const path = String(url)
    if (path === '/api/auth/csrf') return Response.json({ token: 'fixture-csrf' })
    if (path.endsWith('/unlock')) { expired = false; return Response.json({ unlocked: true }) }
    if (path.endsWith('/viewer-config')) { configs++; return Response.json({ configJson: '{}' }) }
    if (path.includes('/photos')) return expired
      ? Response.json({ code: 'PUBLIC_SESSION_EXPIRED' }, { status: 401 })
      : Response.json({ items: [{ thumbnailUrl: null, title: 'private', width: 100, height: 100, sortOrder: 0 }], page: 0, pageSize: 1, total: 2 })
    return Response.json({ accessState: 'READY', visibility: 'PASSWORD' })
  }
  try {
    const viewer = useViewerState('fixture'), config = createDefaultViewerConfig()
    viewer.setConfigSnapshot({ ...config, quality: 'high' })
    await viewer.initialize()
    viewer.setAppliedConfigSnapshot({ ...config, quality: 'mid', visitorAllowDownload: true })
    expired = true; await viewer.loadMore()
    assert.equal(viewer.viewerConfig.value, null)
    assert.equal(viewer.allowDownload.value, false)
    assert.equal(await viewer.unlock('fixture-password'), true)
    assert.equal(viewer.viewerConfig.value?.quality, 'mid')
    assert.equal(viewer.allowDownload.value, true)
    assert.equal(configs, 0)
  } finally { globalThis.fetch = oldFetch; globalThis.window = oldWindow }
})
test('late config from a previous initialization cannot restore download access', async () => {
  const oldWindow = globalThis.window, oldFetch = globalThis.fetch
  Object.assign(globalThis, { window: { location: { search: '', hash: '' } } })
  let finish!: (response: Response) => void, galleryRequests = 0
  let configSignal: AbortSignal | null | undefined
  globalThis.fetch = async (url, init) => {
    if (String(url).endsWith('/viewer-config')) {
      configSignal = init?.signal
      return new Promise<Response>(resolve => finish = resolve)
    }
    if (String(url).includes('/photos')) return Response.json({ items: [], page: 0, pageSize: 50, total: 0 })
    return Response.json({ accessState: ++galleryRequests === 1 ? 'READY' : 'PASSWORD_REQUIRED' })
  }
  try {
    const viewer = useViewerState('private'), first = viewer.initialize()
    for (let i = 0; i < 20 && !finish; i++) await Promise.resolve()
    await viewer.initialize()
    const wasCancelled = configSignal?.aborted
    finish(Response.json({ configJson: '{"visitorAllowDownload":true}' })); await first
    await new Promise<void>(resolve => setImmediate(resolve))
    assert.equal(wasCancelled, true)
    assert.equal(viewer.state.value, 'password_prompt'); assert.equal(viewer.allowDownload.value, false)
  } finally { globalThis.fetch = oldFetch; globalThis.window = oldWindow }
})

test('an unresponsive gallery request ends in a retryable state', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const oldWindow = globalThis.window, oldFetch = globalThis.fetch
  Object.assign(globalThis, { window: { location: { search: '', hash: '' } } })
  let galleryRequests = 0
  let finishFirst!: (response: Response) => void
  globalThis.fetch = async (url, init) => {
    const path = String(url)
    if (path.endsWith('/viewer-config')) return new Response(null, { status: 404 })
    if (path.includes('/photos')) return Response.json({ items: [{ title: 'Recovered' }], page: 0, pageSize: 50, total: 1 })
    if (++galleryRequests > 1) return Response.json({ accessState: 'READY' })
    return new Promise<Response>((resolve, reject) => {
      finishFirst = resolve
      init?.signal?.addEventListener('abort', () => reject(init.signal!.reason), { once: true })
    })
  }
  const viewer = useViewerState('fixture')
  const loading = viewer.initialize()
  try {
    t.mock.timers.tick(15_000)
    await new Promise<void>(resolve => setImmediate(resolve))
    assert.equal(viewer.state.value, 'error')
    await viewer.retry()
    assert.equal(viewer.state.value, 'ready')
    assert.equal(viewer.photos.value[0].title, 'Recovered')
  } finally {
    finishFirst(new Response(null, { status: 503 }))
    await loading
    globalThis.fetch = oldFetch; globalThis.window = oldWindow
  }
})

test('a stalled photo page body can be retried without replacing the open album', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const oldWindow = globalThis.window, oldFetch = globalThis.fetch
  Object.assign(globalThis, { window: { location: { search: '', hash: '' } } })
  let pageRequests = 0
  let finishBody!: () => void
  globalThis.fetch = async (url, init) => {
    const path = String(url)
    if (path.endsWith('/viewer-config')) return new Response(null, { status: 404 })
    if (!path.includes('/photos')) return Response.json({ accessState: 'READY' })
    if (path.includes('page=0')) return Response.json({ items: [{ title: 'First' }], page: 0, pageSize: 1, total: 2 })
    if (++pageRequests > 1) return Response.json({ items: [{ title: 'Second' }], page: 1, pageSize: 1, total: 2 })
    return new Response(new ReadableStream({ start(controller) {
      finishBody = () => { if (!init?.signal?.aborted) controller.close() }
      init?.signal?.addEventListener('abort', () => controller.error(init.signal!.reason), { once: true })
    } }))
  }
  const viewer = useViewerState('fixture')
  await viewer.initialize()
  const paging = viewer.loadMore()
  try {
    t.mock.timers.tick(15_000)
    await new Promise<void>(resolve => setImmediate(resolve))
    assert.equal(viewer.loadingMore.value, false)
    assert.equal(viewer.state.value, 'ready')
    assert.deepEqual(viewer.photos.value.map(photo => photo.title), ['First'])
    assert.ok(viewer.error.value)
    await viewer.loadMore()
    assert.deepEqual(viewer.photos.value.map(photo => photo.title), ['First', 'Second'])
  } finally {
    finishBody()
    await paging
    globalThis.fetch = oldFetch; globalThis.window = oldWindow
  }
})

test('a denied photo page closes the private album even if the error body is interrupted', async () => {
  const oldWindow = globalThis.window, oldFetch = globalThis.fetch
  Object.assign(globalThis, { window: { location: { search: '', hash: '#s=fixture-link' } } })
  globalThis.fetch = async url => {
    const path = String(url)
    if (path.endsWith('/viewer-config')) return new Response(null, { status: 404 })
    if (!path.includes('/photos')) return Response.json({ accessState: 'READY', visibility: 'PRIVATE' })
    if (path.includes('page=0')) return Response.json({ items: [{ title: 'Private work' }], page: 0, pageSize: 1, total: 2 })
    const interruptedBody = new ReadableStream({ start(controller) {
      controller.error(new TypeError('Interrupted response'))
    } })
    return new Response(interruptedBody, { status: 403 })
  }

  try {
    const viewer = useViewerState('private')
    await viewer.initialize()
    assert.equal(viewer.state.value, 'ready')
    await viewer.loadMore()
    assert.equal(viewer.state.value, 'share_required')
    assert.deepEqual(viewer.photos.value, [])
  } finally { globalThis.fetch = oldFetch; globalThis.window = oldWindow }
})

test('network failure while unlocking keeps the password prompt available', async () => {
  const oldWindow = globalThis.window, oldFetch = globalThis.fetch
  Object.assign(globalThis, { window: { location: { search: '', hash: '' } } })
  let connected = false
  globalThis.fetch = async url => {
    const path = String(url)
    if (path === '/api/auth/csrf') {
      if (!connected) throw new TypeError('Network failure')
      return Response.json({ token: 'fixture-csrf' })
    }
    if (path.endsWith('/unlock')) return Response.json({ unlocked: true })
    if (path.endsWith('/viewer-config')) return new Response(null, { status: 404 })
    if (path.includes('/photos')) return Response.json({ items: [{ title: 'Private work' }], page: 0, pageSize: 50, total: 1 })
    return Response.json({ title: 'Private gallery', accessState: connected ? 'READY' : 'PASSWORD_REQUIRED' })
  }
  try {
    const viewer = useViewerState('fixture')
    await viewer.initialize()
    assert.equal(await viewer.unlock('fixture-password'), false)
    assert.equal(viewer.state.value, 'password_prompt')
    assert.equal(viewer.gallery.value?.title, 'Private gallery')
    assert.equal(viewer.unlocking.value, false)
    connected = true
    assert.equal(await viewer.unlock('fixture-password'), true)
    assert.equal(viewer.state.value, 'ready')
    assert.equal(viewer.photos.value[0].title, 'Private work')
  } finally { globalThis.fetch = oldFetch; globalThis.window = oldWindow }
})
