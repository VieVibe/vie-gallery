import * as THREE from 'three'
import type { PhotoMesh, ViewerContext, ViewerPlugin } from '../core/types'

interface FocusCue {
  photo: PhotoMesh
  outline: THREE.LineSegments
  startedAt: number
}

const CUE_DURATION = 1.1

function smoothstep(start: number, end: number, value: number): number {
  const progress = THREE.MathUtils.clamp((value - start) / (end - start), 0, 1)
  return progress * progress * (3 - 2 * progress)
}

/**
 * A short-lived focus frame makes the selected work legible while leaving its
 * artwork, layout transform and steady-state render budget untouched.
 */
export class PhotoFocusCuePlugin implements ViewerPlugin {
  name = 'PhotoFocusCue'
  version = '1.0.0'
  private context: ViewerContext | null = null
  private cue: FocusCue | null = null
  private suspended = false
  private transitioning = false

  install(context: ViewerContext): void {
    this.context = context
    this.suspended = false
    context.on('photo:focus', this.focus)
    context.on('photo:blur', this.clear)
    context.on('photos:loaded', this.sync)
    context.on('stage:suspend', this.suspend)
    context.on('webgl:lost', this.clear)
  }

  update(_delta: number, elapsed: number): void {
    const cue = this.cue
    if (!cue || !this.context) return
    if (this.suspended || this.context.reducedMotion() || !this.context.photos.includes(cue.photo)) {
      this.clear()
      return
    }

    const progress = THREE.MathUtils.clamp((elapsed - cue.startedAt) / CUE_DURATION, 0, 1)
    if (progress >= 1) {
      this.clear()
      return
    }

    const arrive = smoothstep(0, .14, progress)
    const depart = 1 - smoothstep(.52, 1, progress)
    const pulse = Math.sin(Math.min(1, progress / .5) * Math.PI)
    cue.outline.scale.setScalar(1 + pulse * .035)
    ;(cue.outline.material as THREE.LineBasicMaterial).opacity = .7 * arrive * depart
  }

  private focus = (data: { photo?: PhotoMesh } | undefined): void => {
    const photo = data?.photo
    if (!this.context || !photo || this.suspended || this.context.reducedMotion() || !this.context.photos.includes(photo)) return
    this.clear()
    const outline = this.createOutline(photo)
    photo.add(outline)
    this.cue = { photo, outline, startedAt: this.context.now() }
    this.setTransitioning(true)
  }

  private createOutline(photo: PhotoMesh): THREE.LineSegments {
    const geometry = photo.geometry as THREE.PlaneGeometry
    const width = geometry.parameters?.width ?? 80
    const height = geometry.parameters?.height ?? 60
    const box = new THREE.BoxGeometry(width + 6, height + 6, .6)
    const edges = new THREE.EdgesGeometry(box)
    box.dispose()
    const outline = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({
      color: '#f7ddb0', transparent: true, opacity: 0, depthWrite: false, toneMapped: false
    }))
    outline.name = 'photo-focus-cue'
    outline.renderOrder = 2
    return outline
  }

  private sync = (): void => {
    if (this.cue && !this.context?.photos.includes(this.cue.photo)) this.clear()
  }

  private suspend = (value: boolean): void => {
    this.suspended = value
    if (value) this.clear()
  }

  private clear = (): void => {
    const cue = this.cue
    if (!cue) return
    cue.photo.remove(cue.outline)
    cue.outline.geometry.dispose()
    ;(cue.outline.material as THREE.Material).dispose()
    this.cue = null
    this.setTransitioning(false)
  }

  private setTransitioning(active: boolean): void {
    if (active === this.transitioning) return
    this.transitioning = active
    this.context?.emit(active ? 'transition:start' : 'transition:end')
  }

  uninstall(): void {
    this.context?.off('photo:focus', this.focus)
    this.context?.off('photo:blur', this.clear)
    this.context?.off('photos:loaded', this.sync)
    this.context?.off('stage:suspend', this.suspend)
    this.context?.off('webgl:lost', this.clear)
    this.clear()
    this.context = null
    this.suspended = false
  }
}
