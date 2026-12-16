<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import Icon from '../components/Icon.vue'
import { wing } from './wing'
import { useArtwork } from './useArtwork'
import WingInspection from './WingInspection.vue'
import type { InspectionLayer } from '../scenes/types'
import type { WingStudy } from '../scenes/wingStudy'

const { phase, reduced, state, canvas, immersive, send, setOverlayOpen, act, load } = useArtwork()
const notes = ref<HTMLDialogElement>()
const inspection = ref<InstanceType<typeof WingInspection>>()
const inspectButton = ref<HTMLButtonElement>()
const immerseButton = ref<HTMLButtonElement>()
const exitButton = ref<HTMLButtonElement>()
const inspecting = ref(false)
const live = computed(() => phase.value === 'live')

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
}
function inspectLayer(layer: InspectionLayer) { send('stage:inspect-layer', layer) }
function wingStudy(settings: WingStudy | null) { send('stage:wing-study', settings) }
async function closeInspection() {
  inspecting.value = false
  setOverlayOpen(false)
  await nextTick()
  inspectButton.value?.focus({ preventScroll: true })
}
function onKey(event: KeyboardEvent) {
  if (!event.defaultPrevented && event.key === 'Escape' && immersive.value && !inspecting.value && !notes.value?.open) void setImmersive(false)
}
onMounted(() => window.addEventListener('keydown', onKey))
onUnmounted(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <main class="vie-art" :data-phase="phase" :data-world="wing.id" :class="{ immersive, inspecting }">
    <img v-if="!live" class="plate" :src="wing.still" :alt="wing.title + ' · 光翼静帧'">
    <canvas v-if="phase !== 'fallback'" ref="canvas" class="stage" :inert="!live"
      :aria-label="wing.title + '。' + wing.hint" :tabindex="live ? 0 : -1" />
    <div class="shade" aria-hidden="true"></div>
    <template v-if="!immersive">
      <header class="mast">
        <div class="signature" aria-label="VIE">
          <svg viewBox="0 0 52 40" width="44" height="35" fill="none" stroke="currentColor" aria-hidden="true">
            <g v-for="n in [1, -1]" :key="n" :transform="n === 1 ? '' : 'translate(52 0) scale(-1 1)'">
              <path d="M26 31C24 16 13 6 2 3c3 14 10 21 24 24M26 30C19 19 9 24 8 36c7-1 14-3 18-9" />
              <path d="M26 30C24 21 15 12 6 8c3 9 10 16 20 18M26 30C21 23 14 25 12 32c6-1 10-3 14-6" />
            </g>
            <path d="M26 13v23m0-17L21 8m5 11 5-11" />
          </svg>
          <span>VIE</span>
        </div>
        <div class="tools">
          <template v-if="live">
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
        <p class="english" lang="en">{{ wing.english }}</p>
        <template v-if="live">
          <p class="hint">{{ reduced ? '静静欣赏光翼' : wing.hint }}</p>
          <div class="cue">
            <button v-if="!reduced" class="perform" @click="act('primary')"><Icon name="memory-life" :stroke-width="1.5" />轻振光翼</button>
            <button ref="inspectButton" class="inspect-entry" aria-haspopup="dialog" @click="openInspection">解构光翼</button>
          </div>
        </template>
        <p v-else-if="phase === 'loading'" class="hint" role="status">正在显影…</p>
        <div v-else class="recovery">
          <p role="status">实时渲染暂不可用，正在展示光翼静帧。</p>
          <button class="perform" @click="load"><Icon name="refresh"/>重新尝试</button>
        </div>
      </section>
    </template>
    <button v-else ref="exitButton" class="exit" aria-label="退出沉浸" @click="setImmersive(false)">
      <Icon name="x" :size="20" :stroke-width="1.5" />
    </button>
    <WingInspection v-if="live" ref="inspection" :layer="state.inspectionLayer ?? 'combined'"
      @layer="inspectLayer" @study="wingStudy" @close="closeInspection" />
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
