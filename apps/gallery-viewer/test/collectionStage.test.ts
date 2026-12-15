import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { applyViewerPreset, createRecommendedViewerConfig } from '@vie/gallery-contracts'
import { CollectionStagePlugin, type MemoryWorldState } from '../src/plugins/CollectionStagePlugin'
import { createViewerContext, photo } from './helpers/viewerContext'

function setup(count = 50) {
  const oldDocument = globalThis.document
  Object.assign(globalThis, { document: { hidden: false, addEventListener() {}, removeEventListener() {} } })
  const canvas = Object.assign(new EventTarget(), { clientWidth: 390, clientHeight: 844, dataset: { hasMore: 'true' }, hasPointerCapture: () => false })
  const context = createViewerContext(createRecommendedViewerConfig(), Array.from({ length: count }, (_, index) => { const mesh = photo(); mesh.userData.index = index; return mesh }))
  context.renderer = { domElement: canvas } as unknown as THREE.WebGLRenderer
  const plugin = new CollectionStagePlugin()
  let state!: MemoryWorldState
  context.on('world:state', (next: MemoryWorldState) => { state = next })
  plugin.install(context)
  return { context, plugin, state: () => state, dispose() { plugin.uninstall(); globalThis.document = oldDocument } }
}
test('only the active group is admitted to textures and a pending page advances once', () => {
  const fixture = setup()
  const { context, plugin } = fixture
  try {
    assert.equal(context.photos.filter(p => p.userData.worldUsage).length, 24)
    assert.equal(fixture.state().playing, false)
    context.emit('world:action', 'next-group')
    assert.equal(fixture.state().groupStart, 24)
    context.emit('world:action', 'next-group')
    assert.equal(fixture.state().groupCount, 2)
    let requested = 0; context.on('stage:load-more', () => requested++)
    context.emit('world:action', 'next-group'); context.emit('world:action', 'next-group')
    assert.equal(requested, 1)
    context.photos = [...context.photos, ...Array.from({ length: 50 }, photo)]
    context.emit('photos:loaded'); plugin.update(.016)
    assert.equal(fixture.state().groupStart, 50)
    assert.equal(context.photos.filter(p => p.userData.worldUsage).length, 24)
  } finally { fixture.dispose() }
  assert.equal(context.scene.children.length, 0)
  assert.equal(context.bus.listenerCount('world:action'), 0)
})

test('an active world adopts a changed quality budget without replacing its artwork', () => {
  const f = setup(24)
  try {
    f.context.emit('world:action', 'primary')
    f.plugin.update(.05)
    const trails = f.context.scene.getObjectByName('effect-trails') as THREE.LineSegments
    assert.ok(trails)
    f.context.config.quality = 'low'; f.context.emit('config:update'); f.plugin.update(.05)
    assert.equal(f.context.scene.getObjectByName('effect-trails'), trails)
    assert.ok(trails.geometry.drawRange.count <= 64)
  } finally { f.dispose() }
})
test('switching worlds reuses source photos, bounds full image loading, supports reduced motion and resets', () => {
  const fixture = setup(12), { context, plugin } = fixture
  const ids = context.photos.map(p => p.uuid)
  try {
    context.config = applyViewerPreset('moment-portal', context.config); context.reducedMotion = () => true
    context.emit('config:update'); plugin.update(0)
    assert.equal(context.photos.filter(p => p.userData.worldUsage === 'full').length, 2)
    context.emit('world:action', 'primary'); plugin.update(0)
    assert.equal(fixture.state().index, 1)
    assert.equal(fixture.state().playing, false)
    context.emit('stage:reset'); assert.equal(fixture.state().index, 0)
    context.config = applyViewerPreset('photo-symphony', context.config); context.emit('config:update')
    assert.equal(context.scene.getObjectByName('moment-portal'), undefined)
    assert.ok(context.scene.getObjectByName('photo-symphony'))
    assert.deepEqual(context.photos.map(p => p.uuid), ids)
    context.emit('stage:suspend', true); context.emit('world:action', 'primary')
    assert.equal(fixture.state().playing, false)
  } finally { fixture.dispose() }
})

