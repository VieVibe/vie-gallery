import { smoothStep } from './chapterTiming'

const sequence = ['振翅', '回旋', '流光'] as const
type Gesture = typeof sequence[number]
const crossfade = .18, turnTime = 1.96, scatterStart = .48, scatterTime = 1.6

function pulse(age: number, duration: number) {
  return age > 0 && age < duration ? Math.sin(Math.PI * age / duration) ** 2 : 0
}

// Two downstrokes with a shorter recovery after each one. Angles are
// offsets from the ongoing breathing stroke, in radians.
function beat(t: number) {
  return -1.02 * pulse(t, .52) + .31 * pulse(t - .4, .36)
    - .91 * pulse(t - .66, .5) + .23 * pulse(t - 1.05, .38)
}

// Sample each spoke once per column. The extra slot is the thorax (u=0).
function pose(columns: number) {
  return {
    fold: new Float32Array(columns + 1), glow: new Float32Array(columns + 1),
    bank: 0, arc: 0, recoil: 0, scatter: 0
  }
}

export function createWingActions(columns: number) {
  const current = pose(columns), previous = pose(columns)
  let next = 0, age = 0
  let gesture: Gesture | undefined
  let running = false

  // A new press blends from the visible pose. No animation queue, timeouts
  // or unbounded accumulation when a visitor taps several times in a row.
  function start(name?: Gesture) {
    previous.fold.set(current.fold)
    previous.glow.set(current.glow)
    previous.bank = current.bank
    previous.arc = current.arc
    previous.recoil = current.recoil
    previous.scatter = current.scatter
    age = 0
    gesture = name
    running = true
  }
  function advance(dt: number) {
    if (!running || !dt) return
    age += dt
    const blend = smoothStep(age / crossfade)
    const mix = (a: number, b: number) => a * (1 - blend) + b * blend
    const turn = gesture === '回旋' ? pulse(age, turnTime) : 0
    current.bank = mix(previous.bank, turn)
    current.arc = mix(previous.arc, turn * Math.sin(2 * Math.PI * age / turnTime))
    current.recoil = mix(previous.recoil, gesture === '振翅' ? pulse(age, 1.84) : 0)
    current.scatter = mix(previous.scatter, gesture === '流光' ? .48 * pulse(age - scatterStart, scatterTime) : 0)
    for (let i = 0; i <= columns; i++) {
      const u = i === columns ? 0 : Math.abs(i * 2 / (columns - 1) - 1)
      current.fold[i] = mix(previous.fold[i], gesture === '振翅' ? beat(age - .11 * u * u) : 0)
      current.glow[i] = mix(previous.glow[i], gesture === '流光' ? pulse(age - 1.13 * u, .52) : 0)
    }
    if (age >= (gesture ? scatterStart + scatterTime : crossfade)) running = false
  }
  return {
    current,
    trigger() {
      const name = sequence[next]
      next = (next + 1) % sequence.length
      start(name)
      return name
    },
    advance,
    cancel() { if (running && gesture) start() },
    reset() {
      next = 0
      if (running) { start(); advance(crossfade) }
    }
  }
}
