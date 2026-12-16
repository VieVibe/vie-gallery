import * as THREE from 'three'
import { resolveSpatialPreset, type SpatialPreset } from '@vie/gallery-contracts'
import type { PhotoMesh, ViewerContext, ViewerPlugin } from '../core/types'
import { makePhotoInstances } from '../scenes/PhotoInstances'
import { createPhotoArc } from '../scenes/PhotoArc'
import { createMemoryLife } from '../scenes/MemoryLife'
import { createMomentPortal } from '../scenes/MomentPortal'
import { createPhotoSymphony } from '../scenes/PhotoSymphony'
import { emptySceneInput, isInspectionLayer, WORLD_GROUP_SIZE, type InspectionLayer, type MemoryScene } from '../scenes/types'
import { CHAPTER_COUNT } from '../scenes/chapterTiming'
import { isWingStudy } from '../scenes/wingStudy'

export interface MemoryWorldState {
  chapters?: readonly string[]
  chapter?: number
  inspectionLayer?: InspectionLayer;
  arc?: boolean; index: number; groupStart: number; groupCount: number; playing: boolean; sound: boolean; status: string
}
const factories = { 'memory-life': createMemoryLife, 'moment-portal': createMomentPortal, 'photo-symphony': createPhotoSymphony }

/** Connects the three artworks to authorized, paginated album photos and the shared texture pool. */
export class CollectionStagePlugin implements ViewerPlugin {
  name = 'CollectionStage'
  version = '2.0.0'
  private context!: ViewerContext
  private canvas!: HTMLCanvasElement
  private preset!: SpatialPreset
  private artwork: MemoryScene | null = null
  private arc: ReturnType<typeof createPhotoArc> | null = null
  private arcStart = 0
  private dragStart = { x: 0, y: 0 }
  private group: PhotoMesh[] = []
  private textures: THREE.Texture[] = []
  private fallback = new THREE.DataTexture(new Uint8Array([93, 111, 118, 255]), 1, 1)
  private input = emptySceneInput()
  private time = 0
  private index = 0
  private groupStart = 0
  private playing = false
  private immersive = false
  private suspended = false
  private inspectionLayer: InspectionLayer = 'combined'
  private status = ''
  private pointer: number | null = null
  private pendingStart: number | null = null
  private awaitingPhotos = false
  private awaitingPortal = false
  private sound = false
  private audio: AudioContext | null = null
  private lastNote = -Infinity

