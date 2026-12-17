import assert from 'node:assert/strict'
import test from 'node:test'
import { DEFAULT_WING_STUDY, decodeWingStudy, encodeWingStudy, isWingStudy } from '../src/scenes/wingStudy'

test('opening settings and edits to only yaw and glow keep the short W1 code', () => {
  assert.equal(encodeWingStudy(DEFAULT_WING_STUDY), 'VIE-W1:0:100')
  assert.equal(encodeWingStudy({ ...DEFAULT_WING_STUDY, yaw: 30, glow: 60 }), 'VIE-W1:30:60')
  assert.deepEqual(decodeWingStudy('  VIE-W1:30:60\n'), { yaw: 30, glow: 60 })
  assert.deepEqual(decodeWingStudy('VIE-W2:0:100:0:0:100:100:0'), DEFAULT_WING_STUDY)
})

test('W2 writes every field in order and fills omitted settings without losing zeros', () => {
  const partial = { yaw: 5, glow: 90, density: 0 }
  assert.equal(encodeWingStudy(partial), 'VIE-W2:5:90:0:0:100:0:0')
  assert.deepEqual(decodeWingStudy(encodeWingStudy(partial)), { ...DEFAULT_WING_STUDY, ...partial })
  for (const code of ['VIE-W2:-30:60:-30:-40:0:0:0', 'VIE-W2:30:140:45:40:140:100:3']) {
    const settings = decodeWingStudy(code)
    assert.ok(settings)
    assert.equal(encodeWingStudy(settings), code)
  }
  assert.deepEqual(decodeWingStudy('VIE-W2:13:80:-2:18:93:77:1'),
    { yaw: 13, glow: 80, fold: -2, curl: 18, scale: 93, density: 77, palette: 1 })
})

test('W2 rejects malformed, missing, extra and out-of-range values', () => {
  for (const code of [
    'VIE-W3:0:100:0:0:100:100:0', 'VIE-W2:0:100:0:0:100:100', 'VIE-W2:0:100:0:0:100:100:0:0',
    'VIE-W2:0:100::0:100:100:0', 'VIE-W2:0:100:0.5:0:100:100:0', 'VIE-W2:0:100:0: 1:100:100:0',
    'VIE-W2:0:100:0:0:1e2:100:0', 'VIE-W2:0:100:0:0:100:100:+1'
  ]) assert.equal(decodeWingStudy(code), null, code)

  const invalid = [[-31, 31], [59, 141], [-31, 46], [-41, 41], [-1, 141], [-1, 101], [-1, 4]]
  invalid.forEach((bounds, i) => {
    for (const n of bounds) {
      const fields = [0, 100, 0, 0, 100, 100, 0]
      fields[i] = n
      const code = 'VIE-W2:' + fields.join(':')
      assert.equal(decodeWingStudy(code), null, code)
    }
  })
})

test('runtime settings must contain yaw and glow and only known integer controls', () => {
  const base = { yaw: 0, glow: 100 }
  assert.ok(isWingStudy(base))
  for (const value of [null, [], { yaw: 0 }, { glow: 100 }, { ...base, fold: '2' }, { ...base, curl: NaN },
    { ...base, scale: 3.5 }, { ...base, density: 101 }, { ...base, palette: -1 }, { ...base, time: 5 }]) {
    assert.equal(isWingStudy(value), false)
  }
  assert.throws(() => encodeWingStudy({ ...base, palette: 4 }), RangeError)
})
