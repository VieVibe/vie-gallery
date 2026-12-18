import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef } from 'vue'
import { VIEWER_PRESETS } from '@vie/gallery-contracts'
import type { ViewerEngine, EngineMetrics } from '../core/ViewerEngine'

import type { InspectionLayer } from '../scenes/types'
import type { WingEvidence } from '../scenes/WingAnatomy'

export interface FrameStats extends EngineMetrics {
  width: number; height: number; quality: string; platform: string
}

type Phase = 'intro' | 'waking' | 'loading' | 'live' | 'fallback'
const AUTO_WAKE_MS = 3350, INTRO_LIMIT_MS = 7400, HOLD_MS = 460

export function useArtwork() {
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const reduced = ref(motion.matches)
  const phase = ref<Phase>(reduced.value ? 'loading' : 'intro')
  const entering = computed(() => phase.value === 'intro' || phase.value === 'waking')
  const ready = ref(false), holding = ref(false)
  const canvas = ref<HTMLCanvasElement>()
  const curtain = ref<HTMLCanvasElement>()
  const split = ref<number | null>(null)
  const stats = shallowRef<FrameStats>()
  const evidence = shallowRef<WingEvidence>()
  const inspecting = ref(false)
  let pending: InspectionLayer | null = null
  let fade: Animation | undefined
  type Playback = { playing: boolean; inspectionLayer: InspectionLayer; gesture?: '振翅' | '回旋' | '流光' }
  const state = shallowRef<Playback>({ playing: false, inspectionLayer: 'combined' })
  const immersive = ref(false)
  let engine: ViewerEngine | undefined
  let generation = 0
  let awaitingModules = false
  let deadline: number | undefined
  let automatic: number | undefined, limit: number | undefined, pressTimer: number | undefined
  let pointerId: number | undefined
  let openedAt = 0, returnFocus = false
  let disposed = false
  let overlayOpen = false
  let pageFrozen = false

  function send(event: string, data?: unknown) {
    engine?.getEventBus().emit(event, data)
    engine?.wakeUp()
  }
  const act = (name: string) => send('world:action', name)
  function stopIntroTimers() {
    window.clearTimeout(automatic)
    window.clearTimeout(limit)
    cancelHold(false)
  }
  function didEnter() {
    if (!entering.value) return
    stopIntroTimers()
    phase.value = ready.value ? 'live' : 'loading'
    if (ready.value && returnFocus) void nextTick(() => canvas.value?.focus({ preventScroll: true }))
  }
  function skip(focus = false) {
    if (!entering.value) return
    returnFocus ||= focus
    act('intro-skip')
    didEnter()
  }
  function begin() {
    if (phase.value !== 'intro' || !ready.value) return
    window.clearTimeout(automatic)
    cancelHold(false)
    phase.value = 'waking'
    act('intro-wake')
  }
  function armIntro(firstVisit = false) {
    stopIntroTimers()
    openedAt = firstVisit ? 0 : performance.now()
    returnFocus = false
    const elapsed = performance.now() - openedAt
    automatic = window.setTimeout(begin, Math.max(0,AUTO_WAKE_MS - elapsed))
    limit = window.setTimeout(() => skip(), Math.max(0, INTRO_LIMIT_MS - elapsed))
  }
  function replay() {
    if (phase.value !== 'live' || reduced.value) return
    phase.value = 'intro'
    act('intro-idle')
    armIntro()
  }
  function steer(event: PointerEvent) {
    if (phase.value !== 'intro' || !event.isPrimary) return
    send('stage:intro-pointer', { x: event.clientX / innerWidth * 2 - 1, y: 1 - event.clientY / innerHeight * 2 })
  }
  function hold(event: PointerEvent) {
    if (!event.isPrimary || event.button !== 0 || phase.value !== 'intro' || !ready.value) return
    pointerId = event.pointerId
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
    holding.value = true
    steer(event)
    act('intro-press')
    pressTimer = window.setTimeout(begin, HOLD_MS)
  }
  function cancelHold(sendRelease = true, event?: PointerEvent) {
    if (event && pointerId !== event.pointerId) return
    window.clearTimeout(pressTimer)
    if (holding.value && sendRelease && phase.value === 'intro') act('intro-release')
    holding.value = false
    pointerId = undefined
  }
  function activate(event: MouseEvent) {
    // A real pointer must complete the hold. Keyboard/assistive action has
    // no hold requirement and is delivered by the native button's click.
    if (event.detail === 0) { returnFocus = true; begin() }
  }
  const syncSuspension = () => send('stage:suspend', overlayOpen || pageFrozen)
  function cancelFade() {
    pending = null
    if (!fade) return
    fade.onfinish = null
    fade.cancel()
    if (curtain.value) curtain.value.width = 0
    fade = undefined
  }
  // The transition and comparison share one bounded 2D copy. The WebGL
  // drawing buffer is only readable during the render that produced it.
  function snapshot() {
    const before = curtain.value, frame = canvas.value
    const ctx = before?.getContext('2d')
    if (!before || !frame || !ctx) return
    const scale = Math.min(1, 1920 / Math.max(1, frame.width, frame.height))
    before.width = Math.round(frame.width * scale)
    before.height = Math.round(frame.height * scale)
    ctx.drawImage(frame, 0, 0, before.width, before.height)
    return before
  }
  function reference() {
    send('stage:reference', () => {
      if (split.value !== null && !snapshot()) compare(null)
    })
  }
  function compare(value: number | null) {
    const wasOpen = split.value !== null
    split.value = value
    if (wasOpen === (value !== null)) return
    cancelFade()
    if (value !== null) reference()
    else {
      send('stage:reference')
      if (curtain.value) curtain.value.width = 0
    }
  }
  function inspect(layer: InspectionLayer, glide = true) {
    cancelFade()
    if (layer === 'combined') compare(null)
    if (glide && split.value === null && !reduced.value && curtain.value && layer !== state.value.inspectionLayer) {
      // A fresh render is necessary: WebGL does not preserve the drawing buffer.
      pending = layer
      engine?.wakeUp()
    } else send('stage:inspect-layer', layer)
  }
  function composeTransition() {
    if (!pending) return
    const layer = pending
    pending = null
    const before = snapshot()
    if (before) {
      fade = before.animate([
        { opacity: 1, maskPosition: '100% 0' }, { opacity: 1, maskPosition: '0% 0' }
      ], { duration: 960, easing: 'cubic-bezier(.35,0,.65,1)' })
      fade.onfinish = () => {
        before.width = 0
        fade = undefined
      }
    }
    send('stage:inspect-layer', layer)
  }
  function setOverlayOpen(open: boolean) {
    if (!open) { cancelFade(); compare(null) }
    overlayOpen = open
    syncSuspension()
    if (!open && reduced.value && state.value.playing) act('pause')
  }
  function release() {
    generation++
    cancelFade()
    stopIntroTimers()
    window.clearTimeout(deadline)
    engine?.dispose()
    engine = undefined
  }
  function fallback() {
    release()
    immersive.value = false
    inspecting.value = false
    split.value = null
    stats.value = undefined
    evidence.value = undefined
    overlayOpen = false
    ready.value = false
    phase.value = 'fallback'
  }
  function changeMotion() {
    reduced.value = motion.matches
    if (reduced.value) { skip(); cancelFade() }
    if (reduced.value && state.value.playing) act('pause')
    if (!reduced.value && phase.value === 'live' && !overlayOpen && !pageFrozen) act('play')
  }
  async function load(firstVisit = false) {
    // A failed dynamic import needs a fresh document; WebGL can be retried with the current modules.
    if (awaitingModules) { window.location.reload(); return }
    const attempt = ++generation
    if (!entering.value) phase.value = 'loading'
    // Keep the same first-frame budget even if the visitor skips before
    // the engine chunk arrives. A retry gets its own full time allowance.
    deadline = window.setTimeout(fallback, Math.max(0, INTRO_LIMIT_MS - (firstVisit ? performance.now() : 0)))
    try {
      awaitingModules = true
      const [{ ViewerEngine }, { LightwingStage }] = await Promise.all([import('../core/ViewerEngine'), import('./LightwingStage')])
      if (attempt !== generation || disposed || !canvas.value) return
      awaitingModules = false
      const current = new ViewerEngine(canvas.value)
      engine = current
      current.getPluginManager().register(new LightwingStage(), 'CollectionStage')
      const bus = current.getEventBus()
      bus.on('world:state', (next: Playback) => { state.value = next })
      bus.on('quality:fallback', fallback)
      bus.on('webgl:lost', fallback)
      bus.on('stage:intro-complete', didEnter)
      bus.on('startup:first-artwork-rendered', () => {
        window.clearTimeout(deadline)
        ready.value = true
        if (!entering.value) {
          phase.value = 'live'
          if (!reduced.value) act('play')
          if (returnFocus) void nextTick(() => canvas.value?.focus({ preventScroll: true }))
        } else if (performance.now() - openedAt >= AUTO_WAKE_MS) begin()
      })
      bus.on('stage:inspection-data', (info: WingEvidence) => { evidence.value = info })
      bus.on('resize', () => {
        if (fade) cancelFade()
        if (split.value !== null) reference()
      })
      bus.on('metrics:update', (metrics: EngineMetrics) => {
        if (overlayOpen && canvas.value) {
          if (pending) { composeTransition(); return }
          stats.value = { ...metrics, width: canvas.value.clientWidth, height: canvas.value.clientHeight,
            quality: current.getEffectiveQuality(), platform: navigator.platform || '本机' }
        }
      })
      await current.init(VIEWER_PRESETS['memory-life'], { applyLocalPreferences: false, allowUrlOverrides: false })
      if (engine !== current) return
      if (entering.value) act('intro-idle')
      current.start()
    } catch {
      if (!disposed && attempt === generation) fallback()
    }
  }
  function leave(event: PageTransitionEvent) {
    if (!event.persisted) release()
    else { pageFrozen = true; syncSuspension() }
  }
  function restore(event: PageTransitionEvent) {
    if (event.persisted) { pageFrozen = false; syncSuspension() }
  }
  function visibility() {
    if (document.hidden) cancelHold()
    else if (entering.value && performance.now() - openedAt >= INTRO_LIMIT_MS) {
      if (ready.value) skip()
      else fallback()
    }
  }
  onMounted(() => {
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('pagehide', leave)
    window.addEventListener('pageshow', restore)
    motion.addEventListener('change', changeMotion)
    if (entering.value) armIntro(true)
    void load(true)
  })
  onUnmounted(() => {
    document.removeEventListener('visibilitychange', visibility)
    window.removeEventListener('pagehide', leave)
    window.removeEventListener('pageshow', restore)
    disposed = true
    motion.removeEventListener('change', changeMotion)
    release()
  })
  return { entering, ready, holding, steer, hold, cancelHold, activate, skip, replay, inspect, inspecting, stats, evidence, curtain, cancelFade, split, compare, phase, reduced, state, canvas, immersive, send, setOverlayOpen, act, load }
}
