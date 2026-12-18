<script setup lang="ts">
import { computed, defineAsyncComponent, ref, onMounted, onUnmounted, watch, nextTick, type CSSProperties } from 'vue'
import { SPATIAL_PRESETS, applySpatialPreset, resolveSpatialPreset, type SpatialPreset, type ViewerConfig } from '@vie/gallery-contracts'
import { isTrustedPreviewMessage, normalizeViewerConfig, serializeViewerConfig, ViewerConfigValidationError } from '@vie/gallery-contracts'
import { useViewerState } from './composables/useViewerState'
import { PublicApiClient, readShareToken } from './api/client'
import { applyViewerSeo, clearViewerSeo } from './lib/seo'
import { photoLabel } from './lib/photoTitle'
import type { EngineMetrics, ViewerEngine } from './core/ViewerEngine'
import PasswordPrompt from './components/PasswordPrompt.vue'
import EmptyState from './components/EmptyState.vue'
import ErrorState from './components/ErrorState.vue'
import AlbumPresentation from './components/AlbumPresentation.vue'
import PhotoWall from './components/PhotoWall.vue'
import Icon from './components/Icon.vue'
import type { MemoryWorldState } from './plugins/CollectionStagePlugin'
import { pluginRegistry } from './plugins/registry'
const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
const reducedMotion = ref(motionQuery.matches)
const motionChanged = () => { reducedMotion.value = motionQuery.matches }
const worldState = ref<MemoryWorldState>({ index: 0, groupStart: 0, groupCount: 0, playing: false, sound: false, status: '' })
function worldAction(name: string) { engine?.getEventBus().emit('world:action', name); engine?.wakeUp() }
function setWorldSound(enabled: boolean) { engine?.getEventBus().emit('world:sound', enabled) }

const MemoryWorldControls = defineAsyncComponent(() => import('./components/MemoryWorldControls.vue'))
const LightboxModal = defineAsyncComponent(() => import('./components/LightboxModal.vue'))
const VisitorShareModal = defineAsyncComponent(() => import('./components/VisitorShareModal.vue'))

// 从 URL 获取 slug。生产环境没有 slug 时不回退 demo 内容。
const slug = location.pathname.split('/').filter(Boolean).pop() || ''
const params = new URLSearchParams(location.search)
const embeddedPreview = params.get('embed') === 'preview'
const creatorPreview = params.has('preview')
const hasShareToken = !!readShareToken()
const liveWindowPreview = creatorPreview && params.get('live') === 'config' && !!window.opener

// 状态机
const viewer = useViewerState(slug, { isPreviewEmbed: isConfigPreview, waitForConfig: creatorPreview })
let previewProgressTimer: number | null = null
let previewProgressDeadline: number | null = null
function stopPreviewProgress() {
  if (previewProgressTimer !== null) window.clearInterval(previewProgressTimer)
  if (previewProgressDeadline !== null) window.clearTimeout(previewProgressDeadline)
  previewProgressTimer = null
  previewProgressDeadline = null
}
watch(viewer.state, state => {
  if (['password_prompt', 'share_required', 'not_found', 'error'].includes(state)) stopPreviewProgress()
})

// SEO defaults to noindex until the public gallery has loaded successfully.
watch(
  () => [viewer.state.value, viewer.gallery.value, viewer.isPublicReady.value, viewer.photos.value],
  () => applyViewerSeo({
    slug,
    isPublicReady: viewer.isPublicReady.value,
    gallery: viewer.gallery.value,
    fallbackCoverUrl: viewer.photos.value?.[0]?.thumbnailUrl ?? null
  }),
  { immediate: true }
)

