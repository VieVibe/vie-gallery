import * as THREE from 'three'
import { applySpatialTheme, mergeViewerConfig, normalizeViewerConfig, ViewerConfigValidationError, type PublicPhoto } from '@vie/gallery-contracts'
import type { PhotoScene } from './PhotoScene'
import type { TextureBudget, TexturePool } from './TexturePool'
import { FrameClock } from './FrameClock'
import { QualityController, QUALITY_BUDGETS, initialQuality, renderPixelRatio, type Quality, type QualitySample, type QualityDecision } from './QualityController'
import type { PostProcessing } from './PostProcessing'
import type { ViewerDiagnosticApi } from './types'
import type { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import type { ViewerContext, ViewerConfig, PhotoMesh, ViewerStage } from './types'
import { EventBus } from './EventBus'
import { PluginManager } from './PluginManager'
import { ConfigManager, getDeviceProfile } from './ConfigManager'

export type CreateAlbumResources = (scene: THREE.Scene, budget: TextureBudget, ready: (photo: PhotoMesh) => void, wake: () => void) => { pool: TexturePool; photos: PhotoScene }

export class WebGLUnavailableError extends Error {
  constructor(message = 'WebGL is unavailable') {
    super(message)
    this.name = 'WebGLUnavailableError'
  }
}

export interface EngineMetrics {
  points: number
  lines: number
  cpuRenderMs: number
  fps: number
  frameTimeMs: number
  drawCalls: number
  triangles: number
  geometries: number
  textures: number
  pixelRatio: number
  isThrottled: boolean
  failedTextures?: number
}

/**
 * 生产级 3D 空间 Viewer 引擎
 * 管理三个影像世界、照片资源、帧率调节与 WebGL 容灾
 */
export class ViewerEngine {
  // Three.js 核心
  private scene: THREE.Scene
  private camera: THREE.PerspectiveCamera
  private renderer: THREE.WebGLRenderer
  private composer: EffectComposer | null = null

  // 子系统
  private eventBus: EventBus
  private pluginManager: PluginManager
  private configManager: ConfigManager

  // 照片数据
  private photos: PhotoMesh[] = []

  // 渲染与调度状态
  private clock: FrameClock
  private animationId: number | null = null
  private isRunning = false
  private isContextLost = false
  private firstPhotoRendered = false
  private firstArtworkRendered = false
  private effectsStarted = false
  private effectsReadyEmitted = false
  private effectsDeadlineTimer: number | null = null
  // dispose 后必须拦截仍在途的异步初始化/插件安装，否则会在销毁后的画布上继续装配
  private disposed = false

  // Only a moving stage needs a continuous animation loop.
  private lastRenderTime = 0
  private nextRenderTime = 0
  private isIdle = true
  private activeTransitionsCount = 0
  private motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
  private pendingConfig: ViewerConfig | null = null
  private inFlightConfig: ViewerConfig | null = null
  private configDrain: Promise<void> | null = null
  private texturePool?: TexturePool
  private photoScene?: PhotoScene
  private postProcessing: PostProcessing | null = null
  private frozenTime: number | null = null
  private diagnostics: ViewerDiagnosticApi | undefined
  private effectiveQuality: Quality = 'mid'
  private qualityRequest: ViewerConfig['quality'] = 'auto'
  private qualityController: QualityController
  private qualityReason: string | null = null
  private cpuRenderMs = 0
  private frames: Array<{ frameIntervalMs: number; cpuRenderMs: number; drawCalls: number }> = []
  private frameCursor = 0

  // 性能 APM 探针
  private frameCount = 0
  private lastFpsUpdateTime = 0
  private currentFps = 60
  private currentFrameTime = 16.6
  private resizeObserver?: ResizeObserver
  private viewport = new THREE.Vector2()

  // DOM
  private canvas: HTMLCanvasElement

  // 插件共享上下文（对象身份保持稳定，插件长期持有也不会读到过期照片/配置）
  private pluginContext: ViewerContext | null = null

  constructor(
    canvas: HTMLCanvasElement,
    initialConfig?: Partial<ViewerConfig>,
    createAlbumResources?: CreateAlbumResources
  ) {
    this.canvas = canvas

    // 初始化子系统
    this.eventBus = new EventBus()
    this.pluginManager = new PluginManager()
    this.configManager = new ConfigManager(initialConfig)
    this.qualityRequest = this.configManager.getConfig().quality
    this.effectiveQuality = initialQuality(this.qualityRequest, getDeviceProfile().isLowEnd)
    this.qualityController = new QualityController(this.effectiveQuality, this.qualityRequest === 'auto' ? 'high' : this.qualityRequest, performance.now())

    // 初始化 Three.js
    this.scene = new THREE.Scene()
    this.camera = this.createCamera()
    this.renderer = this.createRenderer()
    this.clock = new FrameClock()
    if (createAlbumResources) {
      const resources = createAlbumResources(this.scene, this.sceneBudget(),
        mesh => this.eventBus.emit('photo:texture-ready', mesh), () => this.wakeUp())
      this.texturePool = resources.pool
      this.photoScene = resources.photos
    }

    // 绑定系统事件与 WebGL 上下文监听
    window.addEventListener('resize', this.handleResize)
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(this.handleResize)
      this.resizeObserver.observe(this.canvas)
    }
    document.addEventListener('visibilitychange', this.handleVisibilityChange)
    this.motionQuery.addEventListener('change', this.handleMotionChange)
    this.canvas.addEventListener('webglcontextlost', this.handleContextLost, false)
    this.canvas.addEventListener('webglcontextrestored', this.handleContextRestored, false)

    // 监听动画转场过渡事件
    this.eventBus.on('transition:start', () => this.notifyTransitionStart())
    this.eventBus.on('transition:end', () => this.notifyTransitionEnd())

    for (const event of ['config:update', 'photo:texture-ready', 'world:state', 'stage:interaction', 'stage:suspend']) {
      this.eventBus.on(event, () => this.wakeUp())
    }
    for (const event of this.inputEvents) this.canvas.addEventListener(event, this.handleUserActivity, { passive: true })
  }

  /** The active entry supplies the scene and any configuration it has loaded. */
  async init(serverConfigSnapshot?: ViewerConfig | null, options: { applyLocalPreferences?: boolean; allowUrlOverrides?: boolean } = {}): Promise<void> {
    if (this.disposed) return
    this.eventBus.emit('init')

    if (serverConfigSnapshot !== undefined) {
      this.configManager.adoptServerSnapshot(serverConfigSnapshot, options.applyLocalPreferences ?? true)
    }

    // 3. URL 参数覆盖（优先级最高）
    const urlConfig = options.allowUrlOverrides === false ? null : this.configManager.loadFromURL()
    if (urlConfig) {
      this.configManager.updateConfig(urlConfig)
    }

    // 4. 根据设备性能调整
    if (this.configManager.getConfig().quality === 'auto') {
      this.configManager.autoAdjustForDevice()
    }

    // 5. 设置插件上下文（保证 context.config 是最新解析好的 config）
    this.pluginManager.setContext(this.createContext())

    // 6. 根据配置自动安装插件
    await this.reconcilePlugins(this.configManager.getConfig(), true)

    if (this.disposed) return
    this.resetView()
    this.photoScene?.updateVisibility(this.camera, this.renderer.domElement.height)
    if (import.meta.env.DEV || import.meta.env.VITE_VIEWER_DIAGNOSTICS === 'true') {
      this.diagnostics = {
        snapshot: () => this.getDiagnostics(),
        requestConfig: patch => this.applyConfig(patch),
        freezeTime: elapsed => { this.frozenTime = elapsed; this.wakeUp() },
        photoMeshIds: () => this.photos.map(photo => photo.uuid),
        sampleQuality: sample => this.sampleQuality(sample),
        drainFrames: () => this.drainFrames()
      }
      window.__VIE_VIEWER_DIAGNOSTICS__ = this.diagnostics
    }
    this.eventBus.emit('ready')
    performance.mark('viewer:base-scene-ready')
  }

  getRequestedConfig(): ViewerConfig { return this.configManager.getConfig() }

  applyConfig(patch: Partial<ViewerConfig>): Promise<void> {
    if (this.disposed) return Promise.resolve()
    this.enableEffects()
    try { this.pendingConfig = mergeViewerConfig(this.pendingConfig ?? this.inFlightConfig ?? this.configManager.getConfig(), patch) }
    catch (error) { return Promise.reject(error) }
    if (!this.configDrain) this.configDrain = this.drainConfigs().finally(() => { this.configDrain = null })
    return this.configDrain
  }

  replaceConfig(config: ViewerConfig): Promise<void> {
    if (this.disposed) return Promise.resolve()
    this.enableEffects()
    const result = normalizeViewerConfig(config)
    if (result.issues.length) return Promise.reject(new ViewerConfigValidationError(result.issues))
    this.pendingConfig = result.config
    if (!this.configDrain) this.configDrain = this.drainConfigs().finally(() => { this.configDrain = null })
    return this.configDrain
  }

  private async drainConfigs(): Promise<void> {
    while (this.pendingConfig && !this.disposed) {
      const candidate = this.pendingConfig
      this.pendingConfig = null
      this.inFlightConfig = candidate
      const previous = this.configManager.getConfig()
      try {
        await this.reconcilePlugins(candidate)
        if (this.disposed) return
        this.configManager.replaceConfig(candidate)
        this.eventBus.emit('config:update', this.pluginContext!.config)
        if ((previous.layout.params?.composition === 'curated') !== (candidate.layout.params?.composition === 'curated')) this.resetView()
      } catch (error) {
        this.pendingConfig = null
        if (!this.disposed) {
          await this.reconcilePlugins(previous)
          this.eventBus.emit('config:update', this.pluginContext!.config)
        }
        throw error
      } finally {
        this.inFlightConfig = null
      }
    }
    this.markEffectsReady()
  }

  private enableEffects(): void {
    this.effectsStarted = true
    if (this.effectsDeadlineTimer !== null) {
      window.clearTimeout(this.effectsDeadlineTimer)
      this.effectsDeadlineTimer = null
    }
  }

  private markEffectsReady(): void {
    if (!this.effectsStarted || this.effectsReadyEmitted || this.disposed) return
    this.effectsReadyEmitted = true
    performance.mark('viewer:effects-ready')
    this.eventBus.emit('startup:effects-ready')
  }

  private sceneBudget() {
    const budget = QUALITY_BUDGETS[this.effectiveQuality]
    return { ...budget, maxEdge: Math.min(budget.maxEdge, 1536), previewEdge: this.effectiveQuality === 'low' ? 320 : 448,
      concurrent: this.effectiveQuality === 'low' ? 2 : 4, resident: 24 }
  }

  private async reconcilePlugins(candidate: ViewerConfig, _deferEffects = false): Promise<void> {
    if (this.disposed) return
    if (candidate.quality !== this.qualityRequest) {
      this.qualityRequest = candidate.quality
      this.effectiveQuality = initialQuality(candidate.quality, getDeviceProfile().isLowEnd)
      this.qualityController = new QualityController(this.effectiveQuality, candidate.quality === 'auto' ? 'high' : candidate.quality, performance.now())
      this.qualityReason = null
    }
    const context = this.pluginContext ?? this.createContext()
    const effective = applySpatialTheme(candidate)
    effective.quality = this.effectiveQuality
    const budget = this.sceneBudget()
    this.sizeBuffer(this.renderer, this.viewport.x, this.viewport.y)
    const current = this.texturePool?.getBudget()
    if (current && (current.maxEdge !== budget.maxEdge || current.previewEdge !== budget.previewEdge || current.bytes !== budget.bytes ||
      current.concurrent !== budget.concurrent || current.resident !== budget.resident)) this.texturePool?.setBudget(budget)
    context.config = effective
    this.pluginManager.setContext(context)
    if (!this.pluginManager.isInstalled('CollectionStage')) await this.pluginManager.install('CollectionStage')
  }

  /**
   * 动态加载预设
   */
  async loadPreset(presetName: string): Promise<void> {
    const config = await this.configManager.loadPreset(presetName)
    await this.replaceConfig(config)
  }

  private readonly inputEvents = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'lostpointercapture'] as const
  private readonly handleUserActivity = (event: PointerEvent): void => {
    if (event.type === 'pointermove' && !event.buttons) return
    this.wakeUp()
  }

  /** Invalidate a still image once. Playback duration comes from the stage, not an input timeout. */
  public wakeUp(): void {
    if (!this.isRunning || this.disposed || this.isContextLost || this.animationId !== null) return
    if (this.isIdle) {
      this.isIdle = false
      const now = performance.now()
      this.clock.resume(now)
      this.lastRenderTime = now
      this.nextRenderTime = 0
      this.resetFpsWindow(now)
    }
    this.animationId = requestAnimationFrame(this.animate)
  }

  private resetFpsWindow(now: number) {
    this.lastFpsUpdateTime = now
    this.frameCount = 0
    this.qualityController.reset(now)
  }

  /**
   * 标记正在进行高强度动画转场（如布局插值、相机平滑飞跃等）
   */
  public notifyTransitionStart(): void {
    this.activeTransitionsCount++
    this.wakeUp()
  }

  public notifyTransitionEnd(): void {
    this.activeTransitionsCount = Math.max(0, this.activeTransitionsCount - 1)
    if (this.activeTransitionsCount === 0) {
      // Even a short crossfade can interrupt a sample between two metrics ticks.
      this.resetFpsWindow(performance.now())
      this.wakeUp()
    }
  }

  /**
   * WebGL 上下文丢失处理
   */
  private handleContextLost = (event: Event): void => {
    event.preventDefault()
    this.isContextLost = true
    this.stop()
    this.eventBus.emit('webgl:lost')
  }

  /**
   * WebGL 上下文自愈与重建
   */
  private handleContextRestored = (): void => {
    this.isContextLost = false
    this.handleResize()

    this.eventBus.emit('webgl:restored')
    this.start()
  }

  /**
   * 设置照片数据（自动应用视锥体剔除优化）
   * 追加照片时 App 会整表重建 Mesh，因此这里负责回收被替换照片的几何与纹理
   */
  syncPhotos(photos: PublicPhoto[]): void {
    if (this.disposed || !this.photoScene) return
    const diff = this.photoScene.sync(photos)
    this.photos = diff.all
    if (this.pluginContext) this.pluginContext.photos = this.photos
    this.eventBus.emit('photos:loaded', this.photos)
    this.eventBus.emit('photos:added', diff.added)
    this.wakeUp()
  }
  retryPhotoTextures(): void {
    // PhotoScene stores public identities; retry only failed entries.
    this.photoScene?.retryFailed()
    this.wakeUp()
  }

  /**
   * 获取照片列表
   */
  getPhotos(): PhotoMesh[] {
    return this.photos
  }

  /**
   * 获取当前引擎性能指标 APM
   */
  getMetrics(): EngineMetrics {
    const memory = (this.renderer.info as any).memory || {}
    const render = this.renderer.info.render

    return {
      fps: Math.round(this.currentFps),
      frameTimeMs: parseFloat(this.currentFrameTime.toFixed(1)),
      drawCalls: render.calls,
      points: render.points, lines: render.lines, cpuRenderMs: this.cpuRenderMs,
      triangles: render.triangles,
      geometries: memory.geometries || 0,
      textures: memory.textures || 0,
      pixelRatio: parseFloat(this.renderer.getPixelRatio().toFixed(2)),
      isThrottled: this.isIdle,
      failedTextures: this.photos.filter(photo => photo.userData.textureState === 'failed').length
    }
  }

  /**
   * 启动渲染循环
   */
  start(): void {
    if (this.isRunning || this.disposed || document.hidden || this.isContextLost) return

    this.isRunning = true
    if (!this.effectsStarted && this.effectsDeadlineTimer === null) {
      this.effectsDeadlineTimer = window.setTimeout(() => { void this.initializeEffects() }, 2000)
    }
    this.wakeUp()
  }

  private handleVisibilityChange = (): void => { if (document.hidden) this.stop(); else this.start() }
  private handleMotionChange = (): void => { void this.applyConfig({}) }

  resetView(): void {
    if (this.disposed) return
    this.eventBus.emit('stage:reset')
    this.wakeUp()
  }

  /**
   * 停止渲染循环
   */
  stop(): void {
    if (!this.isRunning) return

    this.isRunning = false
    this.isIdle = true
    this.clock.suspend()
    if (this.animationId !== null) {
      cancelAnimationFrame(this.animationId)
      this.animationId = null
    }
  }

  getConfigManager(): ConfigManager {
    return this.configManager
  }

  getPluginManager(): PluginManager {
    return this.pluginManager
  }

  getEventBus(): EventBus {
    return this.eventBus
  }

  getScene(): THREE.Scene {
    return this.scene
  }

  getCamera(): THREE.PerspectiveCamera {
    return this.camera
  }

  getRenderer(): THREE.WebGLRenderer {
    return this.renderer
  }

  setComposer(composer: EffectComposer | null): void {
    this.composer = composer
  }

  getComposer(): EffectComposer | null {
    return this.composer
  }

  /**
   * 销毁引擎与内存资源
   */
  dispose(): void {
    // 先置位销毁标志，拦截在途的异步初始化与运镜帧
    this.disposed = true
    this.pendingConfig = null
    this.stop()

    this.enableEffects()
    this.resizeObserver?.disconnect()

    // 移除监听
    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost)
    this.canvas.removeEventListener('webglcontextrestored', this.handleContextRestored)
    for (const event of this.inputEvents) this.canvas.removeEventListener(event, this.handleUserActivity)

    // 卸载所有插件
    this.pluginManager.dispose()

    this.photoScene?.dispose()
    this.texturePool?.dispose()
    this.photos = []

    this.postProcessing?.dispose()
    this.postProcessing = null
    if (window.__VIE_VIEWER_DIAGNOSTICS__ === this.diagnostics) delete window.__VIE_VIEWER_DIAGNOSTICS__
    this.diagnostics = undefined
    this.frames = []
    this.renderer.dispose()

    window.removeEventListener('resize', this.handleResize)
    document.removeEventListener('visibilitychange', this.handleVisibilityChange)
    this.motionQuery.removeEventListener('change', this.handleMotionChange)
    this.eventBus.clear()
    this.eventBus.emit('destroy')
  }

  /**
   * 兼容别名
   */
  destroy(): void {
    this.dispose()
  }

  private createCamera(): THREE.PerspectiveCamera {
    const width = this.canvas.clientWidth || window.innerWidth
    const height = this.canvas.clientHeight || window.innerHeight
    const camera = new THREE.PerspectiveCamera(45, width / height, .08, 160)
    camera.position.set(0, 0, 16)
    return camera
  }

  private sizeBuffer(renderer: THREE.WebGLRenderer, width: number, height: number) {
    const dpr = renderPixelRatio(this.effectiveQuality, width, height, window.devicePixelRatio)
    if (this.viewport.x === width && this.viewport.y === height && renderer.getPixelRatio() === dpr) return
    this.viewport.set(width, height)
    renderer.setDrawingBufferSize(width, height, dpr)
  }

  private createRenderer(): THREE.WebGLRenderer {
    const profile = getDeviceProfile()

    const context = this.canvas.getContext('webgl2', {
      alpha: false, antialias: !profile.isLowEnd,
      powerPreference: profile.isLowEnd ? 'default' : 'high-performance'
    })
    if (!context) throw new WebGLUnavailableError('This device does not provide a usable WebGL context')
    try {
      const renderer = new THREE.WebGLRenderer({ canvas: this.canvas, context })
      const width = this.canvas.clientWidth || window.innerWidth
      const height = this.canvas.clientHeight || window.innerHeight
      this.sizeBuffer(renderer, width, height)
      renderer.info.autoReset = false
      renderer.toneMapping = THREE.ACESFilmicToneMapping
      renderer.toneMappingExposure = 1.25

      return renderer
    } catch (error) {
      throw new WebGLUnavailableError(
        error instanceof Error ? error.message : 'Failed to initialize WebGL renderer'
      )
    }
  }

  private createContext(): ViewerContext {
    // 上下文对象身份保持稳定：插件在 install 时保存的引用会在
    // setPhotos / applyConfig 时被原地刷新（配合 PluginManager.setContext 的 Object.assign），
    // 避免插件读到过期的照片列表或配置快照。
    if (this.pluginContext) {
      this.pluginContext.photos = this.photos
      this.pluginContext.config = this.configManager.getConfig()
      this.pluginContext.composer = this.composer
      return this.pluginContext
    }

    this.pluginContext = {
      scene: this.scene,
      camera: this.camera,
      renderer: this.renderer,
      composer: this.composer,
      photos: this.photos,
      config: this.configManager.getConfig(),

      on: (event, handler) => this.eventBus.on(event, handler),
      off: (event, handler) => this.eventBus.off(event, handler),
      emit: (event, data?) => this.eventBus.emit(event, data),

      addToScene: (object) => this.scene.add(object),
      removeFromScene: (object) => this.scene.remove(object),

      loadTexture: (url) => {
        return new Promise((resolve, reject) => {
          new THREE.TextureLoader().load(
            url,
            texture => resolve(texture),
            undefined,
            error => reject(error)
          )
        })
      },

      now: () => this.frozenTime ?? this.clock.elapsed,
      reducedMotion: () => this.motionQuery.matches,
      isMobile: () => /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent),
      getQuality: () => this.effectiveQuality,
      getParticleBudget: () => QUALITY_BUDGETS[this.effectiveQuality].particles
    }
    return this.pluginContext
  }

  private animate = (): void => {
    if (!this.isRunning || this.isContextLost) return

    this.animationId = null
    const now = performance.now()
    // Advance the deadline, rather than restarting a timer on each vsync.
    // A small amount of jitter should not halve playback on a 60 Hz display.
    const interval = 1000 / 60
    if (now + 1 < this.nextRenderTime) {
      this.wakeUp()
      return
    }
    this.nextRenderTime = now - this.nextRenderTime > interval ? now + interval : this.nextRenderTime + interval
    const frame = this.clock.tick(now)
    const delta = this.frozenTime === null ? frame.delta : 0
    const elapsed = this.frozenTime ?? frame.elapsed
    const frameDuration = now - this.lastRenderTime
    this.lastRenderTime = now

    this.frameCount++
    this.currentFrameTime = frameDuration
    const stage = this.pluginManager.get('CollectionStage') as ViewerStage | undefined
    const metricsDue = now - this.lastFpsUpdateTime >= 1000
    if (metricsDue) {
      this.currentFps = this.frameCount * 1000 / (now - this.lastFpsUpdateTime)
      this.frameCount = 0; this.lastFpsUpdateTime = now
      const textures = this.texturePool?.getMetrics()
      // Pausing for a closer look must not count as a run of slow animation frames.
      this.sampleQuality({ nowMs: now, fps: this.currentFps, idle: this.isIdle || !!stage?.isStill(), hidden: document.hidden,
        loading: !!textures && (textures.active > 0 || textures.pending > 0), transitioning: this.activeTransitionsCount > 0, contextLost: this.isContextLost })
      if (this.disposed) return
    }
    const cpuStart = performance.now()
    this.renderer.info.reset()

    this.pluginManager.update(delta, elapsed)
    this.photoScene?.updateVisibility(this.camera, this.renderer.domElement.height)

    this.renderer.render(this.scene, this.camera)
    if (!this.photoScene && !this.firstArtworkRendered && stage && this.renderer.info.render.calls > 0) {
      this.firstArtworkRendered = true
      performance.mark('viewer:first-artwork-rendered')
      this.eventBus.emit('startup:first-artwork-rendered')
    }
    const visiblePhotoRendered = !this.firstPhotoRendered && this.photos.some(photo =>
      !!photo.userData.worldUsage && photo.userData.inView && photo.userData.textureState === 'ready'
      && (Array.isArray(photo.material) ? photo.material : [photo.material])
        .some(material => material.visible && material.opacity > 0)
    )
    if (visiblePhotoRendered) {
      this.firstPhotoRendered = true
      performance.mark('viewer:first-photo-rendered')
      this.eventBus.emit('startup:first-photo-rendered')
      this.scheduleEffects()
    }
    this.cpuRenderMs = performance.now() - cpuStart
    if (this.diagnostics) {
      const frame = { frameIntervalMs: frameDuration, cpuRenderMs: this.cpuRenderMs, drawCalls: this.renderer.info.render.calls }
      if (this.frames.length < 2400) this.frames.push(frame)
      else { this.frames[this.frameCursor] = frame; this.frameCursor = (this.frameCursor + 1) % 2400 }
    }
    const still = (this.frozenTime !== null || stage?.isStill()) && this.activeTransitionsCount === 0
    if (still && this.animationId === null) {
      this.isIdle = true
      this.clock.suspend()
    } else this.wakeUp()
    // The final still frame must also publish failed photo / retry state.
    if (metricsDue || still) this.eventBus.emit('metrics:update', this.getMetrics())
  }

  private scheduleEffects(): void {
    if (this.effectsStarted || this.disposed) return
    const idleWindow = window as Window & { requestIdleCallback?: (callback: () => void, options: { timeout: number }) => number }
    if (idleWindow.requestIdleCallback) idleWindow.requestIdleCallback(() => { void this.initializeEffects() }, { timeout: 1200 })
    else window.setTimeout(() => { void this.initializeEffects() }, 100)
  }

  private async initializeEffects(): Promise<void> {
    if (this.effectsStarted || this.disposed) return
    this.enableEffects()
    this.markEffectsReady()
  }

  private resizePostProcessing(): void {
    const quality = this.effectiveQuality
    this.postProcessing?.resize(this.canvas.clientWidth || window.innerWidth, this.canvas.clientHeight || window.innerHeight,
      this.renderer.getPixelRatio(), QUALITY_BUDGETS[quality].postScale)
  }

  getEffectiveQuality(): Quality { return this.effectiveQuality }
  getQualityReason(): string | null { return this.qualityReason }
  private sampleQuality(sample: QualitySample): QualityDecision {
    const decision = this.qualityController.sample(sample)
    this.qualityReason = decision.reason
    if (decision.fallback2D) this.eventBus.emit('quality:fallback', { message: '已优化显示效果，继续使用经典画廊浏览。' })
    else if (decision.quality !== this.effectiveQuality) {
      this.effectiveQuality = decision.quality
      void this.applyConfig({}).then(() => this.eventBus.emit('quality:changed', decision)).catch(() => {})
    }
    return decision
  }
  private getDiagnostics() {
    const requested = this.getRequestedConfig(), metrics = this.getMetrics()
    const postProcessing = this.postProcessing?.getState() ?? {
      bloom: false, grading: false, vignette: false, width: 1, height: 1,
      uniforms: { brightness: 1, contrast: 1, saturation: 1, vignette: 0 }
    }
    const direction = new THREE.Vector3()
    this.camera.getWorldDirection(direction)
    const visiblePhotos = this.photos.filter(photo => photo.userData.worldUsage && photo.userData.inView)
    return { focalPrintVisible: this.scene.getObjectsByProperty('name', 'focal-print').some(object => (object as THREE.Mesh).geometry.drawRange.count > 0), world: (this.pluginManager.get('CollectionStage') as ViewerStage | undefined)?.getState() ?? null, plugins: this.pluginManager.getInstalled().map(plugin => plugin.name), postProcessing, requestedConfig: requested, requested,
      renderedPhotos: { visible: visiblePhotos.length, ready: visiblePhotos.filter(photo => photo.userData.textureState === 'ready').length },
      effectiveConfig: structuredClone(this.pluginContext!.config), effectiveQuality: this.effectiveQuality, reason: this.qualityReason,
      elapsed: this.frozenTime ?? this.clock.elapsed, meshCount: this.photos.length,
      particleCounts: { stars: 0, hearts: 0, sakura: 0, snow: 0, fireflies: 0, meteors: 0 },
      textures: { ...(this.texturePool?.getMetrics() ?? { active: 0, pending: 0, resident: 0, bytes: 0 }), failed: metrics.failedTextures ?? 0, budget: this.texturePool?.getBudget() ?? this.sceneBudget() },
      background: { url: null, width: 0, height: 0, bytes: 0, projection: 'none' as const },
      cameraDirection: [direction.x, direction.y, direction.z] as [number, number, number],
      geometryCount: metrics.geometries, drawCalls: metrics.drawCalls, fps: metrics.fps, frameIntervalMs: this.currentFrameTime, cpuRenderMs: this.cpuRenderMs }
  }
  private drainFrames() {
    const result = [...this.frames.slice(this.frameCursor), ...this.frames.slice(0, this.frameCursor)]
    this.frames = []; this.frameCursor = 0
    return result
  }

  private handleResize = (): void => {
    if (this.disposed || this.isContextLost) return
    const width = this.canvas.clientWidth || window.innerWidth
    const height = this.canvas.clientHeight || window.innerHeight

    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()

    this.sizeBuffer(this.renderer, width, height)
    this.resizePostProcessing()

    this.pluginManager.onResize(width, height)
    this.eventBus.emit('resize', { width, height })
    this.wakeUp()
  }
}
