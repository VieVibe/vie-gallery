import test from 'node:test'
import assert from 'node:assert/strict'
import { resolvePhotoEffect, PHOTO_ARRANGEMENTS } from '../src/photoEffects'
import { normalizeViewerConfig, serializeViewerConfig, parseViewerConfig } from '../src/viewerConfig'

test('historical untouched presets get effects, custom photographs and explicit off keep their intent', () => {
  const old = normalizeViewerConfig({ presetName: 'deep-ocean' }, 'legacy').config
  assert.equal(resolvePhotoEffect(old).style, 'ripple')
  assert.equal(old.effects.photo, undefined, 'rendering fallback never rewrites stored history')
  old.customized = true
  assert.equal(resolvePhotoEffect(old).style, 'none')
  old.customized = false
  old.effects.photo = { style: 'none', intensity: 0, speed: 0 }
  assert.deepEqual(resolvePhotoEffect(old), old.effects.photo)
  assert.equal(resolvePhotoEffect(normalizeViewerConfig({ presetName: 'toString' }).config).style, 'none')
})


test('historical arrangement ids remain readable for published versions', () => {
  for (const { id } of PHOTO_ARRANGEMENTS) {
    const result = normalizeViewerConfig({ layout: { params: { composition: 'curated', arrangement: id } } })
    assert.deepEqual(result.issues, [])
    assert.equal(parseViewerConfig(serializeViewerConfig(result.config)).config.layout.params?.arrangement, id)
  }
})
