import test from 'node:test'
import assert from 'node:assert/strict'
import { applySpatialPreset, createRecommendedViewerConfig, isPhotoChoreography, resolveSpatialPreset } from '@vie/gallery-contracts'
import { ensembleCycle, ensemblePose } from '../src/lib/photoEnsemble'

for (const preset of ['river-flow', 'nebula-flow', 'bloom-garden', 'double-helix'] as const) {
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

for (const preset of ['bloom-garden', 'double-helix'] as const) {
  test(`${preset} changes formation in depth and returns smoothly to its opening`, () => {
    const frame = (time: number) => Array.from({ length: 24 }, (_, index) => ensemblePose(preset, index, 24, time, false, false))
    const opening = frame(0)
    const separation = (a: ReturnType<typeof frame>, b: ReturnType<typeof frame>) => a.reduce((sum, pose, index) => {
      const other = b[index]!
      return sum + Math.hypot(pose.x - other.x, pose.y - other.y, pose.z - other.z)
    }, 0) / a.length
    assert.ok(separation(opening, frame(2)) > .2, 'the formation starts moving promptly')
    assert.ok(separation(opening, frame(10)) > 1, 'the group forms a different shape')
    assert.ok(separation(frame(10), frame(21)) > .8, 'the group continues into another shape')
    const middle = frame(10)
    assert.ok(Math.max(...middle.map(pose => pose.z)) - Math.min(...middle.map(pose => pose.z)) > 1.5)
    assert.ok(separation(frame(ensembleCycle - .01), opening) < .02, 'the cycle has no visible jump')
    const existing = Array.from({ length: 24 }, (_, index) => ensemblePose('nebula-flow', index, 24, 0, false, false))
    assert.ok(separation(opening, existing) > 1, 'the new formation differs from the existing nebula')
  })
}