test('a background append keeps the active partial artwork and hides new source meshes until advance', () => {
  const f = setup(50), { context, plugin } = f
  try {
    context.config = applyViewerPreset('moment-portal', context.config); context.emit('config:update')
    context.emit('stage:select', 49)
    const artwork = context.scene.getObjectByName('moment-portal')
    context.photos = [...context.photos, ...Array.from({ length: 50 }, photo)]
    context.emit('photos:loaded'); plugin.update(0)
    assert.equal(f.state().index, 49)
    assert.equal(f.state().groupCount, 2)
    assert.equal(context.scene.getObjectByName('moment-portal'), artwork)
    assert.equal(context.photos.some(p => p.visible), false)
    context.emit('world:action', 'next-group')
    assert.equal(f.state().groupStart, 50)
  } finally { f.dispose() }
})
test('a late page cannot move the visitor away from a group chosen while loading', () => {
  const f = setup(50), { context } = f
  try {
    context.emit('stage:select', 49)
    context.emit('world:action', 'next-group')
    context.emit('world:action', 'previous-group')
    assert.equal(f.state().groupStart, 24)
    context.photos = [...context.photos, ...Array.from({ length: 50 }, photo)]
    context.emit('photos:loaded')
    assert.equal(f.state().groupStart, 24)
    assert.equal(context.photos.some(p => p.visible), false)
  } finally { f.dispose() }
})
test('crossing the only photo in a partial portal group requests the following page', () => {
  const f = setup(49), { context, plugin } = f
  try {
    context.config = applyViewerPreset('moment-portal', context.config); context.reducedMotion = () => true
    context.emit('config:update'); context.emit('stage:select', 48)
    let requested = 0; context.on('stage:load-more', () => requested++)
    context.emit('world:action', 'primary'); plugin.update(0)
    assert.equal(requested, 1)
  } finally { f.dispose() }
})

test('pause holds artwork transforms through later render frames', () => {
  const f = setup(12), { context, plugin } = f
  const matrices = () => {
    const values: number[] = []
    context.scene.traverse(object => { if (object instanceof THREE.InstancedMesh) values.push(...object.instanceMatrix.array) })
    return values
  }
  try {
    for (const world of ['memory-life', 'photo-symphony'] as const) {
      context.config = applyViewerPreset(world, context.config); context.emit('config:update')
      context.emit('world:action', 'primary')
      for (let i = 0; i < 60; i++) plugin.update(1 / 60)
      context.emit('world:action', 'pause'); plugin.update(1 / 60)
      const before = matrices()
      for (let i = 0; i < 100; i++) plugin.update(1 / 60)
      assert.deepEqual(matrices(), before)
    }
  } finally { f.dispose() }
})

test('portal keeps the next chapter when crossing between photo groups', () => {
  const f = setup(26), { context, plugin } = f
  const corridor = () => {
    const walls = context.scene.getObjectByName('moment-portal')!.children[0] as THREE.Mesh
    return Array.from(walls.geometry.attributes.position.array)
  }
  try {
    context.config = applyViewerPreset('moment-portal', context.config); context.reducedMotion = () => true
    context.emit('config:update')
    context.emit('world:action', 'primary'); plugin.update(0)
    const second = corridor()
    context.emit('stage:reset')
    assert.notDeepEqual(corridor(), second)
    context.emit('stage:select', 23)
    context.emit('world:action', 'primary'); plugin.update(0)
    assert.equal(f.state().index, 24)
    assert.ok(corridor().every((value, i) => value === second[i]), 'crossing must advance to the same chapter as an in-group arrival')
  } finally { f.dispose() }
})

