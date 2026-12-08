import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { createEffectTrails } from '../src/scenes/EffectTrails'

test('light trails change quality without allocating resources or exceeding the vertex budget', () => {
  const parent = new THREE.Group()
  let quality: 'high' | 'low' = 'high'
  const trails = createEffectTrails(parent, '#cceeff', () => quality)
  const geometry = trails.object.geometry, positions = trails.positions
  trails.commit(1, false)
  assert.equal(geometry.drawRange.count, 192)
  assert.equal(trails.count, 96)
  quality = 'low'; trails.commit(1, false)
  assert.equal(geometry.drawRange.count, 64)
  assert.equal(trails.count, 32)
  quality = 'high'; trails.commit(1, false)
  assert.equal(geometry.drawRange.count, 192)
  assert.equal(trails.object.geometry, geometry)
  assert.equal(trails.positions, positions)
  assert.equal(parent.children.length, 1)
  trails.dispose()
})

test('light trails bound brightness, hide for reduced motion and release their GPU resources', () => {
  const parent = new THREE.Group()
  const trails = createEffectTrails(parent, '#cceeff')
  trails.commit(100, false)
  assert.ok(trails.object.material.opacity <= .7)
  assert.equal(trails.object.visible, true)
  trails.commit(1, true)
  assert.equal(trails.object.visible, false)
  trails.commit(0, false)
  assert.equal(trails.object.visible, false)
  let released = 0
  trails.object.geometry.addEventListener('dispose', () => released++)
  trails.object.material.addEventListener('dispose', () => released++)
  trails.dispose()
  assert.equal(released, 2)
  assert.equal(parent.children.length, 0)
})
