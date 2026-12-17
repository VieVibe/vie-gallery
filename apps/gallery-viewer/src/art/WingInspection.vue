<script setup lang="ts">
import { computed, ref, nextTick, onBeforeUnmount, onMounted, watch } from 'vue'
import type { InspectionLayer } from '../scenes/types'
import { decodeWingStudy, DEFAULT_WING_STUDY, encodeWingStudy, type WingStudy } from '../scenes/wingStudy'

import { layers, explain } from './wingGuide'
import Icon from '../components/Icon.vue'
import WingGlyph from './WingGlyph.vue'
import type { FrameStats } from './useArtwork'
import type { WingEvidence } from '../scenes/WingAnatomy'

const props = defineProps<{ layer: InspectionLayer; reduced:boolean; evidence?:WingEvidence; stats?:FrameStats; split:number | null }>()
const emit = defineEmits<{ layer: [InspectionLayer, boolean]; study: [WingStudy | null]; compare: [number | null]; close: [] }>()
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
let previousLayer: InspectionLayer = 'combined'
function toggleStudy() {
  showDetails(false)
  active.value = !active.value
  if (active.value) {
    previousLayer = props.layer
    emit('layer', 'combined', false)
    apply({ ...DEFAULT_WING_STUDY })
  } else {
    feedback.value = ''
    emit('study', null)
    emit('layer', previousLayer, false)
  }
}
const comparing = computed(() => props.split !== null)
function toggleCompare() {
  stop()
  emit('compare', comparing.value ? null : 50)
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
  emit('compare', null)
  showDetails(false)
  if (index.value === layers.length-1) emit('layer','combined',false)
  touring.value = true
  advance()
}
async function showDetails(show:boolean) {
  stop()
  technical.value = show
  await nextTick()
  body.value?.scrollTo(0,0)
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
    <div v-if="split !== null" class="comparison">
      <div class="legend" aria-hidden="true">
        <span :class="{ hidden: split < 22 }">最终画面</span>
        <span :class="{ hidden: split > 78 }">{{ current.label }}</span>
      </div>
      <input type="range" aria-label="对照分界" min="0" max="100" :value="split"
        :aria-valuetext="`左侧最终画面，右侧${current.name}，分界在 ${split}%`"
        @input="emit('compare', Number(($event.target as HTMLInputElement).value))">
      <div class="rule" aria-hidden="true"><span><svg width="24" height="16" viewBox="0 0 24 16">
        <path d="M8 3 3 8l5 5m8-10 5 5-5 5" stroke="currentColor" fill="none" stroke-width="1.5" />
      </svg></span></div>
    </div>
    <section>
      <header>
        <h2 id="inspector-title">解构作品</h2>
        <span class="folio">0{{ index + 1 }} / 06</span>
        <button autofocus aria-label="返回作品" @click="dialog?.close()"><Icon name="x" :size="17" />返回作品</button>
      </header>
      <div ref="body" class="body">
        <div class="layers" role="group" aria-label="生成过程">
          <button v-for="(item,i) in layers" :key="item.id" :aria-pressed="layer === item.id"
            :aria-label="item.name" :title="item.name" @click="choose(i)">
            <WingGlyph :layer="item.id" />{{ item.label }}
          </button>
        </div>
        <template v-if="!active">
          <div v-if="!technical" class="caption" aria-live="polite">
            <div class="caption-heading">
              <h3 :key="current.id">{{ current.title }}</h3>
              <button v-if="!reduced" :aria-pressed="touring" @click="tour">
                <Icon :name="touring ? 'pause' : index === 5 ? 'refresh' : 'play'" :size="15" />
                {{ touring ? '暂停解构' : index === 5 ? '重看解构' : '继续解构' }}
              </button>
            </div>
            <p class="explanation">{{ current.text }}</p>
          </div>
          <div class="actions">
            <button v-if="index" class="compare" :aria-pressed="comparing" @click="toggleCompare">
              <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" stroke="currentColor" fill="none">
                <path d="M8 0v16M6 2H1v12h5M10 2h5v12h-5" />
              </svg>同帧对照
            </button>
            <button :aria-expanded="technical" aria-controls="tech" @click="showDetails(!technical)">{{ technical ? '收起实现' : '技术实现' }}</button>
            <button class="experiment-toggle" aria-label="打开参数实验" :aria-expanded="active" aria-controls="wing-study" @click="toggleStudy">参数实验</button>
          </div>
          <div v-if="technical && details" id="tech">
            <h4>{{ current.name }} · 数学原理</h4>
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
              <p>计数取本层最近一次重绘，含背景。CPU 提交时间因设备而异，无法据此推算 GPU 耗时或持续帧率。{{ comparing ? '开启或转屏时还计入了一次成片绘制与拷贝的时间。' : '' }}</p>
            </template>
          </div>
        </template>
        <button v-else class="experiment-toggle" aria-expanded="true" aria-controls="wing-study" @click="toggleStudy">回到观看帧</button>
      <div v-if="active" id="wing-study" class="study">
        <p class="explanation">实验使用固定开场帧，返回时恢复刚才的{{ layers.find(item => item.id === previousLayer)?.label }}。</p>
        <p v-if="index > 1" class="hint">这一层没有光丝，切到成片或材质可看亮度变化。</p>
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
.inspector {
  --gold:#efce94;
  position:fixed; inset:0; width:100%; height:100%; max-width:none; max-height:none;
  margin:0; padding:0; border:0; border-radius:0; overflow:hidden; color:#f9f6ee; background:transparent;
}
.inspector::backdrop { background:linear-gradient(90deg,#030911f2, #04101aca 22%, transparent 45%) }
section { position:absolute; top:50%; left:5vw; transform:translateY(-50%);
  width:min(380px,28vw); display:flex; flex-direction:column; max-height:90dvh }
header,.caption-heading { display:flex; align-items:center; gap:10px }
header { padding-block:6px 12px; border-bottom:1px solid #dbf5ff40 }
header button,.caption-heading button { color:#bdd2db; margin-left:auto; white-space:nowrap }
h2,p,h3,h4,pre,dl,dd { margin:0 }
h2,h3 { font:400 24px/1.4 var(--font-serif); letter-spacing:.07em }
h2 { font-size:18px; color:var(--gold) }
.folio { font:12px var(--font-mono); color:#a2bdcc }
.body { overflow-y:auto; overscroll-behavior:contain; scrollbar-width:thin; padding:12px 4px 10px; margin-inline:-4px }
button { display:flex; gap:5px; align-items:center; justify-content:center; border:0; color:inherit;
  background:none; min-height:40px; padding:0; cursor:pointer; font:inherit; font-size:13px }
button:hover { color:var(--gold) }
button:focus-visible,input:focus-visible,summary:focus-visible { outline:2px solid var(--gold); outline-offset:1px }
.layers { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:5px 10px }
.layers button { flex-direction:column; padding:12px 0; border-bottom:1px solid #a8dfef24; color:#b4cbd6; letter-spacing:.08em }
.layers svg { height:34px; color:#84bad2 }
.layers button:hover,.layers button[aria-pressed=true] { color:var(--gold); border-color:currentColor; background:linear-gradient(0deg,#eaba6117,transparent) }
.layers button:is(:hover,[aria-pressed=true]) svg { color:inherit }
.caption { margin:30px 0 22px }
.caption-heading { margin-bottom:8px }
p { font-size:14px; line-height:1.85; color:#c5d8e2; white-space:pre-line }
.caption p { min-height:5.55em; letter-spacing:.035em }
.actions { display:flex; gap:8px }
.technical .layers { margin-bottom:12px }
.technical .layers button { flex-direction:row; padding:0 }
.technical .layers svg { height:21px }
.actions button,.experiment-toggle { flex:1 1 auto; border:1px solid #b2d9e54d; border-radius:24px; padding:0 8px; white-space:nowrap }
.actions button:hover,.actions button[aria-expanded=true],.experiment-toggle:hover { border-color:var(--gold); color:var(--gold) }
.actions .compare { color:var(--gold); border-color:#efce94a6 }
.actions .compare[aria-pressed=true] { background:var(--gold); color:#171616 }
.hint { color:var(--gold) }
#tech { padding-bottom:12px }
#tech p { font-size:13px }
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
.comparison { position:absolute; left:var(--start); top:7%; width:var(--span); bottom:6%; color:var(--gold) }
.legend { display:grid; grid-template-columns:calc(var(--ratio) * 100%) 1fr; text-align:center; font-size:13px; letter-spacing:.1em; color:#f7eddd }
.legend span { text-shadow:0 1px 4px #041428 }
.legend .hidden { visibility:hidden }
.rule { position:fixed; top:10%; bottom:6%; left:var(--cut); width:1px; pointer-events:none;
  background:linear-gradient(transparent,#ffebc6 14% 86%,transparent) }
.rule span { position:absolute; top:90%; left:0; transform:translate(-50%,-50%); display:grid; place-items:center;
  width:40px; height:40px; border:1px solid #f4d39e; border-radius:50%; background:#091626e8 }
.comparison input { position:absolute; inset:0 -20px; width:calc(100% + 40px); height:100%; opacity:0;
  cursor:ew-resize; margin:0; appearance:none; touch-action:none }
.comparison input::-webkit-slider-thumb { appearance:none; width:40px; height:40px }
.comparison input::-moz-range-thumb { width:40px; height:40px; border:0 }
.comparison input:focus-visible + .rule span { outline:2px solid white; outline-offset:3px }
@media(prefers-reduced-motion:no-preference) {
  .layers button,.actions button { transition:color .2s,border-color .2s,background-color .2s }
  .caption h3 { animation:caption-in .45s ease-out }
  @keyframes caption-in { from { opacity:0; transform:translateY(4px) } }
}
@media(max-width:1280px) {
  section { left:3vw; width:30vw }
  h3 { font-size:20px }
  .actions { gap:4px }
  .actions button { padding:0 4px }
}
@media(max-width:1040px), (max-height:630px) {
  section { left:14px; width:min(35vw,314px); max-height:96dvh }
  h2,h3 { font-size:17px }
  header { padding:0 0 4px }
  .body { padding-block:6px }
  .layers { gap:2px 6px }
  .layers button { padding:6px 0; font-size:12px }
  .layers svg { height:23px }
  button { font-size:12px }
  .caption { margin:12px 0 }
  .caption-heading { gap:4px; margin:0 }
  .caption-heading button { font-size:11px; gap:2px }
  p { font-size:13px; line-height:1.6 }
  .caption p { min-height:0 }
}
@media(max-height:480px) and (orientation:landscape) {
  section { width:38vw; left:10px }
  .layers button { flex-direction:row; min-height:33px; padding:0 }
  .layers svg { width:18px }
  .caption { margin:5px 0 9px }
  .actions .compare svg,.folio { display:none }
  .actions button { min-height:35px }
  .caption p { font-size:12px }
  .rule span { width:32px; height:32px }
}
@media(max-aspect-ratio:1/1), (max-width:700px) and (min-height:551px) {
  .inspector::backdrop { background:linear-gradient(0deg,#030911 0 22%,transparent 53%) }
  section { inset:auto 0 0; width:100%; height:45dvh; max-height:none; transform:none; background:#06111cf5;
    padding:0 max(14px,5vw) env(safe-area-inset-bottom); border-top:1px solid #a0d7e44a }
  header { padding:4px 0 }
  .layers { grid-template-columns:repeat(6,minmax(0,1fr)); gap:4px }
  .layers button { padding:9px 0; font-size:12px }
  .layers svg { height:26px }
  .technical .layers,.expanded .layers { margin-bottom:5px }
  .technical .layers svg,.expanded .layers svg { display:none }
  .expanded .experiment-toggle { margin:0 0 4px; min-height:36px }
  .caption { margin:12px 0 16px }
  .caption p { min-height:0 }
  h3 { font-size:20px }
  .comparison { top:3%; bottom:45% }
  .rule { top:6%; bottom:45% }
  .rule span { width:32px; height:32px; top:91% }
  .legend { font-size:12px }
}
@media(max-height:715px) and (max-aspect-ratio:1/1), (max-width:700px) and (min-height:551px) and (max-height:715px) {
  section { padding-inline:12px }
  header { padding:0 }
  .layers button { padding:4px 0; gap:2px }
  .layers svg { height:21px }
  .caption { margin:4px 0 9px }
  .caption-heading button { min-height:35px }
  .caption p,.study p { font-size:12px }
  h3 { font-size:16px }
  .study { gap:4px; padding-top:4px }
}
@media(min-width:650px) and (orientation:portrait) {
  section { height:34dvh }
  .layers svg { height:34px }
  .caption p { font-size:15px }
  .caption { margin:20px 0 }
  .actions { gap:12px }
  .comparison,.rule { bottom:34% }
}
</style>
