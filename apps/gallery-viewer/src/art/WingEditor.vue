<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import Icon from '../components/Icon.vue'
import { wingName } from './wingCollection'
import type { WingContour } from '../scenes/types'
import { blank, columns, edgeIndex, handles, inks, projection, rows, sculpt, stroke, type Drawing, type Point } from './wingSculpt'

const props = defineProps<{ canvas: HTMLCanvasElement; fromCoordinates: boolean; reduced: boolean
  initial?: Drawing; save:(drawing:Drawing, launch:boolean)=>number }>()
const emit = defineEmits<{ render: [WingContour & { fold:number; curl:number }]; exit: []; release:[temporary?:Drawing] }>()
const views = ['轮廓','染色','成片','线框'] as const
const dialog = ref<HTMLDialogElement>()
const flightButton = ref<HTMLButtonElement>()
const draft = shallowRef(blank)
const saved = shallowRef<Drawing>()
const savedName = ref('')
const failed = shallowRef<Drawing>()
const saveFailed = computed(()=>failed.value===draft.value)
function keep(launch:boolean) {
  if (original.value || !changed.value || drag) return
  if (launch && saveFailed.value) {
    emit('release',draft.value)
    return
  }
  const id = props.save(draft.value,launch)
  if (!id) {
    failed.value = draft.value
    stop()
    return
  }
  failed.value = undefined
  saved.value = draft.value
  savedName.value = wingName(id)
  if (launch) emit('release')
}
const undoStack = shallowRef<Drawing[]>([]), redoStack = shallowRef<Drawing[]>([])
const selected = ref(1)
const ink = ref(0)
const view = ref<typeof views[number]>('轮廓')
const original = ref(false)
const flight = ref(false)
const folded = ref(false)
const preview = computed(() => flight.value || folded.value)
const shaped = computed(() => draft.value.offsets.some(d => Math.abs(d.x)+Math.abs(d.y) > 1e-5))
const changed = computed(() => shaped.value || draft.value.paint.some(Boolean))
const editable = computed(() => !original.value && !preview.value)
const grips = computed(() => editable.value && view.value==='轮廓')
const painting = computed(() => editable.value && view.value==='染色')
const brush = shallowRef<Point>()
const brushSize = ref(32)
const pulling = ref(false)
const hint = computed(() => {
  if (original.value) return '这是原作，点「看我的」回到刚才的创作。'
  if (saveFailed.value) return '浏览器无法保存。可重试，或仅在本次放飞。'
  if (saved.value===draft.value) return savedName.value+' 已保存在此浏览器。'
  if (view.value==='染色') return '在翅膀上涂画，两侧会长出一样的花纹。'
  if (view.value==='线框') return '沿着网格，看看翼缘如何牵动每一根翼脉。'
  if (view.value==='成片') return '放飞后回到作品里，试试按住它再松手。'
  if (shaped.value) return '虚线是原来的翼缘。再试试给鳞片染色。'
  return '拖动任意圆点，试试抬高翼尖，拉长尾翼。'
})

type Marker = Point & { index:number; left:boolean }
const overlay = shallowRef<{ points:Marker[]; outline:string; reference:string }>()
let baseline: Float32Array
let base: Point[]
let lens: ReturnType<typeof projection>
let dots: Point[] = []
const project: NonNullable<WingContour['project']> = (root,camera,anchors) => {
  if (!baseline) {
    baseline = Float32Array.from(anchors)
    base = Array.from({length:rows}, (_,row) => {
      const i = edgeIndex(row)*4
      return { x:baseline[i], y:baseline[i+1] }
    })
  }
  lens = projection(root,camera,props.canvas.getBoundingClientRect())
  if (painting.value) {
    dots = Array.from({length:rows*columns},(_,i)=>lens.screen(anchors,i))
    return
  }
  const line = (data:ArrayLike<number>) => [false,true].map(left => Array.from({length:rows},(_,row)=>{
    const p = lens.screen(data,edgeIndex(row,left))
    return (row ? 'L' : 'M') + p.x.toFixed(2)+' '+p.y.toFixed(2)
  }).join(' ')).join(' ')
  overlay.value = {
    points:[false,true].flatMap(left=>handles.map(({row},index)=>({
      ...lens.screen(anchors,edgeIndex(row,left)), index,left
    }))),
    outline:line(anchors), reference:line(baseline)
  }
}

