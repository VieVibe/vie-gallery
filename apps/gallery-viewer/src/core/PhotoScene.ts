import * as THREE from 'three'
import type { PublicPhoto } from '@vie/gallery-contracts'
import type { PhotoMesh } from './types'
import { TexturePool } from './TexturePool'

interface PhotoTextures {
  preview: THREE.Texture | null
  full: THREE.Texture | null
  fullRequested: boolean
  fullFailed: boolean
}

/** Owns photo geometry/materials. Identity is the public photo object, including across page append. */
export class PhotoScene {
  private meshes = new Map<PublicPhoto, PhotoMesh>()
  private textures = new Map<PublicPhoto, PhotoTextures>()
  private frustum = new THREE.Frustum()
  private matrix = new THREE.Matrix4()
  private position = new THREE.Vector3()
  private viewPosition = new THREE.Vector3()
  private disposed = false
  private flatCards = false
  constructor(private scene: THREE.Scene, private pool: TexturePool, private textureReady: (mesh: PhotoMesh) => void = () => {},
    private textureFailed: () => void = () => {}) {}

  setFlatCards(flat: boolean): void {
    if (this.flatCards === flat) return
    this.flatCards = flat
    for (const mesh of this.meshes.values()) {
      const previous = mesh.geometry as THREE.PlaneGeometry
      mesh.geometry = this.createGeometry(previous.parameters.width, previous.parameters.height)
      const back = mesh.getObjectByName('photo-back') as THREE.Mesh
      back.geometry = mesh.geometry
      previous.dispose()
    }
  }

  private createGeometry(width: number, height: number): THREE.PlaneGeometry {
    const sections = this.flatCards ? 1 : 24
    const geometry = new THREE.PlaneGeometry(width, height, sections, sections)
    geometry.computeBoundingSphere()
    if (!this.flatCards) geometry.boundingSphere!.radius += 5
    return geometry
  }

  sync(photos: PublicPhoto[]): { all: PhotoMesh[]; added: PhotoMesh[]; removed: PhotoMesh[] } {
    const added: PhotoMesh[] = [], removed: PhotoMesh[] = []
    const keep = new Set(photos)
    for (const [photo, mesh] of this.meshes) if (!keep.has(photo)) {
      this.releaseTextures(photo)
      this.remove(mesh); this.meshes.delete(photo); removed.push(mesh)
    }
    const all = photos.map((photo, index) => {
      let mesh = this.meshes.get(photo)
      if (!mesh) {
        const ratio = photo.width > 0 && photo.height > 0 ? photo.width / photo.height : 4 / 3
        const width = Math.min(80, 120 * ratio), height = width / ratio
        const material = new THREE.MeshStandardMaterial({ color: '#b8bcc4', side: THREE.FrontSide, metalness: 0, roughness: .7 })
        mesh = Object.assign(new THREE.Mesh(this.createGeometry(width, height), material), {
          userData: { index, url: '', thumbnailUrl: '', textureState: 'placeholder' as const }
        })
        // Two printed faces share one paper-thin surface, without a dark mount.
        const back = new THREE.Mesh(mesh.geometry, material)
        back.name = 'photo-back'
        back.position.z = -.015
        back.rotation.y = Math.PI
        mesh.add(back)
        mesh.userData = { index, url: '', thumbnailUrl: '', textureState: 'placeholder' }
        this.meshes.set(photo, mesh); this.scene.add(mesh); added.push(mesh)
        this.load(photo, mesh)
      }
      Object.assign(mesh.userData, { index, title: photo.title ?? `Photo ${index + 1}`, thumbnailUrl: photo.thumbnailUrl ?? '',
        mediumUrl: photo.mediumUrl, textureUrl: photo.textureUrl, url: photo.mediumUrl ?? photo.thumbnailUrl ?? '' })
      mesh.getObjectByName('photo-back')!.userData = mesh.userData
      return mesh
    })
    return { all, added, removed }
  }
  private load(photo: PublicPhoto, mesh: PhotoMesh): void {
    const textures: PhotoTextures = { preview: null, full: null, fullRequested: false, fullFailed: false }
    this.textures.set(photo, textures)
    this.requestTexture(photo, mesh, textures, 'preview')
  }
  private requestTexture(photo: PublicPhoto, mesh: PhotoMesh, textures: PhotoTextures, kind: 'full' | 'preview'): void {
    const preview = kind === 'preview'
    const urls = (preview ? [photo.previewUrl, photo.thumbnailUrl, photo.textureUrl, photo.mediumUrl]
      : [photo.textureUrl, photo.mediumUrl, photo.thumbnailUrl, photo.previewUrl]).filter((url): url is string => !!url)
    if (!urls.length) return
    if (!preview) textures.fullRequested = true
    const key = preview ? photo : textures
    this.pool.onChange(key, (texture, failed) => {
      if (this.disposed || this.textures.get(photo) !== textures) return
      textures[kind] = texture
      if (!preview && failed) textures.fullFailed = true
      // Keep the previous size on screen until its replacement reaches the GPU budget.
      const next = textures.full ?? textures.preview
      if (!next) {
        this.clearTexture(mesh)
        mesh.userData.textureState = failed ? 'failed' : 'placeholder'
      } else if ((mesh.material as THREE.MeshStandardMaterial).map !== next) {
        this.applyTexture(mesh, next)
        mesh.userData.textureState = 'ready'
        this.textureReady(mesh)
      }
      if (failed) this.textureFailed()
    })
    // onChange also handles errors after an eviction, when the initial promise has already resolved.
    void this.pool.acquire(key, urls, Infinity, preview).catch(() => {})
  }
  private releaseTextures(photo: PublicPhoto): void {
    const textures = this.textures.get(photo)
    this.textures.delete(photo)
    this.pool.release(photo)
    if (textures?.fullRequested) this.pool.release(textures)
  }
  private applyTexture(mesh: PhotoMesh, texture: THREE.Texture): void {
    const material = mesh.material as THREE.MeshStandardMaterial
    material.map = texture
    // Preserve a readable photographic base under the darkest scene lighting.
    material.emissiveMap = texture; material.emissive.set('#ffffff'); material.emissiveIntensity = .25
    material.color.set('#ffffff'); material.needsUpdate = true
  }
  private clearTexture(mesh: PhotoMesh): void {
    const material = mesh.material as THREE.MeshStandardMaterial
    material.map = null; material.emissiveMap = null; material.emissive.set('#000000')
    material.color.set('#b8bcc4'); material.needsUpdate = true
  }
  private exceedsPreviewSize(surface: THREE.Mesh, camera: THREE.PerspectiveCamera, viewportHeight: number): boolean {
    const depth = -this.viewPosition.setFromMatrixPosition(surface.matrixWorld).applyMatrix4(camera.matrixWorldInverse).z
    const radius = (surface.geometry.boundingSphere?.radius ?? 0) * surface.matrixWorld.getMaxScaleOnAxis()
    // Project the bounding sphere's diameter into the drawing buffer.
    return depth > 0 && radius * viewportHeight * camera.projectionMatrix.elements[5] > 480 * depth
  }

