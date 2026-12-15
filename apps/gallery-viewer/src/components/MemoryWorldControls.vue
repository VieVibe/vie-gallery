<script setup lang="ts">
import { SPATIAL_PRESETS, type SpatialPreset } from '@vie/gallery-contracts'
import type { MemoryWorldState } from '../plugins/CollectionStagePlugin'
import Icon from './Icon.vue'
defineProps<{
  world: (typeof SPATIAL_PRESETS)[number]; state: MemoryWorldState; busy: boolean; reducedMotion: boolean
  thumbnail?: string | null; albumTitle: string; total: number; photoLabel: string; loading: boolean; error: string | null; hasMore: boolean; embedded: boolean
}>()
defineEmits<{ chapter: [index: number]; select: [preset: SpatialPreset]; action: [name: string]; sound: [enabled: boolean]; step: [direction: number]; open: [] }>()
</script>

<template>
  <section class="world-ui" :class="{ embedded }" :data-world="world.id" :aria-label="world.label">
    <div v-if="state.arc" class="arc-panel">
      <button class="arc-back" type="button" @click="$emit('action', 'arc')"><Icon name="arrow-left" :size="16" /> 返回{{ world.label }}</button>
      <div class="arc-controls">
        <button type="button" aria-label="上一张作品" :disabled="total < 2 || (hasMore && state.index === 0)" @click="$emit('step', -1)"><Icon name="arrow-left" /></button>
        <button type="button" class="arc-open" aria-label="查看当前作品" @click="$emit('open')">
          <span>{{ photoLabel }}</span><Icon name="maximize" :size="15" />
        </button>
        <button type="button" aria-label="下一张作品" :disabled="total < 2 || loading" @click="$emit('step', 1)"><Icon name="arrow-right" /></button>
      </div>
      <p class="arc-note" role="status">{{ state.index + 1 }} / {{ total }}　{{ error ? '加载失败，请再次翻页' : loading ? '正在加载…' : total > 1 ? '左右拖动切换，点照片看大图' : '点照片看大图' }}</p>
    </div>
    <template v-else>
    <div class="world-intro">
      <p class="world-provenance">{{ albumTitle }} <span>／ {{ total }} 张回忆</span></p>
      <h1 :aria-label="world.title"><span>{{ world.title.split('，')[0] }}，</span><span>{{ world.title.split('，')[1] }}</span></h1>
      <p class="world-instruction">{{ world.instruction }}</p>
      <div class="world-actions">
        <button type="button" class="world-primary" @click="$emit('action', 'primary')"><span>{{ world.action }}</span><span aria-hidden="true">↗</span></button>
        <button v-if="!reducedMotion" type="button" class="world-icon" :aria-label="state.playing ? '暂停动效' : '继续动效'" :aria-pressed="state.playing" @click="$emit('action', 'pause')"><Icon :name="state.playing ? 'pause' : 'play'" :size="16" /></button>
        <button type="button" class="world-reset" @click="$emit('action', 'reset')">重新开始</button>
      </div>
      <p class="world-status" role="status">{{ state.status || world.caption }}</p>
      <div class="chapter-tools">
        <label v-if="state.chapters?.length" class="chapter-picker">
          <span aria-hidden="true">章节</span>
          <select aria-label="切换章节" :value="state.chapter" :disabled="busy || loading"
            @change="$emit('chapter', Number(($event.target as HTMLSelectElement).value))">
            <option v-for="(label, index) in state.chapters" :key="label" :value="index">{{ index + 1 }}　{{ label }}</option>
          </select>
        </label>
        <button v-if="world.id === 'photo-symphony'" class="world-sound" type="button" :aria-pressed="state.sound" @click="$emit('sound', !state.sound)"><span aria-hidden="true">♪</span> {{ state.sound ? '声音已开启' : '开启声音' }}</button>
      </div>
    </div>
    <div class="world-footer">
      <nav class="world-switcher" aria-label="影像世界">
        <button v-for="(item, index) in SPATIAL_PRESETS" :key="item.id" type="button" :disabled="busy" :aria-pressed="world.id === item.id" @click="$emit('select', item.id)">
          <span class="world-number">0{{ index + 1 }}</span><span>{{ item.label }}</span><span class="world-dot" aria-hidden="true"></span>
        </button>
      </nav>
      <div class="world-sources">
        <div class="world-group">
          <span>{{ state.groupStart + 1 }}—{{ state.groupStart + state.groupCount }} / {{ total }}</span>
          <button v-if="state.groupStart > 0" type="button" :disabled="loading" @click="$emit('action', 'previous-group')">上一组</button>
          <button v-if="total > state.groupCount || hasMore" type="button" :disabled="loading" @click="$emit('action', 'next-group')">{{ loading ? '正在载入…' : error ? '重试载入' : '下一组回忆' }} <span aria-hidden="true">→</span></button>
        </div>
        <div class="world-photo">
          <button class="arc-enter" type="button" :disabled="loading || !state.groupCount" @click="$emit('action', 'arc')">
            <img v-if="thumbnail" :key="thumbnail" :src="thumbnail" alt="" @error="($event.target as HTMLImageElement).hidden = true" />
            环幕看图
          </button>
          <button class="world-photo-step" type="button" aria-label="上一张作品" :disabled="total < 2" @click="$emit('step', -1)">‹</button>
          <button type="button" class="world-photo-open" aria-label="查看当前作品" @click="$emit('open')">{{ photoLabel }} <span aria-hidden="true">↗</span></button>
          <button class="world-photo-step" type="button" aria-label="下一张作品" :disabled="total < 2" @click="$emit('step', 1)">›</button>
        </div>
        <p v-if="error" class="world-error" role="alert">{{ error }}</p>
      </div>
    </div>
    </template>
  </section>
