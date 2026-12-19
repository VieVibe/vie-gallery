import * as THREE from 'three'
import type { SceneInput } from './types'
import type { stageFrame } from './Exposure'
import { smoothStep } from './chapterTiming'

type Frame = ReturnType<typeof stageFrame>

// Pick the last displayed membrane, including the current fold and any saved
// contour. Keep the arrival times on the scales so waves move with the wing.
export function createWingTouch(root: THREE.Group, camera: THREE.PerspectiveCamera,
  anchors: ArrayLike<number>, triangles: THREE.BufferAttribute, body: number, columns: number) {
  const count = anchors.length / 4
  const projected = Array.from({length: count}, () => new THREE.Vector3())
  const matrix = new THREE.Matrix4(), origin = new THREE.Vector3()
  const glow = new Float32Array(count)
  const waves = Array.from({length: 3}, () => ({
    age: Infinity, heart: false, arrival: new Float32Array(count)
  }))
  let cursor = 0
  const motion = { x: 0, y: 0, bank: 0, beat: 0 }
  const beacon = new THREE.Vector4(0, 0, 0, 0)
  let age = Infinity, flightTime = 0

  function projection() {
    camera.updateMatrixWorld()
    root.updateWorldMatrix(true, false)
    matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(root.matrixWorld)
  }

  // Translate in the camera plane. Each tip's clip-space w gives the room
  // available at its own depth, even when one wing is turned towards us.
  const tip = new THREE.Vector4(), shift = new THREE.Vector3()
  function place(frame: Frame, width: number, height: number, immersive: boolean) {
    if (Math.abs(motion.x) + Math.abs(motion.y) < .0001) return
    projection()
    const inset = 24 / width
    const left = immersive || frame.portrait ? -1 + inset : 2 * Math.min(.39, .08 + 270 / width) - 1
    const top = immersive ? .94 : frame.portrait ? .46 : 1 - 2 * (height <= 520 ? 57 : height * .04 + 54) / height
    const bottom = frame.portrait && !immersive ? -.55 : -.94
    let dx = motion.x * camera.position.length(), dy = motion.y * camera.position.length()
    for (let row = 0; row < body; row += columns) {
      for (let i = row; i < row + columns; i += columns - 1) {
        tip.fromArray(anchors, i * 4).setW(1).applyMatrix4(matrix)
        if (dx < 0) dx = Math.min(0, Math.max(dx, left * tip.w - tip.x))
        if (dx > 0) dx = Math.max(0, Math.min(dx, (1 - inset) * tip.w - tip.x))
        if (dy < 0) dy = Math.min(0, Math.max(dy, bottom * tip.w - tip.y))
        if (dy > 0) dy = Math.max(0, Math.min(dy, top * tip.w - tip.y))
      }
    }
    const lens = camera.projectionMatrix.elements
    shift.set(dx / lens[0], dy / lens[5], 0).applyQuaternion(camera.quaternion)
    root.position.add(shift)
  }

  function pick(x: number, y: number, width: number, height: number) {
    projection()
    let nearest = 0, distance = Infinity, heart = false
    const tolerance = THREE.MathUtils.clamp(height * .018, 9, 16)
    for (let i = 0; i < count; i++) {
      const p = projected[i].fromArray(anchors, i * 4).applyMatrix4(matrix)
      p.set((p.x - x) * width / 2, (p.y - y) * height / 2, 0)
      const d = p.length()
      if (i >= body) {
        if (d <= tolerance) heart = true
      } else if (d < distance) {
        nearest = i
        distance = d
      }
    }
    // Catch taps between the widely spaced anchors at the outer edge.
    if (!heart && distance > tolerance) {
      let inside = false
      for (let i = 0; i < triangles.count; i += 3) {
        if (THREE.Triangle.containsPoint(origin, projected[triangles.getX(i)],
          projected[triangles.getX(i + 1)], projected[triangles.getX(i + 2)])) {
          inside = true
          break
        }
      }
      if (!inside) return false
    }
    const wave = waves[cursor++ % waves.length]
    wave.age = 0
    wave.heart = heart
    const left = nearest % columns < columns / 2
    let radius = 1
    for (let i = 0; i < count; i++) {
      if (!heart && (i >= body || (i % columns < columns / 2) !== left)) {
        wave.arrival[i] = Infinity
        continue
      }
      const d = heart && i >= body ? 0 : projected[i].length()
      radius = Math.max(radius, d)
      wave.arrival[i] = d
    }
    for (let i = 0; i < count; i++) wave.arrival[i] *= .86 / radius
    return true
  }

  function advance(input: SceneInput, dt: number, frame: Frame, width: number, height: number) {
    const following = !!input.dragging && input.down
    if (following || (input.released && !input.dragging && !pick(input.x, input.y, width, height))) {
      beacon.set(input.x, input.y, 1, 0)
      if (age >= 1.64) flightTime = 0
      age = 0
    }
    age += dt
    const strength = 1 - smoothStep((age - .68) / .96)
    beacon.z = strength
    beacon.w = Math.min(1, age / .78)
    const clamp = THREE.MathUtils.clamp
    const side = frame.portrait ? .14 : .4
    const dx = clamp((beacon.x - frame.x) * .72, -side, side)
    const dy = clamp((beacon.y - frame.y) * .72, -.22, .22)
    const ease = 1 - Math.exp(-dt * (following ? 7 : 4.6))
    const arc = following ? 0 : Math.sin(Math.PI * beacon.w) * .035
    const travel = dx * strength - motion.x
    motion.x += travel * ease
    motion.y += ((dy + arc) * strength - motion.y) * ease
    motion.bank += (clamp(-travel * 1.3, -.21, .21) - motion.bank) * ease
    flightTime += dt
    motion.beat = -.21 * strength * Math.sin(14 * flightTime)

    glow.fill(0)
    for (const wave of waves) {
      if (wave.age >= 1.55) continue
      wave.age += dt
      for (let i = 0; i < count; i++) {
        const t = wave.age - wave.arrival[i]
        if (t < -.15 || t > .68) continue
        const first = 1 - smoothStep(Math.abs(t - .055) / .205)
        const echo = wave.heart ? .8 * (1 - smoothStep(Math.abs(t - .44) / .20)) : 0
        glow[i] = Math.min(1.3, glow[i] + first + echo)
      }
    }
  }

  function reset() {
    for (const wave of waves) wave.age = Infinity
    glow.fill(0)
    age = Infinity
    beacon.set(0, 0, 0, 0)
    motion.x = motion.y = motion.bank = motion.beat = 0
  }
  return {advance, place, reset, motion, glow, beacon}
}