// A front view keeps the grip under the pointer and leaves headroom for long tails.
// Flight uses this study's own clock and camera framing, never the paused artwork's.
let elapsed = 0, animation = 0
const target = shallowRef<Point>()
let drift = {x:0,y:0}, bank = 0, approach = 0
const pose: NonNullable<WingContour['pose']> = (root,camera,width,height) => {
  const portrait = width<=height || (width<=700 && height>550)
  const half = camera.position.z*Math.tan(camera.fov*Math.PI/360)
  const scale = portrait ? Math.min(.057*width,.039*height) : Math.min(.037*width,.067*height)
  root.scale.setScalar(2*half*scale/height)
  root.rotation.set(0,0,0)
  root.position.set(portrait ? 0 : .31*half*camera.aspect,portrait ? .28*half : 0,0)
  brushSize.value = Math.max(17,scale*.76)
  if (!flight.value) return
  const launch = 1-Math.exp(-elapsed*3)
  const travel = .82-.28*approach
  root.scale.multiplyScalar(1+(travel-1)*launch)
  root.rotation.set(.18*launch,bank+.18*Math.sin(elapsed*1.8),-.5*bank+.1*Math.sin(elapsed*2.6))
  root.position.set(half*camera.aspect*((portrait ? 0 : .31)*(1-launch) + drift.x),
    half*(drift.y+.035*Math.sin(elapsed*4.8)+(portrait ? .28 : 0)*(1-launch)+.12*launch),0)
}
function render() {
  const shape = original.value ? blank : draft.value
  const phase = elapsed*7.6 + .55*Math.sin(elapsed*3.8)
  const lift = Math.min(1,elapsed*3)
  emit('render',{
    ...shape, pose, time:flight.value ? elapsed : 0,
    fold:flight.value ? lift*(-22+27*Math.cos(phase)) : folded.value ? -44 : 0,
    curl:flight.value ? lift*20*Math.sin(phase) : 0,
    wireframe:!preview.value && view.value==='线框', project:preview.value ? undefined : project
  })
}
function remember(before:Drawing) {
  if (before===draft.value) return
  undoStack.value = [...undoStack.value.slice(-39),before]
  redoStack.value = []
}
function history(back:boolean) {
  if (!editable.value || drag) return
  const [from,to] = back ? [undoStack,redoStack] : [redoStack,undoStack]
  if (!from.value.length) return
  to.value = [...to.value,draft.value]
  draft.value = from.value[from.value.length-1]
  from.value = from.value.slice(0,-1)
  render()
}
function reset() {
  const before = draft.value
  draft.value = blank
  remember(before)
  render()
}
function shift(start:Drawing, marker:Marker, dx:number, dy:number) {
  const {left,index} = marker
  const row = handles[index].row, i = edgeIndex(row,left)
  const p = lens.local({x:marker.x+dx,y:marker.y+dy},baseline,i,left)
  const requested = {x:Math.abs(baseline[4*i])+(p.x-baseline[4*i])*(left?-1:1), y:base[row].y+p.y-baseline[4*i+1]}
  const offsets = sculpt(base,start.offsets,index,requested)
  draft.value = {...start,offsets}
  render()
}
function nudge(e:KeyboardEvent, marker:Marker) {
  if (drag || !grips.value || !e.key.startsWith('Arrow')) return
  e.preventDefault()
  selected.value = marker.index
  const before = draft.value
  const step = e.shiftKey ? 12 : 3
  shift(before,marker,e.key==='ArrowRight'?step:e.key==='ArrowLeft'?-step:0,
    e.key==='ArrowDown'?step:e.key==='ArrowUp'?-step:0)
  remember(before)
}

