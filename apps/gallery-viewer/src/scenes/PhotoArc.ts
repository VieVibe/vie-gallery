import * as THREE from 'three'
import type { PhotoMesh } from '../core/types'
import { galleryInterior, metalFrame, polishedReflection } from './ArcMaterials'

const distance = 10
const frameWidth = .046
const clearance = .09

// A second camera layer lets the visitor step out of the sculpture, then
// return to the exact chapter and pose without replaying it.
export function createPhotoArc(scene: THREE.Scene, camera: THREE.PerspectiveCamera, fallback: THREE.Texture) {
  const original = camera.clone()
  const background = scene.background
  const root = new THREE.Group()
  root.name = 'photo-arc'
  scene.add(root)
  scene.background = new THREE.Color('#06121e')
  camera.layers.set(1)
  camera.fov = 44
  camera.position.set(0, 0, distance)
  camera.lookAt(0, 0, 0)

  const plane = new THREE.PlaneGeometry()
  const box = new THREE.BoxGeometry()
  const room = new THREE.Mesh(plane, galleryInterior())
  room.frustumCulled = false
  room.renderOrder = -2
  root.add(room)
  const frames = Array.from({ length: 5 }, () => {
    const mount = new THREE.Group()
    const face = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ map: fallback, toneMapped: false, fog: false }))
    const border = new THREE.Mesh(box, metalFrame())
    border.position.z = -.055
    const reflection = new THREE.Mesh(plane, polishedReflection(fallback))
    mount.add(border, face, reflection)
    root.add(mount)
    return { mount, face, border, reflection }
  })
  root.traverse(node => node.layers.set(1))
  const ray = new THREE.Raycaster()
  ray.layers.set(1)
  let target = 0, position = 0, velocity = 0, drag = 0
  let photos: PhotoMesh[] = []
  let maxWidth = 0, maxHeight = 0, centerY = 0, gap = 0
  function resize(width: number, height: number) {
    camera.aspect = width / Math.max(1, height)
    camera.updateProjectionMatrix()
    const view = distance * 2 * Math.tan(camera.fov * Math.PI / 360)
    const narrow = camera.aspect < .85
    maxWidth = view * camera.aspect * (narrow ? .805 : .63)
    maxHeight = view * (height < 500 ? .465 : .55)
    centerY = height < 500 ? 0 : .25
    gap = Math.min(.78, maxWidth * (narrow ? .064 : .09))
    room.material.uniforms.viewSize.value.set(view * camera.aspect, view)
  }
  function texture(photo: PhotoMesh) {
    return (photo.material as THREE.MeshStandardMaterial).map ?? fallback
  }
  function sizeFor(photo: PhotoMesh) {
    const image = texture(photo).image as { width: number; height: number } | undefined
    const geometry = photo.geometry as THREE.PlaneGeometry
    const ratio = image && image.width > 1 && image.height > 1 ? image.width / image.height
      : geometry.parameters.width / geometry.parameters.height
    const width = Math.min(maxWidth, maxHeight * ratio)
    return { width, height: width / ratio }
  }
  function select(items: PhotoMesh[], index: number, snap = false) {
    photos = items
    target = index
    drag = 0
    if (snap || Math.abs(position - target) > 1.5) { position = target; velocity = 0 }
    for (let i = Math.max(0, target - 2); i <= Math.min(target + 2, items.length - 1); i++) {
      photos[i].userData.worldUsage = i === target ? 'full' : 'fragment'
    }
  }

  // Analytic critically damped glide. A finger can reverse direction during
  // travel without resetting the velocity on every pointer event.
  function advance(dt: number, reduced: boolean) {
    const goal = reduced ? target : THREE.MathUtils.clamp(target + drag, 0, photos.length - 1)
    const rate = drag ? 26 : 12
    const offset = position - goal
    const impulse = velocity + rate * offset
    const decay = Math.exp(-rate * dt)
    const residual = (offset + dt * impulse) * decay
    if (reduced || Math.abs(residual) < .0001 || residual * offset <= 0) {
      position = goal
      velocity = 0
    } else {
      position = goal + residual
      velocity = (velocity - rate * dt * impulse) * decay
    }
  }

  function update(dt: number, reduced: boolean) {
    if (!photos[target]) return
    advance(Math.min(.08, dt), reduced)
    const left = Math.floor(position)
    const progress = position - left
    const a = sizeFor(photos[left])
    const b = sizeFor(photos[left + 1] ?? photos[left])
    const heightAtFocus = THREE.MathUtils.lerp(a.height, b.height, progress)
    const floorY = centerY - heightAtFocus / 2 - clearance
    room.material.uniforms.floorY.value = floorY
    // Lay outwards from the gap between the two focal photographs. Solve for
    // each inside edge in projection, so even a panorama cannot overlap a portrait.
    const seam = THREE.MathUtils.lerp(a.width + gap, -b.width - gap, progress) / 2
    for (const { mount } of frames) mount.visible = false
    for (const sign of [-1, 1]) {
      let edge = seam + sign * gap / 2
      for (let index = left + (sign === 1 ? 1 : 0); Math.abs(index - target) <= 2 && photos[index]; index += sign) {
        const { mount, face, border, reflection } = frames[index - target + 2]
        const photo = photos[index]
        const map = texture(photo)
        const size = sizeFor(photo)
        const spread = Math.abs(index - position)
        const tilt = THREE.MathUtils.smoothstep(spread, 0, 1)
        const height = Math.min(size.height * (1 - tilt * .13), heightAtFocus + .5)
        const width = size.width * height / size.height
        const yaw = sign * tilt * .38
        const half = Math.cos(yaw) * width / 2
        const depth = Math.sin(Math.abs(yaw)) * width / 2
        const z = -depth - tilt * .94 - Math.max(0, spread - 1)
        const x = edge * (distance - z - depth) / distance + sign * half
        edge = (x + sign * half) * distance / (distance - z + depth) + sign * gap
        mount.visible = true
        mount.position.set(x, floorY + height / 2 + clearance, z)
        mount.rotation.y = yaw
        face.userData.index = index
        face.material.map = map
        face.material.color.setScalar(1 - .76 * tilt)
        face.scale.set(width, height, 1)
        border.scale.set(width + 2 * frameWidth, height + 2 * frameWidth, .09)
        border.material.uniforms.size.value.set(border.scale.x, border.scale.y)
        border.material.uniforms.illumination.value = 1 - .68 * tilt
        reflection.position.y = -height - 2 * clearance
        reflection.scale.copy(face.scale)
        reflection.material.uniforms.image.value = map
        reflection.material.uniforms.size.value.set(width, height)
        reflection.material.uniforms.strength.value = .46 - tilt * .24
      }
    }
  }
  return {
    resize, select, update,
    moving: () => drag !== 0 || position !== target,
    drag(value: number) { drag = THREE.MathUtils.clamp(value, -.85, .85) },
    hit(x: number, y: number): number | undefined {
      ray.setFromCamera(new THREE.Vector2(x, y), camera)
      return ray.intersectObjects(frames.filter(f => f.mount.visible).map(f => f.face), false)[0]?.object.userData.index
    },
    dispose() {
      root.removeFromParent()
      camera.copy(original)
      scene.background = background
      plane.dispose()
      box.dispose()
      room.material.dispose()
      for (const frame of frames) {
        frame.face.material.dispose()
        frame.border.material.dispose()
        frame.reflection.material.dispose()
      }
    }
  }
}
