import { createDefaultViewerConfig, type ViewerConfig } from './viewerConfig'
import { SPATIAL_PRESETS, applySpatialPreset, resolveSpatialPreset, isSpatialPreset, type SpatialPreset } from './curatedStyles'

export type PresetName = SpatialPreset
export const RECOMMENDED_SCENE_PRESET: PresetName = 'memory-life'
export const VIEWER_PRESETS = Object.fromEntries(SPATIAL_PRESETS.map(preset =>
  [preset.id, applySpatialPreset(createDefaultViewerConfig(), preset.id)])) as Record<PresetName, ViewerConfig>
export const VIEWER_PRESET_CARDS = SPATIAL_PRESETS.map(preset => ({
  name: preset.id, label: preset.label, description: preset.caption, hint: preset.instruction, accent: preset.accent
}))

export function createRecommendedViewerConfig(): ViewerConfig {
  return structuredClone(VIEWER_PRESETS[RECOMMENDED_SCENE_PRESET])
}

export function isViewerPreset(name: string): name is PresetName { return isSpatialPreset(name) }
export function applyViewerPreset(name: PresetName, current: ViewerConfig): ViewerConfig {
  return applySpatialPreset(current, name)
}
export function restoreViewerPreset(current: ViewerConfig): ViewerConfig {
  return applySpatialPreset(current, resolveSpatialPreset(current))
}
