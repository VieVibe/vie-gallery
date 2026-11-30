import test from 'node:test'
import assert from 'node:assert/strict'
import { applySpatialPreset, createRecommendedViewerConfig, isPhotoChoreography, resolveSpatialPreset } from '@vie/gallery-contracts'
import { ensembleCycle, ensemblePose } from '../src/lib/photoEnsemble'

for (const preset of ['river-flow', 'nebula-flow'] as const) {
  test(`${preset} is a saved spatial choreography and preserves the original configuration`, () => {
    const original = createRecommendedViewerConfig()
    const result = applySpatialPreset(original, preset)
    assert.equal(resolveSpatialPreset(result), preset)
    assert.equal(isPhotoChoreography(preset), true)
    assert.notEqual(original.layout.params?.arrangement, preset)
  })
  test(`${preset} uses finite 3D positions, a seamless cycle, and a still reduced-motion pose`, () => {
    for (const count of [1, 2, 12, 24]) {
      const positions = new Set<string>()
      for (let i = 0; i < count; i++) {
        const a = ensemblePose(preset, i, count, 0, false, false)
        const b = ensemblePose(preset, i, count, ensembleCycle, false, false)
        const reduced = ensemblePose(preset, i, count, 0, false, true)
        const reducedLater = ensemblePose(preset, i, count, 20, false, true)
        for (const key of ['x', 'y', 'z', 'rx', 'ry', 'rz', 'size'] as const) {
          assert.ok(Number.isFinite(a[key]))
          assert.ok(Math.abs(a[key] - b[key]) < 1e-8, `${key} must join at the cycle seam`)
          assert.equal(reduced[key], reducedLater[key])
        }
        positions.add([a.x.toFixed(3), a.y.toFixed(3), a.z.toFixed(3)].join(','))
      }
      assert.equal(positions.size, count)
    }
  })
}
