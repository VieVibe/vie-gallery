import * as THREE from 'three'
import type { PhotoInstances } from './types'

/** One draw per source image, with shared geometry and externally owned textures. */
export function makePhotoInstances(textures: THREE.Texture[]) {
  return (count: number, width: number, height: number): PhotoInstances => {
    const group = new THREE.Group()
    const geometry = new THREE.PlaneGeometry(width, height)
    const meshCount = Math.min(count, textures.length)
    const meshes = textures.slice(0, meshCount).map((texture, index) => {
      const material = new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide, toneMapped: false })
      const mesh = new THREE.InstancedMesh(geometry, material, Math.ceil((count - index) / meshCount))
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      mesh.frustumCulled = false
      group.add(mesh)
      return mesh
    })
    return {
      group,
      setMatrix(index, matrix) { meshes[index % meshCount]?.setMatrixAt(Math.floor(index / meshCount), matrix) },
      setColor(index, color) { meshes[index % meshCount]?.setColorAt(Math.floor(index / meshCount), color) },
      flush() { for (const mesh of meshes) { mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true } },
      refreshTextures() { meshes.forEach((mesh, i) => { mesh.material.map = textures[i]; mesh.material.needsUpdate = true }) },
      dispose() { group.removeFromParent(); geometry.dispose(); for (const mesh of meshes) mesh.material.dispose() }
    }
  }
}