test('a failed portal page keeps the last photo and advances just once on retry', () => {
  const f = setup(24), { context, plugin } = f
  try {
    context.config = applyViewerPreset('moment-portal', context.config); context.reducedMotion = () => true
    context.emit('config:update')
    context.emit('stage:select', 23)
    let requests = 0
    context.on('stage:load-more', () => requests++)
    context.emit('world:action', 'primary'); plugin.update(0)
    assert.equal(requests, 1)
    assert.equal(f.state().index, 23)
    context.emit('world:action', 'primary'); plugin.update(0)
    assert.equal(requests, 1)
    context.emit('stage:load-finished')
    context.emit('world:action', 'primary'); plugin.update(0)
    assert.equal(requests, 2)
    context.photos = [...context.photos, photo()]
    context.emit('photos:loaded')
    assert.equal(f.state().index, 24)
    assert.match(f.state().status, /折纸长廊/)
  } finally { f.dispose() }
})

test('arc visits freeze the chapter, release camera layers and keep photo selection across worlds', () => {
  const f = setup(50)
  const { context, plugin } = f
  try {
    assert.equal(plugin.isStill(), true)
    context.emit('stage:select', 9)
    context.emit('world:chapter', 3)
    assert.equal(plugin.isStill(), false)
    context.emit('stage:suspend', true)
    assert.equal(plugin.isStill(), true)
    context.emit('stage:suspend', false)
    plugin.update(.04)
    const time = plugin.getState().elapsed
    const sculpture = context.scene.getObjectByName('memory-life')
    const layer = context.camera.layers.mask
    for (let i = 0; i < 3; i++) {
      context.emit('world:action', 'arc')
      assert.equal(f.state().arc, true)
      assert.equal(plugin.isStill(), true)
      assert.equal(context.photos.filter(photo => photo.userData.worldUsage).length, 5)
      assert.equal(context.photos.filter(photo => photo.userData.worldUsage === 'full').length, 1)
      assert.notEqual(context.camera.layers.mask, layer)
      context.emit('stage:step', 1)
      assert.equal(plugin.isStill(), false)
      plugin.update(.04)
      assert.equal(plugin.getState().elapsed, time)
      context.emit('world:action', 'arc')
      assert.equal(f.state().chapter, 3)
      assert.equal(context.camera.layers.mask, layer)
      assert.equal(context.scene.getObjectByName('photo-arc'), undefined)
      assert.equal(context.scene.getObjectByName('memory-life'), sculpture)
    }
    assert.equal(f.state().index, 12)
    context.config = applyViewerPreset('moment-portal', context.config)
    context.emit('config:update')
    assert.equal(f.state().index, 12)
    assert.equal(f.state().chapter, 0)
    assert.equal(context.photos[12].userData.worldUsage, 'full')
    context.emit('world:chapter', 4)
    context.emit('world:chapter', -1)
    context.emit('world:chapter', 6)
    assert.equal(f.state().chapter, 4)
    context.emit('world:action', 'arc')
  } finally { f.dispose() }
  assert.equal(context.bus.listenerCount('world:chapter'), 0)
  assert.equal(context.scene.children.length, 0)
})

test('a pinch changes the lens and lifting either finger restores it without advancing', () => {
  const fixture = setup()
  try {
    const { context, plugin } = fixture
    const surface = Object.assign(context.renderer.domElement, {
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 390, height: 844 }),
      focus() {}, setPointerCapture() {}
    })
    const touch = (type: string, pointerId: number, clientX: number) => {
      surface.dispatchEvent(Object.assign(new Event(type), { pointerId, pointerType: 'touch', button: 0, clientX, clientY: 400 }))
      plugin.update(.016)
    }
    for (const first of [1, 2]) {
      touch('pointerdown', 1, 100)
      touch('pointerdown', 2, 200)
      touch('pointermove', 2, 250)
      assert.equal((context.camera as THREE.PerspectiveCamera).zoom, 1.5)
      touch('pointerup', first, 150)
      touch('pointerup', 3 - first, 150)
      assert.equal((context.camera as THREE.PerspectiveCamera).zoom, 1)
      assert.equal(plugin.getState().chapter, 0)
    }
  } finally { fixture.dispose() }
})
