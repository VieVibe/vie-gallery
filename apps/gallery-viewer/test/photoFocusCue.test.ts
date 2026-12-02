import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { normalizeViewerConfig } from '@vie/gallery-contracts'
import { PhotoFocusCuePlugin } from '../src/plugins/PhotoFocusCuePlugin'
import { createViewerContext, photo } from './helpers/viewerContext'

function cues(mesh: THREE.Object3D) {
  return mesh.children.filter(child => child.name === 'photo-focus-cue') as THREE.LineSegments[]
}

test('focus cue follows the selected photo, is bounded, and yields to reduced motion or suspension', () => {
  const photos = [photo(), photo()]
  const context = createViewerContext(normalizeViewerConfig({}).config, photos)
  let now = 10
  let reduced = false
  context.now = () => now
  context.reducedMotion = () => reduced
  const cue = new PhotoFocusCuePlugin()
  cue.install(context)

  context.emit('photo:focus', { photo: photos[0] })
  assert.equal(cues(photos[0]).length, 1)
  cue.update(.1, 10.1)
  assert.ok((cues(photos[0])[0].material as THREE.LineBasicMaterial).opacity > 0)

  now = 10.2
  context.emit('photo:focus', { photo: photos[1] })
  assert.equal(cues(photos[0]).length, 0, 'only the latest focused photo owns a cue')
  assert.equal(cues(photos[1]).length, 1)
  cue.update(.1, 11.3)
  assert.equal(cues(photos[1]).length, 0, 'the cue releases its geometry after one brief beat')

  reduced = true
  context.emit('photo:focus', { photo: photos[0] })
  assert.equal(cues(photos[0]).length, 0, 'reduced-motion visitors do not receive an animated cue')

  reduced = false
  now = 12
  context.emit('photo:focus', { photo: photos[0] })
  assert.equal(cues(photos[0]).length, 1)
  context.emit('stage:suspend', true)
  assert.equal(cues(photos[0]).length, 0, 'opening an overlay clears the live cue')
  cue.uninstall()
  assert.equal(context.bus.listenerCount('photo:focus'), 0)
  assert.equal(context.bus.listenerCount('stage:suspend'), 0)
})
