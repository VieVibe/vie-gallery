import test from 'node:test'
import assert from 'node:assert/strict'
import { applySpatialPreset, normalizeViewerConfig, resolvePhotoArrangement, resolveSpatialPreset, serializeViewerConfig } from '../src'

test('the three approved scenes are valid published arrangements', () => {
  for (const arrangement of ['tide', 'fold', 'space']) {
    const result = normalizeViewerConfig({ layout: { params: { composition: 'curated', arrangement } } })
    assert.deepEqual(result.issues, [])
    assert.equal(resolvePhotoArrangement(result.config), arrangement)
  }
})

test('choosing a spatial scene applies daylight and preserves the download permission', () => {
  const previous = normalizeViewerConfig({ visitorAllowDownload: true, background: { mode: 'solid', color: '#18251f' } }).config
  const next = applySpatialPreset(previous, 'space')
  assert.equal(next.visitorAllowDownload, true)
  assert.equal(next.background?.color, '#f5f8f1')
  assert.equal(next.effects.photo?.style, 'none')
  assert.equal(previous.background?.color, '#18251f')
})

test('the four current compositions and earlier spatial presets keep their published arrangement IDs', () => {
  const arrangements = [
    'river-flow', 'nebula-flow', 'bloom-garden', 'double-helix',
    'tide', 'fold', 'space', 'burst', 'domino', 'fans', 'dragon'
  ]
  for (const arrangement of arrangements) {
    const raw = { layout: { params: { composition: 'curated', arrangement } } }
    const result = normalizeViewerConfig(raw)
    assert.deepEqual(result.issues, [])
    const saved = JSON.parse(serializeViewerConfig(result.config))
    assert.equal(resolveSpatialPreset(normalizeViewerConfig(saved).config), arrangement)
    assert.equal(resolveSpatialPreset(normalizeViewerConfig(saved, 'legacy').config), arrangement)
  }
})
