import test from 'node:test'
import assert from 'node:assert/strict'
import { SPATIAL_PRESETS, applySpatialPreset, createRecommendedViewerConfig, normalizeViewerConfig, resolveSpatialPreset, serializeViewerConfig } from '../src'

test('every selectable world can be saved, loaded and used as the published scene', () => {
  assert.deepEqual(SPATIAL_PRESETS.map(item => item.id), ['memory-life', 'moment-portal', 'photo-symphony'])
  for (const preset of SPATIAL_PRESETS) {
    const result = normalizeViewerConfig({ layout: { params: { composition: 'curated', arrangement: preset.id } } })
    assert.deepEqual(result.issues, [])
    const saved = JSON.parse(serializeViewerConfig(applySpatialPreset(result.config, preset.id)))
    assert.equal(resolveSpatialPreset(normalizeViewerConfig(saved).config), preset.id)
  }
})

test('new albums start with living memory and await the first gesture', () => {
  const config = createRecommendedViewerConfig()
  assert.equal(resolveSpatialPreset(config), 'memory-life')
  assert.equal(config.camera?.autoRotate, false)
})

test('changing a world preserves download access without mutating the saved config', () => {
  const previous = normalizeViewerConfig({ visitorAllowDownload: true, background: { mode: 'solid', color: '#18251f' } }).config
  const next = applySpatialPreset(previous, 'photo-symphony')
  assert.equal(next.visitorAllowDownload, true)
  assert.equal(next.layout.params?.arrangement, 'photo-symphony')
  assert.equal(next.effects.photo?.style, 'none')
  assert.equal(previous.background?.color, '#18251f')
})

test('legacy published configurations open a new world without rewriting history', () => {
  const mappings = {
    tide: 'memory-life', space: 'memory-life', burst: 'memory-life', domino: 'memory-life', dragon: 'memory-life',
    'nebula-flow': 'memory-life', 'bloom-garden': 'memory-life',
    fold: 'moment-portal', tunnel: 'moment-portal', book: 'moment-portal', filmstrip: 'moment-portal',
    'river-flow': 'photo-symphony', 'double-helix': 'photo-symphony', ribbon: 'photo-symphony',
    wave: 'photo-symphony', fan: 'photo-symphony', fans: 'photo-symphony', arc: 'photo-symphony'
  }
  for (const [arrangement, expected] of Object.entries(mappings)) {
    const parsed = normalizeViewerConfig({ layout: { params: { composition: 'curated', arrangement } } }, 'legacy')
    assert.deepEqual(parsed.issues, [])
    assert.equal(resolveSpatialPreset(parsed.config), expected, arrangement)
    assert.equal(JSON.parse(serializeViewerConfig(parsed.config)).layout.params.arrangement, arrangement)
  }
  assert.equal(resolveSpatialPreset(normalizeViewerConfig({ layout: { mode: 'sphere' } }).config), 'memory-life')
})