// 配置预览始终打开空间模式。普通预览从访客相册开始。
type ViewerViewMode = '3d' | '2d'
const VIEW_MODE_STORAGE_KEY = 'vie:view-mode'
const storedViewMode = (() => {
  try {
    return window.localStorage.getItem(VIEW_MODE_STORAGE_KEY)
  } catch {
    return null
  }
})()
const initialSpatial = isConfigPreview() || (!creatorPreview && storedViewMode === '3d')
const viewMode = ref<ViewerViewMode>(initialSpatial ? '3d' : '2d')
const compactAlbum = ref(false)
let albumScrollPosition = 0
watch(viewMode, async (mode, previous) => {
  if (isEmbedPreview()) return
  if (previous === '2d') {
    albumScrollPosition = window.scrollY
    return
  }
  await nextTick()
  if (mode === viewMode.value) window.scrollTo({ top: albumScrollPosition, behavior: 'instant' })
})
const showEarlyAlbum = computed(() =>
  viewMode.value === '2d' && !isEmbedPreview() && viewer.state.value === 'loading' &&
  viewer.gallery.value?.accessState === 'READY' && viewer.gallery.value.photoCount > 0
)
const albumTotal = computed(() => showEarlyAlbum.value ? viewer.gallery.value?.photoCount ?? 0 : viewer.total.value)
const fullscreenAvailable = typeof document.documentElement.requestFullscreen === 'function'
watch(viewMode, (mode) => {
  if (creatorPreview || webglFallbackMessage.value || viewer.sceneStatus.value === 'error') return
  try {
    window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, mode)
  } catch {
    // 隐私模式下写入会失败，忽略即可
  }
})
watch(
  () => [viewer.isReady.value, viewer.isEmpty.value, viewMode.value],
  async ([isReady, isEmpty, mode]) => {
    if ((!isReady && !isEmpty) || mode !== '2d') return
    await nextTick()
    performance.mark('viewer:interactive')
    if (isConfigPreview()) notifyParentReady()
  }
)
const webglFallbackMessage = ref('')
const spatialUnavailable = ref(false)
watch(viewer.sceneStatus, status => {
  if (status === 'error' && viewMode.value === '3d') viewMode.value = '2d'
})

// WebGL Engine
const canvasRef = ref<HTMLCanvasElement | null>(null)
// 响应式的引擎就绪标志：engine 实例本身不是响应式对象，
// HUD 的挂载状态必须依赖 ref 才能在引擎创建/销毁后正确刷新。
const engineReady = ref(false)
let engine: ViewerEngine | null = null
let engineInitVersion = 0
let viewerEngineModule: typeof import('./core/ViewerEngine') | null = null
let viewer3dModules: Promise<[typeof import('three'), typeof import('./core/ViewerEngine'), typeof import('./core/AlbumResources')]> | null = null
function loadViewer3dModules() {
  if (!viewer3dModules) {
    viewer3dModules = Promise.all([import('three'), import('./core/ViewerEngine'), import('./core/AlbumResources')]).then(modules => {
      viewerEngineModule = modules[1]
      performance.mark('viewer:engine-module-ready')
      return modules
    }).catch(error => {
      viewer3dModules = null
      throw error
    })
  }
  return viewer3dModules
}
let webglLostHandler: (() => void) | null = null

// Lightbox
const showLightbox = ref(false)
const lightboxIndex = ref(0)
let lightboxSession = 0
const lastViewed = ref(0)
const currentPhotoIndex = computed(() => worldState.value.index)
const stagePhoto = computed(() => viewer.photos.value[currentPhotoIndex.value])
const sceneConfig = computed(() => viewer.viewerConfig.value)
const collectionPreset = computed(() => sceneConfig.value ? resolveSpatialPreset(sceneConfig.value) : 'memory-life')
const world = computed(() => SPATIAL_PRESETS.find(item => item.id === collectionPreset.value)!)
const sceneStyle = computed<CSSProperties>(() => ({
  '--scene-color': world.value.color, '--scene-tone': world.value.color, '--world-accent': world.value.accent
}))
const isImmersive = ref(false)
const immersiveButton = ref<HTMLButtonElement | null>(null)
const immersiveExit = ref<HTMLButtonElement | null>(null)
async function setImmersive(enabled: boolean) {
  isImmersive.value = enabled
  engine?.getEventBus().emit('stage:immersive', enabled)
  engine?.wakeUp()
  await nextTick()
  ;(enabled ? immersiveExit.value : immersiveButton.value)?.focus({ preventScroll: true })
}
watch(() => !!worldState.value.arc, async active => {
  if (!engineReady.value || isImmersive.value || showLightbox.value || showShareSheet.value) return
  await nextTick()
  if (active) canvasRef.value?.focus({ preventScroll: true })
  else document.querySelector<HTMLButtonElement>('.arc-enter')?.focus({ preventScroll: true })
})
function handleImmersiveKey(event: KeyboardEvent) {
  if ((!isImmersive.value && !worldState.value.arc) || showLightbox.value || showShareSheet.value ||
    event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return
  if (event.key === 'Escape') {
    if (isImmersive.value) void setImmersive(false)
    else worldAction('arc')
  } else if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
    event.preventDefault()
    stepStage(event.key === 'ArrowRight' ? 1 : -1)
  }
}
watch(viewMode, () => { if (isImmersive.value) void setImmersive(false) })
function stepStage(direction: number) {
  engine?.getEventBus().emit('stage:step', direction)
  engine?.wakeUp()
}

