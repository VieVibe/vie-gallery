<script setup lang="ts">
import { computed, ref, nextTick, onBeforeUnmount, onMounted, watch } from 'vue'
import type { InspectionLayer } from '../scenes/types'
import { decodeWingStudy, DEFAULT_WING_STUDY, encodeWingStudy, type WingStudy } from '../scenes/wingStudy'

import { layers, explain } from './wingGuide'
import type { FrameStats } from './useArtwork'
import type { WingEvidence } from '../scenes/WingAnatomy'

const props = defineProps<{ layer: InspectionLayer; reduced:boolean; evidence?:WingEvidence; stats?:FrameStats }>()
const emit = defineEmits<{ layer: [InspectionLayer, boolean]; study: [WingStudy | null]; close: [] }>()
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
  showDetails(false)
  emit('layer','combined', false)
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
  stop()
  active.value = false
  feedback.value = ''
  importCode.value = ''
  emit('study', null)
  emit('close')
}
const index = computed(() => Math.max(0, layers.findIndex(item => item.id === props.layer)))
const current = computed(() => layers[index.value])
const details = computed(() => props.evidence && explain(props.layer, props.evidence))
const touring = ref(false)
const technical = ref(false)
const body = ref<HTMLElement>()
const actions = ref<HTMLElement>()
let timer: number | undefined

function stop() {
  window.clearTimeout(timer)
  touring.value = false
}
function choose(at:number) {
  stop()
  emit('layer',layers[at].id, !active.value)
  body.value?.scrollTo(0,0)
}
function advance() {
  window.clearTimeout(timer)
  if (!touring.value || document.hidden) return
  timer = window.setTimeout(() => {
    if (!touring.value || document.hidden) return
    const next = index.value + 1
    if (next < layers.length) emit('layer', layers[next].id, true)
    if (next >= layers.length - 1) stop()
    else advance()
  }, index.value === 0 ? 2800 : 5400)
}
function tour() {
  if (touring.value) return stop()
  showDetails(false)
  if (index.value === layers.length-1) emit('layer','combined',false)
  touring.value = true
  advance()
}
async function showDetails(show:boolean) {
  stop()
  technical.value = show
  await nextTick()
  if (show) actions.value?.scrollIntoView({ block: 'start' })
  else body.value?.scrollTo(0,0)
}
function key(event: KeyboardEvent) {
  if (event.target instanceof HTMLInputElement) return
  if (!['ArrowRight','ArrowLeft'].includes(event.key)) return
  event.preventDefault()
  choose((index.value + (event.key === 'ArrowRight' ? 1 : layers.length - 1)) % layers.length)
}
function open() {
  if (!dialog.value || dialog.value.open) return false
  dialog.value.showModal()
  technical.value = false
  body.value?.scrollTo(0,0)
  settings.value = { ...DEFAULT_WING_STUDY }
  if (!props.reduced) tour()
  return true
}
watch(() => props.reduced, value => { if (value) stop() })
onMounted(() => document.addEventListener('visibilitychange', advance))
onBeforeUnmount(() => { stop(); document.removeEventListener('visibilitychange', advance) })
defineExpose({ open })
</script>

