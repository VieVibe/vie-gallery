import * as THREE from 'three'
import type { SceneContext } from './types'

/** Fixed GPU storage; each scene supplies its own motion and event envelope. */
export function createEffectTrails(parent: THREE.Object3D, color: THREE.ColorRepresentation, getQuality?: SceneContext['getQuality']) {
  const positions = new Float32Array(96 * 6)
  const colors = new Float32Array(positions.length)
  for (let i = 0; i < 96; i++) colors.set([.04, .04, .04, 1, 1, 1], i * 6)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage))
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  const material = new THREE.LineBasicMaterial({ color, vertexColors: true, transparent: true,
    opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })
  const object = new THREE.LineSegments(geometry, material)
  object.name = 'effect-trails'
  object.frustumCulled = false
  object.visible = false
  parent.add(object)
  const count = () => getQuality?.() === 'low' ? 32 : 96
  return {
    object, positions,
    get count() { return count() },
    commit(energy: number, reducedMotion: boolean) {
      geometry.setDrawRange(0, count() * 2)
      material.opacity = Number.isFinite(energy) ? Math.min(1, Math.max(0, energy)) * .7 : 0
      object.visible = !reducedMotion && material.opacity > .002
      if (object.visible) geometry.attributes.position.needsUpdate = true
    },
    dispose() { object.removeFromParent(); geometry.dispose(); material.dispose() }
  }
}
