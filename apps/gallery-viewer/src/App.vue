<script setup lang="ts">
import { computed, defineAsyncComponent, ref, onMounted, onUnmounted, watch, nextTick, type CSSProperties } from 'vue'
import type * as Three from 'three'
import { CURATED_STYLES, PHOTO_ARRANGEMENTS, SPATIAL_PALETTE, SPATIAL_PRESETS, applyCuratedStyle, applySpatialPreset, isPhotoChoreography, isSpatialPreset, resolveCuratedStyle, resolvePhotoArrangement, resolveSpatialPreset, type CuratedStyle, type PhotoArrangement, type SpatialPreset, type ViewerConfig } from '@vie/gallery-contracts'
import { isTrustedPreviewMessage, normalizeViewerConfig, serializeViewerConfig, ViewerConfigValidationError } from '@vie/gallery-contracts'
import { useViewerState } from './composables/useViewerState'
import { readShareToken } from './api/client'
import { applyViewerSeo, clearViewerSeo } from './lib/seo'
import { photoLabel } from './lib/photoTitle'
import type { EngineMetrics, ViewerEngine } from './core/ViewerEngine'
import PasswordPrompt from './components/PasswordPrompt.vue'
import EmptyState from './components/EmptyState.vue'
import ErrorState from './components/ErrorState.vue'
import AlbumPresentation from './components/AlbumPresentation.vue'
import PhotoWall from './components/PhotoWall.vue'
import Icon from './components/Icon.vue'
import type { TheatreCommand, TheatreState } from './lib/photoTheatre'
const PhotoTheatreControls = defineAsyncComponent(() => import('./components/PhotoTheatreControls.vue'))
const theatreMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
const theatreMotionChanged = () => {
  theatre.value = { ...theatre.value, reducedMotion: theatreMotion.matches }
  if (theatreMotion.matches) applyAutoTour(false)
}
const theatre = ref<TheatreState>({ active: false, mode: 'cloud', status: 'idle', elapsed: 0, offset: 0, indices: [], reducedMotion: theatreMotion.matches })
const theatreBusy = ref(false)
const showSpatialOptions = ref(false)
const spatialOptionsButton = ref<HTMLButtonElement | null>(null)
const photoFocus = computed(() => theatre.value.active && theatre.value.mode === 'focus' && theatre.value.status === 'idle')
async function sendTheatreCommand(command: TheatreCommand) {
  const active = engine
  if (!active || theatreBusy.value) return
  theatreBusy.value = true
  try {
    await active.theatreCommand(command)
    if (command.type === 'exit' && !showSpatialOptions.value) {
      await nextTick()
      spatialOptionsButton.value?.focus({ preventScroll: true })
    }
  }
  catch { if (engine === active) webglFallbackMessage.value = '照片编排暂未就绪，请重试。' }
  finally { theatreBusy.value = false }
}

async function closeSpatialOptions() {
  showSpatialOptions.value = false
  if (theatre.value.active && !photoFocus.value) await sendTheatreCommand({ type: 'exit' })
  await nextTick()
  spatialOptionsButton.value?.focus({ preventScroll: true })
}

function handleSpatialOptionsEscape(event: KeyboardEvent) {
  if (!showTheatreControls.value || event.defaultPrevented) return
  event.stopPropagation()
  void closeSpatialOptions()
}

