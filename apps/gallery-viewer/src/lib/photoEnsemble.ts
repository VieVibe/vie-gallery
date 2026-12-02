export type EnsemblePreset = 'river-flow' | 'nebula-flow' | 'bloom-garden' | 'double-helix'
export const ensembleCycle = 40
export const ENSEMBLE_GROUP_SIZE = 24
const tau = Math.PI * 2
const smooth = (start: number, end: number, value: number) => {
  const t = Math.max(0, Math.min(1, (value - start) / (end - start)))
  return t * t * t * (t * (t * 6 - 15) + 10)
}
type Pose = { x: number; y: number; z: number; rx: number; ry: number; rz: number; size: number }
const mix = (a: Pose, b: Pose, t: number): Pose => ({
  x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t,
  rx: a.rx + (b.rx - a.rx) * t, ry: a.ry + (b.ry - a.ry) * t, rz: a.rz + (b.rz - a.rz) * t,
  size: a.size + (b.size - a.size) * t
})
export function isEnsemblePreset(preset: string): preset is EnsemblePreset {
  return preset === 'river-flow' || preset === 'nebula-flow' || preset === 'bloom-garden' || preset === 'double-helix'
}
export function ensemblePose(preset: EnsemblePreset, index: number, count: number, time: number, compact: boolean, reduced: boolean): Pose {
  if (count <= 1) return { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, size: 4.8 }
  const t = reduced ? 0 : ((time % ensembleCycle) + ensembleCycle) % ensembleCycle
  const lane = index % Math.min(3, count), lanes = Math.min(3, count)
  const slot = Math.floor(index / lanes), slots = Math.ceil((count - lane) / lanes)
  const u = (slot + .5) / slots, side = lane - (lanes - 1) / 2
  const breath = Math.sin(t * tau / ensembleCycle)
  const size = count <= 6 ? 1.65 : count <= 12 ? 1.35 : 1.05
  const pose = (x: number, y: number, z: number, ry: number, rz: number): Pose => ({ x, y, z, rx: 0, ry, rz, size })
  let home: Pose, orbit: Pose, open: Pose
  if (preset === 'river-flow') {
    const x = (u - .5) * 10.4, wave = x * .5 + breath * .12 + lane * .3
    home = pose(x, side * 1.2 + Math.sin(wave) * .85, Math.cos(wave) * 1.55 + side * .25, -.24 * Math.sin(wave), .08 * Math.sin(wave))
    const angle = u * tau * .83 + .45 + lane * .11 + .12 * breath, radius = 3.0 + side * .65
    orbit = pose(Math.cos(angle) * radius * 1.45, Math.sin(angle) * radius * .72 + side * .25, Math.sin(angle * 1.5) * 1.8 + side * .45, -.3 * Math.sin(angle), -.12 * Math.cos(angle))
    open = pose(x * 1.3, side * 1.65 + Math.sin(wave * 1.4 + t * .13) * 1.7, Math.cos(wave * 1.4 + t * .13) * 2.5, -.3 * Math.sin(wave), .18 * Math.sin(wave))
  } else if (preset === 'nebula-flow') {
    const angle = index * tau / count + breath * .14, ring = 2.0 + lane * 1.12
    home = pose(Math.cos(angle) * ring, Math.sin(angle) * ring * .68, Math.sin(angle + lane * .5) * 1.4, -.2 * Math.sin(angle), .08 * Math.sin(angle))
    const v = (index + .5) / count, a = v * tau * 2.6 + t * .055, radius = 1.3 + v * 4.5
    orbit = pose(Math.cos(a) * radius, Math.sin(a) * radius * .7, (v - .5) * 3.4, -.3 * Math.cos(a), .12 * Math.sin(a))
    const wide = 2 + v * 8, b = v * tau * 3.2 + t * .08
    open = pose(Math.cos(b) * wide, Math.sin(b) * wide * .68, Math.sin(b * 2) * 2.4, -.3 * Math.sin(b), .18 * Math.cos(b))
  } else if (preset === 'bloom-garden') {
    const ring = Math.floor(index / 8), ringCount = Math.min(8, count - ring * 8)
    const angle = (index % 8) * tau / ringCount + ring * .24
    const radius = 1.5 + ring * .95 + .25 * Math.cos(angle * 5)
    home = pose(Math.cos(angle) * radius, Math.sin(angle) * radius * .65, Math.sin(angle * 2 + ring) * .65, -.15 * Math.sin(angle), .12 * Math.cos(angle))
    const turn = angle + .85 + t * .065 + ring * .16
    const unfurl = 2.1 + ring * 1.05
    orbit = pose(Math.cos(turn) * unfurl, Math.sin(turn) * unfurl * .68, Math.sin(turn * 2 + ring) * 1.65, -.28 * Math.sin(turn), .2 * Math.cos(turn))
    const spread = angle - .55 + t * .045
    open = pose(Math.cos(spread) * (radius + 1.65), Math.sin(spread) * (radius + 1.65) * .68, Math.cos(spread * 2 + ring) * 2.2, -.25 * Math.cos(spread), .22 * Math.sin(spread))
  } else {
    const strand = index % 2, direction = strand ? 1 : -1
    const steps = Math.ceil((count - strand) / 2), progress = (Math.floor(index / 2) + .5) / steps
    const x = (progress - .5) * 10.1, angle = progress * tau * 1.35
    // The opening separates both strands so photos stay reachable when playback is off.
    const homeY = 1.05 + .25 * Math.cos(angle)
    home = pose(x, direction * homeY, direction * Math.sin(angle) * 1.4, -.2 * direction * Math.cos(angle), .12 * direction * Math.sin(angle))
    const twist = angle + t * .18
    orbit = pose(x * .85, direction * Math.cos(twist) * 2.05, direction * Math.sin(twist) * 2.05, -.3 * direction * Math.cos(twist), .2 * direction * Math.sin(twist))
    const curve = progress * tau * 1.25 + direction * .5 + t * .065
    open = pose(Math.sin(curve) * (2.1 + progress * 2.5), direction * 1.1 + Math.cos(curve) * 1.45, direction * Math.sin(curve + .4) * 2, -.25 * Math.sin(curve), .18 * direction * Math.cos(curve))
  }
  const offset = (index % 8) * .055
  const newFormation = preset === 'bloom-garden' || preset === 'double-helix'
  const a = smooth((newFormation ? .3 : 3) + offset, (newFormation ? 3.8 : 8) + offset, t)
  const b = smooth(14 + offset, 19 + offset, t), c = smooth(25 + offset, 32 + offset, t)
  const result = mix(mix(mix(home, orbit, a), open, b), home, c)
  if (compact) result.x *= .77
  return result
}
