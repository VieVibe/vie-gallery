export interface WingStudy { yaw: number; glow: number }
export const DEFAULT_WING_STUDY: WingStudy = { yaw: 0, glow: 100 }

export function isWingStudy(value: unknown): value is WingStudy {
  if (!value || typeof value !== 'object') return false
  const { yaw, glow } = value as Partial<WingStudy>
  return typeof yaw === 'number' && Number.isInteger(yaw) && yaw >= -30 && yaw <= 30 &&
    typeof glow === 'number' && Number.isInteger(glow) && glow >= 60 && glow <= 140
}

export function encodeWingStudy({ yaw, glow }: WingStudy) { return `VIE-W1:${yaw}:${glow}` }
export function decodeWingStudy(code: string): WingStudy | null {
  const match = /^VIE-W1:(-?\d{1,2}):(\d{2,3})$/.exec(code.trim())
  if (!match) return null
  const study = { yaw: Number(match[1]), glow: Number(match[2]) }
  return isWingStudy(study) ? study : null
}
