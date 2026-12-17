export interface WingStudy {
  yaw: number
  glow: number
  fold?: number
  curl?: number
  scale?: number
  density?: number
  palette?: number
}

export const DEFAULT_WING_STUDY: Required<WingStudy> = {
  yaw: 0, glow: 100, fold: 0, curl: 0, scale: 100, density: 100, palette: 0
}
export const WING_RANGES = {
  yaw: [-30, 30], glow: [60, 140], fold: [-30, 45], curl: [-40, 40],
  scale: [0, 140], density: [0, 100], palette: [0, 3]
} as const satisfies Record<keyof WingStudy, readonly [number, number]>

// The field order is part of the code, independent of the order of UI controls.
const extensions = ['fold', 'curl', 'scale', 'density', 'palette'] as const
const w2Fields = ['yaw', 'glow', ...extensions] as const

export function isWingStudy(value: unknown): value is WingStudy {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  if (!Object.hasOwn(value, 'yaw') || !Object.hasOwn(value, 'glow')) return false
  return Object.entries(value).every(([key, n]) => {
    if (!Object.hasOwn(WING_RANGES, key)) return false
    const [min, max] = WING_RANGES[key as keyof WingStudy]
    return Number.isInteger(n) && n >= min && n <= max
  })
}

export function encodeWingStudy(study: WingStudy) {
  if (!isWingStudy(study)) throw new RangeError('光翼实验参数无效')
  const full = { ...DEFAULT_WING_STUDY, ...study }
  if (extensions.every(key => full[key] === DEFAULT_WING_STUDY[key])) return `VIE-W1:${full.yaw}:${full.glow}`
  return 'VIE-W2:' + w2Fields.map(key => full[key]).join(':')
}

export function decodeWingStudy(code: string): WingStudy | null {
  const text = code.trim()
  const legacy = /^VIE-W1:(-?\d{1,2}):(\d{2,3})$/.exec(text)
  if (legacy) {
    const study = { yaw: Number(legacy[1]), glow: Number(legacy[2]) }
    return isWingStudy(study) ? study : null
  }
  const [version, ...fields] = text.split(':')
  if (version !== 'VIE-W2' || fields.length !== w2Fields.length) return null
  if (!fields.every(field => /^(?:0|-?[1-9]\d{0,2})$/.test(field))) return null
  const study = Object.fromEntries(w2Fields.map((key, i) => [key, Number(fields[i])]))
  return isWingStudy(study) ? study : null
}
