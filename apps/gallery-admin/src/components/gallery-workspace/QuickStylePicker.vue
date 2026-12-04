<script setup lang="ts">
import { onMounted, ref, computed } from 'vue'
import { SPATIAL_PRESETS, applySpatialPreset, resolveSpatialPreset, serializeViewerConfig, type SpatialPreset } from '@vie/gallery-contracts'
import { useViewerConfigEditor } from '../../composables/useViewerConfigEditor'
import Icon from '../Icon.vue'
const props = defineProps<{ galleryId: string; canWrite: boolean; photos: { thumbnailUrl?: string | null }[] }>()
const emit = defineEmits<{ busy: [value: boolean]; saved: []; ready: [value: boolean] }>()
const editor = useViewerConfigEditor(props.galleryId, { canWrite: () => props.canWrite })
const loaded = ref(false), message = ref('')
const selected = computed(() => resolveSpatialPreset(editor.config.value))
async function load() {
  emit('busy', true); message.value = ''
  try { await editor.load(); loaded.value = true; emit('ready', true) }
  catch { loaded.value = false; emit('ready', false); message.value = '风格没有载入，请重试。' }
  finally { emit('busy', false) }
}
async function choose(mode: SpatialPreset) {
  if (!loaded.value || editor.saving.value || !props.canWrite || selected.value === mode) return
  emit('busy', true); message.value = ''
  const previous = serializeViewerConfig(editor.config.value)
  editor.replace(serializeViewerConfig(applySpatialPreset(editor.config.value, mode)))
  try {
    if (await editor.save()) { message.value = '风格已保存'; emit('saved') }
    else { editor.replace(previous, true); message.value = '风格没有保存，请重新选择。' }
  } finally { emit('busy', false) }
}
onMounted(load)
</script>

<template>
  <section class="quick-styles" aria-label="选择展示风格">
    <div class="style-heading"><h2>默认影像世界</h2><span class="style-autosave"><Icon name="check" :size="13" /> 选好即保存</span></div>
    <p class="style-intro">选择访客进入时的第一个世界；访客也可以自由切换另外两种玩法。</p>
    <div class="style-choices">
      <button v-for="style in SPATIAL_PRESETS" :key="style.id" type="button" :class="style.id" :aria-pressed="loaded && selected === style.id" :disabled="!loaded || editor.saving.value || !canWrite" @click="choose(style.id)">
        <span class="style-miniature" aria-hidden="true">
          <span v-for="i in 8" :key="i" class="mini-photo" :style="{
            '--i': i - 1, '--x': Math.cos(i * Math.PI / 4), '--y': Math.sin(i * Math.PI / 4)
          }"><img v-if="photos[(i - 1) % Math.max(1, photos.length)]?.thumbnailUrl" :src="photos[(i - 1) % photos.length]?.thumbnailUrl || ''" alt="" /></span>
        </span>
        <span class="style-name">{{ style.label }} <span v-if="loaded && selected === style.id" class="style-check"><Icon name="check" :size="12" /></span></span>
        <small>{{ style.caption }}</small>
      </button>
    </div>
    <p v-if="editor.saving.value || message || !loaded" class="style-feedback" :class="{ 'is-error': !loaded && message }" role="status">{{ editor.saving.value ? '正在保存风格…' : message || '正在载入展示效果…' }}</p>
    <button v-if="!loaded && message" class="retry-style" type="button" @click="load">重试载入</button>
  </section>
</template>

<style scoped>
.quick-styles { padding:24px; border:1px solid var(--border-strong); border-radius:12px; background:var(--bg-surface); }
.style-heading { display:flex; align-items:center; justify-content:space-between; gap:14px; }
.style-heading h2 { margin:0; font-size:21px; color:var(--text-primary); }
.style-autosave { display:inline-flex; align-items:center; gap:5px; font-size:11px; color:var(--text-secondary); }
.style-intro { margin:12px 0 20px; font-size:12px; line-height:1.6; color:var(--text-secondary); }
.style-choices { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:12px; }
.style-choices button { min-width:0; padding:5px 5px 16px; text-align:left; border:1px solid var(--border-strong); border-radius:7px; background:var(--bg-surface); color:var(--text-primary); }
.style-choices button[aria-pressed='true'] { border-color:var(--brand-deep); box-shadow:0 0 0 1px var(--brand-deep); }
.style-choices button:disabled { opacity:.6; cursor:wait; }
.style-choices button:focus-visible { outline:2px solid var(--brand-deep); outline-offset:4px; }
.style-miniature { position:relative; height:130px; display:block; overflow:hidden; margin-bottom:14px; background:#080d17; perspective:300px; }
.mini-photo { position:absolute; left:50%; top:50%; width:32px; height:24px; background:linear-gradient(130deg,#a7c1c5,#3b5c68); border:1px solid #e7f5ff44; }
.mini-photo img { width:100%; height:100%; object-fit:cover; }
.memory-life .mini-photo { transform:translate(calc(var(--x) * 46px - 16px),calc(var(--y) * 24px - 12px)) rotate(calc(var(--x) * 25deg)) scale(calc(.7 + var(--y) * .2)); }
.moment-portal .style-miniature { background:#112c30; }
.moment-portal .mini-photo { width:90px; height:68px; transform:translate(-50%,-50%) rotate(calc(var(--i) * 12deg)) scale(calc(1 - var(--i) * .09)); border:1px solid #d7ffb9aa; }
.photo-symphony .style-miniature { background:#150f25; }
.photo-symphony .mini-photo { transform:translate(calc(var(--i) * 17px - 74px),calc(var(--y) * 28px - 12px)) rotate(calc(var(--x) * 32deg)); }
.style-name { display:flex; gap:6px; align-items:center; margin:0 8px 5px; font-weight:600; font-size:13px; }
.style-check { color:var(--brand-deep); }
.style-choices small { display:block; margin:0 8px; font-size:10px; line-height:1.6; color:var(--text-secondary); }
.style-feedback { font-size:12px; color:var(--text-secondary); margin-top:14px; min-height:18px; }
.style-feedback.is-error { color:var(--danger); }
.retry-style { padding:10px 0; color:var(--brand-deep); }
@media(max-width:600px) { .quick-styles { padding:16px; } .style-choices { gap:7px; } .style-miniature { height:96px; } .style-name { font-size:11px; margin-inline:3px; } .style-choices small { margin-inline:3px; } .style-autosave { font-size:10px; } }
</style>
