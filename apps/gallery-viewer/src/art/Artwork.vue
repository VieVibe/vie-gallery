<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import Icon from '../components/Icon.vue'
import { worlds } from './score'
import { useArtwork } from './useArtwork'

const { phase, reduced, world, state, canvas, immersive, busy, entering, send, act, wake, skip, steer, select, load } = useArtwork()
const notes = ref<HTMLDialogElement>()
const immerseButton = ref<HTMLButtonElement>()
const exitButton = ref<HTMLButtonElement>()
const wakeButton = ref<HTMLButtonElement>()
const live = computed(() => phase.value === 'live')
const chapter = computed(() => state.value.chapter ?? 0)
const chapters = computed(() => state.value.chapters ?? [])
const number = (i: number) => String(i + 1).padStart(2, '0')

function startPress(event: PointerEvent) {
  if (event.isPrimary && event.button === 0) wake()
}
function cancelPress(event: PointerEvent) {
  if (event.isPrimary && phase.value === 'waking') skip()
}
function step(by: number) {
  const count = chapters.value.length
  if (count) send('world:chapter', (chapter.value + count + by) % count)
}
async function replay() {
  await select(worlds[0], true)
  wakeButton.value?.focus({ preventScroll: true })
}
async function setImmersive(enabled: boolean) {
  immersive.value = enabled
  send('stage:immersive', enabled)
  await nextTick()
  const button = enabled ? exitButton : immerseButton
  button.value?.focus({ preventScroll: true })
}
function read() {
  notes.value?.showModal()
  send('stage:suspend', true)
}
function onKey(event: KeyboardEvent) {
  if (notes.value?.open || event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return
  if (event.key === 'Escape') {
    if (immersive.value) void setImmersive(false)
    else if (entering.value) skip()
  }
  if (live.value && !immersive.value && !(event.target instanceof HTMLSelectElement)) {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault()
      step(event.key === 'ArrowRight' ? 1 : -1)
    }
  }
}
onMounted(() => window.addEventListener('keydown', onKey))
onUnmounted(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <main class="vie-art" :data-phase="phase" :data-world="world.id" :class="{ immersive }"
    :style="{ '--ink': world.accent }" @pointermove="steer">
    <img v-if="phase === 'loading' || phase === 'fallback'" class="plate" :src="world.still" :alt="world.title + ' · 场景静帧'" />
    <canvas v-if="phase !== 'fallback'" ref="canvas" class="stage" :inert="!live"
      :aria-label="world.title + '。' + world.hint" :tabindex="live ? 0 : -1" />
    <div v-if="entering" class="prologue" aria-hidden="true" @pointerdown="startPress" @pointercancel="cancelPress" @click="wake"></div>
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
            <button v-if="!reduced" title="重播序幕" aria-label="重播序幕" :disabled="busy" @click="replay"><Icon name="refresh" :stroke-width="1.5" /></button>
            <button v-if="world.id === 'photo-symphony'" class="music" :aria-pressed="state.sound"
              :aria-label="state.sound ? '关闭声音' : '开启声音'" :title="state.sound ? '关闭声音' : '开启声音'"
              @click="send('world:sound', !state.sound)"><Icon :name="state.sound ? 'sound' : 'mute'" :stroke-width="1.5" /></button>
            <button v-if="!reduced" :aria-label="state.playing ? '暂停动效' : '播放动效'"
              :title="state.playing ? '暂停动效' : '播放动效'" @click="act(state.playing ? 'pause' : 'play')">
              <Icon :name="state.playing ? 'pause' : 'play'" :size="21" :stroke-width="1.5" />
            </button>
            <button ref="immerseButton" title="沉浸欣赏" aria-label="沉浸欣赏" @click="setImmersive(true)">
              <Icon name="maximize" :stroke-width="1.5" />
            </button>
          </template>
          <button v-if="phase !== 'waking'" class="journal" aria-label="作品手记" @click="read">
            <svg width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.4" fill="none" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 6C9 4 6 4 2 4v14c5 0 7 0 10 2 3-2 5-2 10-2V4c-4 0-7 0-10 2Zm0 0v14"/>
            </svg>
            <span>作品手记</span>
          </button>
        </div>
      </header>

      <section v-if="entering || phase === 'loading'" class="title-block opening" aria-label="序幕">
        <h1>记忆的形状</h1>
        <p class="english" lang="en">The Shape of Memory</p>
        <div class="invitation">
          <button ref="wakeButton" class="awaken" aria-label="唤醒记忆" :disabled="phase !== 'idle'" @pointerdown="startPress" @pointercancel="cancelPress" @click="wake">
            <span class="orb" aria-hidden="true">
              <svg viewBox="0 0 64 64" fill="none" stroke="currentColor">
                <circle cx="32" cy="32" r="30" stroke-dasharray="93 3 89 4"/>
                <circle cx="32" cy="32" r="26" stroke-opacity=".45"/>
                <path d="M32 15C33.5 28 36 30.5 49 32 36 33.5 33.5 36 32 49 30.5 36 28 33.5 15 32 28 30.5 30.5 28 32 15Z" fill="currentColor" stroke="none"/>
              </svg>
            </span>
            <span>{{ phase === 'loading' ? '正在显影' : '唤醒记忆' }}</span>
          </button>
        </div>
      </section>

      <section v-else class="title-block subject">
        <h1>{{ world.title }}</h1>
        <p class="english" lang="en">{{ world.english }}</p>
        <template v-if="live">
          <p class="hint">{{ reduced ? '选择幕次，逐幕欣赏' : world.hint }}</p>
          <div class="cue">
            <button class="perform" @click="act('primary')"><Icon :name="world.id" :stroke-width="1.5" />{{ world.action }}</button>
            <div class="chooser">
              <button aria-label="上一幕" @click="step(-1)"><Icon name="arrow-left" :stroke-width="1.5" /></button>
              <label>
                <span aria-hidden="true">{{ number(chapter) }} · {{ chapters[chapter] }}</span><Icon name="down" :size="15" />
                <select aria-label="切换章节" :value="chapter" @change="send('world:chapter', Number(($event.target as HTMLSelectElement).value))">
                  <option v-for="(name, i) of chapters" :key="i" :value="i">{{ number(i) }} · {{ name }}</option>
                </select>
              </label>
              <button aria-label="下一幕" @click="step(1)"><Icon name="arrow-right" :stroke-width="1.5" /></button>
            </div>
          </div>
        </template>
        <div v-else class="recovery">
          <p role="status">实时渲染暂不可用，正在展示作品静帧。</p>
          <button class="perform" @click="load"><Icon name="refresh"/>重新尝试</button>
        </div>
      </section>

      <footer class="credits">
        <nav v-if="phase !== 'waking'" aria-label="作品世界">
          <button v-for="item in worlds" :key="item.id" :aria-label="item.title"
            :aria-current="item === world ? 'true' : undefined" :disabled="busy || phase === 'loading'"
            @click="select(item)">
            <Icon :name="item.id" :size="20" :stroke-width="1.4" />{{ item.title }}
          </button>
        </nav>
        <button v-if="entering" class="skip" @click="skip">跳过序幕<Icon name="arrow-right" :size="17" :stroke-width="1.5" /></button>
        <div v-if="live" class="progress" :aria-label="'第 ' + (chapter + 1) + ' 幕，共 ' + chapters.length + ' 幕'">
          <span>{{ number(chapter) }}</span>
          <span class="track"><i :style="{ width: ((chapter + 1) / chapters.length * 100) + '%' }"></i></span>
          <span>{{ chapters.length.toString().padStart(2, '0') }}</span>
        </div>
      </footer>
    </template>
    <button v-else ref="exitButton" class="exit" aria-label="退出沉浸" @click="setImmersive(false)">
      <Icon name="x" :size="20" :stroke-width="1.5" />
    </button>
    <dialog ref="notes" aria-labelledby="note-title" @close="send('stage:suspend', false)" @click.self="notes?.close()">
      <article>
        <img :src="world.still" alt="" loading="lazy" />
        <button class="close" aria-label="关闭手记" autofocus @click="notes?.close()"><Icon name="x" /></button>
        <div>
          <p class="folio">作品手记　 /　 记忆的形状</p>
          <h2 id="note-title">{{ world.title }}</h2>
          <p>{{ world.note }}</p>
          <p>{{ world.detail }}</p>
          <code>{{ world.source }}</code>
        </div>
      </article>
    </dialog>
  </main>
</template>

<style scoped src="./artwork.css"></style>
