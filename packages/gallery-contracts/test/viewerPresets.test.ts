import test from 'node:test'
import assert from 'node:assert/strict'
import { VIEWER_PRESETS, VIEWER_PRESET_CARDS, applyViewerPreset, restoreViewerPreset, createRecommendedViewerConfig } from '../src/viewerPresets'
import { normalizeViewerConfig, serializeViewerConfig, parseViewerConfig } from '../src/viewerConfig'

test('each published world is distinct, valid and independent of old scene effects', () => {
  assert.equal(VIEWER_PRESET_CARDS.length, 3)
  const fingerprints = new Set<string>()
  for (const [name, preset] of Object.entries(VIEWER_PRESETS)) {
    fingerprints.add(JSON.stringify(preset))
    assert.deepEqual(normalizeViewerConfig(preset).issues, [])
    assert.equal(parseViewerConfig(serializeViewerConfig(preset)).config.layout.params?.arrangement, name)
    assert.equal(preset.background?.mode, 'solid')
    assert.equal(preset.particles.enabled, false)
    assert.equal(preset.effects.photo?.style, 'none')
  }
  assert.equal(fingerprints.size, 3)
})
test('world switch preserves access, quality and extension fields without mutating stored versions', () => {
  const prior = normalizeViewerConfig({ quality: 'low', visitorAllowDownload: true, extension: { keep: 1 }, camera: { extension: true }, layout: { params: { arrangement: 'book' } } }).config
  const original = serializeViewerConfig(prior)
  const next = applyViewerPreset('photo-symphony', prior)
  assert.equal(next.visitorAllowDownload, true)
  assert.equal(next.quality, 'low')
  assert.deepEqual(next.extension, { keep: 1 })
  assert.equal(next.camera?.extension, true)
  assert.equal(serializeViewerConfig(prior), original)
  assert.equal(restoreViewerPreset(prior).layout.params?.arrangement, 'moment-portal')
})
test('recommended configurations are isolated across galleries', () => {
  const first = createRecommendedViewerConfig(), second = createRecommendedViewerConfig()
  first.layout.params!.arrangement = 'photo-symphony'
  assert.equal(second.layout.params?.arrangement, 'memory-life')
  assert.equal(second.camera?.autoRotate, false)
})
