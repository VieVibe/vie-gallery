import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { PhotoScene } from '../src/core/PhotoScene'
import { TexturePool } from '../src/core/TexturePool'

test('paper-thin faces show the upright photograph and share texture updates', async () => {
  const texture = new THREE.Texture()
  const pool = new TexturePool({ maxEdge: 1, bytes: 1000, concurrent: 1, resident: 2 }, async () => ({ texture, bytes: 4 }))
  const scene = new THREE.Scene(), photos = new PhotoScene(scene, pool)
  const photo = { thumbnailUrl: 'photo', width: 800, height: 600, sortOrder: 0 }
  const mesh = photos.sync([photo]).all[0]
  const material = mesh.material as THREE.MeshStandardMaterial
  assert.ok(mesh.children.every(child => !(child instanceof THREE.Mesh) || !(child.geometry instanceof THREE.BoxGeometry)))
  assert.ok(Math.abs(mesh.getObjectByName('photo-back')!.position.z) < .02)
  pool.touch(photo, 0)
  await new Promise(resolve => setImmediate(resolve))
  try {
    scene.updateMatrixWorld(true)
    const raycaster = new THREE.Raycaster()
    for (const side of [1, -1]) {
      raycaster.set(new THREE.Vector3(0, 0, side * 100), new THREE.Vector3(0, 0, -side))
      const surface = raycaster.intersectObject(mesh, true)[0].object as THREE.Mesh
      assert.equal(surface.material, material, 'the mount must not occlude the photograph')
      assert.equal((surface.material as THREE.MeshStandardMaterial).map, texture)
      assert.equal(surface.userData.index, 0, 'both faces resolve to the same selectable photograph')
      // Looking at either outward face, image-right and image-up remain readable.
      const right = new THREE.Vector3(1, 0, 0).transformDirection(surface.matrixWorld)
      const up = new THREE.Vector3(0, 1, 0).transformDirection(surface.matrixWorld)
      assert.ok(right.x * side > .99)
      assert.ok(up.y > .99)
    }
    pool.setBudget({ maxEdge: 1, bytes: 0, concurrent: 1, resident: 0 })
    assert.equal(material.map, null)
    assert.equal((mesh.getObjectByName('photo-back') as THREE.Mesh).material, material)
  } finally { photos.dispose(); pool.dispose() }
})

test('extreme photo ratios preserve the full image within bounded mounts', () => {
  const pool = new TexturePool({ maxEdge: 512, bytes: 1000, concurrent: 1, resident: 2 }, async () => ({ texture: new THREE.Texture(), bytes: 4 }))
  const scene = new PhotoScene(new THREE.Scene(), pool)
  for (const ratio of [.1, 10]) {
    const mesh = scene.sync([{ width: ratio * 100, height: 100, sortOrder: 0 }]).all[0]
    mesh.geometry.computeBoundingBox()
    const size = mesh.geometry.boundingBox!.getSize(new THREE.Vector3())
    assert.ok(size.x <= 80 && size.y <= 120)
    assert.ok(Math.abs(size.x / size.y - ratio) < .001)
  }
  scene.dispose(); pool.dispose()
})

test('visible previews finish before closer photos request high resolution upgrades', async () => {
  const started: string[] = [], complete: Array<() => void> = []
  const pool = new TexturePool({ maxEdge: 1, bytes: 1000, concurrent: 1, resident: 16 }, url => {
    started.push(url)
    return new Promise(resolve => complete.push(() => resolve({ texture: new THREE.Texture(), bytes: 4 })))
  })
  const scene = new PhotoScene(new THREE.Scene(), pool)
  const photos = Array.from({ length: 3 }, (_, i) => ({ previewUrl: `preview-${i}`, thumbnailUrl: `thumb-${i}`, textureUrl: `high-${i}`, width: 800, height: 600, sortOrder: i }))
  const meshes = scene.sync(photos).all
  meshes[1].position.x = 80; meshes[2].position.x = -80
  const camera = new THREE.PerspectiveCamera(60, 2, 1, 2000)
  camera.position.z = 300
  const tick = () => new Promise(resolve => setImmediate(resolve))
  try {
    scene.updateVisibility(camera, 1080); await tick()
    complete.shift()!(); await tick()
    scene.updateVisibility(camera, 1080); await tick()
    complete.shift()!(); await tick()
    assert.deepEqual(started.slice(0, 3), ['preview-0', 'preview-1', 'preview-2'])
    complete.shift()!(); await tick()
    scene.updateVisibility(camera, 1080); await tick()
    assert.equal(started.length, 3, 'photos that fit in their preview size need no upgrade')
    camera.position.z = 160
    scene.updateVisibility(camera, 1080); await tick()
    assert.equal(started[3], 'high-0')
  } finally {
    scene.dispose(); pool.dispose()
    complete.forEach(resolve => resolve()); await tick()
  }
})
for (const textureUrl of [undefined, 'broken'] as const) {
  test(textureUrl ? 'a close flat card falls back from a broken texture to the legacy image' : 'a close flat card upgrades without a dedicated texture', async () => {
    const requests: string[] = []
    const pool = new TexturePool({ maxEdge: 512, bytes: 32 * 1024 ** 2, concurrent: 1, resident: 4 }, async url => {
      requests.push(url)
      if (url === 'broken') throw new Error('Texture unavailable')
      const texture = new THREE.Texture()
      texture.userData.sourceUrl = url
      return { texture, bytes: 4 }
    })
    const scene = new PhotoScene(new THREE.Scene(), pool)
    scene.setFlatCards(true)
    const photo = { previewUrl: 'small', thumbnailUrl: 'legacy', textureUrl, width: 800, height: 600, sortOrder: 0 }
    scene.sync([photo])
    const camera = new THREE.PerspectiveCamera(60, 2, 1, 2000)
    camera.position.z = 400
    try {
      scene.updateVisibility(camera, 1080)
      await new Promise(resolve => setImmediate(resolve))
      assert.deepEqual(requests, ['small'])
      camera.position.z = 160
      scene.updateVisibility(camera, 1080)
      await new Promise(resolve => setImmediate(resolve))
      assert.deepEqual(requests, textureUrl ? ['small', 'broken', 'legacy'] : ['small', 'legacy'])
    } finally {
      scene.dispose(); pool.dispose()
    }
  })
}