let drag: { id:number; start:Drawing; origin:Point; last:Point; marker?:Marker; target:HTMLElement } | undefined
const pointer = (e:PointerEvent) => ({x:e.clientX,y:e.clientY})
function grab(e:PointerEvent, marker?:Marker) {
  if (e.button!==0 || !e.isPrimary || drag || !editable.value) return
  const target = e.currentTarget as HTMLElement
  if (marker && overlay.value) {
    // Small screens may overlap the invisible touch margins. Pick the closest centre.
    const distance = (p:Point)=>Math.hypot(e.clientX-p.x,e.clientY-p.y)
    marker = overlay.value.points.reduce((a,b)=>distance(a)<=distance(b)?a:b,marker)
    selected.value = marker.index
  }
  target.setPointerCapture(e.pointerId)
  pulling.value = true
  drag = {id:e.pointerId, origin:pointer(e), last:pointer(e), start:draft.value, marker, target}
  if (!marker) pull(e)
}
function pull(e:PointerEvent) {
  const p = pointer(e)
  if (painting.value) brush.value = p
  if (drag?.id!==e.pointerId) return
  if (drag.marker) {
    const dx = p.x-drag.origin.x, dy = p.y-drag.origin.y
    if (Math.abs(dx)+Math.abs(dy) < .5) {
      if (draft.value!==drag.start) { draft.value=drag.start; render() }
    } else shift(drag.start,drag.marker,dx,dy)
  } else {
    const paint = stroke(draft.value.paint,dots,drag.last,p,brushSize.value,inks[ink.value].rgb)
    if (paint!==draft.value.paint) { draft.value = {...draft.value,paint}; render() }
  }
  drag.last = p
}
function release(e:PointerEvent) {
  if (drag?.id!==e.pointerId) return
  pull(e)
  remember(drag.start)
  drag = undefined
  pulling.value = false
  if (e.pointerType!=='mouse') brush.value = undefined
}
function cancel(e?:PointerEvent) {
  if (!drag || (e && e.pointerId!==drag.id)) return
  const {start,id,target} = drag
  drag = undefined
  pulling.value = false
  brush.value = undefined
  if (target.hasPointerCapture(id)) target.releasePointerCapture(id)
  draft.value = start
  render()
}
function secondPointer(e:PointerEvent) {
  if (drag && e.pointerId!==drag.id) cancel()
}
function compare() {
  original.value = !original.value
  render()
}
function stop() {
  if (!preview.value) return
  cancelAnimationFrame(animation)
  folded.value = flight.value = false
  target.value = undefined
  render()
  void nextTick(()=>flightButton.value?.focus({preventScroll:true}))
}
function fly() {
  if (preview.value) { stop(); return }
  if (!changed.value || original.value) return
  if (props.reduced) {
    folded.value = true
    render()
    return
  }
  flight.value = true
  elapsed = bank = approach = 0
  drift = { x:0, y:0 }
  let last = performance.now()
  function frame(now:number) {
    const dt = Math.max(0,Math.min(.08,(now-last)/1000))
    last = now
    elapsed += dt
    const p = target.value
    const x = p ? Math.max(-.46,Math.min(.46,2*p.x/innerWidth-1)) : .09*Math.sin(elapsed*1.6)
    const y = p ? Math.max(-.4,Math.min(.34,.88-2*p.y/innerHeight)) : .06*Math.sin(elapsed*2)
    const ease = 1-Math.exp(-dt*3.3)
    approach += (Number(!!p)-approach)*ease
    bank += (Math.max(-.65,Math.min(.65,1.8*(x-drift.x)))-bank)*ease
    drift.x += (x-drift.x)*ease
    drift.y += (y-drift.y)*ease
    render()
    animation = requestAnimationFrame(frame)
  }
  animation = requestAnimationFrame(frame)
}
function escape() {
  if (drag) cancel()
  else if (preview.value) stop()
  else if (original.value) compare()
  else exit()
}
function exit() {
  cancelAnimationFrame(animation)
  dialog.value?.close()
  emit('exit')
}
function interrupt() {
  cancel()
  stop()
}
watch(()=>props.reduced, interrupt)
const listeners = new AbortController()
onMounted(()=>{
  dialog.value!.showModal()
  // Capture the unedited membrane for picking and comparison before restoring
  // the selected design. Both passes finish before the first visible draw.
  render()
  if (props.initial) {
    draft.value = props.initial
    render()
  }
  const signal = listeners.signal
  document.addEventListener('visibilitychange',interrupt,{signal})
  window.addEventListener('pagehide',interrupt,{signal})
  window.addEventListener('resize',interrupt,{signal})
  window.addEventListener('blur',interrupt,{signal})
  window.addEventListener('pointerdown',secondPointer,{capture:true,signal})
})
onBeforeUnmount(()=>{
  listeners.abort()
  cancelAnimationFrame(animation)
})
</script>

