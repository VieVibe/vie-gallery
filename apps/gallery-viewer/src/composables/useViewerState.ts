import { computed, ref, toRaw } from 'vue'
import { parseViewerConfig, type ViewerConfig } from '@vie/gallery-contracts'
import { PublicApiClient, PublicApiError } from '../api/client'
import type { PublicGalleryResponse, PublicPhoto, PublicPhotoPage } from '../types/api'

export type ViewerState =
  | 'loading'
  | 'ready'
  | 'password_prompt'
  | 'share_required'
  | 'empty'
  | 'not_found'
  | 'error'

function markStartupStage(stage: string) {
  if (typeof performance !== 'undefined') performance.mark(`viewer:${stage}`)
}

function userMessage(error: PublicApiError, fallback: string) {
  if (error.isPasswordInvalid) return '密码不正确，请重新输入。'
  if (error.isSessionExpired) return '访问会话已过期，请重新输入密码。'
  if (error.code === 'CSRF_INVALID') return '解锁校验暂未完成，请重试。'
  if (error.isShareLinkRejected || error.status === 403) return '此空间需要有效的分享链接才能访问。'
  if (error.isNotFound) return '找不到这个相册空间，可能已被移除或链接有误。'
  if (error.isRateLimited) return '尝试次数过多，请稍后再试。'
  if (error.code === 'REQUEST_TIMEOUT') return error.message
  if (error.isNetworkError) return '网络连接异常，请检查网络后重试。'
  if (error.status === 400 || error.status === 422) return '请求参数有误，请稍后重试。'
  if (error.status >= 500) return '服务暂时不可用，请稍后重试。'
  return fallback
}

function isAccessFailure(error: unknown): error is PublicApiError {
  return error instanceof PublicApiError && (
    error.isPasswordRequired || error.isSessionExpired || error.isShareLinkRejected ||
    error.isNotFound || error.status === 401 || error.status === 403
  )
}

