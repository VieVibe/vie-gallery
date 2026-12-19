<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import Icon from '../components/Icon.vue'
import { wing } from './wing'
import { useArtwork } from './useArtwork'
import { loadWings, storeWing, wingName, type Drawing } from './wingCollection'
import WingInspection from './WingInspection.vue'
import type { WingStudy } from '../scenes/wingStudy'

const { entering, ready, holding, steer, hold, cancelHold, activate, skip, replay, inspect, inspecting, stats, evidence,
  curtain, cancelFade, split, compare, phase, reduced, state, canvas, immersive, send, setOverlayOpen, act, load } = useArtwork()
const notes = ref<HTMLDialogElement>()
const inspection = ref<InstanceType<typeof WingInspection>>()
const awaken = ref<HTMLButtonElement>()
const inspectButton = ref<HTMLButtonElement>()
const immerseButton = ref<HTMLButtonElement>()
const exitButton = ref<HTMLButtonElement>()
const live = computed(() => phase.value === 'live')
const prototype = import.meta.env.MODE === 'wing-prototype'
const editorAvailable = import.meta.env.DEV || prototype || import.meta.env.VITE_PUBLIC_WING_EDITOR === 'true'
const editor = shallowRef<typeof import('./WingEditor.vue')['default']>()
const editButton = ref<HTMLButtonElement>()
const draftLost = ref(false)
const editorError = ref(false)
const saved = editorAvailable ? loadWings() : { designs:[], selected:0 }
const designs = shallowRef(saved.designs)
const selected = ref(saved.selected)
const current = computed(()=>designs.value[selected.value-1])
const sessionOnly = ref(false)
let launching = false
function save(drawing:Drawing, launch:boolean) {
  try {
    const result = storeWing(drawing,launch)
    designs.value = result.designs
    if (launch) {
      selected.value = result.id
      sessionOnly.value = false
    }
    return result.id
  } catch { return 0 }
}
function choose(event:Event) {
  const id = Number((event.target as HTMLSelectElement).value)
  selected.value = id
  try {
    const result = storeWing(current.value ?? null,true)
    designs.value = result.designs
    selected.value = result.id
    sessionOnly.value = false
  } catch { sessionOnly.value = true }
  send('stage:wing-design', current.value ?? null)
}
function land() {
  launching = false
  send('stage:wing-design', current.value)
  if (!reduced.value) act('play')
}
function releaseWing(temporary?:Drawing) {
  if (temporary) {
    designs.value = [...designs.value,temporary]
    selected.value = designs.value.length
    sessionOnly.value = true
  }
  launching = true
  editor.value = undefined
  if (inspecting.value) inspection.value?.dismiss()
  else {
    setOverlayOpen(false)
    land()
    void nextTick(()=>canvas.value?.focus({preventScroll:true}))
  }
}
let previousSplit: number | null = null
// Local demos begin with the editor on first use, then show the collection.
const demo = prototype || (import.meta.env.DEV && new URLSearchParams(location.search).get('wing') === 'edit')
let directEdit = demo && !designs.value.length
if (demo) skip()
async function edit(fromCoordinates: boolean) {
  if (!editorAvailable || editor.value) return
  editorError.value = false
  try {
    const component = (await import('./WingEditor.vue')).default
    if (!live.value || editor.value || inspecting.value !== fromCoordinates || notes.value?.open || immersive.value) return
    if (fromCoordinates && state.value.inspectionLayer !== 'coordinates') return
    previousSplit = split.value
    cancelFade()
    compare(null)
    setOverlayOpen(true)
    editor.value = component
  } catch { editorError.value = true }
}
async function finishEdit() {
  editor.value = undefined
  wingStudy(null)
  if (inspecting.value) compare(previousSplit)
  else setOverlayOpen(false)
  await nextTick()
  if (inspecting.value) inspection.value?.focusEditorEntry()
  else editButton.value?.focus({ preventScroll: true })
}
watch(ready, available => {
  if (available && current.value) send('stage:wing-design',current.value)
})
watch(phase, next => {
  if (next === 'live' && directEdit) {
    directEdit = false
    void edit(false)
  }
  draftLost.value = next === 'fallback' && !!editor.value
  if (next !== 'live') editor.value = undefined
})
const hint = computed(() => {
  if (state.value.playing && !reduced.value) return wing.hint
  if (navigator.maxTouchPoints > 1) return '双指放大，松手回到这一帧'
  return reduced.value ? '静静欣赏光翼' : '已暂停，可解构这一帧'
})
const nextGesture = { 振翅: '回旋', 回旋: '流光', 流光: '振翅' }