// HUD Controls
const styleBusy = ref(false)
async function selectStyle(mode: SpatialPreset) {
  const active = engine
  if (!active || styleBusy.value || mode === collectionPreset.value) return
  styleBusy.value = true
  try {
    const current = active.getRequestedConfig()
    const next = applySpatialPreset(current, mode)
    const switchScene = async () => {
      if (engine !== active) return
      await active.replaceConfig(next)
      if (engine === active) active.wakeUp()
    }
    if (!reducedMotion.value && document.startViewTransition) {
      const transition = document.startViewTransition(switchScene)
      active.notifyTransitionStart()
      // The browser still composites both worlds after Vue has updated.
      const finish = () => active.notifyTransitionEnd()
      void transition.finished.then(finish, finish)
      await transition.updateCallbackDone
    } else await switchScene()
    if (engine !== active) return
    viewer.setAppliedConfigSnapshot(active.getRequestedConfig())
    if (!reducedMotion.value) worldAction('play')
    active.wakeUp()
  } catch { webglFallbackMessage.value = '风格暂未切换成功，请再试一次。' }
  finally { styleBusy.value = false }
}
const showShareSheet = ref(false)
const isFullscreen = ref(false)
watch(() => viewer.isReady.value || showEarlyAlbum.value, accessible => {
  if (accessible) return
  lastViewed.value = 0
  showLightbox.value = false
  showShareSheet.value = false
})
watch(() => showLightbox.value || showShareSheet.value, open => engine?.getEventBus().emit('stage:suspend', open))
watch(showShareSheet, open => { if (open) engine?.getEventBus().emit('photo:blur') })
const showApm = ref(false)
const diagnosticsEnabled = import.meta.env.DEV || import.meta.env.VITE_VIEWER_DIAGNOSTICS === 'true'
const apmMetrics = ref<EngineMetrics | null>(null)

onMounted(() => {
  motionQuery.addEventListener('change', motionChanged)
  window.addEventListener('keydown', handleImmersiveKey)
  window.addEventListener('message', handlePostMessage)
  if (isConfigPreview()) {
    previewHost()?.postMessage({ type: 'VIE_PREVIEW_BOOTSTRAP_REQUEST' }, adminEmbedOrigin())
    previewProgressTimer = window.setInterval(() => {
      previewHost()?.postMessage({ type: 'VIE_PREVIEW_PROGRESS' }, adminEmbedOrigin())
    }, 5000)
    previewProgressDeadline = window.setTimeout(stopPreviewProgress, 120000)
    if (viewMode.value === '3d') {
      void loadViewer3dModules().catch(() => {})
    }
  }
  viewer.initialize()
  document.addEventListener('fullscreenchange', handleFullscreenChange)
})

onUnmounted(() => {
  motionQuery.removeEventListener('change', motionChanged)
  window.removeEventListener('keydown', handleImmersiveKey)
  stopPreviewProgress()
  document.removeEventListener('fullscreenchange', handleFullscreenChange)
  window.removeEventListener('message', handlePostMessage)
  viewer.cancelPendingRequests()
  destroy3DEngine()
  clearViewerSeo()
})

function isEmbedPreview() {
  return embeddedPreview && window.parent !== window
}
function isConfigPreview() { return isEmbedPreview() || liveWindowPreview }
function previewHost(): Window | null { return isEmbedPreview() ? window.parent : liveWindowPreview ? window.opener : null }