test('append preserves identity and resources; metadata changes do not rebuild; replacement disposes once', () => {
  const pool = new TexturePool({ maxEdge: 512, bytes: 32 * 1024 ** 2, concurrent: 2, resident: 32 }, async () => ({ texture: new THREE.Texture(), bytes: 4 }))
  const photos = [{ title: 'one', thumbnailUrl: null, width: 800, height: 600, sortOrder: 0 }]
  const scene = new PhotoScene(new THREE.Scene(), pool)
  const first = scene.sync(photos).all[0]
  let geometryDisposed = 0, materialDisposed = 0
  first.geometry.addEventListener('dispose', () => geometryDisposed++)
  ;(first.material as THREE.Material).addEventListener('dispose', () => materialDisposed++)
  const next = scene.sync([...photos, { ...photos[0], title: 'two', sortOrder: 1 }])
  assert.equal(next.all[0], first); assert.equal(next.added.length, 1)
  photos[0].title = 'renamed'
  assert.equal(scene.sync(photos).all[0].userData.title, 'renamed')
  assert.equal(geometryDisposed, 0)
  scene.sync([{ ...photos[0] }])
  assert.equal(geometryDisposed, 1); assert.equal(materialDisposed, 1)
  scene.dispose(); assert.equal(geometryDisposed, 1); assert.equal(materialDisposed, 1)
  pool.dispose()
})
test('texture readiness follows loading; eviction clears maps before disposal; retry loads again', async () => {
  let failed = true, loads = 0, ready = 0
  const pool = new TexturePool({ maxEdge: 1, bytes: 100, concurrent: 1, resident: 1 }, async () => { loads++; if (failed) throw Error('injected failure'); return { texture: new THREE.Texture(), bytes: 4 } })
  let failures = 0
  const scene = new PhotoScene(new THREE.Scene(), pool, () => ready++, () => failures++)
  const data = { title: 'one', thumbnailUrl: 'photo', width: 800, height: 600, sortOrder: 0 }
  const mesh = scene.sync([data]).all[0]
  pool.touch(data, 0)
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(mesh.userData.textureState, 'failed')
  assert.equal(failures, 1, 'a still frame must be invalidated even if every preview fails')
  failed = false; scene.retry(data); pool.touch(data, 0)
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(mesh.userData.textureState, 'ready'); assert.equal(ready, 1)
  assert.ok((mesh.material as THREE.MeshStandardMaterial).map)
  pool.setBudget({ maxEdge: 1, bytes: 0, concurrent: 1, resident: 0 })
  assert.equal((mesh.material as THREE.MeshStandardMaterial).map, null)
  assert.equal(mesh.userData.textureState, 'placeholder')
  assert.equal(loads, 2)
  scene.dispose(); pool.dispose()
})

test('a full group reserves one of 24 texture slots for the selected work, even when both resolutions use one URL', async () => {
  const budget = { maxEdge: 1024, previewEdge: 448, bytes: 64 * 1024 ** 2, concurrent: 4, resident: 24 }
  const pool = new TexturePool(budget, async (url, edge) => {
    const texture = new THREE.Texture()
    texture.userData = { sourceUrl: url, edge }
    return { texture, bytes: Math.ceil(edge * edge * 4 * 4 / 3) }
  })
  const scene = new PhotoScene(new THREE.Scene(), pool)
  const camera = new THREE.PerspectiveCamera(60, 2, 1, 2000)
  camera.position.z = 8
  const meshes = scene.sync(Array.from({ length: 24 }, (_, i) => ({
    thumbnailUrl: 'url-' + i, textureUrl: 'url-' + i, width: 800, height: 600, sortOrder: i
  }))).all
  try {
    for (const selection of [0, 1, 5, 0]) {
      meshes.forEach((mesh, i) => { mesh.visible = false; mesh.userData.worldUsage = i === selection ? 'full' : 'fragment' })
      for (let i = 0; i < 3; i++) {
        scene.updateVisibility(camera, 1080)
        await new Promise(resolve => setImmediate(resolve))
      }
      assert.equal(pool.getMetrics().resident, 24)
      assert.ok(pool.getMetrics().bytes <= budget.bytes)
      meshes.forEach((mesh, i) => {
        assert.equal(mesh.userData.textureState, 'ready')
        assert.equal((mesh.material as THREE.MeshStandardMaterial).map?.userData.edge, i === selection ? 1024 : 448)
      })
    }
  } finally { scene.dispose(); pool.dispose() }
})