async function setImmersive(enabled: boolean) {
  immersive.value = enabled
  send('stage:immersive', enabled)
  await nextTick()
  const button = enabled ? exitButton : immerseButton
  button.value?.focus({ preventScroll: true })
}
function read() {
  notes.value?.showModal()
  setOverlayOpen(true)
}
function openInspection() {
  if (!inspection.value?.open()) return
  inspecting.value = true
  setOverlayOpen(true)
  inspect('combined', false)
}
function wingStudy(settings: WingStudy | null) { cancelFade(); send('stage:wing-study', settings) }
async function closeInspection() {
  inspecting.value = false
  setOverlayOpen(false)
  if (launching) {
    land()
    await nextTick()
    canvas.value?.focus({preventScroll:true})
    return
  }
  await nextTick()
  inspectButton.value?.focus({ preventScroll: true })
}
function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape' && entering.value) { skip(true); return }
  if (!event.defaultPrevented && event.key === 'Escape' && immersive.value && !inspecting.value && !notes.value?.open) void setImmersive(false)
}
async function replayIntro() {
  replay()
  await nextTick()
  awaken.value?.focus({ preventScroll: true })
}
onMounted(() => window.addEventListener('keydown', onKey))
onUnmounted(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <main class="vie-art" :data-phase="phase" :data-world="wing.id" :data-gesture="state.gesture" :class="{ immersive, inspecting, entering, editing: !!editor }"
    :style="split === null ? undefined : { '--ratio': split / 100 }" @pointermove="steer">
    <img v-if="!live && !entering" class="plate" :src="wing.still" :alt="wing.title + ' · 光翼静帧'">
    <canvas v-if="phase !== 'fallback'" ref="canvas" class="stage" :inert="!live"
      :aria-label="wing.title + '。' + hint" :tabindex="live ? 0 : -1" />
    <canvas v-if="inspecting" ref="curtain" class="stage dissolve" :class="{ comparing: split !== null }" aria-hidden="true" />
    <div v-if="!entering" class="shade" aria-hidden="true"></div>
    <div v-if="entering" class="intro" aria-label="序幕">
      <section class="intro-title" :class="{ departing: phase === 'waking' }" :inert="phase === 'waking'">
        <h1 aria-label="VIE" lang="en">V I E</h1>
        <p class="trace" lang="en">Everything leaves a trace.</p>
        <p class="trace-cn">万物皆有痕迹。</p>
        <button ref="awaken" class="awaken" :class="{ holding }" :disabled="!ready"
          @pointerdown="hold" @pointerup="cancelHold(true, $event)" @pointercancel="cancelHold(true, $event)"
          @lostpointercapture="cancelHold(true, $event)" @click="activate">
          <span class="ring" aria-hidden="true"><svg viewBox="0 0 44 44">
            <circle cx="22" cy="22" r="20" pathLength="1" />
            <circle class="fill" cx="22" cy="22" r="20" pathLength="1" />
            <path d="M22 13Q24 20 31 22Q24 24 22 31Q20 24 13 22Q20 20 22 13Z" />
          </svg></span>
          按住，唤醒记忆
        </button>
      </section>
      <button type="button" class="skip-intro" @click="skip($event.detail === 0)">跳过序幕 <Icon name="arrow-right" :size="16" :stroke-width="1.5" /></button>
    </div>
    <template v-else-if="!immersive">
      <header class="mast">
        <div class="signature">
          <svg viewBox="0 0 52 40" width="44" height="35" fill="none" stroke="currentColor" aria-hidden="true">
            <g v-for="n in [1, -1]" :key="n" :transform="n === 1 ? '' : 'translate(52 0) scale(-1 1)'">
              <path d="M26 31C24 16 13 6 2 3c3 14 10 21 24 24M26 30C19 19 9 24 8 36c7-1 14-3 18-9" />
              <path d="M26 30C24 21 15 12 6 8c3 9 10 16 20 18M26 30C21 23 14 25 12 32c6-1 10-3 14-6" />
            </g>
            <path d="M26 13v23m0-17L21 8m5 11 5-11" />
          </svg>
          <span lang="en">VIE</span>
          <span class="series">记忆的形状</span>
        </div>
        <div class="tools">
          <template v-if="live">
            <button v-if="editorAvailable" ref="editButton" class="edit-entry" aria-haspopup="dialog" @click="edit(false)">
              <svg width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M3 18Q4 4 20 5M3 18h18" /><circle cx="4" cy="18" r="2"/><circle cx="20" cy="5" r="2"/>
              </svg>改一道翼缘
            </button>
            <button v-if="!reduced" aria-label="重播序幕" title="重播序幕" @click="replayIntro"><Icon name="refresh" :stroke-width="1.5" /></button>
            <button v-if="!reduced" :aria-label="state.playing ? '暂停动效' : '播放动效'"
              :title="state.playing ? '暂停动效' : '播放动效'" @click="act(state.playing ? 'pause' : 'play')">
              <Icon :name="state.playing ? 'pause' : 'play'" :stroke-width="1.5" />
            </button>
            <button ref="immerseButton" title="沉浸欣赏" aria-label="沉浸欣赏" @click="setImmersive(true)">
              <Icon name="maximize" :stroke-width="1.5" />
            </button>
          </template>
          <button class="journal" aria-label="作品手记" @click="read">
            <svg width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 6C9 4 6 4 2 4v14c5 0 7 0 10 2 3-2 5-2 10-2V4c-4 0-7 0-10 2Zm0 0v14"/>
            </svg>
            <span>作品手记</span>
          </button>
        </div>
      </header>

      <section class="title-block subject">
        <h1>{{ wing.title }}</h1>
        <label v-if="live && designs.length" class="collection">
          <Icon name="memory-life" :size="17" />
          <select :value="selected" aria-label="选择蝴蝶" @change="choose">
            <option :value="0">原作</option>
            <option v-for="(_,i) in designs" :key="i" :value="i+1">{{ wingName(i+1) }}</option>
          </select>
          <span aria-live="polite">{{ sessionOnly ? '仅本次有效' : selected ? '已存本机' : '本机收藏' }}</span>
        </label>
        <p v-else class="english" lang="en">{{ wing.english }}</p>
        <template v-if="live">
          <p class="hint">{{ hint }}</p>
          <div class="cue">
            <button v-if="!reduced" class="perform" aria-label="轻振光翼" aria-describedby="gesture-hint" @click="act('primary')">
              <Icon :name="state.gesture === '回旋' ? 'sparkles' : state.gesture === '振翅' ? 'refresh' : 'memory-life'" :stroke-width="1.5" />轻振光翼
            </button>
            <button ref="inspectButton" class="inspect-entry" aria-haspopup="dialog" @click="openInspection">
              <svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.5" fill="none" stroke-linejoin="round" aria-hidden="true">
                <path d="M12 3 1.5 8 12 13 22.5 8 12 3ZM2 12.5l10 5 10-5M2 17l10 5 10-5" />
              </svg>
              解构作品
            </button>
          </div>
          <p v-if="!reduced" id="gesture-hint" aria-live="polite">
            <template v-if="state.gesture">{{ state.gesture }} · 再点一次{{ nextGesture[state.gesture] }}</template>
            <template v-else>每次轻点，依次振翅、回旋、流光</template>
          </p>
        </template>
        <p v-else-if="phase === 'loading'" class="hint" role="status">正在显影…</p>
        <div v-else class="recovery">
          <p role="status">{{ draftLost ? '草稿已结束。' : '' }}实时渲染暂不可用，正在展示光翼静帧。</p>
          <button class="perform" @click="load()"><Icon name="refresh"/>重新尝试</button>
        </div>
      </section>
    </template>
    <button v-else ref="exitButton" class="exit" aria-label="退出沉浸" @click="setImmersive(false)">
      <Icon name="x" :size="20" :stroke-width="1.5" />
    </button>
    <WingInspection v-if="live" ref="inspection" :layer="state.inspectionLayer ?? 'combined'" :editor-available="editorAvailable"
      :editing="!!editor" :editor-error="editorError" @edit="edit(true)"
      :evidence="evidence" :stats="stats" :reduced="reduced" :split="split" @compare="compare"
      @layer="inspect" @study="wingStudy" @close="closeInspection" />
    <p v-if="editorError && !inspecting" class="editor-error" role="alert">编辑器加载失败，请重试。</p>
    <component :is="editor" v-if="editor && live && canvas" :canvas="canvas" :reduced="reduced"
      :from-coordinates="inspecting" :initial="current" :save="save" @release="releaseWing"
      @render="send('stage:wing-contour', $event)" @exit="finishEdit" />
    <dialog ref="notes" aria-labelledby="note-title" @close="setOverlayOpen(false)" @click.self="notes?.close()">
      <article>
        <img :src="wing.still" alt="" loading="lazy">
        <button class="close" aria-label="关闭手记" autofocus @click="notes?.close()"><Icon name="x" /></button>
        <div>
          <p class="folio">作品手记　 /　 记忆的形状</p>
          <h2 id="note-title">{{ wing.title }}</h2>
          <p>{{ wing.note }}</p>
          <p>{{ wing.detail }}</p>
        </div>
      </article>
    </dialog>
  </main>
</template>

<style scoped src="./artwork.css"></style>