function adminEmbedOrigin() {
  if (import.meta.env.VITE_ADMIN_ORIGIN) return new URL(import.meta.env.VITE_ADMIN_ORIGIN).origin
  const { protocol, hostname, port } = window.location
  if (import.meta.env.DEV && ['5174', '5175', '15174'].includes(port)) return protocol + '//' + hostname + ':' + (port === '15174' ? '15173' : '5173')
  return window.location.origin
}
let previewSequence = 0
async function handlePostMessage(event: MessageEvent) {
  const origin = adminEmbedOrigin()
  const host = previewHost()
  if (!host || !isTrustedPreviewMessage(event, host, origin)) return
  const bootstrap = event.data?.type === 'VIE_PREVIEW_BOOTSTRAP'
  if (bootstrap && !engineReady.value && Number.isSafeInteger(event.data.sequence)) {
    const result = normalizeViewerConfig(event.data.config)
    if (result.issues.length) return
    viewer.setConfigSnapshot(result.config)
    // Once init has captured a config, seed state but defer acknowledgment so
    // READY triggers CONFIG_UPDATE after init instead of racing plugin setup.
    if (!engine) {
      host.postMessage({ type: 'VIE_PREVIEW_BOOTSTRAP_APPLIED', sequence: event.data.sequence }, origin)
    }
    return
  }
  if ((!bootstrap && event.data?.type !== 'VIE_CONFIG_UPDATE') || !Number.isSafeInteger(event.data.sequence) || event.data.sequence <= previewSequence) return
  const sequence: number = event.data.sequence
  previewSequence = sequence
  try {
    const result = normalizeViewerConfig(event.data.config)
    if (result.issues.length) throw new ViewerConfigValidationError(result.issues)
    serializeViewerConfig(result.config)
    const activeEngine = engine
    if (activeEngine) {
      const runtimeConfig = structuredClone(result.config)
      await activeEngine.replaceConfig(runtimeConfig)
      if (sequence !== previewSequence || activeEngine !== engine) return
    } else if (viewMode.value !== '2d') {
      throw new Error('预览尚未就绪，请重试。')
    }
    if (sequence !== previewSequence) return
    viewer.setAppliedConfigSnapshot(result.config)
    if (bootstrap) {
      host.postMessage({ type: 'VIE_PREVIEW_BOOTSTRAP_APPLIED', sequence }, origin)
    } else {
      host.postMessage({ type: 'VIE_CONFIG_APPLIED', sequence,
        effectiveQuality: activeEngine?.getEffectiveQuality() ?? 'low',
        reason: activeEngine?.getQualityReason() ?? (viewMode.value === '2d' ? 'classic 2D preview' : null) }, origin)
    }
  } catch (cause) {
    if (sequence !== previewSequence) return
    host.postMessage({ type: 'VIE_CONFIG_APPLIED', sequence, effectiveQuality: engine?.getEffectiveQuality() ?? 'low', reason: null,
      error: cause instanceof ViewerConfigValidationError ? cause.message : '预览应用失败，请重试。' }, origin)
  }
}
function notifyParentReady() {
  if (isConfigPreview()) {
    stopPreviewProgress()
    previewHost()?.postMessage({ type: 'VIE_PREVIEW_READY' }, adminEmbedOrigin())
  }
}

function handleFullscreenChange() {
  isFullscreen.value = !!document.fullscreenElement
}

function toggleFullscreen() {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen?.().catch(() => {
      webglFallbackMessage.value = '浏览器暂不支持全屏，可继续在当前窗口欣赏。'
    })
  } else {
    document.exitFullscreen().catch(() => {})
  }
}

function returnToStart() {
  if (viewMode.value === '3d') resetView()
  else window.scrollTo({ top: 0, behavior: motionQuery.matches ? 'instant' : 'smooth' })
}

// 监听照片数据加载或视图模式切换后初始化 3D 引擎；
// "加载更多"追加照片时只增量刷新场景，不重建引擎（保留相机与特效状态）。
let scenePhotoCount = 0
watch(
  () => [viewer.gallery.value?.accessState, viewMode.value],
  ([accessState, mode]) => {
    if (accessState === 'READY' && mode === '3d') void loadViewer3dModules().catch(() => {})
  }
)
watch(
  [viewer.isReady, viewer.isEmpty, viewMode, viewer.sceneStatus, () => viewer.photos.value.length] as const,
  async ([isReady, isEmpty, mode, sceneStatus, photoCount]) => {
    const canInit3d = mode === '3d' && sceneStatus === 'ready' && (isReady || (isEmbedPreview() && isEmpty))
    if (!canInit3d) {
      destroy3DEngine()
      return
    }

    if (engine) {
      if (photoCount !== scenePhotoCount) {
        scenePhotoCount = photoCount
        refresh3DPhotos()
      }
      return
    }

    await nextTick()
    init3DEngine()
  }
)

watch(viewer.loadingMore, async loading => {
  if (loading) return
  await nextTick()
  engine?.getEventBus().emit('stage:load-finished')
})

function scenePhotos() {
  return viewer.photos.value.length ? viewer.photos.value : (isDevDemo() ? createDemoFallbackPhotos() : [])
}
function refresh3DPhotos() {
  engine?.syncPhotos(scenePhotos())
}