<template>
  <dialog ref="dialog" class="inspector" aria-labelledby="inspector-title"
    :class="{ expanded: active, technical }" @close="close" @keydown="key" @click.self="dialog?.close()">
    <section>
      <header>
        <h2 id="inspector-title">解构作品</h2>
        <span class="folio">0{{ index + 1 }} / 06</span>
        <button autofocus aria-label="返回作品" @click="dialog?.close()">返回作品 ↗</button>
      </header>
      <div ref="body" class="body">
        <div class="layers" role="group" aria-label="生成过程">
          <button v-for="(item,i) in layers" :key="item.id" :aria-pressed="layer === item.id"
            :aria-label="item.name" @click="choose(i)"><span aria-hidden="true">0{{i+1}}</span>{{ item.name }}</button>
        </div>
        <template v-if="!active">
          <div class="caption" aria-live="polite">
            <h3>{{ current.title }}</h3>
            <p class="explanation">{{ current.text }}</p>
          </div>
          <div ref="actions" class="actions">
            <button v-if="!reduced" :aria-pressed="touring" @click="tour">{{ touring ? '暂停解构' : index === 5 ? '重看解构' : '继续解构' }}</button>
            <button :aria-expanded="technical" aria-controls="tech" @click="showDetails(!technical)">{{ technical ? '收起实现' : '技术实现' }}</button>
            <button class="experiment-toggle" :aria-expanded="active" aria-controls="wing-study" @click="toggleStudy">打开参数实验</button>
          </div>
          <div v-if="technical && details" id="tech">
            <h4>数学原理</h4>
            <p class="formula">{{ details.equation }}</p>
            <p>{{ details.math }}</p>
            <h4>{{ details.source }}</h4>
            <pre><code>{{ details.code }}</code></pre>
            <h4>工程取舍</h4>
            <p>{{ details.tradeoff }}</p>
            <template v-if="stats">
              <h4>当前帧 · 性能数据</h4>
              <dl>
                <div><dt>绘制调用</dt><dd>{{ stats.drawCalls }}</dd></div>
                <div><dt>三角形</dt><dd>{{ stats.triangles }}</dd></div>
                <div><dt>点</dt><dd>{{ stats.points }}</dd></div>
                <div><dt>线段</dt><dd>{{ stats.lines }}</dd></div>
              </dl>
              <p>CPU 提交 {{ stats.cpuRenderMs.toFixed(2) }} ms · {{ stats.platform }} · {{ stats.width }}×{{ stats.height }} CSS px · {{ stats.quality }} 档 · 渲染倍率 {{ stats.pixelRatio }}</p>
              <p>当前本机，取最近一次完整重绘的引擎计数（含背景）。CPU 时间从场景更新计到发出绘制指令，不是 GPU 耗时或持续帧率。</p>
            </template>
          </div>
          <div v-else-if="details" class="preview">
            <p class="formula">{{ details.equation }}</p>
            <p class="source">{{ details.source }}</p>
            <code>{{ details.code.split('\n')[0] }}</code>
          </div>
          <p v-if="stats && !technical" class="summary">{{ stats.drawCalls }} 次绘制　/　{{ stats.triangles }} 三角形　/　{{ stats.lines }} 线段</p>
        </template>
        <button v-else class="experiment-toggle" aria-expanded="true" aria-controls="wing-study" @click="toggleStudy">回到观看帧</button>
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
      </div>
    </section>
  </dialog>
</template>