<template>
  <dialog ref="dialog" aria-label="改一道翼缘" class="atelier" :class="{ preview, pulling }"
    @cancel.prevent="escape" @keydown.ctrl.z.prevent="history(!$event.shiftKey)" @keydown.meta.z.prevent="history(!$event.shiftKey)">
    <button class="back" @click="exit">
      <Icon name="arrow-right" :size="17" />{{ fromCoordinates ? '返回坐标' : '返回作品' }}
    </button>
    <button v-if="!preview" class="save" :disabled="!editable || !changed || saved===draft" @click="keep(false)">
      {{ saved===draft ? '已保存' : saveFailed ? '重试保存' : '保存' }}
    </button>
    <div v-if="overlay && grips" class="guides">
      <svg width="100%" height="100%" fill="none" aria-hidden="true">
        <path v-if="shaped" :d="overlay.reference" stroke="#daf4ff" stroke-width="1.4" stroke-dasharray="4 5"/>
        <path :d="overlay.outline" stroke="#ffe5ac" stroke-width="1.4" stroke-linejoin="round"/>
      </svg>
      <button v-for="(p,i) in overlay.points" :key="i" class="anchor" :class="{ mirrored:p.left }"
        :aria-label="(p.left?'调整左侧':'调整')+handles[p.index].name" :aria-pressed="selected===p.index"
        :style="{left:p.x+'px',top:p.y+'px'}"
        @pointerdown="grab($event,p)" @pointermove="pull" @pointerup="release"
        @pointercancel="cancel" @lostpointercapture="cancel" @keydown="nudge($event,p)" @focus="selected=p.index">
        <span></span>
      </button>
    </div>
    <div v-if="painting" class="paint" @pointerdown="grab($event)" @pointermove="pull" @pointerup="release"
      @pointercancel="cancel" @lostpointercapture="cancel" @pointerleave="brush=undefined">
      <i v-if="brush" :style="{left:brush.x+'px',top:brush.y+'px',width:2*brushSize+'px','--ink':inks[ink].color}"></i>
    </div>
    <div v-if="flight" class="air" @pointerdown="target=pointer($event)" @pointermove="target=pointer($event)">
      <i v-if="target" :style="{left:target.x+'px',top:target.y+'px'}"></i>
    </div>
    <section v-if="!preview">
      <h2>改一道翼缘</h2>
      <p class="sub">放飞时自动保存到此浏览器</p>
      <div class="tabs" role="group" aria-label="创作与观察">
        <button v-for="name in views" :key="name" :aria-pressed="view===name"
          @click="view=name; brush=undefined; render()">{{ name }}</button>
      </div>
      <div v-if="painting" class="palette" role="group" aria-label="鳞片颜色">
        <button v-for="(swatch,i) in inks" :key="i" :aria-label="swatch.name" :title="swatch.name"
          :aria-pressed="ink===i" @click="ink=i">
          <i v-if="swatch.rgb" :style="{'--ink':swatch.color}"></i>
          <svg v-else viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
            <path d="m3 14 11-11q1-1 2 0l5 5q1 1 0 2L11 20H8l-5-4q-1-1 0-2ZM7 10l7 7m-5 3h13"/>
          </svg>
        </button>
      </div>
      <div v-else-if="grips && overlay" class="part">
        <svg viewBox="0 0 44 36" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true">
          <path d="M3 32C5 14 15 7 40 4Q32 27 3 32Z" />
          <circle cx="40" cy="4" r="3" fill="currentColor"/>
          <circle cx="3" cy="32" r="2" fill="currentColor"/>
        </svg>
        {{ handles[selected].name }}
        <details :key="selected">
          <summary>锚点 #{{ edgeIndex(handles[selected].row) }}</summary>
          <p>{{ (base[handles[selected].row].x+draft.offsets[handles[selected].row].x).toFixed(2) }}，
            {{ (base[handles[selected].row].y+draft.offsets[handles[selected].row].y).toFixed(2) }}</p>
        </details>
      </div>
      <div v-else class="part">{{ original ? '原作' : changed ? '我的光翼' : '初始光翼' }}</div>
      <p class="hint" role="status">{{ hint }}</p>
      <div class="history">
        <button :disabled="!editable || !undoStack.length" @click="history(true)">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10h10a6 6 0 0 1 0 12H8M10 4l-6 6 6 6"/></svg>撤销</button>
        <button :disabled="!editable || !redoStack.length" @click="history(false)">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 10H10a6 6 0 0 0 0 12h6M14 4l6 6-6 6"/></svg>重做</button>
        <button :disabled="!editable || !changed" @click="reset">重置</button>
      </div>
    </section>
    <footer>
      <p v-if="flight" class="follow">移动指尖，引它飞向你</p>
      <button v-if="!preview" class="compare" :disabled="!changed" @click="compare">
        <Icon name="eye" :size="17"/>{{ original ? '看我的' : '看原作' }}
      </button>
      <button ref="flightButton" class="trial" :disabled="!changed || original" @click="fly">
        <Icon :name="flight ? 'pause' : 'memory-life'" :size="18"/>
        {{ flight ? '继续创作' : folded ? '看展开' : reduced ? '看折翼' : '试飞' }}
      </button>
      <button class="fly" :disabled="!changed || original" @click="keep(true)">
        {{ saveFailed ? '仅放飞' : '放飞' }}<Icon name="arrow-right" :size="16"/>
      </button>
    </footer>
  </dialog>