async function init3DEngine() {
  if (!canvasRef.value) return
  destroy3DEngine()
  const initVersion = engineInitVersion
  webglFallbackMessage.value = ''
  let initializingEngine: ViewerEngine | null = null

  try {
    const [, engineModule, { createAlbumResources }] = await loadViewer3dModules()
    if (initVersion !== engineInitVersion || viewMode.value !== '3d' || !canvasRef.value) return
    const canvas = canvasRef.value
    if (!canvas) return
    viewerEngineModule = engineModule
    const rawPhotos = viewer.photos.value
    if (!rawPhotos || rawPhotos.length === 0) {
      if (!isDevDemo() && !isEmbedPreview()) return
    }

    const activeEngine = new engineModule.ViewerEngine(canvas, viewer.viewerConfig.value ?? undefined, createAlbumResources)
    activeEngine.getPluginManager().setRegistry(pluginRegistry)
    initializingEngine = activeEngine
    engine = activeEngine
    activeEngine.getEventBus().on('effects:fallback', (data: { message: string }) => {
      webglFallbackMessage.value = data.message
    })
    activeEngine.getEventBus().on('quality:fallback', (data: { message: string }) => fallbackTo2D(data.message))

    // 创建 3D Photo Mesh 列表（严格只使用真实空间中上传的照片）
    activeEngine.syncPhotos(scenePhotos())
    scenePhotoCount = viewer.photos.value.length

    try {
      const initialConfig = isEmbedPreview()
        ? viewer.viewerConfig.value
        : viewer.state.value === 'ready' || viewer.state.value === 'empty' ? viewer.viewerConfig.value : undefined
      if (initialConfig === undefined && slug) {
        const data = await new PublicApiClient().getViewerConfig(slug)
        if (initVersion !== engineInitVersion) return
        activeEngine.getConfigManager().adoptServerResponse(data, !creatorPreview)
      }
      await activeEngine.init(initialConfig, { applyLocalPreferences: !creatorPreview, allowUrlOverrides: !hasShareToken && !creatorPreview })
    } catch (err) {
      if (!isEmbedPreview() || viewer.viewerConfig.value) throw err
      await activeEngine.init()
    }
    if (initVersion !== engineInitVersion) {
      initializingEngine.dispose()
      if (engine === initializingEngine) engine = null
      return
    }

    viewer.setAppliedConfigSnapshot(activeEngine.getRequestedConfig())
    activeEngine.getEventBus().on('world:state', (state: MemoryWorldState) => {
      worldState.value = state
      lastViewed.value = state.index
    })
    activeEngine.getEventBus().on('stage:open', openLightbox)
    if (lastViewed.value > 0) activeEngine.getEventBus().emit('stage:select', lastViewed.value)
    activeEngine.getEventBus().on('stage:load-more', async () => {
      if (engine !== activeEngine) return
      await viewer.loadMore()
      await nextTick()
      if (!viewer.loadingMore.value) activeEngine.getEventBus().emit('stage:load-finished')
    })
    activeEngine.getEventBus().emit('stage:request-state')

    // 监听 APM 探针
    activeEngine.getEventBus().on('metrics:update', (metrics: EngineMetrics) => {
      apmMetrics.value = metrics
    })

    webglLostHandler = () => fallbackTo2D('3D 渲染连接中断，已切换到经典画廊，照片仍可正常浏览。')
    activeEngine.getEventBus().on('webgl:lost', webglLostHandler)

    activeEngine.start()
    if (!reducedMotion.value && !worldState.value.playing) worldAction('play')
    engineReady.value = true
    spatialUnavailable.value = false
    performance.mark('viewer:interactive')
    notifyParentReady()
  } catch (err) {
    if (initVersion !== engineInitVersion) {
      initializingEngine?.dispose()
      if (engine === initializingEngine) engine = null
      return
    }
    if (!(viewerEngineModule !== null && err instanceof viewerEngineModule.WebGLUnavailableError)) console.error('Failed to init 3D engine:', err)
    fallbackTo2D(
      viewerEngineModule !== null && err instanceof viewerEngineModule.WebGLUnavailableError
        ? '当前设备无法使用 3D，已切换到经典画廊，照片仍可正常浏览。'
        : '3D 画廊暂时无法启动，已切换到经典画廊，照片仍可正常浏览。'
    )
  }
}

function fallbackTo2D(message: string) {
  if (webglFallbackMessage.value && viewMode.value === '2d') return
  destroy3DEngine()
  webglFallbackMessage.value = message
  spatialUnavailable.value = true
  viewMode.value = '2d'
}

function selectLightboxPhoto(index: number) {
  lightboxIndex.value = lastViewed.value = index
  if (collectionPreset.value) engine?.getEventBus().emit('stage:select', index)
}

async function loadNextLightboxPhoto(index: number) {
  if (viewer.loadingMore.value) return
  const session = lightboxSession
  await viewer.loadMore()
  if (showLightbox.value && session === lightboxSession && lightboxIndex.value === index - 1 && viewer.photos.value[index]) {
    selectLightboxPhoto(index)
  }
}

function closeLightbox() {
  showLightbox.value = false
  engine?.getEventBus().emit('photo:blur')
}

// 演示内容只在本地开发构建可访问，生产环境不会显示 demo 相册。
function isDevDemo() {
  return import.meta.env.DEV && slug === 'demo'
}

