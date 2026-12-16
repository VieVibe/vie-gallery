import { onMounted, onUnmounted, ref, shallowRef } from 'vue'
import { VIEWER_PRESETS } from '@vie/gallery-contracts'
import type { ViewerEngine, EngineMetrics } from '../core/ViewerEngine'
import type { MemoryWorldState } from '../plugins/CollectionStagePlugin'
import { studies } from './studies'

type Phase = 'loading' | 'live' | 'fallback'

export function useArtwork() {
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const reduced = ref(motion.matches)
  const phase = ref<Phase>('loading')
  const canvas = ref<HTMLCanvasElement>()
  const state = shallowRef<MemoryWorldState>({ index: 0, groupStart: 0, groupCount: 0, playing: false, sound: false, status: '' })
  const immersive = ref(false)
  let engine: ViewerEngine | undefined
  let deadline: number | undefined
  let disposed = false
  let overlayOpen = false
  let pageFrozen = false

  function send(event: string, data?: unknown) {
    engine?.getEventBus().emit(event, data)
    engine?.wakeUp()
  }
  const act = (name: string) => send('world:action', name)
  const syncSuspension = () => send('stage:suspend', overlayOpen || pageFrozen)
  function setOverlayOpen(open: boolean) {
    overlayOpen = open
    syncSuspension()
    if (!open && reduced.value && state.value.playing) act('pause')
  }
  function release() {
    window.clearTimeout(deadline)
    engine?.dispose()
    engine = undefined
  }
  function fallback() {
    release()
    immersive.value = false
    overlayOpen = false
    phase.value = 'fallback'
  }
  function changeMotion() {
    reduced.value = motion.matches
    if (reduced.value && state.value.playing) act('pause')
    if (!reduced.value && phase.value === 'live' && !overlayOpen && !pageFrozen) act('play')
  }
  async function load() {
    phase.value = 'loading'
    try {
      const { ViewerEngine } = await import('../core/ViewerEngine')
      if (disposed || !canvas.value) return
      const current = new ViewerEngine(canvas.value)
      engine = current
      const bus = current.getEventBus()
      bus.on('world:state', (next: MemoryWorldState) => { state.value = next })
      bus.on('quality:fallback', fallback)
      bus.on('webgl:lost', fallback)
      bus.on('startup:first-photo-rendered', () => {
        window.clearTimeout(deadline)
        phase.value = 'live'
        if (!reduced.value) act('play')
      })
      bus.on('metrics:update', (metrics: EngineMetrics) => {
        if (metrics.failedTextures === studies.length) fallback()
      })
      current.syncPhotos(studies)
      await current.init(undefined, VIEWER_PRESETS['memory-life'], { applyLocalPreferences: false, allowUrlOverrides: false, presentation: 'artwork' })
      if (engine !== current) return
      deadline = window.setTimeout(fallback, 15000)
      current.start()
    } catch {
      if (!disposed) fallback()
    }
  }
  function leave(event: PageTransitionEvent) {
    if (!event.persisted) release()
    else { pageFrozen = true; syncSuspension() }
  }
  function restore(event: PageTransitionEvent) {
    if (event.persisted) { pageFrozen = false; syncSuspension() }
  }
  onMounted(() => {
    window.addEventListener('pagehide', leave)
    window.addEventListener('pageshow', restore)
    motion.addEventListener('change', changeMotion)
    void load()
  })
  onUnmounted(() => {
    window.removeEventListener('pagehide', leave)
    window.removeEventListener('pageshow', restore)
    disposed = true
    motion.removeEventListener('change', changeMotion)
    release()
  })
  return { phase, reduced, state, canvas, immersive, send, setOverlayOpen, act, load }
}
