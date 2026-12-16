<script setup lang="ts">
import { computed, ref } from 'vue'
import type { InspectionLayer } from '../scenes/types'
import { decodeWingStudy, DEFAULT_WING_STUDY, encodeWingStudy, type WingStudy } from '../scenes/wingStudy'

const props = defineProps<{ layer: InspectionLayer }>()
const emit = defineEmits<{ layer: [InspectionLayer]; study: [WingStudy | null]; close: [] }>()
const dialog = ref<HTMLDialogElement>()
const active = ref(false)
const settings = ref({ ...DEFAULT_WING_STUDY })
const importCode = ref('')
const feedback = ref('')
const outputCode = ref<HTMLInputElement>()
const code = computed(() => encodeWingStudy(settings.value))
function apply(next: WingStudy) {
  settings.value = next
  feedback.value = ''
  emit('study', next)
}
function toggleStudy() {
  active.value = !active.value
  if (active.value) apply({ ...DEFAULT_WING_STUDY })
  else { feedback.value = ''; emit('study', null) }
}
function restoreCode() {
  const next = decodeWingStudy(importCode.value)
  if (!next) { feedback.value = '实验码无效或版本不支持。'; return }
  apply(next)
  feedback.value = '已载入实验码。'
}
async function copyCode() {
  try {
    await navigator.clipboard.writeText(code.value)
    feedback.value = '已复制实验码。'
  } catch {
    outputCode.value?.select()
    feedback.value = '实验码已选中，可手动复制。'
  }
}
function close() {
  active.value = false
  feedback.value = ''
  importCode.value = ''
  emit('study', null)
  emit('close')
}
const layers = [
  { id: 'combined', name: '最终画面', detail: '照片、光丝和翼膜合成。切换视图只改变显示层，不改变相机和动画进度。' },
  { id: 'photos', name: '照片实例', detail: '每块照片共用几何，自有位置、旋转和缩放，铺出这一帧的形态。' },
  { id: 'filaments', name: '光丝', detail: 'GPU 在同一组移动锚点之间插值，让发光粒子沿翅膀的折痕排列。' },
  { id: 'wireframe', name: '线框', detail: '直接绘制翼膜的三角形边，观察同一组采样点怎样连成网格。' },
  { id: 'membrane', name: '翼膜结构', detail: '三角网连接同一组锚点，形成薄翼表面。不是所有幕次都有完整翼膜。' }
] as const
const current = computed(() => layers.find(item => item.id === props.layer) ?? layers[0])

function open() {
  if (!dialog.value || dialog.value.open) return false
  dialog.value.showModal()
  return true
}
defineExpose({ open })
</script>

<template>
  <dialog ref="dialog" class="inspector" aria-labelledby="inspector-title"
    :class="{ expanded: active }" @close="close" @click.self="dialog?.close()">
    <section>
      <header>
        <div>
          <p class="eyebrow">作品实验室 · 同帧</p>
          <h2 id="inspector-title">解构光翼</h2>
        </div>
        <button autofocus aria-label="返回作品" @click="dialog?.close()">返回作品</button>
      </header>
      <div class="layers" role="group" aria-label="画面分层">
        <button v-for="item in layers" :key="item.id" :aria-pressed="layer === item.id"
          @click="emit('layer', item.id)">{{ item.name }}</button>
      </div>
      <p class="explanation" aria-live="polite">{{ current.detail }}</p>
      <button class="experiment-toggle" :aria-expanded="active" aria-controls="wing-study" @click="toggleStudy">
        {{ active ? '回到观看帧' : '打开参数实验' }}
      </button>
      <div v-if="active" id="wing-study" class="study">
        <p class="explanation">固定使用光翼开场帧；不改变刚才的观看进度。</p>
        <label>转角 <output aria-hidden="true">{{ settings.yaw }}°</output>
          <input aria-label="转角" type="range" min="-30" max="30" step="1" :value="settings.yaw"
            @input="apply({ ...settings, yaw: Number(($event.target as HTMLInputElement).value) })">
        </label>
        <label>光丝亮度 <output aria-hidden="true">{{ settings.glow }}%</output>
          <input aria-label="光丝亮度" type="range" min="60" max="140" step="1" :value="settings.glow"
            @input="apply({ ...settings, glow: Number(($event.target as HTMLInputElement).value) })">
        </label>
        <details class="study-code">
          <summary>实验码与重置</summary>
          <div class="study-row">
          <input ref="outputCode" aria-label="当前实验码" readonly :value="code">
          <button @click="copyCode">复制</button>
          <button @click="apply({ ...DEFAULT_WING_STUDY })">重置</button>
        </div>
        <form class="study-row" @submit.prevent="restoreCode">
          <input v-model="importCode" aria-label="输入实验码" placeholder="输入其他实验码" maxlength="24">
          <button type="submit">载入</button>
        </form>
          <p v-if="feedback" class="explanation" role="status">{{ feedback }}</p>
        </details>
      </div>
    </section>
  </dialog>
</template>

<style scoped>
.inspector { position:fixed; inset:auto auto clamp(12px,7vh,80px) clamp(12px,4vw,84px); margin:0;
  width:min(388px,calc(100vw - 24px)); max-width:none; max-height:40dvh; padding:0;
  color:#f7f0df; background:#0b141ee8; border:1px solid #ffffff38; border-radius:16px }
.inspector::backdrop { background:transparent }
section { display:grid; gap:10px; padding:14px; }
header { display:flex; justify-content:space-between; align-items:center; gap:8px }
h2, p { margin:0 }
h2 { font:400 22px var(--font-serif) }
.eyebrow { font-size:11px; color:#efce94; letter-spacing:.12em; margin-bottom:3px }
.layers { display:grid; grid-template-columns:repeat(5,minmax(0,1fr)); gap:4px }
button { color:inherit; background:#ffffff0b; border:1px solid #ffffff25; border-radius:7px;
  min-height:44px; padding:4px; cursor:pointer; font:inherit; font-size:12px }
button[aria-pressed=true] { color:#fff1c7; background:#efce9426; border-color:#efce94 }
button:focus-visible { outline:2px solid #efce94; outline-offset:2px }
.explanation { font-size:13px; line-height:1.45; color:#e1d8c5 }
.experiment-toggle { justify-self:start; padding-inline:10px }
.expanded { max-height:76dvh }
.study { display:grid; gap:8px; border-top:1px solid #ffffff26; padding-top:8px }
.study label { display:grid; grid-template-columns:1fr auto; gap:4px; color:#f7f0df; font-size:13px }
.study input { min-width:0; color:inherit; }
.study input[type=range] { grid-column:1/-1; width:100%; accent-color:#efce94 }
.study-code { display:grid }
.study-code summary { cursor:pointer; font-size:13px; color:#efce94; padding-block:4px }
.study-code[open] .study-row { margin-top:6px }
.study-row { display:flex; gap:4px }
.study-row input { flex:1; padding:6px; font:12px var(--font-mono); background:#050c13; border:1px solid #ffffff38; border-radius:5px }
@media(max-width:540px) {
  .expanded { bottom:8px; max-height:44dvh }
  .expanded section { padding:8px; gap:5px }
  .expanded .layers button { min-height:34px; font-size:11px; padding:2px }
  .expanded > section > .explanation, .study > .explanation { display:none }
  .experiment-toggle { min-height:32px }
  .study { gap:4px; padding-top:5px }
}
@media(max-height:420px) {
  .inspector { max-height:58dvh; width:min(300px,calc(100vw - 24px)); }
  section { padding:8px; gap:5px }
  h2 { font-size:17px }
}
</style>
