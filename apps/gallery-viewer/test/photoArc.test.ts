import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { createPhotoArc } from '../src/scenes/PhotoArc'
import { photo } from './helpers/viewerContext'

function fixture() {
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(50, 1.5, .08, 160)
  const photos = [1.66, 2.1, .66, 1.77, 1, .5, 4].map(ratio => {
    const mesh = photo()
    const texture = new THREE.Texture()
    texture.image = { width: 1000 * ratio, height: 1000 }
    ;(mesh.material as THREE.MeshBasicMaterial).map = texture
    return mesh
  })
  const arc = createPhotoArc(scene, camera, new THREE.Texture())
  function bounds() {
    scene.updateMatrixWorld(true)
    camera.updateMatrixWorld(true)
    const result: { index: number; left: number; right: number; top: number; bottom: number }[] = []
    scene.traverseVisible(node => {
      if (node.userData.index == null) return
      const project = (v: number) => new THREE.Vector3(v, v, 0).applyMatrix4(node.matrixWorld).project(camera)
      const a = project(-.5), b = project(.5)
      result.push({ index: node.userData.index, left: a.x, right: b.x, bottom: a.y, top: b.y })
    })
    return result.sort((a, b) => a.index - b.index)
  }
  return { photos, arc, bounds, camera, scene }
}

test('arc preserves the full photo, original proportions and picking even with very wide neighbours', () => {
  const { photos, arc, bounds } = fixture()
  for (const [width, height] of [[320, 690], [390, 844], [1440, 960], [844, 390]]) {
    arc.resize(width, height)
    for (const index of [2, 3, 5, 6]) {
      arc.select(photos, index)
      arc.update(.02, true)
      const all = bounds()
      const current = all.find(frame => frame.index === index)!
      const map = (photos[index].material as THREE.MeshBasicMaterial).map!
      const image = map.image as { width: number; height: number }
      const ratio = (current.right - current.left) * width / ((current.top - current.bottom) * height)
      assert.ok(Math.abs(ratio - image.width / image.height) < .0001)
      assert.ok(current.left > -.92 && current.right < .92 && current.top < .7 && current.bottom > -.61)
      assert.equal(arc.hit(0, (current.top + current.bottom) / 2), index)
      for (let i = 1; i < all.length; i++) {
        if (all[i].left < 1 && all[i - 1].right > -1) {
          assert.ok(all[i].left > all[i - 1].right + .02, 'the photographs must have clear space between them')
        }
      }
    }
  }
  arc.dispose()
})

test('arc glide holds its position at zero delta, snaps for reduced motion and leaves pool textures owned by the album', () => {
  const { photos, arc, bounds, scene, camera } = fixture()
  let released = 0
  for (const mesh of photos) {
    const texture = (mesh.material as THREE.MeshBasicMaterial).map!
    texture.addEventListener('dispose', () => released++)
  }
  arc.resize(390, 844)
  arc.select(photos, 3, true)
  arc.update(0, false)
  arc.select(photos, 4)
  arc.update(.03, false)
  assert.ok(arc.moving())
  const paused = bounds()
  arc.update(0, false)
  assert.deepEqual(bounds(), paused)
  arc.update(.016, true)
  assert.equal(arc.moving(), false)
  assert.equal(bounds().find(f => f.index === 4)!.left, -bounds().find(f => f.index === 4)!.right)
  arc.dispose()
  assert.equal(scene.children.length, 0)
  assert.equal(released, 0)
  assert.equal(camera.fov, 50)
  assert.equal(camera.layers.mask, 1)
})
