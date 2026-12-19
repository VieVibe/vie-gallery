import * as THREE from 'three'
import type { ViewerContext, ViewerStage } from '../core/types'
import { createMemoryLife } from '../scenes/MemoryLife'
import { makeWingScales } from '../scenes/WingScales'
import { emptySceneInput, isInspectionLayer, type InspectionLayer, type MemoryScene, type WingContour } from '../scenes/types'
import { DEFAULT_WING_STUDY, isWingStudy } from '../scenes/wingStudy'

/** One artwork, one procedural scale material and one simulation clock. */
export class LightwingStage implements ViewerStage {
  name = 'LightwingStage'
  version = '1'
  private context!: ViewerContext
  private figure!: MemoryScene
  private input = emptySceneInput()
  private elapsed = 0
  private playing = false
  private suspended = false
  private layer: InspectionLayer = 'combined'
  private gesture = ''
  private design?: WingContour
  private capture?: () => void
  private pointers = new Map<number, PointerEvent>()
  private span = 0
  private startX = 0
  private startY = 0
  private readonly listeners = new AbortController()

  private get canvas() { return this.context.renderer.domElement }
  private get camera() { return this.context.camera as THREE.PerspectiveCamera }
  private get events() {
    return [
      ['world:action', this.action], ['stage:suspend', this.suspend],
      ['stage:immersive', this.frame], ['stage:intro-pointer', this.steer],
      ['stage:wing-study', this.study], ['stage:inspect-layer', this.inspect],
      ['stage:reference', this.reference], ['stage:wing-contour', this.contour],
      ['stage:wing-design', this.wear],
      ['config:update', this.motion]
    ] as const
  }

  install(context: ViewerContext) {
    this.context = context
    this.figure = createMemoryLife({
      THREE, scene: context.scene, camera: this.camera, textures: [],
      makePhotos: makeWingScales, getQuality: context.getQuality,
      lifeComposition: 'wing', allowFocalPrint: false,
      report: name => {
        if (name === '振翅' || name === '回旋' || name === '流光') this.gesture = name
      },
      onIntroComplete: () => context.emit('stage:intro-complete')
    }, undefined, () => this.design)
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
      chapter: 0, index: 0, groupStart: 0, groupCount: 0, sound: false, status: '', arc: false
    }
  }
  private publish() { this.context.emit('world:state', this.getState()) }
  private motion = () => {
    this.input.reducedMotion = this.context.reducedMotion()
    if (this.input.reducedMotion) { this.cancel(); this.playing = false; this.gesture = '' }
    this.publish()
  }
  private action = (name: string) => {
    if (this.suspended) return
    if (name === 'pause' || name === 'intro-idle') this.cancel()
    if (name === 'intro-idle') this.gesture = ''
    this.playing = name !== 'pause' && !this.context.reducedMotion()
    if (name !== 'pause' && name !== 'play') this.figure.action(name)
    // A skip can be followed by inspection before the next animation frame.
    if (name === 'intro-skip') this.update(0)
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
  private wear = (drawing: Pick<WingContour,'offsets'|'paint'> | null) => {
    this.design = drawing ? { offsets:drawing.offsets, paint:drawing.paint, wireframe:false } : undefined
    this.update(0)
  }
  private contour = (draft: WingContour & { fold: number; curl: number }) => {
    if (!this.suspended || draft.offsets.length !== 21
      || !draft.offsets.every(p => Math.abs(p.x) <= 9 && Math.abs(p.y) <= 12)
      || !(Math.abs(draft.fold) <= 60 && Math.abs(draft.curl) <= 40)) return
    this.figure.experiment?.({ ...DEFAULT_WING_STUDY, fold: draft.fold, curl: draft.curl }, draft)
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
    this.startX = event.clientX
    this.startY = event.clientY
    this.input.dragging = false
    this.input.released = false
    this.canvas.focus({ preventScroll: true })
    this.move(event)
    if (this.playing && !this.context.reducedMotion()) {
      this.input.down = this.input.pressed = true
    }
  }
  private move = (event: PointerEvent) => {
    if (this.suspended || (this.pointers.size && !this.pointers.has(event.pointerId))) return
    if (this.pointers.size) this.pointers.set(event.pointerId, event)
    if (this.span) {
      this.camera.zoom = THREE.MathUtils.clamp(this.distance() / this.span, .75, 1.85)
      this.camera.updateProjectionMatrix()
      this.context.emit('stage:interaction')
    } else if (this.playing && !this.input.released) {
      if (this.input.down && Math.hypot(event.clientX - this.startX, event.clientY - this.startY) > 7) {
        this.input.dragging = true
      }
      const rect = this.canvas.getBoundingClientRect()
      this.input.x = THREE.MathUtils.clamp((event.clientX - rect.left) * 2 / rect.width - 1, -1, 1)
      this.input.y = THREE.MathUtils.clamp(1 - (event.clientY - rect.top) * 2 / rect.height, -1, 1)
    }
  }
  private up = (event: PointerEvent) => {
    if (!this.pointers.has(event.pointerId)) return
    if (this.span) { this.cancel(); return }
    this.move(event)
    this.pointers.clear()
    this.input.released = this.input.down && this.playing && !this.context.reducedMotion()
    this.input.down = false
    this.context.emit('stage:interaction')
  }
  private cancel = (event?: Event) => {
    if (event && 'pointerId' in event && !this.pointers.has(Number(event.pointerId))) return
    this.input.down = this.input.pressed = this.input.released = false
    this.input.dragging = false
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
    const dt = this.isStill() ? 0 : Math.min(delta, .05)
    this.elapsed += dt
    this.figure.update(this.elapsed, dt, this.input)
    this.input.pressed = this.input.released = false
  }
  onResize(width: number, height: number) {
    this.figure.resize(width, height)
  }
  uninstall() {
    this.listeners.abort()
    this.cancel()
    for (const [event, callback] of this.events) this.context.off(event, callback)
    this.figure?.dispose()
  }
}
