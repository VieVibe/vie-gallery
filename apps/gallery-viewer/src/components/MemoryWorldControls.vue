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
  <section class="world-ui" :class="{ embedded, browsing: state.arc }" :data-world="world.id" :aria-label="world.label">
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
      <div class="world-title">
        <p class="world-provenance"><span>{{ albumTitle }}</span><span>{{ total }} 张照片</span></p>
        <h1 :aria-label="world.title"><span>{{ world.title.split('，')[0] }}，</span><span>{{ world.title.split('，')[1] }}</span></h1>
        <p class="world-instruction">{{ world.instruction }}</p>
      </div>
      <div class="world-actions">
        <button type="button" class="world-primary" @click="$emit('action', 'primary')"><Icon :name="world.id" :size="22" :stroke-width="1.5" />{{ world.action }}</button>
        <button v-if="!reducedMotion" type="button" class="world-icon" :aria-label="state.playing ? '暂停动效' : '继续动效'" :aria-pressed="state.playing" @click="$emit('action', 'pause')"><Icon :name="state.playing ? 'pause' : 'play'" :size="16" /></button>
        <button type="button" class="world-icon" aria-label="重新开始" title="重新开始" @click="$emit('action', 'reset')"><Icon name="refresh" :size="16" /></button>
        <button v-if="world.id === 'photo-symphony'" class="world-icon" type="button" :aria-label="state.sound ? '声音已开启' : '开启声音'" :title="state.sound ? '关闭声音' : '开启声音'" :aria-pressed="state.sound" @click="$emit('sound', !state.sound)">
          <Icon :name="state.sound ? 'sound' : 'mute'" />
        </button>
      </div>
      <p class="world-status" :class="{ notice: state.status.includes('失败') }" role="status">{{ state.status || world.caption }}</p>
      <div v-if="state.chapters?.length" class="chapter-tools">
        <div class="chapter-track" aria-hidden="true">
          <i v-for="(_, index) in state.chapters" :key="index" :class="{ active: index === state.chapter }"></i>
        </div>
        <label class="chapter-picker">
          <select aria-label="切换章节" :value="state.chapter" :disabled="busy || loading"
            @change="$emit('chapter', Number(($event.target as HTMLSelectElement).value))">
            <option v-for="(label, index) in state.chapters" :key="label" :value="index">第 {{ index + 1 }} 幕　{{ label }}</option>
          </select>
          <Icon name="down" :size="14" />
        </label>
      </div>
    </div>
    <div class="world-footer">
      <nav class="world-switcher" aria-label="影像世界">
        <button v-for="item in SPATIAL_PRESETS" :key="item.id" :aria-label="'切换到' + item.label" type="button" :disabled="busy" :aria-pressed="world.id === item.id" @click="$emit('select', item.id)">
          <Icon :name="item.id" :size="21" :stroke-width="1.5" /><span>{{ item.label }}</span>
        </button>
      </nav>
      <div class="world-sources">
        <div v-if="total > state.groupCount || hasMore" class="world-group">
          <span>{{ state.groupStart + 1 }}—{{ state.groupStart + state.groupCount }} / {{ total }}</span>
          <button v-if="state.groupStart > 0" type="button" :disabled="loading" @click="$emit('action', 'previous-group')">上一组</button>
          <button type="button" :disabled="loading" @click="$emit('action', 'next-group')">{{ loading ? '正在载入…' : error ? '重试载入' : '下一组回忆' }} <span aria-hidden="true">→</span></button>
        </div>
        <div class="world-photo">
          <button class="arc-enter" type="button" :disabled="loading || !state.groupCount" @click="$emit('action', 'arc')">
            <img v-if="thumbnail" :key="thumbnail" :src="thumbnail" alt="" @error="($event.target as HTMLImageElement).hidden = true" />
            环幕看图
          </button>
          <button class="world-photo-step" type="button" aria-label="上一张作品" :disabled="total < 2" @click="$emit('step', -1)"><Icon name="arrow-left" /></button>
          <button type="button" class="world-photo-open" aria-label="查看当前作品" @click="$emit('open')"><span>{{ photoLabel }}</span><Icon name="maximize" :size="13" /></button>
          <button class="world-photo-step" type="button" aria-label="下一张作品" :disabled="total < 2" @click="$emit('step', 1)"><Icon name="arrow-right" /></button>
        </div>
        <p v-if="error" class="world-error" role="alert">{{ error }}</p>
      </div>
    </div>
    </template>
  </section>
</template>

