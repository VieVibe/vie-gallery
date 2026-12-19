import type * as Three from 'three'
import type { WingStudy } from './wingStudy'

export interface SceneInput {
  dragging?: boolean
  x: number; y: number; down: boolean; pressed: boolean; released: boolean
  dx: number; dy: number; speed: number; active: boolean; reducedMotion: boolean
}

export interface PhotoInstances {
  group: Three.Group
  setMatrix(index: number, matrix: Three.Matrix4): void
  setReveal?(value: number): void
  setColor(index: number, color: Three.Color): void
  flush(): void
  refreshTextures(): void
  dispose(): void
}

export interface SceneContext {
  THREE: typeof Three
  scene: Three.Scene
  camera: Three.PerspectiveCamera
  textures: Three.Texture[]
  allowFocalPrint?: boolean
  lifeComposition?: 'cycle' | 'wing'
  portalChapter?: number
  getQuality?(): 'low' | 'mid' | 'high'
  hasNextPortalGroup?(): boolean
  crossPortalGroup?(): void
  makePhotos(count: number, width: number, height: number, finish?: 'scale' | 'film' | 'wing', grade?: Three.Matrix3): PhotoInstances
  report(text: string): void
  onIndex?(index: number): void
  onIntroComplete?(): void
}

export const INSPECTION_LAYERS = ['combined', 'photos', 'filaments', 'membrane', 'wireframe', 'material', 'geometry', 'trajectories', 'coordinates'] as const
export type InspectionLayer = typeof INSPECTION_LAYERS[number]
export function isInspectionLayer(value: unknown): value is InspectionLayer {
  return INSPECTION_LAYERS.some(layer => layer === value)
}

// The stage accepts offsets and paint. Only a disposable study sets pose or projection callbacks.
export interface WingContour {
  offsets: readonly { x: number; y: number }[]
  paint?: readonly (readonly [number, number, number] | undefined)[]
  time?: number
  wireframe: boolean
  pose?(root: Three.Object3D, camera: Three.PerspectiveCamera, width: number, height: number): void
  project?(root: Three.Object3D, camera: Three.Camera, anchors: ArrayLike<number>): void
}

export interface MemoryScene {
  inspectionData?(): import('./WingAnatomy').WingEvidence | undefined
  inspectLayer?(layer: InspectionLayer, preserveAnatomy?: boolean): void
  experiment?(settings: WingStudy | null, contour?: WingContour): void
  update(time: number, delta: number, input: SceneInput): void
  resize(width: number, height: number): void
  action(name: string): void
  refreshTextures(): void
  setImmersive?(enabled: boolean): void
  setIntroPointer?(x: number, y: number): void
  setIndex?(index: number): void
  chapters?: readonly string[]
  getChapter?(): number
  seekChapter?(index: number): void
  dispose(): void
}

export const WORLD_GROUP_SIZE = 24
export function emptySceneInput(): SceneInput {
  return { x: 0, y: 0, down: false, pressed: false, released: false, dx: 0, dy: 0, speed: 0, active: false, reducedMotion: false }
}
