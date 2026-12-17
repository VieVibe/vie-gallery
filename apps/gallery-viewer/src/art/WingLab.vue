<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import { DEFAULT_WING_STUDY, WING_RANGES, decodeWingStudy, encodeWingStudy, type WingStudy } from '../scenes/wingStudy'
import type { InspectionLayer } from '../scenes/types'
import WingGlyph from './WingGlyph.vue'

const props = defineProps<{ settings: Required<WingStudy>; layer: InspectionLayer; original: boolean }>()
const emit = defineEmits<{ change: [WingStudy]; combined: [] }>()
const palettes = [
  { name:'蓝金', light:'#63c9ff', rim:'#ffc772' },
  { name:'暮紫', light:'#c899ff', rim:'#ff8ca0' },
  { name:'碧潮', light:'#44efc5', rim:'#f0f38b' },
  { name:'琥珀', light:'#ffad4c', rim:'#ef666b' }
]
const presets: Required<WingStudy>[] = [
  { yaw:-15, fold:28, curl:32, scale:110, density:75, glow:126, palette:1 },
  { yaw:16, fold:-22, curl:-34, scale:18, density:100, glow:140, palette:2 },
  { yaw:4, fold:12, curl:-37, scale:134, density:24, glow:85, palette:3 }
]
const controls = [
  { key:'yaw', name:'转角', unit:'°', hint:'绕身体的竖轴转动，侧看前后翼的距离。' },
  { key:'fold', name:'振翅角', unit:'°', hint:'向上折起双翼。侧过身看，翼尖会向镜头靠近。' },
  { key:'curl', name:'翼尖弯曲', unit:'°', hint:'固定翼根，沿翼展弯曲。切到线框能看清弧度。' },
  { key:'scale', name:'鳞片大小', unit:'%', hint:'缩到零，翅膀上的照片退去，金边和眼斑依然可见。' },
  { key:'density', name:'粒子密度', unit:'%', hint:'逐渐减少光点，翼膜和鳞片仍然留在原处。' },
  { key:'glow', name:'光丝亮度', unit:'%', hint:'只改变光点的亮度，留意翼脉上的高光。' }
] as const
type Control = typeof controls[number]
const hasLight = computed(() => props.layer === 'combined' || props.layer === 'material')
const visible = computed(() => controls.filter(({key}) => {
  if (key === 'yaw') return true
  if (key === 'fold' || key === 'curl') return props.layer !== 'coordinates'
  if (key === 'scale') return props.layer === 'combined'
  return hasLight.value
}))
const focus = shallowRef<Control>()
const feedback = ref('')
const code = computed(() => encodeWingStudy(props.settings))
const inputCode = ref('')
const outputCode = ref<HTMLInputElement>()
const hint = computed(() => {
  if (props.original) return '正在查看原样。下方保留了你的调整。'
  if (props.layer === 'coordinates') return '这里显示振翅前的坐标，只随转角改变。'
  if (props.layer === 'trajectories') return '蓝色尾迹显示当前光点中最多 840 个样本的漂移。'
  if (focus.value && visible.value.includes(focus.value)) return focus.value.hint
  if (!hasLight.value) return '改变振翅角和翼尖弯曲，观察同一张网格的折痕。'
  return '在固定开场帧上试一组样例，再微调翅膀和光线。'
})
function change(next: WingStudy) {
  feedback.value = ''
  emit('change', next)
}
function load(next: WingStudy) {
  focus.value = undefined
  emit('combined')
  change(next)
}
function adjust(control:Control, event:Event) {
  focus.value = control
  change({ ...props.settings, [control.key]: (event.target as HTMLInputElement).valueAsNumber })
}
function restore() {
  const settings = decodeWingStudy(inputCode.value)
  if (!settings) { feedback.value = '实验码无效或版本不支持。'; return }
  load(settings)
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
</script>

<template>
  <div class="lab">
    <div class="samples" role="group" aria-label="实验样例">
      <button v-for="sample in presets" :key="sample.palette"
        :aria-pressed="encodeWingStudy(sample) === code"
        :style="{ '--light': palettes[sample.palette].light, '--rim': palettes[sample.palette].rim }"
        @click="load(sample)">
        <WingGlyph layer="combined" />{{ palettes[sample.palette].name }}
      </button>
    </div>
    <p class="lab-hint" id="wing-control-hint">{{ hint }}</p>
    <label v-for="control in visible" :key="control.key">
      {{ control.name }}
      <input type="range" :aria-label="control.name" aria-describedby="wing-control-hint" :value="settings[control.key]"
        :min="WING_RANGES[control.key][0]" :max="WING_RANGES[control.key][1]"
        :disabled="control.key === 'glow' && settings.density === 0"
        :style="{ '--fill': ((settings[control.key]-WING_RANGES[control.key][0]) * 100 / (WING_RANGES[control.key][1]-WING_RANGES[control.key][0])) + '%' }"
        @focus="focus = control" @input="adjust(control, $event)">
      <output aria-hidden="true">{{ settings[control.key] }}{{ control.unit }}</output>
    </label>
    <div v-if="hasLight" class="tones" role="group" aria-label="翼面配色">
      <span>配色</span>
      <button v-for="(tone, i) in palettes" :key="tone.name" :aria-label="'配色' + tone.name"
        :title="tone.name" :aria-pressed="settings.palette === i"
        :style="{ '--light': tone.light, '--rim': tone.rim }" @click="change({ ...settings, palette:i })">
        <span></span>
      </button>
      <span class="value">{{ palettes[settings.palette].name }}</span>
    </div>
    <div class="lab-tools">
      <button class="reset" @click="load(DEFAULT_WING_STUDY)">重置</button>
      <details>
        <summary>实验码与重置</summary>
        <div class="row">
          <input ref="outputCode" aria-label="当前实验码" readonly :value="code">
          <button @click="copyCode">复制</button>
        </div>
        <form class="row" @submit.prevent="restore">
          <input v-model="inputCode" aria-label="输入实验码" placeholder="粘贴实验码" maxlength="48" spellcheck="false">
          <button type="submit">载入</button>
        </form>
        <p v-if="feedback" role="status">{{ feedback }}</p>
      </details>
    </div>
  </div>
</template>

<style scoped>
.lab { font-size:13px; --sky:#93dffb }
.samples { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:8px; margin-top:20px }
button,summary { font:inherit; color:inherit; background:none; border:none; cursor:pointer; min-height:40px; padding:0 }
.samples button { display:flex; align-items:center; justify-content:center; gap:7px;
  color:var(--light); border:1px solid #c1dce530; border-radius:8px; min-height:52px;
  background:linear-gradient(120deg,color-mix(in srgb,var(--light) 13%,transparent),transparent 85%) }
.samples button[aria-pressed=true],.samples button:hover { border-color:var(--light) }
.samples svg { width:31px; filter:drop-shadow(0 0 5px var(--light)) }
.samples button:nth-child(1) svg { transform:scaleX(.76) rotate(-16deg) }
.samples button:nth-child(2) svg { transform:rotate(13deg) }
button:focus-visible,input:focus-visible,summary:focus-visible { outline:2px solid var(--gold); outline-offset:1px }
p { color:#c1d5df; line-height:1.7; margin:10px 0 }
.lab-hint { min-height:3.4em; margin:15px 0 3px }
label,.tones { display:grid; grid-template-columns:5em 1fr 4em; gap:7px; align-items:center; min-height:42px }
output,.value { text-align:right; color:var(--gold); font-variant-numeric:tabular-nums }
input { color:inherit; min-width:0 }
input[type=range] { appearance:none; background:transparent; width:100%; height:36px; margin:0; cursor:pointer; touch-action:pan-y;
  --track:linear-gradient(90deg,var(--sky) var(--fill),#a6c1d046 var(--fill)) }
input[type=range]::-webkit-slider-runnable-track { height:2px; background:var(--track) }
input[type=range]::-moz-range-track { height:2px; background:var(--track) }
input[type=range]::-webkit-slider-thumb { appearance:none; width:13px; height:13px; border-radius:50%;
  background:#e4f9ff; box-shadow:0 0 12px #7ad8ff83; margin-top:-5.5px }
input[type=range]::-moz-range-thumb { width:13px; height:13px; border-radius:50%; background:#e4f9ff; border:0 }
label:has(:disabled) { opacity:.5 }
.tones { grid-template-columns:5em repeat(4,1fr) 4em }
.tones button { display:grid; place-items:center }
.tones button span { width:22px; height:22px; background:linear-gradient(135deg,var(--light) 48%,var(--rim)); border-radius:50% }
.tones button[aria-pressed=true] span { outline:1px solid #fff3d9; outline-offset:3px }
.lab-tools { position:relative; border-top:1px solid #bad6df38; margin-top:14px }
.reset { position:absolute; top:0; right:0; width:48px; color:var(--gold) }
summary { width:max-content; line-height:40px; color:#bdcfde }
.row { display:flex; gap:6px; margin-top:5px }
.row input { flex:1; padding:6px; font:12px var(--font-mono); background:#050c13; border:1px solid #ffffff38; border-radius:5px }
.row button { padding:0 10px }
@media(max-height:720px), (max-width:1050px), (orientation:portrait) {
  .lab { font-size:12px }
  .samples { margin-top:6px; gap:4px }
  .samples button { min-height:38px; gap:4px }
  .samples svg { width:21px }
  .lab-hint { margin:6px 0 2px }
  label,.tones { min-height:35px; gap:4px }
  .lab-tools { margin-top:4px }
}
@media(max-width:700px), (max-height:480px) {
  .tones { grid-template-columns:4em repeat(4,1fr) 3em }
  .tones button span { width:18px; height:18px }
  .lab-hint { font-size:11px }
}
</style>
