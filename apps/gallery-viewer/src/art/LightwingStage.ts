import * as THREE from 'three'
import type { ViewerContext, ViewerStage } from '../core/types'
import { createMemoryLife } from '../scenes/MemoryLife'
import { makePhotoInstances } from '../scenes/PhotoInstances'
import { emptySceneInput, isInspectionLayer, type InspectionLayer, type MemoryScene } from '../scenes/types'
import { isWingStudy } from '../scenes/wingStudy'

/** One artwork, one set of public image textures and one simulation clock. */
export class LightwingStage implements ViewerStage {
  name = 'LightwingStage'
  version = '1'
  private context!: ViewerContext
  private figure!: MemoryScene
  private readonly placeholder = new THREE.DataTexture(new Uint8Array([93, 111, 118, 255]), 1, 1)
  private textures: THREE.Texture[] = []
  private input = emptySceneInput()
  private elapsed = 0
  private playing = false
  private suspended = false
  private layer: InspectionLayer = 'combined'
  private gesture = ''
  private capture?: () => void
  private pointers = new Map<number, PointerEvent>()
  private span = 0
  private readonly listeners = new AbortController()

  private get canvas() { return this.context.renderer.domElement }
  private get camera() { return this.context.camera as THREE.PerspectiveCamera }
  private get events() {
    return [
      ['world:action', this.action], ['stage:suspend', this.suspend],
      ['stage:immersive', this.frame], ['stage:intro-pointer', this.steer],
      ['stage:wing-study', this.study], ['stage:inspect-layer', this.inspect],
      ['stage:reference', this.reference],
      ['config:update', this.motion]
    ] as const
  }