function createDemoFallbackPhotos() {
  return Array.from({ length: 12 }).map((_, i) => ({
    title: `Demo Photo ${i + 1}`,
    thumbnailUrl: `https://picsum.photos/800/600?random=${i + 1}`,
    width: 800,
    height: 600,
    sortOrder: i
  }))
}

function destroy3DEngine() {
  engineInitVersion++
  if (engine && webglLostHandler) {
    engine.getEventBus().off('webgl:lost', webglLostHandler)
  }

  webglLostHandler = null
  scenePhotoCount = 0

  if (engine) {
    engine.stop()
    engine.dispose()
    engine = null
  }
  engineReady.value = false
  isImmersive.value = false
  worldState.value = { index: 0, groupStart: 0, groupCount: 0, playing: false, sound: false, status: '' }
}

async function handleUnlock(password: string) {
  const success = await viewer.unlock(password)
  if (!success && viewer.error.value) {
    // handled in state
  }
}

function openLightbox(index: number) {
  if (showShareSheet.value) {
    engine?.getEventBus().emit('photo:blur')
    return
  }
  if (index < 0 || index >= viewer.photos.value.length) return
  lightboxSession++
  lightboxIndex.value = lastViewed.value = index
  showLightbox.value = true
}

function startAlbum() {
  if (creatorPreview && collectionPreset.value && !spatialUnavailable.value) viewMode.value = '3d'
  else openLightbox(0)
}

function toggleViewMode() {
  viewMode.value = viewMode.value === '3d' ? '2d' : '3d'
  if (viewMode.value === '3d') void viewer.retryScene()
}

function markAlbumReady() {
  if (viewMode.value !== '2d') return
  if (!performance.getEntriesByName('viewer:first-photo-rendered').length) performance.mark('viewer:first-photo-rendered')
}

// 照片数量与视图模式共同决定 HUD 装载：
// 2D 视图/无照片时不再渲染 3D 专属控件（自动巡航、陀螺仪、氛围预设）。
const hudState = computed(() => {
  if (!viewer.isReady.value || viewer.photos.value.length === 0) return 'empty' as const
  return viewMode.value === '3d' && !engineReady.value ? 'pending' as const : 'ready' as const
})
const show3dHud = computed(() => viewMode.value === '3d' && hudState.value === 'ready')

// 视角复位：回到默认机位，不打断配置中的自动漫游状态
function resetView() {
  if (!engine) return
  engine.resetView()
}

</script>