export function useViewerState(slug: string, options: { isPreviewEmbed?: () => boolean; waitForConfig?: boolean } = {}) {
  const client = new PublicApiClient()
  markStartupStage('entry')
  const state = ref<ViewerState>('loading')
  const gallery = ref<PublicGalleryResponse | null>(null)
  const photos = ref<PublicPhoto[]>([])
  const error = ref<string | null>(null)
  const unlocking = ref(false)
  const currentPage = ref(0)
  const pageSize = ref(50)
  const total = ref(0)
  const loadingMore = ref(false)
  const viewerConfig = ref<ViewerConfig | null>(null)
  const sceneStatus = ref<'idle' | 'loading' | 'ready' | 'error'>('idle')
  let pendingRequests = new AbortController()
  let requestVersion = 0

  const isReady = computed(() => state.value === 'ready')
  const isPublicReady = computed(() =>
    (isReady.value || isEmpty.value) && gallery.value?.accessState === 'READY' && gallery.value.visibility === 'PUBLIC'
  )
  const needsPassword = computed(() => state.value === 'password_prompt')
  const needsShareLink = computed(() => state.value === 'share_required')
  const isEmpty = computed(() => state.value === 'empty')
  const hasError = computed(() => state.value === 'error' || state.value === 'not_found')
  const hasMore = computed(() => photos.value.length < total.value)
  const allowDownload = computed(() => viewerConfig.value?.visitorAllowDownload === true)
  let latestPreviewConfig: ViewerConfig | undefined
  let configSnapshot: ViewerConfig | undefined
  let resolvePreviewBootstrap!: (config: ViewerConfig) => void
  const previewBootstrap = new Promise<ViewerConfig>(resolve => { resolvePreviewBootstrap = resolve })

  function waitForPreviewBootstrap(version: number): Promise<ViewerConfig | null> {
    return new Promise(resolve => {
      const timer = window.setTimeout(() => resolve(null), 350)
      previewBootstrap.then(config => {
        window.clearTimeout(timer)
        resolve(version === requestVersion ? config : null)
      })
    })
  }

  function cancelPendingRequests() {
    requestVersion++
    pendingRequests.abort()
  }

  function beginLoad() {
    // Public entries still read the server on every load. Preview cycles seed
    // their own snapshot from the latest draft, before access state is cleared.
    if (latestPreviewConfig && viewerConfig.value) latestPreviewConfig = structuredClone(toRaw(viewerConfig.value))
    configSnapshot = latestPreviewConfig ? structuredClone(latestPreviewConfig) : undefined
    cancelPendingRequests()
    pendingRequests = new AbortController()
    return requestVersion
  }

  async function loadConfig(version = requestVersion): Promise<ViewerConfig | null> {
    if (configSnapshot === undefined && options.isPreviewEmbed?.()) {
      const bootstrap = await waitForPreviewBootstrap(version)
      if (version !== requestVersion) return null
      if (bootstrap) {
        markStartupStage('config-ready')
        return bootstrap
      }
    }
    if (configSnapshot !== undefined) {
      markStartupStage('config-ready')
      return structuredClone(configSnapshot)
    }
    try {
      const cfg = await client.getViewerConfig(slug, pendingRequests.signal)
      if (version !== requestVersion) return null
      markStartupStage('config-ready')
      const serverConfig = cfg?.configJson ? parseViewerConfig(cfg.configJson, cfg.schemaVersion ?? 1, 'legacy').config : null
      return structuredClone(configSnapshot ?? serverConfig)
    } catch (cause) {
      if (version !== requestVersion) return null
      markStartupStage('config-ready')
      if (configSnapshot !== undefined && !isAccessFailure(cause)) {
        return structuredClone(configSnapshot)
      }
      // Only a successful empty response means the gallery has no authored
      // config. A failed read must not silently show a different default scene.
      throw cause
    }
  }
  function setConfigSnapshot(config: ViewerConfig): boolean {
    configSnapshot = structuredClone(config)
    latestPreviewConfig = structuredClone(config)
    viewerConfig.value = structuredClone(config)
    resolvePreviewBootstrap(structuredClone(config))
    return true
  }
  function setAppliedConfigSnapshot(config: ViewerConfig) {
    // Public runtime changes belong to the current visit. Only creator
    // previews retain a draft across retries and password unlocks.
    if (latestPreviewConfig !== undefined || options.isPreviewEmbed?.()) latestPreviewConfig = structuredClone(config)
    viewerConfig.value = structuredClone(config)
  }
  async function prepareScene(version: number, required: boolean) {
    sceneStatus.value = 'loading'
    try {
      const config = await loadConfig(version)
      if (version !== requestVersion) return
      viewerConfig.value = latestPreviewConfig ? structuredClone(latestPreviewConfig) : config
      sceneStatus.value = 'ready'
    } catch (cause) {
      if (version !== requestVersion) return
      if (required || isAccessFailure(cause)) throw cause
      sceneStatus.value = 'error'
    }
  }

  async function loadFirstPage(version: number) {
    const waitForScene = options.waitForConfig === true || options.isPreviewEmbed?.() === true
    const [, response] = await Promise.all([
      prepareScene(version, waitForScene),
      client.getPhotos(slug, 0, pageSize.value, pendingRequests.signal).then(result => {
        if (version !== requestVersion) return result
        markStartupStage('photos-ready')
        // The photo endpoint authorizes the album independently of scene configuration.
        if (!waitForScene) applyPhotoPage(result, true)
        return result
      })
    ])
    if (waitForScene && version === requestVersion) applyPhotoPage(response, true)
  }
  function applyPhotoPage(response: PublicPhotoPage, firstPage: boolean) {
    photos.value = firstPage ? response.items : [...photos.value, ...response.items]
    currentPage.value = response.page
    pageSize.value = response.pageSize
    total.value = response.total
    state.value = response.total === 0 ? 'empty' : 'ready'
  }
  function clearAccess() {
    viewerConfig.value = null
    sceneStatus.value = 'idle'
    photos.value = []
    total.value = 0
    gallery.value = null
    unlocking.value = false
    loadingMore.value = false
  }

  async function loadEmptyGallery(version: number) {
    const waitForScene = options.waitForConfig === true || options.isPreviewEmbed?.() === true
    await prepareScene(version, waitForScene)
    if (version === requestVersion) state.value = 'empty'
  }

  async function initialize() {
    const version = beginLoad()
    clearAccess()
    state.value = 'loading'
    error.value = null
    currentPage.value = 0

    try {
      const nextGallery = await client.getGallery(slug, pendingRequests.signal)
      if (version !== requestVersion) return
      gallery.value = nextGallery
      markStartupStage('access-ready')

      switch (nextGallery.accessState) {
        case 'READY':
          await loadFirstPage(version)
          break
        case 'PASSWORD_REQUIRED':
          state.value = 'password_prompt'
          break
        case 'SHARE_LINK_REQUIRED':
          state.value = 'share_required'
          error.value = '此空间需要有效的分享链接才能访问。'
          break
        case 'EMPTY':
          await loadEmptyGallery(version)
          break
        default:
          state.value = 'error'
          error.value = '空间返回了无法识别的访问状态，请稍后重试。'
      }
    } catch (cause) {
      if (version !== requestVersion) return
      handleError(cause, '加载相册空间失败，请稍后重试。')
    }
  }

  async function unlock(password: string): Promise<boolean> {
    if (unlocking.value) return false
    const version = beginLoad()
    viewerConfig.value = null
    unlocking.value = true
    error.value = null
    try {
      const { signal } = pendingRequests
      await client.unlock(slug, password, signal)
      if (version !== requestVersion) return false
      const nextGallery = await client.getGallery(slug, signal)
      if (version !== requestVersion) return false
      gallery.value = nextGallery
      markStartupStage('access-ready')
      if (nextGallery.accessState === 'READY') {
        state.value = 'loading'
        await loadFirstPage(version)
      } else if (nextGallery.accessState === 'EMPTY') {
        await loadEmptyGallery(version)
        if (version !== requestVersion) return false
      } else {
        state.value = nextGallery.accessState === 'PASSWORD_REQUIRED' ? 'password_prompt' : 'share_required'
      }
      return version === requestVersion && (state.value === 'ready' || state.value === 'empty')
    } catch (cause) {
      if (version !== requestVersion) return false
      handleError(cause, '解锁相册失败，请稍后重试。', true)
      return false
    } finally {
      if (version === requestVersion) unlocking.value = false
    }
  }

  async function loadPhotos(page = 0, requestedPageSize = pageSize.value, version = requestVersion) {
    if (version !== requestVersion) return
    const response: PublicPhotoPage = await client.getPhotos(slug, page, requestedPageSize, pendingRequests.signal)
    if (version !== requestVersion) return

    applyPhotoPage(response, page === 0)
  }

  async function loadMore() {
    if (loadingMore.value || !hasMore.value || state.value !== 'ready') return
    const version = requestVersion
    loadingMore.value = true
    error.value = null
    try {
      await loadPhotos(currentPage.value + 1, pageSize.value, version)
    } catch (cause) {
      if (version !== requestVersion) return
      // Loading another page must not replace an already usable gallery with a
      // full-screen error. Keep the ready state and expose a retryable message.
      if (isAccessFailure(cause)) {
        handleError(cause, '访问已失效，请重新解锁。')
        return
      }
      if (cause instanceof PublicApiError) {
        error.value = userMessage(cause, '加载更多照片失败，请重试。')
      } else {
        error.value = '加载更多照片失败，请重试。'
      }
    } finally {
      if (version === requestVersion) loadingMore.value = false
    }
  }

  async function retryScene() {
    if (!isReady.value || sceneStatus.value !== 'error') return
    const version = requestVersion
    try {
      await prepareScene(version, false)
    } catch (cause) {
      if (version === requestVersion) handleError(cause, '空间漫游暂时无法加载。')
    }
  }

  function handleError(cause: unknown, fallback: string, preservePasswordPrompt = false) {
    cancelPendingRequests()
    unlocking.value = false
    const passwordPrompt = preservePasswordPrompt && gallery.value?.accessState === 'PASSWORD_REQUIRED'
    if (!passwordPrompt) clearAccess()
    if (cause instanceof PublicApiError) {
      if (cause.isSessionExpired || cause.isPasswordRequired) {
        clearAccess()
        state.value = 'password_prompt'
        error.value = userMessage(cause, fallback)
        return
      }
      if (cause.isShareLinkRejected) {
        clearAccess()
        state.value = 'share_required'
      } else if (passwordPrompt && (cause.code === 'REQUEST_TIMEOUT' || cause.isNetworkError)) {
        state.value = 'password_prompt'
      } else if (preservePasswordPrompt && (cause.isPasswordInvalid || cause.status === 401 || cause.status === 403)) {
        state.value = 'password_prompt'
      } else if (cause.isNotFound) {
        state.value = 'not_found'
      } else if (cause.status === 403) {
        state.value = 'share_required'
      } else {
        state.value = 'error'
      }
      error.value = userMessage(cause, fallback)
      return
    }
    state.value = 'error'
    error.value = fallback
  }

  async function retry() {
    await initialize()
  }

  return {
    state,
    gallery,
    photos,
    error,
    unlocking,
    currentPage,
    pageSize,
    total,
    loadingMore,
    isReady,
    isPublicReady,
    needsPassword,
    needsShareLink,
    isEmpty,
    hasError,
    hasMore,
    viewerConfig,
    sceneStatus,
    retryScene,
    setConfigSnapshot,
    setAppliedConfigSnapshot,
    allowDownload,
    initialize,
    cancelPendingRequests,
    unlock,
    loadPhotos,
    loadMore,
    retry
  }
}

export type ViewerStateComposable = ReturnType<typeof useViewerState>