</template>

<style scoped>
.world-ui { position: fixed; inset: 0; z-index: 25; color: #f3f2e9; pointer-events: none; --accent: var(--world-accent, #f3f2e9); }
.world-ui button { color: inherit; cursor: pointer; pointer-events: auto; }
.arc-panel { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; padding: 94px 16px max(5vh, env(safe-area-inset-bottom)); }
.embedded .arc-panel { padding-top: 18px; }
.arc-back, .arc-controls button { display: inline-flex; align-items: center; justify-content: center; gap: 10px; font-size: 14px; min-height: 44px; min-width: 44px; border-radius: 30px; border: 1px solid #ffffff40; background: #11172099; }
.arc-back { padding: 0 16px; align-self: flex-start; margin-left: 2vw; }
.arc-controls { display: flex; align-items: center; gap: 12px; margin-top: auto; max-width: 100%; }
.arc-controls .arc-open { border: 0; background: none; font: 400 clamp(18px,2vw,26px)/1.4 var(--font-serif); }
.arc-open span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: min(42vw,480px); }
.arc-open svg { flex: none; }
.arc-note { font-size: 12px; margin-top: 12px; color: #ced5dd; font-variant-numeric: tabular-nums; }
.arc-enter { display: inline-flex; align-items: center; gap: 9px; min-height: 44px; padding: 4px 14px 4px 6px; background: #ffffff12; border: 1px solid #ffffff40; border-radius: 7px; font-size: 13px; white-space: nowrap; color: white !important; }
.arc-enter img { width: 42px; height: 32px; object-fit: cover; border-radius: 3px; }
.arc-enter:hover, .arc-panel button:hover { background: #ffffff26; }
.world-ui button:disabled { cursor: wait; opacity: .45; }
.world-ui button:focus-visible { outline: 2px solid var(--accent); outline-offset: 5px; }
.world-intro { position: absolute; top: 26%; left: clamp(24px, 5vw, 84px); max-width: min(410px, 35vw); }
.world-provenance { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; font-size: 12px; line-height: 1.7; letter-spacing: .16em; overflow-wrap: anywhere; color: #ffffffaa; }
.world-provenance span { white-space: nowrap; }
h1 { margin: 22px 0 20px; max-width: 7em; font: 400 clamp(32px, 4vw, 62px)/1.35 var(--font-serif, serif); letter-spacing: -.035em; text-wrap: balance; }
h1 span { display: block; }
.world-instruction { font-size: 12px; line-height: 1.8; color: #ffffffb3; letter-spacing: .08em; }
.world-actions { display: flex; align-items: center; gap: 12px; margin-top: 28px; }
.world-primary { display: flex; align-items: center; justify-content: space-between; gap: 28px; min-height: 48px; padding: 0 20px; background: var(--accent); color: #141a21 !important; border-radius: 2px; font-size: 13px; transition: transform .2s, filter .2s; }
.world-primary:hover { transform: translateY(-2px); filter: brightness(1.08); }
.world-primary > span:last-child { font-size: 22px; }
.world-icon { width: 44px; height: 44px; display: grid; place-items: center; border: 1px solid #ffffff35; border-radius: 50%; }
.world-reset { min-height: 44px; font-size: 11px; color: #ffffffb3 !important; }
.world-status { margin-top: 14px; min-height: 34px; max-width: 310px; font-size: 12px; line-height: 1.65; color: #ffffffc9; }
.chapter-tools, .chapter-picker { display: flex; align-items: center; gap: 14px; }
.chapter-picker { font-size: 12px; color: #dddfe3; gap: 5px; pointer-events: auto; }
.chapter-picker select {
  background: #10162099;
  color: var(--accent);
  border: 1px solid #ffffff47;
  padding: 0 8px;
  min-height: 38px;
  border-radius: 6px;
  cursor: pointer;
}
.chapter-picker option { background: #101620; color: #fff; }
.world-sound { min-height: 44px; font-size: 12px; color: var(--accent) !important; }
.world-sound span { padding-right: 8px; }
.world-footer { position: absolute; inset: auto clamp(24px, 5vw, 84px) max(30px, env(safe-area-inset-bottom)); display: flex; gap: 36px; align-items: flex-end; justify-content: space-between; }
.world-switcher { display: flex; gap: 28px; }
.world-switcher button { display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: 9px; padding: 16px 0; border-top: 1px solid #ffffff28; min-width: 136px; min-height: 56px; font-size: 13px; color: #ffffff88; text-align: left; }
.world-switcher button[aria-pressed='true'] { color: var(--accent); border-top-color: var(--accent); }
.world-number { font: 10px/1.5 var(--font-mono, monospace); opacity: .6; }
.world-dot { width: 5px; height: 5px; background: currentColor; border-radius: 50%; opacity: 0; }
[aria-pressed='true'] .world-dot { opacity: 1; }
.world-sources { min-width: 0; max-width: 420px; font-size: 11px; color: #ffffffa6; }
.world-group { display: flex; gap: 18px; align-items: center; justify-content: flex-end; font-variant-numeric: tabular-nums; }
.world-group button { min-height: 44px; font-size: 11px; }
.world-photo { display: flex; align-items: center; gap: 10px; justify-content: flex-end; }
.world-photo-step { flex: none; width: 36px; min-height: 44px; font-size: 22px; }
.world-photo-open { min-width: 0; min-height: 44px; max-width: 170px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; }
.world-photo-open span { margin-left: 8px; }
.world-error { max-width: 300px; color: #ffb8b1; line-height: 1.5; }
[data-world='moment-portal']::before { content: ''; position: absolute; inset: 0; z-index: -1; background: linear-gradient(90deg, #030e1799, transparent 50%), linear-gradient(0deg, #030e17aa, transparent 22%); }
[data-world='moment-portal'] .world-intro { text-shadow: 0 2px 18px #0009; }
.embedded .world-intro { top: 12%; }
@media(max-width: 900px) { .world-footer { gap: 20px; } .world-switcher { gap: 14px; } .world-switcher button { min-width: 108px; } .world-photo { gap: 2px; } .world-photo-step { width: 30px; } }
@media(max-width: 700px) {
  .world-intro, .embedded .world-intro { top: 100px; left: 24px; max-width: calc(100% - 48px); }
  .embedded .world-intro { top: 24px; }
  .world-provenance { font-size: 10px; max-width: 76%; }
  h1 { margin: 13px 0 10px; max-width: 12em; font-size: clamp(29px, 7.7vw, 42px); }
  h1 span { display: inline; }
  [data-world='photo-symphony'] h1 span { display: block; }
  [data-world='moment-portal']::before { background: linear-gradient(#030e17dc, #030e1788 36%, transparent 54%, #030e17de 90%); }
  .world-instruction { font-size: 11px; }
  .world-actions { gap: 12px; margin-top: 16px; }
  .world-primary { min-height: 44px; padding: 0 16px; font-size: 12px; }
  .world-status { margin-top: 9px; max-width: 260px; font-size: 10px; min-height: 18px; }
  .chapter-tools { margin-top: 6px; gap: 10px; }
  .chapter-picker select { min-height: 34px; }
  .world-sound { min-height: 32px; font-size: 11px; }
  .world-footer { inset: auto 20px max(14px, env(safe-area-inset-bottom)); flex-direction: column-reverse; gap: 10px; align-items: stretch; }
  .world-switcher { gap: 14px; }
  .world-switcher button { min-width: 0; flex: 1; grid-template-columns: 1fr auto; gap: 6px; min-height: 54px; padding: 10px 0; font-size: 12px; }
  .world-number { grid-column: 1 / -1; font-size: 9px; }
  .world-sources { max-width: none; display: flex; justify-content: space-between; align-items: center; gap: 10px; }
  .world-group { gap: 0 6px; flex-wrap: wrap; justify-content: flex-start; font-size: 11px; }
  .world-group:has(button + button) > span { flex-basis: 100%; }
  .world-group button { padding-inline: 0; }
  .world-group button { font-size: 11px; }
  .world-photo { gap: 2px; max-width: 48%; }
  .arc-enter { position: absolute; bottom: calc(100% + 4px); right: 0; font-size: 12px; min-height: 38px; padding: 3px 8px 3px 4px; }
  .arc-enter img { width: 30px; height: 26px; }
  .arc-panel { padding: 74px 10px max(8vh, env(safe-area-inset-bottom)); }
  .arc-back { margin-left: 8px; font-size: 12px; }
  .arc-controls { gap: 6px; }
  .world-photo-open { max-width: 95px; font-size: 12px; padding: 0; }
  .world-photo-step { width: 30px; }
  .world-error { position: absolute; bottom: 100%; left: 0; max-width: calc(100% - 118px); background: #15151a; padding: 8px; }
  .world-status { font-size: 11px; }
}
@media(max-height: 540px) and (min-width: 701px) {
  .world-intro, .embedded .world-intro { top: 90px; }
  h1 { font-size: 30px; margin: 12px 0; } .world-actions { margin-top: 12px; } .world-status { display: none; }
  .world-footer { bottom: 10px; } .world-sound { min-height: 30px; }
}
@media(min-width: 701px) and (max-height: 740px) {
  .world-intro { top: 16%; }
  h1 { font-size: clamp(26px, 5.8vh, 42px); margin: 12px 0; }
  .world-actions { margin-top: 16px; }
  .world-status { margin-top: 10px; }
}
@media(max-width: 700px) and (max-height: 780px) {
  .world-intro { top: 76px; left: 16px; max-width: calc(100% - 32px); }
  .world-provenance, .world-status { display: none; }
  h1 { margin: 4px 0 8px; font-size: clamp(21px,5.6vw,30px); max-width: none; }
  [data-world='photo-symphony'] h1 span { display: inline; }
  .world-actions { margin-top: 8px; }
}
@media(max-height: 600px) {
  .world-provenance, .world-instruction, .world-status { display: none; }
  .world-intro, .embedded .world-intro { top: 72px; }
  .embedded .world-intro { top: 12px; }
  h1 { font-size: 21px; margin: 0; }
  h1 span { display: inline; }
  .world-actions { margin-top: 6px; gap: 6px; }
  .world-primary { min-height: 38px; padding: 0 12px; gap: 10px; }
  .arc-panel { padding: 68px 10px 8px; }
  .arc-note { margin: 0; }
  .arc-back { min-height: 34px; font-size: 12px; }
}
@media(max-width: 700px) and (max-height: 700px) {
  .world-number { display: none; }
  .world-switcher button { min-height: 40px; padding: 6px 0; }
  .world-footer { bottom: max(6px, env(safe-area-inset-bottom)); gap: 4px; }
}
@media(prefers-reduced-motion: reduce) { .world-primary { transition: none; } }
</style>