async function switchExploration() {
  await sendTheatreCommand(theatre.value.active ? { type: 'exit' } : { type: 'mode', mode: 'focus' })
  await closeSpatialOptions()
}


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
let threeRuntime: typeof import('three') | null = null
let viewerEngineModule: typeof import('./core/ViewerEngine') | null = null
let viewer3dModules: Promise<[typeof import('three'), typeof import('./core/ViewerEngine')]> | null = null
function loadViewer3dModules() {
  if (!viewer3dModules) {
    viewer3dModules = Promise.all([import('three'), import('./core/ViewerEngine')]).then(modules => {
      threeRuntime = modules[0]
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
let canvasPointerDownHandler: ((event: PointerEvent) => void) | null = null
let canvasPointerMoveHandler: ((event: PointerEvent) => void) | null = null
let canvasPointerLeaveHandler: (() => void) | null = null
let cancelCanvasHover: (() => void) | null = null
let canvasClickHandler: ((event: MouseEvent) => void) | null = null
let webglLostHandler: (() => void) | null = null

// Lightbox
const showLightbox = ref(false)
const lightboxIndex = ref(0)
let lightboxSession = 0
const stageIndex = ref(0)
const stageActive = ref(false)
const currentPhotoIndex = computed(() => photoFocus.value ? theatre.value.offset : stageIndex.value)
const stagePhoto = computed(() => viewer.photos.value[currentPhotoIndex.value])
const showPhotoDetails = computed(() => (stageActive.value && !theatre.value.active) || photoFocus.value)
const sceneConfig = computed(() => viewer.viewerConfig.value)
const collectionPreset = computed(() => sceneConfig.value ? resolveSpatialPreset(sceneConfig.value) : 'tide')
const photoChoreography = computed(() => isPhotoChoreography(collectionPreset.value))
const ensembleChoreography = computed(() => collectionPreset.value === 'river-flow' || collectionPreset.value === 'nebula-flow'
  || collectionPreset.value === 'bloom-garden' || collectionPreset.value === 'double-helix')
const lockedShare = computed(() => hasShareToken || (!creatorPreview && !!collectionPreset.value))
const styleChoices = computed(() => collectionPreset.value ? SPATIAL_PRESETS : CURATED_STYLES)
const sceneStyle = computed<CSSProperties>(() => ({
  '--scene-color': collectionPreset.value ? SPATIAL_PALETTE.color : sceneConfig.value?.background?.color ?? '#111a17',
  '--scene-tone': collectionPreset.value ? SPATIAL_PALETTE.secondaryColor : sceneConfig.value?.background?.secondaryColor ?? '#263b32'
}))
const currentArrangement = ref<PhotoArrangement>()
const stageCaption = computed(() => {
  return PHOTO_ARRANGEMENTS.find(item => item.id === currentArrangement.value)?.caption || '停留片刻，走近作品'
})
const isImmersive = ref(false)
const immersiveButton = ref<HTMLButtonElement | null>(null)
const immersiveExit = ref<HTMLButtonElement | null>(null)
async function setImmersive(enabled: boolean) {
  isImmersive.value = enabled
  engine?.getEventBus().emit('stage:immersive', enabled)
  engine?.wakeUp(1800)
  await nextTick()
  ;(enabled ? immersiveExit.value : immersiveButton.value)?.focus({ preventScroll: true })
}
function handleImmersiveKey(event: KeyboardEvent) {
  if (!isImmersive.value || showLightbox.value || showShareSheet.value || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return
  if (event.key === 'Escape') void setImmersive(false)
  else if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
    event.preventDefault()
    stepStage(event.key === 'ArrowRight' ? 1 : -1)
  }
}
watch(viewMode, () => { showSpatialOptions.value = false; if (isImmersive.value) void setImmersive(false) })
function stepStage(direction: number) {
  if (photoFocus.value) { void sendTheatreCommand({ type: 'step', direction }); return }
  engine?.getEventBus().emit('stage:step', direction)
  engine?.wakeUp()
}

// HUD Controls
const selectedStyle = ref<CuratedStyle>()
const styleBusy = ref(false)
async function selectStyle(mode: CuratedStyle | SpatialPreset) {
  const active = engine
  if (lockedShare.value || !active || styleBusy.value || mode === (collectionPreset.value ?? selectedStyle.value)) return
  styleBusy.value = true
  try {
    const current = active.getRequestedConfig()
    const next = isSpatialPreset(mode)
      ? applySpatialPreset(current, mode) : applyCuratedStyle(current, mode)
    if (next.camera) next.camera.autoRotate = current.camera?.autoRotate ?? false
    await active.replaceConfig(next)
    if (engine !== active) return
    viewer.setAppliedConfigSnapshot(active.getRequestedConfig())
    stageActive.value = true
    showSpatialOptions.value = false
    applyAutoTour(isAutoTour.value)
    active.wakeUp(2500)
  } catch { webglFallbackMessage.value = '风格暂未切换成功，请再试一次。' }
  finally { styleBusy.value = false }
}
const showShareSheet = ref(false)
const isFullscreen = ref(false)
watch(() => viewer.isReady.value || showEarlyAlbum.value, accessible => {
  if (accessible) return
  showLightbox.value = false
  showShareSheet.value = false
})
watch(() => showLightbox.value || showShareSheet.value, open => engine?.getEventBus().emit('stage:suspend', open))
watch(showShareSheet, open => { if (open) engine?.getEventBus().emit('photo:blur') })
const hoverTagPosition = computed(() => ({
  left: `${Math.max(12, Math.min(hoveredScreenPos.value.x + 16, window.innerWidth - 220))}px`,
  top: `${Math.max(12, Math.min(hoveredScreenPos.value.y + 16, window.innerHeight - 60))}px`
}))

// 电影级巡航与交互增强
const isAutoTour = ref(false)
const tourLabel = computed(() => photoChoreography.value
  ? (isAutoTour.value ? '暂停动效' : '播放动效')
  : (isAutoTour.value ? '暂停漫游' : '自动漫游'))
const hoveredPhoto = ref<{ index: number; title: string } | null>(null)
const hoveredScreenPos = ref<{ x: number; y: number }>({ x: 0, y: 0 })
const showApm = ref(false)
const diagnosticsEnabled = import.meta.env.DEV || import.meta.env.VITE_VIEWER_DIAGNOSTICS === 'true'
const apmMetrics = ref<EngineMetrics | null>(null)

// Raycaster
let raycaster: Three.Raycaster | null = null
let mousePos: Three.Vector2 | null = null
let lastHoveredMesh: Three.Mesh | null = null

onMounted(() => {
  theatreMotion.addEventListener('change', theatreMotionChanged)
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
      void import('./plugins/registry').then(({ preloadCorePlugins }) => preloadCorePlugins()).catch(() => {})
    }
  }
  viewer.initialize()
  document.addEventListener('fullscreenchange', handleFullscreenChange)
})

onUnmounted(() => {
  theatreMotion.removeEventListener('change', theatreMotionChanged)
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
    applyAutoTour(result.config.camera?.autoRotate === true)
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
  else window.scrollTo({ top: 0, behavior: theatreMotion.matches ? 'instant' : 'smooth' })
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
    const [three, engineModule] = await loadViewer3dModules()
    if (initVersion !== engineInitVersion || viewMode.value !== '3d' || !canvasRef.value) return
    const canvas = canvasRef.value
    if (!canvas) return
    threeRuntime = three
    viewerEngineModule = engineModule
    raycaster = new three.Raycaster()
    mousePos = new three.Vector2()
    const rawPhotos = viewer.photos.value
    if (!rawPhotos || rawPhotos.length === 0) {
      if (!isDevDemo() && !isEmbedPreview()) return
    }

    const activeEngine = new engineModule.ViewerEngine(canvas, viewer.viewerConfig.value ?? undefined)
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
      await activeEngine.init(slug, initialConfig, { applyLocalPreferences: !creatorPreview, allowUrlOverrides: !lockedShare.value })
    } catch (err) {
      if (!isEmbedPreview() || viewer.viewerConfig.value) throw err
      await activeEngine.init()
    }
    if (initVersion !== engineInitVersion) {
      initializingEngine.dispose()
      if (engine === initializingEngine) engine = null
      return
    }

    // 初始相机行为跟随已发布配置
    const initialConfig = activeEngine.getConfigManager().getConfig()
    viewer.setAppliedConfigSnapshot(activeEngine.getRequestedConfig())
    selectedStyle.value = resolveCuratedStyle(initialConfig)
    currentArrangement.value = resolvePhotoArrangement(initialConfig)
    stageActive.value = initialConfig?.layout?.params?.composition === 'curated'
    stageIndex.value = 0
    let configuredAutoTour = initialConfig.camera?.autoRotate === true
    activeEngine.getEventBus().on('stage:change', (state: { index: number }) => { stageIndex.value = state.index })
    activeEngine.getEventBus().on('stage:open', (index: number) => openLightbox(index))
    activeEngine.getEventBus().on('stage:interaction', () => activeEngine.wakeUp())
    activeEngine.getEventBus().on('stage:load-more', () => {
      if (engine === activeEngine) void viewer.loadMore()
    })
    activeEngine.getEventBus().on('config:update', (config: ViewerConfig) => {
      selectedStyle.value = resolveCuratedStyle(config)
      currentArrangement.value = resolvePhotoArrangement(config)
      stageActive.value = config.layout.params?.composition === 'curated'
      if (resolveSpatialPreset(config)) {
        const enabled = activeEngine.getRequestedConfig().camera?.autoRotate === true
        applyAutoTour(enabled === configuredAutoTour ? isAutoTour.value : enabled)
        configuredAutoTour = enabled
      }
    })
    applyAutoTour(configuredAutoTour)

    // 监听 APM 探针
    activeEngine.getEventBus().on('metrics:update', (metrics: EngineMetrics) => {
      apmMetrics.value = metrics
    })

    webglLostHandler = () => fallbackTo2D('3D 渲染连接中断，已切换到经典画廊，照片仍可正常浏览。')
    activeEngine.getEventBus().on('webgl:lost', webglLostHandler)

    activeEngine.getEventBus().on('theatre:state', (state: TheatreState) => {
      theatre.value = state
      hoveredPhoto.value = null
      lastHoveredMesh = null
    })
    activeEngine.getEventBus().on('theatre:focused', (index: number) => openLightbox(index))

    // 绑定 3D 悬停与交互
    bindCanvasInteractions()
    activeEngine.start()
    // A temporary viewing pose brings the first work forward without rewriting the
    // published geometry, atmosphere or any creator preview. Exit restores that scene.
    if (!lockedShare.value && !creatorPreview && !stageActive.value && scenePhotoCount > 0) {
      await activeEngine.theatreCommand({ type: 'mode', mode: 'focus' })
      if (initVersion !== engineInitVersion) return
    }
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

function bindCanvasInteractions() {
  const canvas = canvasRef.value
  if (!canvas) return

  let pointerDownPos = { x: 0, y: 0 }
  let pendingHover: PointerEvent | null = null
  let hoverFrame: number | null = null
  const hits: Three.Intersection[] = []

  const pickPhoto = (event: MouseEvent) => {
    if (!engine || !raycaster || !mousePos) return
    const rect = canvas.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    mousePos.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
    mousePos.y = -((event.clientY - rect.top) / rect.height) * 2 + 1
    raycaster.setFromCamera(mousePos, engine.getCamera())
    hits.length = 0
    const [hit] = raycaster.intersectObjects(engine.getPickablePhotos(), false, hits)
    return hit?.object as Three.Mesh | undefined
  }

  cancelCanvasHover = () => {
    if (hoverFrame !== null) window.cancelAnimationFrame(hoverFrame)
    hoverFrame = null
    pendingHover = null
  }

  canvasPointerLeaveHandler = () => {
    cancelCanvasHover?.()
    lastHoveredMesh = null
    hoveredPhoto.value = null
    canvas.style.cursor = ''
    engine?.getEventBus().emit('theatre:hover', null)
  }

  canvasPointerDownHandler = (e) => {
    pointerDownPos = { x: e.clientX, y: e.clientY }
    canvasPointerLeaveHandler?.()
  }

  canvasPointerMoveHandler = (e) => {
    // Touch pointers are reserved for OrbitControls gestures; hover is mouse-only.
    if (e.pointerType !== 'mouse' || e.buttons) return
    pendingHover = e
    if (hoverFrame !== null) return
    hoverFrame = window.requestAnimationFrame(() => {
      const pointer = pendingHover
      hoverFrame = null
      pendingHover = null
      if (!pointer || !engine || showLightbox.value || showShareSheet.value) return
      const hit = pickPhoto(pointer)
      if (!hit) {
        lastHoveredMesh = null
        canvas.style.cursor = collectionPreset.value && (!photoChoreography.value || ensembleChoreography.value) ? 'grab' : 'default'
        hoveredPhoto.value = null
        engine.getEventBus().emit('theatre:hover', null)
        return
      }
      canvas.style.cursor = 'pointer'
      if (lastHoveredMesh !== hit) {
        lastHoveredMesh = hit
        engine.getEventBus().emit('theatre:hover', hit.userData.index)
        hoveredPhoto.value = { index: hit.userData.index, title: photoLabel(hit.userData.title, hit.userData.index) }
      }
      hoveredScreenPos.value = { x: pointer.clientX, y: pointer.clientY }
    })
  }

  canvasClickHandler = (e) => {
    // 过滤拖拽旋转操作
    const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y)
    if (dist > 6) return

    const hit = pickPhoto(e)
    if (!engine || !hit) return
    const idx = hit.userData.index
    if (stageActive.value && !theatre.value.active) { requestStagePhoto(idx, hit); return }

    if (theatre.value.active) {
      void sendTheatreCommand({ type: 'focus', index: idx })
      return
    }

    // 触发照片点击事件，让光照系统响应
    engine.getEventBus().emit('photo:click', { photo: engine.getPhotos()[idx] })
    flyToPhotoAndFocus(hit, () => openLightbox(idx))
  }

  canvas.addEventListener('pointerdown', canvasPointerDownHandler)
  canvas.addEventListener('pointermove', canvasPointerMoveHandler)
  canvas.addEventListener('pointerleave', canvasPointerLeaveHandler)
  canvas.addEventListener('click', canvasClickHandler)
}

/**
 * 电影级相机平滑飞行聚焦 (Cinematic Smooth Flight)
 * 使用 Quartic Ease-Out 曲线，提供更流畅的电影感
 */
function flyToPhotoAndFocus(mesh: Three.Mesh, onComplete?: () => void) {
  if (!engine) return
  const target = new threeRuntime!.Vector3()
  mesh.getWorldPosition(target)
  const normal = new threeRuntime!.Vector3(0, 0, 1).applyQuaternion(mesh.getWorldQuaternion(new threeRuntime!.Quaternion()))
  const position = target.clone().add(normal.multiplyScalar(220))
  position.y += 15
  engine.getEventBus().emit('photo:focus', { photo: engine.getPhotos()[mesh.userData.index] })
  engine.flyTo(position, target, theatreMotion.matches ? 0 : 1.4, onComplete)
}

/**
 * 应用配置中心下发的相机行为（自动漫游），配置未开启时保持访客手动控制
 */
function applyAutoTour(enabled: boolean) {
  isAutoTour.value = enabled && !theatreMotion.matches
  engine?.setAutoTour(isAutoTour.value)
}

function selectLightboxPhoto(index: number) {
  lightboxIndex.value = index
  if (collectionPreset.value) engine?.getEventBus().emit('stage:select', index)
  if (theatre.value.active) void sendTheatreCommand({ type: 'focus', index })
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

function toggleAutoTour() {
  applyAutoTour(!isAutoTour.value)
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
  cancelCanvasHover?.()
  cancelCanvasHover = null
  const canvas = canvasRef.value
  if (canvas) {
    if (canvasPointerDownHandler) canvas.removeEventListener('pointerdown', canvasPointerDownHandler)
    if (canvasPointerMoveHandler) canvas.removeEventListener('pointermove', canvasPointerMoveHandler)
    if (canvasPointerLeaveHandler) canvas.removeEventListener('pointerleave', canvasPointerLeaveHandler)
    if (canvasClickHandler) canvas.removeEventListener('click', canvasClickHandler)
  }

  if (engine && webglLostHandler) {
    engine.getEventBus().off('webgl:lost', webglLostHandler)
  }

  canvasPointerDownHandler = null
  canvasPointerMoveHandler = null
  canvasPointerLeaveHandler = null
  canvasClickHandler = null
  webglLostHandler = null
  hoveredPhoto.value = null
  lastHoveredMesh = null
  scenePhotoCount = 0

  if (engine) {
    engine.stop()
    engine.dispose()
    engine = null
  }
  engineReady.value = false
  isImmersive.value = false
  stageActive.value = false
  theatre.value = { ...theatre.value, active: false, status: 'idle', elapsed: 0, indices: [] }
  theatreBusy.value = false
  raycaster = null
  mousePos = null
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
  lightboxIndex.value = index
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

function requestStagePhoto(index: number, surface?: Three.Mesh) {
  if (collectionPreset.value && engine) engine.getEventBus().emit('stage:focus', { index, surface })
  else openLightbox(index)
}

async function loadNextStageChapter() {
  const next = viewer.photos.value.length
  await viewer.loadMore()
  if (collectionPreset.value && viewer.photos.value.length > next) {
    await nextTick()
    engine?.getEventBus().emit('stage:select', next)
  }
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
const showTheatreControls = computed(() => !collectionPreset.value && !isEmbedPreview() && show3dHud.value && (showSpatialOptions.value || (theatre.value.active && !photoFocus.value)))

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
      'is-collection': viewMode === '3d' && !!collectionPreset,
      'has-photo-choreography': viewMode === '3d' && photoChoreography,
      'has-dark-stage': viewMode === '3d' && collectionPreset === 'domino',
      'is-editorial': viewMode === '2d',
      'is-embedded': isEmbedPreview(),
      'is-live-preview': liveWindowPreview,
      'is-immersive': isImmersive,
      'is-filmstrip': stageActive && currentArrangement === 'filmstrip' && !theatre.active,
      'is-book': theatre.active ? theatre.mode === 'book' : selectedStyle === 'book'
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
        <canvas ref="canvasRef" class="webgl-canvas" :class="{ 'choreography-canvas': photoChoreography && !ensembleChoreography }" data-presentation="preview" :data-has-more="viewer.hasMore.value || undefined" :data-photo-total="viewer.total.value" tabindex="0" :aria-label="ensembleChoreography ? '照片编排预览，拖动探索，按 Enter 查看当前照片。' : photoChoreography ? '照片编排预览，按 Enter 查看当前照片。' : '展厅预览，拖动探索，按 Enter 查看当前照片。'"></canvas>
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

      <header class="exhibition-header" :inert="isImmersive || undefined">
        <button type="button" class="exhibition-brand" @click="returnToStart" :aria-label="viewMode === '3d' ? '阳光明媚 · 回到展厅起点' : '阳光明媚 · 回到封面'"><img src="/favicon.svg" width="30" height="30" alt="" /><span>阳光明媚</span></button>
        <div class="exhibition-tools">
          <button type="button" class="exhibition-mode" :disabled="showEarlyAlbum" @click="toggleViewMode">
            <Icon :name="viewMode === '3d' ? 'grid' : 'cube'" :size="16" />
            <span>{{ viewMode === '3d' ? '平面展览' : viewer.sceneStatus.value === 'error' ? '重试空间漫游' : '空间漫游' }}</span>
          </button>
          <button v-if="show3dHud && !isImmersive && !theatre.active && !theatre.reducedMotion" type="button" class="quiet-button tour-button" :aria-label="tourLabel" :aria-pressed="isAutoTour" @click="toggleAutoTour"><Icon :name="isAutoTour ? 'pause' : 'play'" :size="15" /><span>{{ tourLabel }}</span></button>
          <button v-if="!lockedShare && show3dHud && stageActive && !collectionPreset && !theatre.active && !theatre.reducedMotion" type="button" class="quiet-button choreography-button" aria-label="播放照片编排" :disabled="theatreBusy" @click="sendTheatreCommand({ type: 'play' })"><Icon name="grid" :size="15" /><span>编排演出</span></button>
          <button v-if="show3dHud && stageActive && !theatre.active" ref="immersiveButton" type="button" class="quiet-button immersive-button" aria-label="沉浸欣赏" :aria-pressed="isImmersive" @click="setImmersive(true)"><Icon name="eye" :size="17" /></button>
          <button v-if="fullscreenAvailable && (viewMode === '3d' || isFullscreen)" type="button" class="quiet-button fullscreen-button" :aria-label="isFullscreen ? '退出全屏' : '全屏欣赏'" :aria-pressed="isFullscreen" @click="toggleFullscreen"><Icon name="maximize" :size="17" /></button>
          <button type="button" class="exhibition-share" aria-label="分享" @click="showShareSheet = true"><Icon name="share" :size="15" /><span>分享</span></button>
        </div>
      </header>
      <p v-if="viewer.sceneStatus.value === 'error'" class="scene-config-notice" role="status">空间漫游暂未加载，照片可继续浏览。</p>
      <div v-if="viewMode === '3d'" class="exhibition-heading">
        <h1>{{ viewer.gallery.value?.title || '光影之间' }}</h1>
        <p>{{ viewer.total.value }} 件作品 · 摄影展览</p>
      </div>
      <div v-if="show3dHud" class="spatial-controls" :inert="(isImmersive && !photoChoreography) || undefined" @keydown.esc="handleSpatialOptionsEscape">
      <div v-if="showPhotoDetails" class="stage-row">
      <div class="stage-info">
        <div class="stage-counter" aria-live="polite" aria-atomic="true"><span>{{ String(currentPhotoIndex + 1).padStart(2, '0') }}</span><span aria-hidden="true">/</span><span>{{ String(viewer.photos.value.length).padStart(2, '0') }}</span></div>
        <button type="button" class="stage-current" aria-label="查看当前作品" @click="requestStagePhoto(currentPhotoIndex)"><span>{{ photoLabel(stagePhoto?.title, currentPhotoIndex) }}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19 19 5M5 5h14v14"/></svg></button>
        <p>{{ photoFocus ? '逐张欣赏，点击作品查看大图' : stageCaption }}</p>
      </div>
      <div class="stage-navigation" aria-label="逐张浏览">
        <button v-if="isImmersive && photoChoreography && !theatre.reducedMotion" type="button" :aria-label="tourLabel" :aria-pressed="isAutoTour" @click="toggleAutoTour"><Icon :name="isAutoTour ? 'pause' : 'play'" :size="15" /></button>
        <button type="button" aria-label="上一张作品" :disabled="viewer.photos.value.length < 2" @click="stepStage(-1)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 6-6 6 6 6M8 12h13"/></svg></button>
        <button type="button" aria-label="下一张作品" :disabled="viewer.photos.value.length < 2" @click="stepStage(1)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m10 6 6 6-6 6M3 12h13"/></svg></button>
      </div>
      </div>
      <div v-if="!lockedShare && !isImmersive && (!theatre.active || photoFocus)" class="spatial-style-row">
      <nav class="composition-dock" aria-label="展示风格">
        <button v-for="style in styleChoices" :key="style.id" type="button" :aria-pressed="(collectionPreset ?? selectedStyle) === style.id" :disabled="styleBusy" @click="selectStyle(style.id)">
          <svg viewBox="0 0 44 24" aria-hidden="true"><path v-if="style.id === 'helix'" d="M4 19C3 1 39 1 39 8S4 24 4 16S38 9 40 4"/><ellipse v-else-if="style.id === 'carousel'" cx="22" cy="12" rx="18" ry="8"/><path v-else-if="style.id === 'space'" d="M2 12a20 9 0 1 0 40 0 20 9 0 1 0-40 0m12 0a8 4 0 1 0 16 0 8 4 0 1 0-16 0M7 6l8 4m14 4 8 4"/><path v-else-if="style.id === 'filmstrip'" d="M2 7h9v10H2zM16 3h12v18H16zM33 7h9v10h-9z"/><path v-else-if="style.id === 'book'" d="M22 6Q12 1 3 5v16q10-4 19 0 9-4 19 0V5q-9-4-19 1v15M22 6q10-7 14-4v14q-8 0-14 5"/><path v-else-if="style.id === 'tunnel' || style.id === 'fold'" d="m2 2 40 20M2 22 42 2M10 4h24v16H10zM17 8h10v8H17z"/><path v-else d="M2 12Q12 -2 22 12T42 12M2 20Q12 6 22 20T42 20"/></svg>
          {{ style.label }}
        </button>
      </nav>
      <button v-if="!collectionPreset" ref="spatialOptionsButton" type="button" class="spatial-options-toggle" aria-label="更多观看方式" :aria-expanded="showSpatialOptions" aria-controls="spatial-options" @click="showSpatialOptions = !showSpatialOptions"><Icon name="grid" :size="18" /><span>更多</span></button>
      </div>
      <div v-if="showTheatreControls" id="spatial-options" class="spatial-options">
        <div class="spatial-options-heading">
          <button v-if="theatre.active || !stageActive" type="button" class="spatial-free-view" :disabled="theatreBusy" @click="switchExploration">{{ stageActive ? '返回展厅' : theatre.active ? '自由漫游' : '逐张欣赏' }}</button>
          <span v-else>照片编排</span>
          <button type="button" class="spatial-options-close" aria-label="收起观看选项" :disabled="theatreBusy" @click="closeSpatialOptions"><Icon name="x" :size="18" /></button>
        </div>
        <PhotoTheatreControls :state="theatre" :total="viewer.photos.value.length" :busy="theatreBusy" @command="sendTheatreCommand" />
      </div>
        <p v-if="viewer.error.value" class="pagination-error" role="alert">{{ viewer.error.value }}</p>
        <button v-if="viewer.hasMore.value && (!isImmersive || photoChoreography)" class="load-more-floating" type="button" :disabled="viewer.loadingMore.value" @click="loadNextStageChapter">
          {{ viewer.loadingMore.value ? '正在加载…' : viewer.error.value ? '重试加载照片' : `继续浏览 · 还有 ${viewer.total.value - viewer.photos.value.length} 张` }}
        </button>
      </div>
      <template v-if="isImmersive">
        <button ref="immersiveExit" type="button" class="immersive-exit" aria-label="退出沉浸欣赏" @click="setImmersive(false)"><Icon name="x" :size="16" /><span>退出沉浸</span></button>
        <p v-if="!photoChoreography" class="immersive-help">{{ String(stageIndex + 1).padStart(2, '0') }} / {{ String(viewer.photos.value.length).padStart(2, '0') }}<span>拖动或使用方向键，慢慢欣赏</span></p>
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

      <!-- Hover Tooltip Tag -->
      <div
        v-if="hoveredPhoto && viewMode === '3d' && !showLightbox && !showShareSheet"
        class="photo-hover-tag"
        :style="hoverTagPosition"
      >
        <span class="tag-index">#{{ hoveredPhoto.index + 1 }}</span>
        <span class="tag-title">{{ hoveredPhoto.title }}</span>
      </div>

      <!-- Mode 1: 3D Spatial WebGL Canvas -->
      <div v-if="viewMode === '3d'" class="canvas-container" :class="{ 'has-theatre-controls': showTheatreControls, 'is-theatre-active': theatre.active }">
        <canvas ref="canvasRef" class="webgl-canvas" :class="{ 'filmstrip-canvas': stageActive && currentArrangement === 'filmstrip' && !theatre.active && !isImmersive, 'choreography-canvas': photoChoreography && !ensembleChoreography }" tabindex="0" :data-presentation="lockedShare ? 'locked' : undefined" :data-has-more="viewer.hasMore.value || undefined" :data-photo-total="viewer.total.value" :aria-label="ensembleChoreography ? '照片编排，拖动探索，可用左右方向键选图，Enter 查看大图。' : photoChoreography ? '照片编排，可用左右方向键选图，Enter 查看大图。' : showPhotoDetails ? '照片空间，拖动、滚轮或左右方向键切换作品，Enter 查看大图。' : '照片空间，可拖动探索、滚动缩放。也可切换平面展览，用键盘逐张浏览照片。'"></canvas>
        <div v-if="!engineReady" class="scene-loading" role="status"><span class="scene-loading-line" aria-hidden="true"></span><span>正在布置展厅…</span><button type="button" @click="viewMode = '2d'">先看平面展览</button></div>
        <div v-else-if="!theatre.active" class="spatial-tips">
          <p v-if="photoChoreography">点击作品查看大图<span class="desktop-tip"> · 方向键选图</span></p>
          <p v-else><span class="desktop-tip">{{ collectionPreset ? '拖动探索 · 方向键选图' : showPhotoDetails ? '拖动 / 方向键切换' : '拖动探索 · 滚动缩放' }}</span><span class="touch-tip">{{ collectionPreset ? '拖动场景' : '左右滑动浏览' }}</span><span class="tip-separator" aria-hidden="true">·</span>点击作品查看大图</p>
        </div>
      </div>

      <AlbumPresentation
        v-else
        v-model:compact="compactAlbum"
        :gallery="viewer.gallery.value"
        :photos="viewer.photos.value"
        :total="albumTotal"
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
        :gallery-title="viewer.gallery.value?.title || ''"
        :photo-count="albumTotal"
        :gallery-cover="viewer.gallery.value?.cover"
        :first-photo="viewer.photos.value[0]"
        :visibility="viewer.gallery.value?.visibility"
        @close="showShareSheet = false"
      />
    </div>
    <LightboxModal
      v-if="showLightbox"
      :show="showLightbox"
      :photos="viewer.photos.value"
      :current-index="lightboxIndex"
      :total="viewer.total.value"
      :loading-more="viewer.loadingMore.value"
      :pagination-error="viewer.error.value"
      :allow-download="viewer.allowDownload.value"
      :light-scene="viewMode === '2d' || !!collectionPreset"
      :embedded="isEmbedPreview()"
      @close="closeLightbox"
      @select="selectLightboxPhoto"
      @load-next="loadNextLightboxPhoto"
    />
  </div>
</template>

<style scoped src="./curated.css"></style>