<style scoped>
.world-ui {
  --accent: #ffda9d;
  --gutter: clamp(28px, 5vw, 92px);
  position: fixed;
  inset: 0;
  z-index: 25;
  color: #f6f7fa;
  pointer-events: none;
}
.world-ui[data-world='moment-portal'] { --accent: #afeaff; }
.world-ui[data-world='photo-symphony'] { --accent: #ffcab7; }
.world-ui:not(.browsing)::before {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(90deg, #030914a8, transparent 40%), linear-gradient(0deg, #030714d6, transparent 21%);
  z-index: -1;
}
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
.world-intro { position: absolute; top: 49%; transform: translateY(-50%); left: var(--gutter); width: 33vw; text-shadow: 0 2px 18px #020714cc; }
.world-provenance { display: flex; align-items: center; gap: 13px; white-space: nowrap; color: var(--accent); letter-spacing: .06em; font-size: 13px; }
.world-provenance span:first-child { overflow: hidden; text-overflow: ellipsis; }
.world-provenance span + span { border-left: 1px solid #fff4; padding-left: 13px; }
h1 { margin: 22px 0 18px; font: 400 min(4vw, 7vh, 72px)/1.32 var(--font-serif); letter-spacing: .02em; color: #fffcf6; }
h1 span { display: block; }
.world-instruction { font-size: 14px; line-height: 1.7; letter-spacing: .05em; color: #d0d9e4; }
.world-actions { display: flex; gap: 10px; align-items: center; margin-top: 34px; }
.world-actions button, .world-switcher button, .world-photo button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition: background .2s, color .2s, border-color .2s;
}
.world-primary { gap: 12px; min-height: 48px; padding: 0 24px; font-size: 15px; font-weight: 550; color: #101721 !important; background: var(--accent); border-radius: 24px; white-space: nowrap; }
.world-primary:hover { background: white; }
.world-icon { width: 44px; height: 44px; border: 1px solid #ffffff38; border-radius: 50%; background: #07132066; }
.world-icon:active, .world-photo-step:hover:enabled { background: #ffffff20; border-color: #fff8; }
.world-icon[aria-pressed='true']:last-child { color: var(--accent); border-color: var(--accent); }
.chapter-tools, .chapter-picker, .chapter-track { display: flex; align-items: center; }
.chapter-tools { margin-top: 18px; gap: 16px; color: #d2dce7; }
.chapter-track { gap: 4px; width: min(8vw, 112px); }
.chapter-track i { flex: 1; height: 2px; background: #fff4; }
.chapter-track .active { background: var(--accent); box-shadow: 0 0 8px var(--accent); }
.chapter-picker { pointer-events: auto; position: relative; }
.chapter-picker select { appearance: none; background: transparent; border: 0; color: inherit; font-size: 13px; padding: 0 22px 0 0; min-height: 44px; cursor: pointer; }
.chapter-picker option { background: #101620; color: #fff; }
.chapter-picker svg { position: absolute; right: 0; pointer-events: none; }
.chapter-picker:hover, .world-switcher button:hover, .world-photo-open:hover { color: var(--accent); }
.world-status:not(.notice) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
.world-status.notice, .world-error { color: #ffd8c6; font-size: 13px; line-height: 1.5; }
.world-footer { position: absolute; inset: auto var(--gutter) max(32px, env(safe-area-inset-bottom)); display: flex; gap: 28px; align-items: flex-end; justify-content: space-between; }
.world-switcher { display: flex; gap: clamp(16px, 2vw, 32px); }
.world-switcher button { position: relative; padding: 0 4px; min-height: 48px; font-size: 14px; color: #b3becd; gap: 9px; white-space: nowrap; }
.world-switcher button[aria-pressed='true'] { color: var(--accent); }
.world-switcher button[aria-pressed='true']::after { content: ''; position: absolute; inset: auto 4px 0; height: 2px; background: var(--accent); }
.world-sources { min-width: 0; max-width: 430px; font-size: 12px; color: #e0e7ed; }
.world-group, .world-photo { display: flex; align-items: center; justify-content: flex-end; gap: 10px; }
.world-group { font-variant-numeric: tabular-nums; color: #c8cfdb; }
.world-group button { min-height: 40px; }
.world-photo { gap: 6px; }
.world-photo-step { flex: none; width: 44px; height: 44px; border-radius: 50%; }
.world-photo-open { gap: 8px; min-width: 0; min-height: 44px; max-width: 150px; font-size: 14px; }
.world-photo-open span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.world-error { position: absolute; bottom: 100%; right: 0; max-width: 280px; }
@media (min-aspect-ratio: 1/1) and (max-width: 1000px), (max-height: 600px) and (orientation: landscape) {
  .world-ui { --gutter: 3vw; }
  .world-intro { width: 37vw; }
  .world-actions { gap: 5px; }
  .world-primary { padding: 0 14px; min-height: 44px; gap: 7px; font-size: 13px; }
  .world-switcher { gap: 10px; }
  .world-switcher button { font-size: 12px; gap: 6px; }
  .world-footer { gap: 12px; }
  .world-photo { gap: 0; }
  .world-photo-open { font-size: 12px; gap: 0; }
  .world-photo-open svg { display: none; }
}
@media (max-aspect-ratio: 1/1), (max-width: 700px) and (min-height: 551px) {
  .world-ui:not(.browsing) {
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: max(76px, 10svh) 16px max(12px, env(safe-area-inset-bottom));
  }
  .world-ui:not(.browsing)::before { background: linear-gradient(#010819c9, transparent 33%, transparent 69%, #020713f5); }
  .world-ui.embedded:not(.browsing) { padding-top: max(12px, 4svh); }
  .world-intro { display: contents; }
  .world-title { text-align: center; max-width: 100%; }
  .world-provenance { justify-content: center; font-size: 12px; }
  h1 { font-size: clamp(22px, 6.5vw, 40px); margin: 12px 0 8px; letter-spacing: 0; }
  h1 span { display: inline; }
  .world-instruction { font-size: 12px; }
  .chapter-tools { margin-top: 0; order: 1; gap: 12px; }
  .chapter-track { width: 80px; }
  .chapter-picker select { font-size: 12px; }
  .world-actions { order: 2; margin-top: auto; gap: 9px; }
  .world-primary { min-height: 44px; font-size: 14px; padding: 0 18px; gap: 9px; }
  .world-footer { order: 3; position: relative; inset: auto; flex-direction: column-reverse; gap: 6px; align-items: stretch; width: min(100%, 460px); margin-top: 10px; }
  .world-switcher { gap: 0; justify-content: space-between; border-top: 1px solid #ffffff24; }
  .world-switcher button { min-height: 46px; gap: 6px; font-size: 13px; padding: 0; }
  .world-switcher button[aria-pressed='true']::after { inset: -1px 0 auto; }
  .world-group { justify-content: space-between; gap: 4px; }
  .world-group button { min-height: 36px; }
  .world-photo { gap: 0; }
  .world-photo-open { max-width: 32%; font-size: 13px; }
  .arc-enter { margin-right: auto; padding-right: 10px; gap: 6px; font-size: 12px; }
  .arc-enter img { width: 34px; height: 28px; }
  .arc-panel { padding: 74px 10px max(7vh, env(safe-area-inset-bottom)); }
  .arc-back { margin-left: 8px; font-size: 12px; }
  .arc-controls { gap: 6px; }
  .world-status.notice, .world-error { position: absolute; bottom: 50%; background: #101825eb; padding: 8px; }
}
@media (max-width: 360px), (orientation: portrait) and (max-height: 720px) {
  .world-ui:not(.browsing) { padding: 68px 12px max(6px, env(safe-area-inset-bottom)); }
  h1 { margin: 5px 0; font-size: min(6.2vw, 26px); }
  .world-switcher button { font-size: 12px; gap: 4px; }
  .world-switcher button svg { width: 16px; }
  .world-footer { margin-top: 4px; gap: 0; }
  .world-actions { gap: 6px; }
  .world-instruction { font-size: 11px; }
  .world-group button { min-height: 32px; }
}
@media (max-height: 620px) {
  .world-provenance, .world-instruction { display: none; }
  .arc-panel { padding: 68px 10px 8px; }
  .arc-note { margin: 0; }
  .arc-back { min-height: 34px; font-size: 12px; }
  .world-switcher button { min-height: 40px; }
}
@media (orientation: landscape) and (max-height: 620px) {
  .world-intro { top: 48%; width: 46vw; }
  h1 { margin: 0; font-size: min(4vw, 6.3vh); }
  .world-actions { margin-top: 10px; }
  .chapter-tools { margin-top: 0; }
  .world-footer { bottom: 8px; }
  .world-switcher button svg { display: none; }
  .world-photo-step { width: 34px; }
  .world-group { font-size: 11px; }
  .arc-enter { padding-right: 8px; font-size: 12px; }
  .arc-enter img { display: none; }
}
@media (prefers-reduced-motion: reduce) { .world-ui button { transition: none; } }
</style>