  install(context: ViewerContext) {
    this.context = context
    this.placeholder.colorSpace = THREE.SRGBColorSpace
    this.placeholder.needsUpdate = true
    this.textures = context.photos.map<THREE.Texture>(photo => {
      photo.visible = false
      photo.userData.worldUsage = 'fragment'
      return this.placeholder
    })
    this.figure = createMemoryLife({
      THREE, scene: context.scene, camera: this.camera, textures: this.textures,
      makePhotos: makePhotoInstances(this.textures), getQuality: context.getQuality,
      lifeComposition: 'wing', allowFocalPrint: false,
      report: name => {
        if (name === '振翅' || name === '回旋' || name === '流光') this.gesture = name
      },
      onIntroComplete: () => context.emit('stage:intro-complete')
    })
    for (const [event, callback] of this.events) context.on(event, callback)
    const options = { signal: this.listeners.signal }
    this.canvas.addEventListener('pointerdown', this.down, options)
    this.canvas.addEventListener('pointermove', this.move, options)
    this.canvas.addEventListener('pointerup', this.up, options)
    this.canvas.addEventListener('pointercancel', this.cancel, options)
    this.canvas.addEventListener('lostpointercapture', this.cancel, options)
    this.canvas.addEventListener('keydown', this.key, options)
    document.addEventListener('visibilitychange', this.cancel, options)
    this.onResize(this.canvas.clientWidth, this.canvas.clientHeight)
    this.motion()
    this.update(0)
  }
  getState() {
    return {
      playing: this.playing, elapsed: this.elapsed, gesture: this.gesture, inspectionLayer: this.layer, chapters: this.figure.chapters,
      chapter: 0, index: 0, groupStart: 0, groupCount: this.textures.length, sound: false, status: '', arc: false
    }
  }
  private publish() { this.context.emit('world:state', this.getState()) }
  private motion = () => {
    this.input.reducedMotion = this.context.reducedMotion()
    if (this.input.reducedMotion) { this.playing = false; this.gesture = '' }
    this.publish()
  }
  private action = (name: string) => {
    if (this.suspended) return
    if (name === 'intro-idle') this.gesture = ''
    this.playing = name !== 'pause' && !this.context.reducedMotion()
    if (name !== 'pause' && name !== 'play') this.figure.action(name)
    this.publish()
  }
  private frame = (enabled: boolean) => this.figure.setImmersive?.(enabled)
  private steer = ({ x, y }: { x: number; y: number }) => this.figure.setIntroPointer?.(x, y)
  private suspend = (suspended: boolean) => {
    if (this.suspended === suspended) return
    this.cancel()
    if (!suspended) {
      this.capture = undefined
      this.figure.experiment?.(null)
      this.figure.inspectLayer?.('combined')
      this.layer = 'combined'
    }
    this.suspended = suspended
    this.publish()
  }
  private inspect = (layer: unknown) => {
    if (!this.suspended || !isInspectionLayer(layer)) return
    this.layer = layer
    this.figure.inspectLayer?.(layer)
    this.context.emit('stage:inspection-data', this.figure.inspectionData?.())
    this.publish()
  }
  private study = (settings: unknown) => {
    if (!this.suspended || (settings !== null && !isWingStudy(settings))) return
    this.figure.experiment?.(settings)
    this.context.emit('stage:inspection-data', this.figure.inspectionData?.())
  }
  private reference = (capture?: () => void) => { this.capture = capture }
  private key = (event: KeyboardEvent) => {
    if (event.repeat || event.altKey || event.ctrlKey || event.metaKey || ![' ', 'Enter'].includes(event.key)) return
    event.preventDefault()
    this.action('primary')
  }
  private distance() {
    const [a, b] = this.pointers.values()
    return Math.max(12, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY))
  }
  private down = (event: PointerEvent) => {
    if (this.suspended || event.button !== 0 || this.pointers.size >= 2) return
    this.pointers.set(event.pointerId, event)
    this.canvas.setPointerCapture(event.pointerId)
    if (this.pointers.size === 2) {
      this.span = this.distance()
      this.input.down = this.input.pressed = this.input.released = false
      return
    }
    this.canvas.focus({ preventScroll: true })
    this.move(event)
    if (!this.context.reducedMotion()) {
      this.input.down = this.input.pressed = true
      this.action('play')
    }
  }
  private move = (event: PointerEvent) => {
    if (this.suspended || (this.pointers.size && !this.pointers.has(event.pointerId))) return
    if (this.pointers.size) this.pointers.set(event.pointerId, event)
    if (this.span) {
      this.camera.zoom = THREE.MathUtils.clamp(this.distance() / this.span, .75, 1.85)
      this.camera.updateProjectionMatrix()
      this.context.emit('stage:interaction')
    } else {
      const rect = this.canvas.getBoundingClientRect()
      this.input.x = THREE.MathUtils.clamp((event.clientX - rect.left) * 2 / rect.width - 1, -1, 1)
      this.input.y = THREE.MathUtils.clamp(1 - (event.clientY - rect.top) * 2 / rect.height, -1, 1)
    }
  }
  private up = (event: PointerEvent) => {
    if (!this.pointers.has(event.pointerId)) return
    if (this.span) { this.cancel(); return }
    this.pointers.clear()
    this.input.down = false
    this.input.released = !this.context.reducedMotion()
    this.context.emit('stage:interaction')
  }
  private cancel = (event?: Event) => {
    if (event && 'pointerId' in event && !this.pointers.has(Number(event.pointerId))) return
    this.input.down = this.input.pressed = this.input.released = false
    for (const id of this.pointers.keys()) {
      if (this.canvas.hasPointerCapture(id)) this.canvas.releasePointerCapture(id)
    }
    this.pointers.clear()
    if (this.span) {
      this.span = 0
      this.camera.zoom = 1
      this.camera.updateProjectionMatrix()
      this.context.emit('stage:interaction')
    }
  }
  isStill() { return this.suspended || !this.playing || this.context.reducedMotion() }
  update(delta: number) {
    if (this.suspended) {
      // Once on comparison entry or resize, before the regular layer draw.
      // Both passes finish in the same frame without advancing the clock.
      if (this.capture) {
        const copy = this.capture
        this.capture = undefined
        const { renderer, scene, camera } = this.context
        this.figure.inspectLayer?.('combined', true)
        try {
          renderer.render(scene, camera)
          copy()
        } finally {
          this.figure.inspectLayer?.(this.layer)
          renderer.info.reset()
        }
      }
      return
    }
    let changed = false
    this.context.photos.forEach((photo, i) => {
      const texture = (photo.material as THREE.MeshStandardMaterial).map ?? this.placeholder
      if (texture !== this.textures[i]) { this.textures[i] = texture; changed = true }
    })
    if (changed) this.figure.refreshTextures()
    const dt = this.isStill() ? 0 : Math.min(delta, .05)
    this.elapsed += dt
    this.figure.update(this.elapsed, dt, this.input)
    this.input.pressed = this.input.released = false
  }
  onResize(width: number, height: number) { this.figure.resize(width, height) }
  uninstall() {
    this.listeners.abort()
    this.cancel()
    for (const [event, callback] of this.events) this.context.off(event, callback)
    this.figure?.dispose()
    this.placeholder.dispose()
    for (const photo of this.context.photos) delete photo.userData.worldUsage
  }
}