  install(context: ViewerContext) {
    this.context = context
    this.canvas = context.renderer.domElement
    this.fallback.colorSpace = THREE.SRGBColorSpace
    this.fallback.needsUpdate = true
    this.preset = resolveSpatialPreset(context.config)
    for (const [name, handler] of this.events) context.on(name, handler)
    this.canvas.addEventListener('pointerdown', this.pointerDown)
    this.canvas.addEventListener('pointermove', this.pointerMove)
    this.canvas.addEventListener('pointerup', this.pointerUp)
    this.canvas.addEventListener('pointercancel', this.pointerCancel)
    this.canvas.addEventListener('lostpointercapture', this.pointerCancel)
    this.canvas.addEventListener('keydown', this.key)
    document.addEventListener('visibilitychange', this.visibility)
    this.rebuild(0)
  }
  private get events() {
    return [['world:action', this.action], ['world:sound', this.setSound], ['stage:step', this.step],
      ['stage:select', this.select], ['stage:reset', this.reset], ['stage:suspend', this.suspend], ['stage:immersive', this.frameStage],
      ['world:chapter', this.seekChapter], ['stage:request-state', this.emitState], ['config:update', this.configChanged], ['photos:loaded', this.photosChanged],
      ['stage:wing-study', this.wingStudy], ['stage:inspect-layer', this.inspectLayer], ['stage:load-finished', this.loadFinished], ['stage:intro-pointer', this.introPointer]] as const
  }
  isStill(): boolean {
    if (this.suspended || this.context.reducedMotion()) return true
    return this.arc ? !this.arc.moving() : !this.playing
  }
  getState(): MemoryWorldState & { elapsed: number } {
    return { inspectionLayer: this.inspectionLayer, arc: !!this.arc, chapters: this.artwork?.chapters, chapter: this.artwork?.getChapter?.() ?? 0,
      index: this.index, groupStart: this.groupStart, groupCount: this.group.length,
      playing: this.playing, sound: this.sound, status: this.status, elapsed: this.time }
  }
  private emitState = () => { this.context.emit('world:state', this.getState()) }
  private report = (text: string) => { this.status = text; this.emitState() }
  private configChanged = () => {
    const preset = resolveSpatialPreset(this.context.config)
    if (preset !== this.preset) {
      const selected = this.index
      this.closeArc()
      this.artwork?.dispose()
      this.artwork = null
      this.preset = preset; this.playing = false; this.setSound(false); this.rebuild(this.groupStart)
      if (selected !== this.index) this.select(selected)
    }
    this.input.reducedMotion = this.context.reducedMotion()
    if (this.input.reducedMotion) this.playing = false
    this.emitState()
  }
  private photosChanged = () => {
    const nextStart = this.groupStart + this.group.length
    if (this.awaitingPhotos && this.context.photos.length > nextStart) this.rebuild(nextStart, this.awaitingPortal)
    else if ((!this.group.length && this.context.photos.length) || this.group.some((photo, i) => this.context.photos[this.groupStart + i] !== photo)) this.rebuild(this.groupStart)
    // A lightbox may append a page in the background. Keep this artwork intact,
    // and prevent the newly created source meshes from rendering over it.
    this.markUsage()
  }
  private loadFinished = () => {
    if (this.awaitingPortal) this.status = '下一组照片加载失败。再次穿越可重试。'
    this.awaitingPhotos = this.awaitingPortal = false
    this.emitState()
  }
  private hasNextPortalGroup = () => this.group.length > 0 &&
    (this.groupStart > 0 || this.groupStart + this.group.length < this.context.photos.length || Boolean(this.canvas.dataset.hasMore))
  private markUsage() {
    this.context.photos.forEach(photo => { photo.visible = false; delete photo.userData.worldUsage; photo.userData.prefetchTexture = false })
    if (this.arc) {
      this.arc.select(this.context.photos, this.index)
      return
    }
    this.group.forEach((photo, i) => {
      if (this.preset !== 'moment-portal') photo.userData.worldUsage = i === this.index - this.groupStart ? 'full' : 'fragment'
      else {
        const local = this.index - this.groupStart
        const next = local + 1 < this.group.length || !this.hasNextPortalGroup() ? (local + 1) % this.group.length : local
        if (i === local || i === next) photo.userData.worldUsage = 'full'
      }
    })
  }
  private rebuild(start: number, advancePortal = false) {
    const reopen = !!this.arc
    this.closeArc()
    this.pointerCancel()
    this.awaitingPhotos = this.awaitingPortal = false; this.pendingStart = null
    const portalChapter = this.preset === 'moment-portal'
      ? ((this.artwork?.getChapter?.() ?? 0) + (advancePortal ? 1 : 0)) % CHAPTER_COUNT
      : undefined
    this.artwork?.dispose()
    this.groupStart = Math.max(0, Math.min(start, Math.max(0, this.context.photos.length - 1)))
    this.group = this.context.photos.slice(this.groupStart, this.groupStart + WORLD_GROUP_SIZE)
    this.index = this.groupStart; this.time = 0; this.status = ''
    this.textures = this.group.map(photo => (photo.material as THREE.MeshStandardMaterial).map ?? this.fallback)
    if (!this.textures.length) this.textures.push(this.fallback)
    this.markUsage()
    const camera = this.context.camera as THREE.PerspectiveCamera
    camera.fov = 45; camera.near = .08; camera.far = 160
    this.context.scene.fog = null
    this.artwork = factories[this.preset]({ THREE, scene: this.context.scene, camera, textures: this.textures, portalChapter,
      allowFocalPrint: this.context.presentation !== 'artwork',
      lifeComposition: this.context.presentation === 'artwork' ? 'wing' : 'cycle',
      getQuality: () => this.context.config.quality === 'auto' ? 'mid' : this.context.config.quality,
      hasNextPortalGroup: this.hasNextPortalGroup,
      crossPortalGroup: () => { this.pendingStart = this.groupStart + this.group.length },
      onIntroComplete: () => this.context.emit('stage:intro-complete'),
      makePhotos: makePhotoInstances(this.textures), report: this.report, onIndex: local => {
        this.index = this.groupStart + local
        this.markUsage(); this.emitState()
      } })
    this.onResize(this.canvas.clientWidth || 1024, this.canvas.clientHeight || 700)
    if (this.immersive) this.artwork.setImmersive?.(true)
    this.input = emptySceneInput(); this.input.reducedMotion = this.context.reducedMotion()
    this.artwork.update(0, 0, this.input)
    if (reopen) this.openArc()
    this.emitState()
  }
  private openArc() {
    if (this.context.presentation === 'artwork') return
    if (!this.group.length || this.arc) return
    this.pointerCancel()
    this.arcStart = this.index
    this.arc = createPhotoArc(this.context.scene, this.context.camera as THREE.PerspectiveCamera, this.fallback)
    this.onResize(this.canvas.clientWidth || 1024, this.canvas.clientHeight || 700)
    this.markUsage()
    this.arc.update(0, true)
    this.emitState()
  }
  private closeArc() {
    if (!this.arc) return
    this.pointerCancel()
    this.arc.dispose()
    this.arc = null
    this.artwork?.setImmersive?.(this.immersive)
    if (this.index !== this.arcStart) this.artwork?.setIndex?.(this.index - this.groupStart)
    this.onResize(this.canvas.clientWidth || 1024, this.canvas.clientHeight || 700)
    this.markUsage()
    this.emitState()
  }
  private refreshTextures() {
    let changed = false
    this.group.forEach((photo, i) => {
      const texture = (photo.material as THREE.MeshStandardMaterial).map ?? this.fallback
      if (this.textures[i] !== texture) { this.textures[i] = texture; changed = true }
    })
    if (changed) this.artwork?.refreshTextures()
  }
  private nextGroup(start: number, throughPortal = false) {
    if (start < this.context.photos.length) { this.rebuild(Math.max(0, start), throughPortal); return }
    if (this.canvas.dataset.hasMore && !this.awaitingPhotos) {
      this.awaitingPhotos = true
      this.awaitingPortal = throughPortal
      if (throughPortal) this.report('正在载入下一组照片。')
      this.context.emit('stage:load-more')
    } else if (!this.canvas.dataset.hasMore) this.rebuild(0, throughPortal)
  }
  private seekChapter = (index: number) => {
    if (this.suspended || this.arc || this.awaitingPhotos || !this.artwork?.chapters ||
      !Number.isInteger(index) || index < 0 || index >= this.artwork.chapters.length) return
    this.pointerCancel()
    this.playing = !this.context.reducedMotion()
    this.artwork.seekChapter?.(index)
    this.context.emit('stage:interaction')
    this.emitState()
  }
  private action = (name: string) => {
    if (this.suspended) return
    if (name === 'arc') {
      if (this.arc) this.closeArc()
      else if (!this.awaitingPhotos) this.openArc()
      return
    }
    if (this.arc) {
      if (name === 'primary') this.context.emit('stage:open', this.index)
      if (name === 'reset') this.select(0)
      return
    }
    if (name === 'reset') { this.reset(); return }
    if (name === 'next-group') { this.nextGroup(this.groupStart + this.group.length); return }
    if (name === 'previous-group') { this.nextGroup(Math.max(0, this.groupStart - WORLD_GROUP_SIZE)); return }
    if (this.awaitingPortal && name !== 'pause') return
    if (name === 'play') this.playing = !this.context.reducedMotion()
    else if (name === 'pause') this.playing = !this.playing && !this.context.reducedMotion()
    else { this.playing = !this.context.reducedMotion(); this.artwork?.action(name); this.note() }
    this.context.emit('stage:interaction'); this.emitState()
  }
  private reset = () => {
    if (this.arc) { this.select(0); return }
    this.awaitingPhotos = this.awaitingPortal = false; this.pendingStart = null
    this.pointerCancel(); this.playing = false; this.time = 0
    this.artwork?.action('reset')
    this.input = emptySceneInput(); this.input.reducedMotion = this.context.reducedMotion()
    this.artwork?.update(0, 0, this.input); this.emitState()
  }
  private step = (direction: number) => this.select(this.index + direction)
  private select = (index: number) => {
    if (!Number.isFinite(index) || !this.context.photos.length) return
    if (this.arc && index < 0 && this.canvas.dataset.hasMore) return
    if (index >= this.context.photos.length && this.canvas.dataset.hasMore) { this.nextGroup(index); return }
    this.awaitingPhotos = this.awaitingPortal = false; this.pendingStart = null
    const target = (index + this.context.photos.length) % this.context.photos.length
    if (target < this.groupStart || target >= this.groupStart + this.group.length) this.rebuild(Math.floor(target / WORLD_GROUP_SIZE) * WORLD_GROUP_SIZE)
    this.index = target
    if (!this.arc) this.artwork?.setIndex?.(target - this.groupStart)
    this.markUsage(); this.emitState()
  }
  private frameStage = (enabled: boolean) => {
    this.immersive = enabled
    if (!this.arc) this.artwork?.setImmersive?.(enabled)
  }
  private introPointer = ({ x, y }: { x: number; y: number }) => {
    if (!this.suspended && !this.arc) this.artwork?.setIntroPointer?.(x, y)
  }
  private inspectLayer = (value: unknown) => {
    if (!this.suspended || this.arc || this.context.presentation !== 'artwork' ||
        !this.artwork?.inspectLayer || !isInspectionLayer(value)) return
    this.artwork.inspectLayer(value)
    this.inspectionLayer = value
    this.context.emit('stage:inspection-data', this.artwork.inspectionData?.())
    this.emitState()
  }
  private wingStudy = (value: unknown) => {
    if (!this.suspended || this.arc || this.context.presentation !== 'artwork' || (value !== null && !isWingStudy(value))) return
    this.artwork?.experiment?.(value)
    this.context.emit('stage:inspection-data', this.artwork?.inspectionData?.())
  }
  private suspend = (value: boolean) => {
    if (!value) this.wingStudy(null)
    if (!value && this.inspectionLayer !== 'combined') this.inspectLayer('combined')
    this.suspended = value; this.pointerCancel()
    if (value) void this.audio?.suspend()
  }
  private visibility = () => { if (document.hidden) { this.pointerCancel(); void this.audio?.suspend() } }
  private position(event: PointerEvent) {
    const rect = this.canvas.getBoundingClientRect()
    const x = (event.clientX - rect.left) / Math.max(1, rect.width) * 2 - 1
    const y = 1 - (event.clientY - rect.top) / Math.max(1, rect.height) * 2
    this.input.dx += x - this.input.x; this.input.dy += y - this.input.y
    this.input.speed = Math.hypot(this.input.dx, this.input.dy) * 12
    this.input.x = x; this.input.y = y; this.input.active = true
  }
  // Two fingers temporarily move the lens without triggering a release action.
  private pinch: { id: number; x: number; y: number; distance: number } | null = null
  private finger = { x: 0, y: 0 }
  private pointerDown = (event: PointerEvent) => {
    if (!this.suspended && !this.arc && !this.pinch && this.pointer !== null &&
        event.pointerType === 'touch' && event.pointerId !== this.pointer) {
      const { clientX: x, clientY: y } = event
      const distance = Math.max(12, Math.hypot(x - this.finger.x, y - this.finger.y))
      this.pinch = { id: event.pointerId, x, y, distance }
      this.canvas.setPointerCapture(event.pointerId)
      this.input.down = this.input.pressed = this.input.released = false
      return
    }
    if (this.suspended || this.awaitingPortal || this.pointer !== null || event.button !== 0) return
    this.finger = { x: event.clientX, y: event.clientY }
    this.pointer = event.pointerId; this.position(event)
    this.input.down = this.input.pressed = true
    this.dragStart = { x: event.clientX, y: event.clientY }
    if (!this.arc) this.playing = !this.context.reducedMotion()
    this.canvas.setPointerCapture(event.pointerId); this.canvas.focus({ preventScroll: true })
    this.context.emit('stage:interaction'); this.note(); this.emitState()
  }
  private pointerMove = (event: PointerEvent) => {
    if (event.pointerId === this.pointer) {
      this.finger.x = event.clientX
      this.finger.y = event.clientY
    }
    if (this.pinch) {
      if (event.pointerId === this.pinch.id) {
        this.pinch.x = event.clientX
        this.pinch.y = event.clientY
      }
      const distance = Math.hypot(this.finger.x - this.pinch.x, this.finger.y - this.pinch.y)
      const camera = this.context.camera as THREE.PerspectiveCamera
      camera.zoom = THREE.MathUtils.clamp(distance / this.pinch.distance, .75, 1.85)
      camera.updateProjectionMatrix()
      this.context.emit('stage:interaction')
      return
    }
    if (this.suspended || (this.pointer !== null && event.pointerId !== this.pointer)) return
    this.position(event)
    if (this.input.down && this.arc) {
      this.arc.drag((this.dragStart.x - event.clientX) / Math.max(1, this.canvas.clientWidth * .6))
      this.context.emit('stage:interaction')
    } else if (this.input.down) this.note()
  }
  private pointerUp = (event: PointerEvent) => {
    if (this.pinch) { this.pointerCancel(event); return }
    if (event.pointerId !== this.pointer) return
    this.position(event); this.input.down = false; this.input.released = true
    const id = this.pointer; this.pointer = null
    if (this.canvas.hasPointerCapture(id)) this.canvas.releasePointerCapture(id)
    if (this.arc) {
      const dx = event.clientX - this.dragStart.x, dy = event.clientY - this.dragStart.y
      this.arc.drag(0)
      if (Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(dy)) this.step(dx < 0 ? 1 : -1)
      else if (Math.hypot(dx, dy) < 9) {
        const hit = this.arc.hit(this.input.x, this.input.y)
        if (hit === this.index) this.action('primary')
        else if (hit !== undefined) this.select(hit)
      }
    }
  }
  private pointerCancel = (event?: PointerEvent) => {
    if (event && event.pointerId !== this.pointer && event.pointerId !== this.pinch?.id) return
    if (this.pinch) {
      const { id } = this.pinch
      this.pinch = null
      if (this.canvas.hasPointerCapture(id)) this.canvas.releasePointerCapture(id)
      const camera = this.context.camera as THREE.PerspectiveCamera
      camera.zoom = 1
      camera.updateProjectionMatrix()
      this.context.emit('stage:interaction')
    }
    const id = this.pointer; this.pointer = null
    this.arc?.drag(0)
    this.input.down = false; this.input.pressed = false; this.input.released = false
    if (id !== null && this.canvas.hasPointerCapture(id)) this.canvas.releasePointerCapture(id)
  }
  private key = (event: KeyboardEvent) => {
    if (this.suspended || event.altKey || event.ctrlKey || event.metaKey || event.repeat) return
    if (event.key === ' ' || event.key === 'Enter') { event.preventDefault(); this.action('primary') }
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') { event.preventDefault(); this.step(event.key === 'ArrowRight' ? 1 : -1) }
    if (event.key.toLowerCase() === 'r') this.reset()
  }
  private setSound = (enabled: boolean) => {
    this.sound = enabled && this.preset === 'photo-symphony'
    if (!this.sound) { void this.audio?.close(); this.audio = null }
    else {
      try {
        this.audio ??= new AudioContext()
        this.lastNote = -Infinity
        this.note()
      } catch { this.sound = false }
    }
    this.emitState()
  }
  private note() {
    if (this.arc || !this.sound || !this.audio || this.suspended || document.hidden) return
    const audio = this.audio
    if (audio.state === 'suspended') void audio.resume()
    const now = audio.currentTime
    if (now - this.lastNote < .15) return
    this.lastNote = now
    const notes = [220, 261.63, 293.66, 329.63, 392, 440, 523.25]
    const x = THREE.MathUtils.clamp(this.input.x, -1, 1)
    const pitch = notes[Math.min(notes.length - 1, Math.floor((x + 1) / 2 * notes.length))]
    // A struck note with a shorter octave and a soft fifth. The stereo
    // position follows the brush. Each voice cleans itself up after decay.
    const pan = audio.createStereoPanner()
    pan.pan.value = x * .55
    pan.connect(audio.destination)
    const voices = [[1, .056, 1.42], [2.002, .019, .65], [1.5, .012, 1]]
    let remaining = voices.length
    for (const [partial, level, duration] of voices) {
      const oscillator = audio.createOscillator(), gain = audio.createGain()
      oscillator.frequency.value = pitch * partial
      gain.gain.setValueAtTime(0, now)
      gain.gain.linearRampToValueAtTime(level, now + .026)
      gain.gain.exponentialRampToValueAtTime(.0001, now + duration)
      oscillator.connect(gain)
      gain.connect(pan)
      oscillator.onended = () => {
        oscillator.disconnect()
        gain.disconnect()
        if (!--remaining) pan.disconnect()
      }
      oscillator.start(now)
      oscillator.stop(now + duration)
    }
  }
  update(delta: number) {
    if (this.suspended) return
    if (this.arc) {
      this.arc.update(delta, this.context.reducedMotion())
      return
    }
    this.refreshTextures()
    this.input.reducedMotion = this.context.reducedMotion()
    const dt = this.playing && !this.input.reducedMotion ? Math.min(delta, .05) : 0
    this.time += dt; this.artwork?.update(this.time, dt, this.input)
    this.input.pressed = this.input.released = false; this.input.dx = this.input.dy = this.input.speed = 0
    if (this.pendingStart !== null) { const start = this.pendingStart; this.pendingStart = null; this.nextGroup(start, true) }
  }
  onResize(width: number, height: number) {
    if (this.arc) this.arc.resize(width, height)
    else this.artwork?.resize(width, height)
  }
  uninstall() {
    this.pointerCancel()
    for (const [name, handler] of this.events) this.context?.off(name, handler)
    this.canvas?.removeEventListener('pointerdown', this.pointerDown)
    this.canvas?.removeEventListener('pointermove', this.pointerMove)
    this.canvas?.removeEventListener('pointerup', this.pointerUp)
    this.canvas?.removeEventListener('pointercancel', this.pointerCancel)
    this.canvas?.removeEventListener('lostpointercapture', this.pointerCancel)
    this.canvas?.removeEventListener('keydown', this.key)
    document.removeEventListener('visibilitychange', this.visibility)
    this.arc?.dispose(); this.arc = null
    this.artwork?.dispose(); this.artwork = null; this.fallback.dispose()
    void this.audio?.close(); this.audio = null
    this.context?.photos.forEach(photo => { delete photo.userData.worldUsage })
    this.group = []; this.textures = []
  }
}
