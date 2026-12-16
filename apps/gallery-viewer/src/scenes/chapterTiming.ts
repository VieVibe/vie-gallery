export const CHAPTER_SECONDS = 18
export const CHAPTER_COUNT = 6
export const CYCLE_SECONDS = CHAPTER_COUNT * CHAPTER_SECONDS

export function smoothStep(value: number) {
  const t = Math.min(1, Math.max(0, value))
  return t * t * (3 - 2 * t)
}

export function chapterAt(seconds: number) {
  // Discard accumulated floating-point error at the exact frame of a cut.
  const position = (Math.round(seconds * 1e9) / 1e9) % CYCLE_SECONDS
  const from = Math.floor(position / CHAPTER_SECONDS)
  return {
    from,
    to: (from + 1) % CHAPTER_COUNT,
    mix: smoothStep((position % CHAPTER_SECONDS - 12) / 6),
    phase: position / CYCLE_SECONDS * Math.PI * 2
  }
}