</template>

<style scoped>
.atelier {
  position:fixed; inset:0; width:100%; height:100%; max-width:none; max-height:none;
  border:0; background:transparent; color:#fffaf1; overflow:hidden; padding:0; margin:0;
  --gold:#efce94; --ice:#92dcff; --side:6vw; --width:min(26vw,352px);
  --row:48px; --gap:20px; font:14px/1.5 var(--font-sans)
}
.atelier::backdrop { background:linear-gradient(90deg,#030913ef,#031021aa 24%,transparent 42%) }
.atelier.preview::backdrop { background:transparent }
h2,p { margin:0 }
button,summary { font:inherit; cursor:pointer; color:inherit; background:none; border:0; padding:0; touch-action:manipulation }
button { min-height:var(--row); display:flex; align-items:center; justify-content:center; gap:8px }
button:hover:not(:disabled),summary:hover { color:var(--gold) }
button:disabled { cursor:default; opacity:.4 }
button:focus-visible,summary:focus-visible { outline:2px solid var(--ice); outline-offset:1px }
.back,.save { position:absolute; left:var(--side); top:max(16px,4vh,env(safe-area-inset-top)); z-index:2; color:#e2ded6 }
.save { left:calc(var(--side) + var(--width) - 64px); min-width:64px; color:var(--gold); text-shadow:0 1px 5px #021121 }
.back svg { transform:rotate(180deg) }
section,footer { position:absolute; width:var(--width); left:var(--side) }
section { top:47%; transform:translateY(-50%); padding:3px; margin-left:-3px; box-sizing:content-box }
footer { top:calc(47% + 184px); display:flex; gap:12px }
footer button { flex:1; border:1px solid #f2dab570; border-radius:40px }
footer .fly { background:#f3d7a5; border:0; color:#181914; font-weight:600 }
footer .fly:hover:not(:disabled) { color:#161109; background:#ffebc5 }
.preview footer { left:50%; transform:translateX(-50%); top:auto; bottom:max(10px,4vh,env(safe-area-inset-bottom)); width:min(86vw,300px);
  white-space:nowrap; align-items:center; flex-wrap:wrap; text-shadow:0 1px 5px #031021 }
.preview .trial { background:#021121b0 }
.follow { flex-basis:100%; text-align:center }
footer button { white-space:nowrap }
@media (max-width:960px) and (orientation:landscape) {
  footer button { gap:2px }
  footer button .vie-icon { display:none }
}
h2 { font:400 clamp(26px,2.65vw,42px)/1.4 var(--font-serif); letter-spacing:.1em }
.sub { margin-top:5px; font-size:12px; letter-spacing:.08em; color:#abc0cc }
.tabs,.part,.history,.palette { display:flex; align-items:center }
.tabs { margin:calc(var(--gap)*1.4) 0 var(--gap); border-bottom:1px solid #9fcad636 }
.tabs button { flex:1; color:#a6c1d1; border-bottom:2px solid transparent; letter-spacing:.1em; border-radius:0 }
.tabs button[aria-pressed=true] { color:var(--gold); border-color:var(--gold) }
.part { min-height:var(--row); gap:10px; font:18px var(--font-serif); color:var(--gold) }
.part svg { width:28px }
details { position:relative; margin-left:auto; color:var(--ice); font:12px var(--font-sans) }
summary { line-height:var(--row) }
details p { position:absolute; top:80%; right:0; padding:6px; white-space:nowrap; font-variant-numeric:tabular-nums;
  background:#021222; color:#f0faff }
.hint { color:#c4d7e5; font-size:13px; margin:8px 0; line-height:1.75 }
.history { gap:20px; margin-top:var(--gap); border-top:1px solid #9fcad636; color:#c8d6de; font-size:13px }
.history button { min-width:44px; gap:5px }
.history button:last-child { margin-left:auto }
.history svg { width:15px; fill:none; stroke:currentColor; stroke-width:1.8; stroke-linecap:round; stroke-linejoin:round }
.palette { justify-content:space-between }
.palette button { width:16%; min-width:0 }
.palette i { display:block; border-radius:50%; background:radial-gradient(circle at 35% 20%,#fff9,transparent 60%),var(--ink);
  color:var(--ink); width:23px; height:23px; box-shadow:0 0 14px color-mix(in srgb,currentColor 48%,transparent) }
.palette button[aria-pressed=true] i,.palette button[aria-pressed=true] svg { outline:1px solid #fff3d0; outline-offset:4px; border-radius:50% }
.guides,.air,.paint { position:absolute; inset:0; touch-action:none; user-select:none }
.guides { pointer-events:none }
.air { cursor:crosshair }
.paint { cursor:crosshair }
.paint i,.air i { position:absolute; pointer-events:none; border-radius:50%; transform:translate(-50%,-50%); aspect-ratio:1 }
.paint i { border:1px solid #fff; box-shadow:0 0 12px var(--ink),inset 0 0 12px var(--ink); background:color-mix(in srgb,var(--ink) 20%,transparent) }
.air i { width:8px; background:#fffce3; box-shadow:0 0 5px white,0 0 14px 6px #ffd08d,0 0 56px 26px #ffb04740 }
.anchor { position:absolute; transform:translate(-50%,-50%); width:44px; min-height:44px; border-radius:50%;
  pointer-events:auto; touch-action:none; cursor:grab; user-select:none; -webkit-tap-highlight-color:transparent }
.pulling .anchor { cursor:grabbing }
.anchor:hover { background:transparent }
.anchor span { display:block; width:14px; height:14px; border:2px solid #daf6ff; border-radius:50%; pointer-events:none;
  box-shadow:0 0 0 3px #041426cc,0 0 14px #8edefd; background:#15456b }
.anchor.mirrored span { opacity:.8; transform:scale(.8) }
.anchor[aria-pressed=true] span,.anchor:hover span { border:2px solid #fff4d2; width:18px; height:18px; background:#f5ba51;
  box-shadow:0 0 0 4px #14181dd9,0 0 0 5px #ffd889b8,0 0 20px #ffd779 }
.pulling .anchor[aria-pressed=true] span { box-shadow:0 0 0 4px #14181dd9,0 0 0 5px #ffd889b8,0 0 32px 9px #ffd779aa }
@media(max-width:1100px), (max-height:680px) {
  .atelier { --side:3vw; --width:30vw; --gap:10px; --row:44px; font-size:13px }
  .back,.save { top:5px }
  section { top:46% }
  footer { top:min(calc(46% + 159px),100% - 60px); gap:6px }
  .hint { font-size:12px }
  .history { gap:12px }
}
@media(orientation:landscape) and (max-height:535px), (orientation:landscape) and (max-width:700px) {
  .atelier { --gap:2px; --width:max(33vw,180px); --side:2.5vw; font-size:12px }
  .back,.save { top:1px }
  section { top:49%; max-height:calc(100% - 102px); overflow:auto; scrollbar-width:thin }
  h2 { font-size:19px }
  .part { font-size:14px }
  .history { gap:7px; font-size:12px }
  footer { top:auto; bottom:7px }
  .sub,.hint { font-size:11px; letter-spacing:0; margin:0 }
  .tabs { gap:4px }
  .palette i { width:18px; height:18px }
}
@media(max-aspect-ratio:1/1), (max-width:700px) and (min-height:551px) {
  .atelier { --row:44px; --width:min(92vw,440px); --side:calc((100vw - var(--width))/2);
    --gap:6px; --floor:max(14px,env(safe-area-inset-bottom)); font-size:14px }
  .atelier::backdrop { background:linear-gradient(0deg,#030b14 12%,#030b14cd 30%,transparent 42%) }
  section { transform:none; top:auto; bottom:calc(var(--floor) + 56px) }
  h2,.sub { position:fixed; text-align:center; width:100%; left:0; top:max(18px,env(safe-area-inset-top)); pointer-events:none }
  h2 { font-size:clamp(20px,5vw,30px) }
  .sub { top:calc(max(18px,env(safe-area-inset-top)) + 36px); letter-spacing:.02em }
  .back,.save { top:max(11px,env(safe-area-inset-top)); font-size:12px; gap:3px }
  .back { left:4vw }
  .save { left:auto; right:4vw }
  footer { top:auto; bottom:var(--floor) }
  .history { margin:0; border:none }
  .hint { margin:0; font-size:12px }
  .tabs { margin:0 0 6px }
  .part { font-size:15px }
}
@media(max-height:370px) and (orientation:landscape) {
  .atelier { --row:38px }
  .part,.history { margin-top:0; border:0 }
  .preview footer { bottom:6px; gap:2px }
}
@media(max-width:700px), (max-height:480px) {
  .anchor span { width:11px; height:11px }
  .anchor[aria-pressed=true] span,.anchor:hover span { width:14px; height:14px }
}
@media(max-height:670px) and (orientation:portrait) {
  .atelier { --floor:max(6px,env(safe-area-inset-bottom)); font-size:13px }
  .sub { top:40px; font-size:11px }
  .back,.save { top:5px }
  h2 { top:12px }
  section { bottom:calc(var(--floor) + 46px) }
  .history { font-size:12px }
  .tabs { margin:0 }
}
</style>
