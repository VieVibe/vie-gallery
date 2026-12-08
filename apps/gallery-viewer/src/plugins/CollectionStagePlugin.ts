import * as THREE from 'three'
import { resolveSpatialPreset, type SpatialPreset } from '@vie/gallery-contracts'
import type { PhotoMesh, ViewerContext, ViewerPlugin } from '../core/types'
import { makePhotoInstances } from '../scenes/PhotoInstances'
import { createMemoryLife } from '../scenes/MemoryLife'
import { createMomentPortal } from '../scenes/MomentPortal'
import { createPhotoSymphony } from '../scenes/PhotoSymphony'
import { emptySceneInput, WORLD_GROUP_SIZE, type MemoryScene } from '../scenes/types'
import { CHAPTER_COUNT } from '../scenes/chapterTiming'

export interface MemoryWorldState {
  index: number; groupStart: number; groupCount: number; playing: boolean; sound: boolean; status: string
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
  private group: PhotoMesh[] = []
  private textures: THREE.Texture[] = []
  private fallback = new THREE.DataTexture(new Uint8Array([93, 111, 118, 255]), 1, 1)
  private input = emptySceneInput()
  private time = 0
  private index = 0
  private groupStart = 0
  private playing = false
  private suspended = false
  private status = ''
  private pointer: number | null = null
  private pendingStart: number | null = null
  private awaitingPhotos = false
  private awaitingPortal = false
  private sound = false
  private audio: AudioContext | null = null
  private lastNote = 0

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
      ['stage:select', this.select], ['stage:reset', this.reset], ['stage:suspend', this.suspend],
      ['stage:request-state', this.emitState], ['config:update', this.configChanged], ['photos:loaded', this.photosChanged],
      ['stage:load-finished', this.loadFinished]] as const
  }
  getState(): MemoryWorldState & { elapsed: number } {
    return { index: this.index, groupStart: this.groupStart, groupCount: this.group.length,
      playing: this.playing, sound: this.sound, status: this.status, elapsed: this.time }
  }
  private emitState = () => { this.context.emit('world:state', this.getState()) }
  private report = (text: string) => { this.status = text; this.emitState() }
  private configChanged = () => {
    const preset = resolveSpatialPreset(this.context.config)
    if (preset !== this.preset) {
      this.preset = preset; this.playing = false; this.setSound(false); this.rebuild(this.groupStart)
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
    this.group.forEach((photo, i) => {
      if (this.preset !== 'moment-portal') photo.userData.worldUsage = 'fragment'
      else {
        const local = this.index - this.groupStart
        const next = local + 1 < this.group.length || !this.hasNextPortalGroup() ? (local + 1) % this.group.length : local
        if (i === local || i === next) photo.userData.worldUsage = 'full'
      }
    })
  }
  private rebuild(start: number, advancePortal = false) {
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
      getQuality: () => this.context.config.quality === 'auto' ? 'mid' : this.context.config.quality,
      hasNextPortalGroup: this.hasNextPortalGroup,
      crossPortalGroup: () => { this.pendingStart = this.groupStart + this.group.length },
      makePhotos: makePhotoInstances(this.textures), report: this.report, onIndex: local => {
        this.index = this.groupStart + local
        this.markUsage(); this.emitState()
      } })
    this.onResize(this.canvas.clientWidth || 1024, this.canvas.clientHeight || 700)
    this.input = emptySceneInput(); this.input.reducedMotion = this.context.reducedMotion()
    this.artwork.update(0, 0, this.input)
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
  private action = (name: string) => {
    if (this.suspended) return
    if (name === 'reset') { this.reset(); return }
    if (name === 'next-group') { this.nextGroup(this.groupStart + this.group.length); return }
    if (name === 'previous-group') { this.nextGroup(Math.max(0, this.groupStart - WORLD_GROUP_SIZE)); return }
    if (this.awaitingPortal && name !== 'pause') return
    if (name === 'pause') this.playing = !this.playing && !this.context.reducedMotion()
    else { this.playing = !this.context.reducedMotion(); this.artwork?.action(name); this.note() }
    this.context.emit('stage:interaction'); this.emitState()
  }
  private reset = () => {
    this.awaitingPhotos = this.awaitingPortal = false; this.pendingStart = null
    this.pointerCancel(); this.playing = false; this.time = 0
    this.artwork?.action('reset')
    this.input = emptySceneInput(); this.input.reducedMotion = this.context.reducedMotion()
    this.artwork?.update(0, 0, this.input); this.emitState()
  }
  private step = (direction: number) => this.select(this.index + direction)
  private select = (index: number) => {
    if (!Number.isFinite(index) || !this.context.photos.length) return
    if (index >= this.context.photos.length && this.canvas.dataset.hasMore) { this.nextGroup(index); return }
    this.awaitingPhotos = this.awaitingPortal = false; this.pendingStart = null
    const target = (index + this.context.photos.length) % this.context.photos.length
    if (target < this.groupStart || target >= this.groupStart + this.group.length) this.rebuild(Math.floor(target / WORLD_GROUP_SIZE) * WORLD_GROUP_SIZE)
    this.index = target; this.artwork?.setIndex?.(target - this.groupStart); this.markUsage(); this.emitState()
  }
  private suspend = (value: boolean) => {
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
  private pointerDown = (event: PointerEvent) => {
    if (this.suspended || this.awaitingPortal || this.pointer !== null || event.button !== 0) return
    this.pointer = event.pointerId; this.position(event)
    this.input.down = this.input.pressed = true; this.playing = !this.context.reducedMotion()
    this.canvas.setPointerCapture(event.pointerId); this.canvas.focus({ preventScroll: true })
    this.context.emit('stage:interaction'); this.note(); this.emitState()
  }
  private pointerMove = (event: PointerEvent) => {
    if (this.suspended || (this.pointer !== null && event.pointerId !== this.pointer)) return
    this.position(event)
    if (this.input.down) this.note()
  }
  private pointerUp = (event: PointerEvent) => {
    if (event.pointerId !== this.pointer) return
    this.position(event); this.input.down = false; this.input.released = true
    const id = this.pointer; this.pointer = null
    if (this.canvas.hasPointerCapture(id)) this.canvas.releasePointerCapture(id)
  }
  private pointerCancel = (event?: PointerEvent) => {
    if (event && event.pointerId !== this.pointer) return
    const id = this.pointer; this.pointer = null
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
    else { try { this.audio ??= new AudioContext(); void this.audio.resume(); this.note() } catch { this.sound = false } }
    this.emitState()
  }
  private note() {
    if (!this.sound || !this.audio || this.suspended || document.hidden) return
    const now = this.audio.currentTime
    if (now - this.lastNote < .15) return
    this.lastNote = now
    void this.audio.resume()
    const oscillator = this.audio.createOscillator(), gain = this.audio.createGain()
    const notes = [220, 261.63, 293.66, 329.63, 392, 440, 523.25]
    oscillator.frequency.value = notes[Math.min(notes.length - 1, Math.max(0, Math.floor((this.input.x + 1) / 2 * notes.length)))]
    oscillator.type = 'sine'; gain.gain.setValueAtTime(0, now); gain.gain.linearRampToValueAtTime(.06, now + .03)
    gain.gain.exponentialRampToValueAtTime(.001, now + .65)
    oscillator.connect(gain); gain.connect(this.audio.destination); oscillator.start(now); oscillator.stop(now + .7)
    oscillator.onended = () => { oscillator.disconnect(); gain.disconnect() }
  }
  update(delta: number) {
    this.refreshTextures()
    if (this.suspended) return
    this.input.reducedMotion = this.context.reducedMotion()
    const dt = this.playing && !this.input.reducedMotion ? Math.min(delta, .05) : 0
    this.time += dt; this.artwork?.update(this.time, dt, this.input)
    this.input.pressed = this.input.released = false; this.input.dx = this.input.dy = this.input.speed = 0
    if (this.pendingStart !== null) { const start = this.pendingStart; this.pendingStart = null; this.nextGroup(start, true) }
  }
  onResize(width: number, height: number) { this.artwork?.resize(width, height) }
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
    this.artwork?.dispose(); this.artwork = null; this.fallback.dispose()
    void this.audio?.close(); this.audio = null
    this.context?.photos.forEach(photo => { delete photo.userData.worldUsage })
    this.group = []; this.textures = []
  }
}
