import { mergeViewerConfig, type ViewerConfig } from './viewerConfig'

export const SPATIAL_PRESETS = [
  { id: 'memory-life', label: '记忆生命体', caption: '握住聚拢，松开蜕变', title: '回忆，长出了生命。',
    action: '唤醒它', instruction: '拖动牵引 · 按住聚拢 · 松开蜕变', color: '#080d17', accent: '#f1f3e9' },
  { id: 'moment-portal', label: '穿过这一刻', caption: '走进照片里的下一个世界', title: '这一次，走进照片。',
    action: '穿过这一刻', instruction: '按住前进 · 拖动转向', color: '#112c30', accent: '#deff99' },
  { id: 'photo-symphony', label: '照片交响', caption: '用手势演奏你的回忆', title: '用手势，演奏你的回忆。',
    action: '奏响第一下', instruction: '拖动书写 · 点一下，泛起回声', color: '#150f25', accent: '#efc7df' }
] as const
export type SpatialPreset = typeof SPATIAL_PRESETS[number]['id']

export function isSpatialPreset(id?: string): id is SpatialPreset {
  return SPATIAL_PRESETS.some(preset => preset.id === id)
}

const LEGACY_WORLDS: Readonly<Record<string, SpatialPreset>> = {
  fold: 'moment-portal', tunnel: 'moment-portal', book: 'moment-portal', filmstrip: 'moment-portal',
  'river-flow': 'photo-symphony', 'double-helix': 'photo-symphony', ribbon: 'photo-symphony',
  wave: 'photo-symphony', fan: 'photo-symphony', fans: 'photo-symphony', arc: 'photo-symphony'
}

/** Read historical configuration without changing stored drafts or published versions. */
export function resolveSpatialPreset(config?: ViewerConfig | null): SpatialPreset {
  const id = config?.layout.params?.arrangement
  return isSpatialPreset(id) ? id : (id && LEGACY_WORLDS[id]) || 'memory-life'
}

export function applySpatialTheme(config: ViewerConfig): ViewerConfig {
  const preset = SPATIAL_PRESETS.find(item => item.id === resolveSpatialPreset(config))!
  const next = mergeViewerConfig(config, {
    layout: { mode: 'helix', params: { composition: 'curated', arrangement: preset.id } },
    particles: { enabled: false, types: [], density: 0 },
    effects: {
      photo: { style: 'none', intensity: 0, speed: 0 }, photoFloat: false, photoEntrance: 'none',
      bloom: { enabled: false }, fog: { enabled: false }, postGrade: { enabled: false }, vignette: { enabled: false }
    },
    lighting: { timeOfDay: 'noon', autoColorAdapt: false },
    interaction: { clickRipple: false, cursorTrail: false }
  })
  next.background = { mode: 'solid', color: preset.color, secondaryColor: preset.color, motion: false }
  return next
}

export function applySpatialPreset(config: ViewerConfig, preset: SpatialPreset): ViewerConfig {
  return applySpatialTheme(mergeViewerConfig(config, {
    presetName: preset, customized: false,
    layout: { mode: 'helix', params: { composition: 'curated', arrangement: preset }, transition: { style: 'smooth', duration: 1.2 } },
    camera: { autoRotate: false, introFlight: false }
  }))
}