<style scoped>
.inspector { position:fixed; inset:50% auto auto clamp(12px,3.6vw,72px); transform:translateY(-50%); margin:0;
  width:min(376px,31vw); max-width:none; max-height:none; padding:0; overflow:hidden;
  color:#f7f0df; background:linear-gradient(120deg,#101e2af5,#061019ef); border:1px solid #c3e8ff29; border-radius:18px;
  box-shadow:0 10px 24px #01091359; --gold:#f0cc8d; color-scheme:dark; }
.inspector::backdrop { background:transparent }
section { display:flex; flex-direction:column; max-height:88dvh }
header { display:flex; align-items:center; gap:10px; padding:10px 17px 9px; border-bottom:1px solid #fffcf01c }
header button { margin-left:auto; color:#bfcfd8; border:0; padding-inline:0 }
h2, p, h3, h4, pre, dl, dd { margin:0 }
h2,h3 { font:400 20px var(--font-serif) }
h3 { margin-bottom:7px; letter-spacing:.04em }
.folio,.summary { font:11px var(--font-mono); color:var(--gold) }
.summary { color:#96b7c9; margin-top:12px; line-height:1.45 }
.body { overflow-y:auto; overscroll-behavior:contain; scrollbar-width:thin; padding:14px 17px 16px; }
.layers { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:5px }
button { color:inherit; background:none; border:1px solid #bfd8ef28; border-radius:8px;
  min-height:40px; padding:5px 7px; cursor:pointer; font:inherit; font-size:12px }
button:hover { background:#effaff10 }
.layers button { text-align:left; text-wrap:balance; display:flex; align-items:center; line-height:1.45; gap:7px }
.layers span { font:10px var(--font-mono); color:#84afc4; }
button[aria-pressed=true],button[aria-expanded=true],.actions button:nth-last-child(2) { color:#ffe1a6; border-color:#e9be7466; background:#eab9660f }
.layers button[aria-pressed=true] { border-color:#e9be74; background:#eab96618 }
button:focus-visible,input:focus-visible,summary:focus-visible { outline:2px solid var(--gold); outline-offset:1px }
.caption { margin:19px 0 15px; min-height:96px }
p { font-size:13px; line-height:1.7; color:#cadae4; white-space:pre-line }
.actions { display:flex; gap:5px }
.actions button { flex:1 1 auto; padding:3px; min-height:38px }
.preview { display:none }
.actions { scroll-margin-top:12px }
@media(min-width:1050px) and (min-height:670px) and (orientation:landscape) {
  .preview { display:grid; margin:14px 0 4px }
  .preview .source { font-size:11px; color:var(--gold); margin-bottom:4px }
  .preview code { font:11px/1.5 var(--font-mono); color:#98d7ea; overflow-wrap:anywhere }
}
h4 { margin:16px 0 7px; font-size:12px; font-weight:500; color:var(--gold); letter-spacing:.05em }
pre,.formula { font:12px/1.58 var(--font-mono); white-space:pre-wrap; overflow-wrap:anywhere;
  background:#010812aa; padding:10px; border-radius:8px; color:#9fe4fe; margin-bottom:8px }
dl { display:grid; grid-template-columns:repeat(4,1fr); padding-block:5px 8px; font-size:11px; color:#9eb9cb }
dd { font:16px var(--font-mono); color:#ffdb96; margin-top:5px }
dl ~ p { margin-top:6px; color:#a8bac7; font-size:12px }
.expanded .experiment-toggle { margin:8px 0 }
.study { display:grid; gap:8px; border-top:1px solid #ffffff26; padding-top:8px }
.study label { display:grid; grid-template-columns:1fr auto; gap:4px; color:#f7f0df; font-size:13px }
.study input { min-width:0; color:inherit; }
.study input[type=range] { grid-column:1/-1; width:100%; accent-color:#efce94 }
.study-code summary { cursor:pointer; font-size:13px; color:#efce94; padding-block:5px }
.study-code[open] .study-row { margin-top:6px }
.study-row { display:flex; gap:4px }
.study-row input { min-width:0; flex:1; padding:6px; font:12px var(--font-mono); background:#050c13; border:1px solid #ffffff38; border-radius:5px }
@media(max-width:1040px) {
  .inspector { width:min(310px,36vw); left:10px }
  .body { padding:10px }
  header { padding:6px 10px }
  .layers button { font-size:11px; padding:4px 5px; gap:3px }
  .caption { margin:10px 0 }
  h2, h3 { font-size:17px }
}
@media(max-aspect-ratio:1/1) {
  .inspector { inset:auto 0 0; width:100%; border-radius:18px 18px 0 0; transform:none; box-sizing:border-box }
  section { max-height:45dvh; padding-bottom:env(safe-area-inset-bottom) }
  .body { padding:6px 10px 14px }
  header { padding:2px 12px }
  .layers { grid-template-columns:repeat(3,minmax(0,1fr)); gap:4px }
  .layers button { text-align:center; justify-content:center; min-height:38px; padding:1px; font-size:11px; }
  .layers span,.summary,.study > .explanation { display:none }
  .caption { min-height:0; margin:8px 0 }
  h3 { margin-bottom:3px; font-size:16px }
  p { font-size:12px; line-height:1.52 }
  .expanded .layers { display:none }
  .expanded .experiment-toggle { margin:0 0 4px; min-height:32px }
  .study { gap:4px; padding-top:4px }
}
@media(max-height:420px) and (orientation:landscape) {
  .inspector { width:40vw }
  .layers span,.folio { display:none }
  section { max-height:96dvh }
  header { padding:2px 9px }
  .layers button { min-height:35px }
}
</style>