  updateVisibility(camera: THREE.PerspectiveCamera, viewportHeight: number): void {
    if (this.disposed) return
    camera.updateMatrixWorld(); this.scene.updateMatrixWorld()
    this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    this.frustum.setFromProjectionMatrix(this.matrix)
    for (const [photo, mesh] of this.meshes) {
      const surfaces = mesh.userData.presentation ?? [mesh]
      const visible = !!mesh.userData.worldUsage || surfaces.some(surface => surface.visible && this.frustum.intersectsObject(surface))
      mesh.userData.inView = visible
      const nearestSurface = surfaces[0] ?? mesh
      nearestSurface.getWorldPosition(this.position)
      // Load visible thumbnails, then their upgrades, then the next group.
      const distance = this.position.distanceToSquared(camera.position)
      const priority = mesh.userData.worldUsage ? (mesh.userData.worldUsage === 'full' ? 0 : .5) : !visible ? (mesh.userData.prefetchTexture ? 2 : Infinity) : this.flatCards
        ? Math.min(.99, this.position.project(camera).length() / 2)
        : distance / (1 + distance)
      const textures = this.textures.get(photo)!
      const featured = mesh.userData.worldUsage === 'full'
      const full = !textures.fullFailed && (featured || (!mesh.userData.worldUsage && visible && mesh.userData.textureState === 'ready'
        && (photo.previewUrl ? this.exceedsPreviewSize(nearestSurface, camera, viewportHeight) : !this.flatCards)))
      if (full && !textures.fullRequested) this.requestTexture(photo, mesh, textures, 'full')
      // Each visible work consumes one admission slot, even while changing resolution.
      this.pool.touch(photo, full ? Infinity : priority)
      if (textures.fullRequested) this.pool.touch(textures, full ? priority + (featured ? 0 : 1) : Infinity)
    }
  }
  retry(photo: PublicPhoto): void {
    const mesh = this.meshes.get(photo)
    if (!mesh || this.disposed) return
    this.releaseTextures(photo)
    this.clearTexture(mesh)
    mesh.userData.textureState = 'placeholder'; this.load(photo, mesh)
  }
  retryFailed(): void { for (const [photo, mesh] of this.meshes) if (mesh.userData.textureState === 'failed') this.retry(photo) }
  private remove(mesh: PhotoMesh): void {
    const geometries = new Set<THREE.BufferGeometry>([mesh.geometry])
    const materials = new Set<THREE.Material>(Array.isArray(mesh.material) ? mesh.material : [mesh.material])
    for (const child of mesh.children) {
      if (child instanceof THREE.Mesh || child instanceof THREE.LineSegments) {
        geometries.add(child.geometry)
        for (const material of Array.isArray(child.material) ? child.material : [child.material]) materials.add(material)
      }
    }
    this.scene.remove(mesh)
    for (const geometry of geometries) geometry.dispose()
    for (const material of materials) material.dispose()
  }
  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    for (const [photo, mesh] of this.meshes) {
      this.releaseTextures(photo)
      this.remove(mesh)
    }
    this.meshes.clear()
  }
}