<template>
  <div
    class="viewer-app-root"
    :style="sceneStyle"
    :class="{
      'is-spatial': viewMode === '3d' && (viewer.isReady.value || isEmbedPreview()),
      'is-memory-world': viewMode === '3d',
      'is-editorial': viewMode === '2d',
      'is-embedded': isEmbedPreview(),
      'is-live-preview': liveWindowPreview,
      'is-immersive': isImmersive
    }"
  >
    <!-- 1. 加载中状态 -->
    <div v-if="viewer.state.value === 'loading' && !showEarlyAlbum" class="loading-screen" role="status" aria-live="polite" aria-busy="true">
      <div class="loader-box">
        <span class="loader-wordmark" aria-hidden="true">阳光明媚</span>
        <div class="loader-line" aria-hidden="true"></div>
        <p class="loader-text">正在打开影展…</p>
      </div>
    </div>

    <!-- 2. 密码解锁状态 -->
    <PasswordPrompt
      v-else-if="viewer.needsPassword.value"
      :is-unlocking="viewer.unlocking.value"
      :error="viewer.error.value"
      :gallery-title="viewer.gallery.value?.title"
      @unlock="handleUnlock"
      @edit="viewer.error.value = null"
    />

    <!-- 3. Admin 嵌入预览：草稿/未公开时仍渲染 WebGL 沙盒 -->
    <div v-else-if="isEmbedPreview() && viewMode === '3d' && (viewer.isReady.value || viewer.isEmpty.value)" class="gallery-viewport embed-preview">
      <div class="canvas-container">
        <canvas ref="canvasRef" class="webgl-canvas memory-canvas" tabindex="0" :data-world="collectionPreset" :data-has-more="viewer.hasMore.value || undefined" :data-photo-total="viewer.total.value" :aria-label="`${world.label}，${world.instruction}。空格或 Enter 触发，R 重置；方向键选图。`"></canvas>
      </div>
    </div>

    <!-- 3D 预览失败时，嵌入页也保留可浏览的照片网格 -->
    <div v-else-if="isEmbedPreview() && viewMode === '2d' && (viewer.isReady.value || viewer.isEmpty.value)" class="gallery-viewport embed-preview embed-fallback-viewport">
      <div v-if="webglFallbackMessage" class="webgl-fallback-banner" role="status">
        <Icon name="grid" :size="16" />
        <span>{{ webglFallbackMessage }}</span>
        <button type="button" @click="webglFallbackMessage = ''">知道了</button>
      </div>
      <main class="embed-fallback-main">
        <PhotoWall :photos="viewer.photos.value" prioritize-first-photos @select="openLightbox" @first-photo-rendered="markAlbumReady" />
      </main>
    </div>

    <!-- 4. 空相册状态 -->
    <EmptyState
      v-else-if="viewer.isEmpty.value"
      :message="viewer.gallery.value?.title ? `“${viewer.gallery.value.title}” 还没有作品，创作者正在准备照片，请稍后再来欣赏。` : undefined"
    />

    <!-- 5. 错误状态 -->
    <ErrorState
      v-else-if="viewer.state.value === 'not_found'"
      title="找不到这场影展"
      :message="viewer.error.value || '展厅可能已被移除，请检查链接，或向创作者索取新的链接。'"
      @retry="viewer.retry"
    />

    <ErrorState
      v-else-if="viewer.state.value === 'share_required'"
      title="请使用分享链接进入"
      :message="viewer.error.value || '这是一个私密展厅，请向创作者索取新的分享链接。'"
      @retry="viewer.retry"
    />

    <ErrorState
      v-else-if="viewer.state.value === 'error'"
      title="影展暂时无法打开"
      :message="viewer.error.value || '加载相册数据时遇到问题，请重试。'"
      @retry="viewer.retry"
    />

    <!-- 5. 就绪：沉浸式双模画廊 -->
    <div v-else-if="viewer.isReady.value || showEarlyAlbum" class="gallery-viewport">
      <div v-if="viewMode === '3d' && apmMetrics?.failedTextures && !webglFallbackMessage" class="webgl-fallback-banner" role="status">
        <span>{{ apmMetrics?.failedTextures }} 张照片的预览暂未载入</span>
        <button type="button" @click="engine?.retryPhotoTextures()">重试照片预览</button>
      </div>
      <div v-if="webglFallbackMessage" class="webgl-fallback-banner" role="status">
        <Icon name="grid" :size="16" />
        <span>{{ webglFallbackMessage }}</span>
        <button type="button" @click="webglFallbackMessage = ''">知道了</button>
      </div>

      <header class="exhibition-header" :class="{ 'green-flow ripple-surface': viewMode === '2d' }" :inert="isImmersive || undefined">
        <button type="button" class="exhibition-brand" @click="returnToStart" :aria-label="viewMode === '3d' ? '阳光明媚 · 回到展厅起点' : '阳光明媚 · 回到封面'"><img src="/favicon.svg" width="30" height="30" alt="" /><span>阳光明媚</span></button>
        <div class="exhibition-tools">
          <button type="button" class="exhibition-mode" :disabled="showEarlyAlbum" @click="toggleViewMode">
            <Icon :name="viewMode === '3d' ? 'grid' : 'cube'" :size="16" />
            <span>{{ viewMode === '3d' ? '平面展览' : viewer.sceneStatus.value === 'error' ? '重试影像世界' : '进入影像世界' }}</span>
          </button>
          <button v-if="show3dHud" ref="immersiveButton" type="button" class="quiet-button immersive-button" aria-label="沉浸欣赏" :aria-pressed="isImmersive" @click="setImmersive(true)"><Icon name="eye" :size="17" /></button>
          <button v-if="fullscreenAvailable && (viewMode === '3d' || isFullscreen)" type="button" class="quiet-button fullscreen-button" :aria-label="isFullscreen ? '退出全屏' : '全屏欣赏'" :aria-pressed="isFullscreen" @click="toggleFullscreen"><Icon name="maximize" :size="17" /></button>
          <button type="button" class="exhibition-share" aria-label="分享" @click="showShareSheet = true"><Icon name="share" :size="15" /><span>分享</span></button>
        </div>
      </header>
      <p v-if="viewer.sceneStatus.value === 'error'" class="scene-config-notice" role="status">空间漫游暂未加载，照片可继续浏览。</p>
      <template v-if="isImmersive">
        <button ref="immersiveExit" type="button" class="immersive-exit" aria-label="退出沉浸欣赏" @click="setImmersive(false)"><Icon name="x" :size="16" /><span>退出沉浸</span></button>
      </template>
      <!-- APM Real-time Dashboard Capsule -->
      <aside v-if="diagnosticsEnabled && showApm && viewMode === '3d' && apmMetrics" class="apm-dashboard">
        <div class="apm-title">
          <span class="live-dot"></span>
          <span>SPATIAL APM MONITOR</span>
        </div>
        <div class="apm-grid">
          <div class="apm-item">
            <span class="apm-label">FPS:</span>
            <span class="apm-val" :class="{ 'fps-warn': apmMetrics.fps < 40 }">{{ apmMetrics.fps }}</span>
          </div>
          <div class="apm-item">
            <span class="apm-label">Frame:</span>
            <span class="apm-val">{{ apmMetrics.frameTimeMs }}ms</span>
          </div>
          <div class="apm-item">
            <span class="apm-label">DrawCalls:</span>
            <span class="apm-val">{{ apmMetrics.drawCalls }}</span>
          </div>
          <div class="apm-item">
            <span class="apm-label">Triangles:</span>
            <span class="apm-val">{{ apmMetrics.triangles }}</span>
          </div>
          <div class="apm-item">
            <span class="apm-label">DPR:</span>
            <span class="apm-val">{{ apmMetrics.pixelRatio }}x</span>
          </div>
          <div class="apm-item">
            <span class="apm-label">Power:</span>
            <span class="apm-val">{{ apmMetrics.isThrottled ? 'Eco-Idle' : 'Active 60Hz' }}</span>
          </div>
        </div>
      </aside>

      <!-- Mode 1: 3D Spatial WebGL Canvas -->
      <div v-if="viewMode === '3d'" class="canvas-container">
        <canvas ref="canvasRef" class="webgl-canvas memory-canvas" tabindex="0" :data-world="collectionPreset" :data-has-more="viewer.hasMore.value || undefined" :data-photo-total="viewer.total.value" :aria-label="`${world.label}，${world.instruction}。空格或 Enter 触发，R 重置；方向键选图。`"></canvas>
        <div v-if="!engineReady" class="scene-loading" role="status"><span class="scene-loading-line" aria-hidden="true"></span><span>正在展开影像世界…</span><button type="button" @click="viewMode = '2d'">先看平面展览</button></div>

      </div>

      <AlbumPresentation
        v-else
        v-model:compact="compactAlbum"
        :gallery="viewer.gallery.value"
        :photos="viewer.photos.value"
        :total="albumTotal"
        :last-viewed="lastViewed"
        :loading-more="viewer.loadingMore.value"
        :error="viewer.error.value"
        @start="startAlbum"
        @select="openLightbox"
        @load-more="viewer.loadMore"
        @first-photo-rendered="markAlbumReady"
      />

      <!-- 访客分享面板：微信/QQ 内置浏览器引导 + 系统分享 + 复制链接 -->
      <VisitorShareModal
        v-if="showShareSheet"
        :show="showShareSheet"
        :editorial="viewMode === '2d'"
        :gallery-title="viewer.gallery.value?.title || ''"
        :photo-count="albumTotal"
        :gallery-cover="viewer.gallery.value?.cover"
        :first-photo="viewer.photos.value[0]"
        :visibility="viewer.gallery.value?.visibility"
        @close="showShareSheet = false"
      />
    </div>
    <MemoryWorldControls v-if="viewMode === '3d' && engineReady && !isImmersive"
      :world="world" :state="worldState" :busy="styleBusy" :reduced-motion="reducedMotion"
      :album-title="viewer.gallery.value?.title || '光影之间'" :total="viewer.total.value"
      :thumbnail="stagePhoto?.previewUrl || stagePhoto?.thumbnailUrl"
      :photo-label="photoLabel(stagePhoto?.title, currentPhotoIndex)" :loading="viewer.loadingMore.value"
      :error="viewer.error.value" :has-more="viewer.hasMore.value" :embedded="isEmbedPreview()"
      @select="selectStyle" @chapter="engine?.getEventBus().emit('world:chapter', $event)" @action="worldAction" @sound="setWorldSound" @step="stepStage" @open="openLightbox(currentPhotoIndex)" />
    <LightboxModal
      v-if="showLightbox"
      :show="showLightbox"
      :photos="viewer.photos.value"
      :current-index="lightboxIndex"
      :total="viewer.total.value"
      :loading-more="viewer.loadingMore.value"
      :pagination-error="viewer.error.value"
      :allow-download="viewer.allowDownload.value"
      :light-scene="viewMode === '3d' && !worldState.arc"
      :editorial="viewMode === '2d'"
      :embedded="isEmbedPreview()"
      @close="closeLightbox"
      @select="selectLightboxPhoto"
      @load-next="loadNextLightboxPhoto"
    />
  </div>
</template>

<style scoped src="./memory-worlds.css"></style>
