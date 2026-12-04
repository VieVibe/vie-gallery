import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { createMemoryLife } from '../src/scenes/MemoryLife'
import { createMomentPortal } from '../src/scenes/MomentPortal'
import { createPhotoSymphony } from '../src/scenes/PhotoSymphony'
import { makePhotoInstances } from '../src/scenes/PhotoInstances'
import type { MemoryScene, SceneContext, SceneInput } from '../src/scenes/types'

const input = (): SceneInput => ({ x: 0, y: 0, down: false, pressed: false, released: false, dx: 0, dy: 0, speed: 0, active: true, reducedMotion: false })
function fixture(factory: (context: SceneContext) => MemoryScene) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(45, 1024 / 700, .1, 200)
  const textures = Array.from({ length: 3 }, () => new THREE.Texture())
  const indices: number[] = []
  const api = factory({ THREE, scene, camera, textures, makePhotos: makePhotoInstances(textures), report: () => {}, onIndex: index => indices.push(index) })
  api.resize(1024, 700)
  const controls = input()
  api.update(0, 0, controls)
  return { scene, camera, textures, indices, api, controls }
}
function transforms(scene: THREE.Scene) {
  const matrices: number[] = []
  scene.traverse(object => { if (object instanceof THREE.InstancedMesh) matrices.push(...object.instanceMatrix.array) })
  return matrices
}
function tick(api: MemoryScene, controls: SceneInput, frames = 120) {
  for (let n = 1; n <= frames; n++) { api.update(n / 60, 1 / 60, controls); controls.pressed = controls.released = false }
}

test('holding living memory contracts the artwork and release changes its form', () => {
  const f = fixture(createMemoryLife)
  const original = transforms(f.scene)
  const radius = (data: number[]) => Math.max(...Array.from({ length: data.length / 16 }, (_, n) => Math.hypot(data[n * 16 + 12], data[n * 16 + 13])))
  f.controls.down = f.controls.pressed = true; tick(f.api, f.controls)
  assert.ok(radius(transforms(f.scene)) < radius(original) * .4)
  f.controls.down = false; f.controls.released = true; tick(f.api, f.controls)
  assert.notDeepEqual(transforms(f.scene), original)
  f.api.action('reset'); f.api.update(0, 0, input())
  assert.deepEqual(transforms(f.scene), original)
  f.api.dispose()
})

test('portal advances to the next actual source photo and reset returns to the first', () => {
  const f = fixture(createMomentPortal)
  f.api.action('primary'); tick(f.api, f.controls, 240)
  assert.equal(f.indices.at(-1), 1)
  f.api.action('reset'); assert.equal(f.indices.at(-1), 0)
  f.controls.reducedMotion = true; f.api.update(0, 0, f.controls); f.api.action('primary')
  assert.equal(f.indices.at(-1), 1)
  f.api.dispose()
})

test('symphony retains drawn strokes after release and reset removes them', () => {
  const f = fixture(createPhotoSymphony)
  const initial = transforms(f.scene)
  f.controls.down = f.controls.pressed = true
  for (let n = 0; n < 30; n++) { f.controls.x = n / 30 - .5; f.controls.y = Math.sin(n / 5) * .3; f.api.update(n / 60, 1 / 60, f.controls); f.controls.pressed = false }
  f.controls.down = false; f.controls.released = true; f.api.update(1, 0, f.controls); f.controls.released = false
  const drawn = transforms(f.scene); assert.notDeepEqual(drawn, initial)
  f.api.update(1, 0, f.controls); assert.deepEqual(transforms(f.scene), drawn)
  f.api.action('reset'); f.api.update(0, 0, input()); assert.deepEqual(transforms(f.scene), initial)
  f.api.dispose()
})

for (const [name, factory] of Object.entries({ life: createMemoryLife, portal: createMomentPortal, symphony: createPhotoSymphony })) {
  test(`${name} refreshes shared photo textures, stays finite on mobile, and disposes only its own artwork`, () => {
    const f = fixture(factory)
    let textureDisposals = 0
    for (const texture of f.textures) texture.addEventListener('dispose', () => textureDisposals++)
    f.textures[0] = new THREE.Texture(); f.api.refreshTextures()
    f.api.resize(320, 740); f.controls.reducedMotion = true; f.api.update(0, 0, f.controls)
    f.api.action('primary'); f.api.update(0, 0, f.controls)
    assert.ok(transforms(f.scene).every(Number.isFinite))
    assert.ok(f.camera.projectionMatrix.elements.every(Number.isFinite))
    f.api.dispose(); assert.equal(f.scene.children.length, 0); assert.equal(textureDisposals, 0)
  })
}

test('symphony brush stays under the pointer after desktop and portrait framing', () => {
  for (const [width, height] of [[1440, 960], [320, 740]]) {
    const f = fixture(createPhotoSymphony)
    f.api.resize(width, height)
    Object.assign(f.controls, { x: .35, y: -.3, pressed: true, down: true, reducedMotion: true })
    f.api.update(0, 0, f.controls)
    f.scene.updateMatrixWorld(true); f.camera.updateMatrixWorld(true)
    let mesh!: THREE.InstancedMesh
    f.scene.traverse(object => { if (!mesh && object instanceof THREE.InstancedMesh) mesh = object })
    const matrix = new THREE.Matrix4(); mesh.getMatrixAt(624 / 3, matrix)
    const point = new THREE.Vector3().setFromMatrixPosition(matrix).applyMatrix4(mesh.matrixWorld).project(f.camera)
    assert.ok(Math.abs(point.x - .35) < .025, `brush x ${point.x} at ${width}`)
    assert.ok(Math.abs(point.y + .3) < .025, `brush y ${point.y} at ${width}`)
    f.api.dispose()
  }
})
