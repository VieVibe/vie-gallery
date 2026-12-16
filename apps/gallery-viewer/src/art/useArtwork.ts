import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef } from 'vue'
import { VIEWER_PRESETS, applySpatialPreset } from '@vie/gallery-contracts'
import type { ViewerEngine, EngineMetrics } from '../core/ViewerEngine'
import type { MemoryWorldState } from '../plugins/CollectionStagePlugin'
import { studies, worlds, type World } from './score'

type Phase = 'loading' | 'idle' | 'waking' | 'live' | 'fallback'

export function useArtwork() {
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const reduced = ref(motion.matches)
  const phase = ref<Phase>('loading')
  const canvas = ref<HTMLCanvasElement>()
  const world = shallowRef<World>(worlds[0])
  const state = shallowRef<MemoryWorldState>({ index: 0, groupStart: 0, groupCount: 0, playing: false, sound: false, status: '' })
  const immersive = ref(false)
  const busy = ref(false)
  const entering = computed(() => phase.value === 'idle' || phase.value === 'waking')
  let engine: ViewerEngine | undefined
  let deadline: number | undefined
  let disposed = false

  function send(event: string, data?: unknown) {
    engine?.getEventBus().emit(event, data)
    engine?.wakeUp()
  }
  const act = (name: string) => send('world:action', name)
  function release() {
    window.clearTimeout(deadline)
    engine?.dispose()
    engine = undefined
  }
  function fallback() {
    release()
    immersive.value = false
    phase.value = 'fallback'
  }
  function finish() {
    if (!entering.value) return
    window.clearTimeout(deadline)
    phase.value = 'live'
    void nextTick(() => canvas.value?.focus({ preventScroll: true }))
  }
  function skip() {
    if (!entering.value) return
    act('intro-skip')
    finish()
  }
  function wake() {
    if (phase.value !== 'idle' || busy.value) return
    if (reduced.value) { skip(); return }
    phase.value = 'waking'
    // A very slow GPU must not stretch the prologue indefinitely.
    deadline = window.setTimeout(skip, 6500)
    act('intro-wake')
  }
  function steer(event: PointerEvent) {
    if (phase.value === 'idle' && !reduced.value) {
      send('stage:intro-pointer', { x: event.clientX / innerWidth * 2 - 1, y: 1 - event.clientY / innerHeight * 2 })
    }
  }
  function changeMotion() {
    reduced.value = motion.matches
    if (reduced.value) {
      skip()
      if (state.value.playing) act('pause')
    }
  }
  async function load() {
    phase.value = 'loading'
    world.value = worlds[0]
    try {
      const { ViewerEngine } = await import('../core/ViewerEngine')
      if (disposed || !canvas.value) return
      const current = new ViewerEngine(canvas.value)
      engine = current
      const bus = current.getEventBus()
      bus.on('world:state', (next: MemoryWorldState) => { state.value = next })
      bus.on('stage:intro-complete', finish)
      bus.on('quality:fallback', fallback)
      bus.on('webgl:lost', fallback)
      bus.on('startup:first-photo-rendered', () => {
        window.clearTimeout(deadline)
        phase.value = reduced.value ? 'live' : 'idle'
      })
      bus.on('metrics:update', (metrics: EngineMetrics) => {
        if (metrics.failedTextures === studies.length) fallback()
      })
      current.syncPhotos(studies)
      await current.init(undefined, VIEWER_PRESETS['memory-life'], { applyLocalPreferences: false, allowUrlOverrides: false, presentation: 'artwork' })
      if (engine !== current) return
      if (!reduced.value) act('intro-idle')
      deadline = window.setTimeout(fallback, 15000)
      current.start()
    } catch {
      if (!disposed) fallback()
    }
  }
  async function select(next: World, replay = false) {
    if (busy.value || phase.value === 'loading' || phase.value === 'waking') return
    if (phase.value === 'fallback') { world.value = next; return }
    const current = engine
    if (!current) return
    busy.value = true
    const switchScene = async () => {
      if (current !== engine) return
      if (entering.value) skip()
      if (world.value !== next) {
        await current.replaceConfig(applySpatialPreset(current.getRequestedConfig(), next.id))
        if (current !== engine) return
        world.value = next
      }
      if (replay && !reduced.value) {
        phase.value = 'idle'
        act('intro-idle')
      } else act('play')
      await nextTick()
    }
    try {
      if (document.startViewTransition && !reduced.value && world.value !== next) {
        current.notifyTransitionStart()
        try {
          const transition = document.startViewTransition(switchScene)
          await transition.finished
        } finally { current.notifyTransitionEnd() }
      } else await switchScene()
    } catch {
      if (current === engine) fallback()
    } finally { busy.value = false }
  }
  function leave(event: PageTransitionEvent) {
    if (!event.persisted) release()
    else send('stage:suspend', true)
  }
  function restore(event: PageTransitionEvent) {
    if (event.persisted) send('stage:suspend', false)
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
  return { phase, reduced, world, state, canvas, immersive, busy, entering, send, act, wake, skip, steer, select, load }
}
