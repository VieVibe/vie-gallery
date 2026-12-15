<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from 'vue'
import Icon from './Icon.vue'
import { photoLabel } from '../lib/photoTitle'

interface PhotoItem {
  title?: string | null
  thumbnailUrl?: string | null
  previewUrl?: string | null
  width?: number | null
  height?: number | null
  sortOrder?: number | null
  mediumUrl?: string | null
  textureUrl?: string | null
}

interface Props {
  show: boolean
  photos: PhotoItem[]
  currentIndex: number
  total?: number
  loadingMore?: boolean
  paginationError?: string | null
  allowDownload?: boolean
  lightScene?: boolean
  editorial?: boolean
  embedded?: boolean
  thumbnailRect?: { x: number; y: number; width: number; height: number } | null
}

const props = defineProps<Props>()
const emit = defineEmits<{
  (e: 'close'): void
  (e: 'select', index: number): void
  (e: 'load-next', index: number): void
}>()

const dialog = ref<HTMLDialogElement | null>(null)
const closeButton = ref<HTMLButtonElement | null>(null)
const mainImage = ref<HTMLImageElement | null>(null)
const imageViewport = ref<HTMLElement | null>(null)
const zoomButton = ref<HTMLButtonElement | null>(null)
const zoomed = ref(false)
const imageRatio = ref(1)
const arrivalDirection = ref(0)
const photo = computed(() => props.photos[props.currentIndex])
const isOpen = computed(() => props.show && !!photo.value)
const totalPhotos = computed(() => Math.max(props.photos.length, props.total ?? 0))
const canAdvance = computed(() => props.currentIndex + 1 < totalPhotos.value)
const nextPageNeeded = computed(() => canAdvance.value && props.currentIndex + 1 === props.photos.length)
const waitingForNext = computed(() => nextPageNeeded.value && props.loadingMore)
const titleId = useId()
const helpId = useId()
const status = ref<'loading' | 'ready' | 'error'>('loading')
const playing = ref(false)
const interval = ref(5)
function togglePlayback() {
  if (playing.value) { playing.value = false; return }
  if (zoomed.value) zoomed.value = false
  if (!canAdvance.value) emit('select', 0)
  playing.value = true
}
function pauseWhenHidden() {
  if (document.hidden) playing.value = false
}
document.addEventListener('visibilitychange', pauseWhenHidden)
onBeforeUnmount(() => document.removeEventListener('visibilitychange', pauseWhenHidden))
watch([playing, interval, status, isOpen, zoomed, canAdvance, waitingForNext,
  () => props.currentIndex, () => props.paginationError], (_, __, onCleanup) => {
  if (!playing.value) return
  if (!isOpen.value || zoomed.value || !canAdvance.value || status.value === 'error' ||
      (nextPageNeeded.value && props.paginationError)) {
    playing.value = false
    return
  }
  if (waitingForNext.value || status.value !== 'ready') return
  const timer = window.setTimeout(() => select(props.currentIndex + 1, true), interval.value * 1000)
  onCleanup(() => window.clearTimeout(timer))
})
const sourceIndex = ref(0)
const imageKey = ref(0)

function imageSources(item?: PhotoItem): string[] {
  return [...new Set([item?.textureUrl, item?.mediumUrl, item?.thumbnailUrl, item?.previewUrl]
    .filter((url): url is string => typeof url === 'string' && url.trim().length > 0))]
}

const sources = computed(() => imageSources(photo.value))
const imageUrl = computed(() => sources.value[sourceIndex.value])
const thumbnails = computed(() => {
  const start = Math.max(0, Math.min(props.currentIndex - 2, props.photos.length - 5))
  return props.photos.slice(start, start + 5).map((item, offset) => ({ item, index: start + offset }))
})

// Warm one image in the reading direction without competing with the current photo.
let preloaded: { url: string; image: HTMLImageElement } | null = null
function clearPreload() {
  preloaded?.image.removeAttribute('src')
  preloaded = null
}
function preloadNeighbour() {
  if (!isOpen.value) return
  const connection = (navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string }
  }).connection
  if (connection?.saveData || /(^|-)2g$/.test(connection?.effectiveType || '')) {
    clearPreload()
    return
  }
  const step = arrivalDirection.value < 0 ? -1 : 1
  const url = [step, -step]
    .map(offset => imageSources(props.photos[props.currentIndex + offset])[0])
    .find(url => url && url !== imageUrl.value)
  if (url === preloaded?.url) return
  clearPreload()
  if (!url) return
  const image = new Image()
  image.decoding = 'async'
  image.fetchPriority = 'low'
  image.src = url
  preloaded = { url, image }
}

function resetImage() {
  zoomed.value = false
  sourceIndex.value = 0
  imageKey.value++
  status.value = sources.value.length ? 'loading' : 'error'
}
// 手势状态需先于下方 immediate watch 声明，否则 setup 阶段触发 TDZ 错误
let gesture: { id: number; x: number; y: number; axis: 'x' | 'y' | null } | null = null
watch(() => [isOpen.value, props.currentIndex, ...sources.value], () => {
  resetImage()
  if (!isOpen.value || preloaded?.url !== imageUrl.value) clearPreload()
  gesture = null
}, { immediate: true })

function onImageLoad(event: Event) {
  if (!isOpen.value || event.currentTarget !== mainImage.value) return
  const image = event.currentTarget as HTMLImageElement
  imageRatio.value = image.naturalWidth / image.naturalHeight
  status.value = 'ready'
  preloadNeighbour()
}
function onImageError(event: Event) {
  // Ignore events from an image replaced by rapid navigation or retry.
  if (!isOpen.value || event.currentTarget !== mainImage.value) return
  if (sourceIndex.value + 1 < sources.value.length) {
    sourceIndex.value++
    imageKey.value++
  } else {
    status.value = 'error'
  }
}
function retry() {
  closeButton.value?.focus({ preventScroll: true })
  resetImage()
}

async function toggleZoom(anchorX = .5, anchorY = .5) {
  const viewport = imageViewport.value
  if (!viewport || status.value !== 'ready') return
  zoomed.value = !zoomed.value
  await nextTick()
  if (zoomed.value) {
    viewport.scrollLeft = viewport.scrollWidth * anchorX - viewport.clientWidth / 2
    viewport.scrollTop = viewport.scrollHeight * anchorY - viewport.clientHeight / 2
    viewport.focus({ preventScroll: true })
  } else {
    zoomButton.value?.focus({ preventScroll: true })
  }
}

function togglePhotoDetail(event: MouseEvent) {
  const bounds = mainImage.value?.getBoundingClientRect()
  if (!bounds || !bounds.width || !bounds.height) return
  const width = Math.min(bounds.width, bounds.height * imageRatio.value)
  const height = width / imageRatio.value
  const x = (event.clientX - bounds.left - (bounds.width - width) / 2) / width
  const y = (event.clientY - bounds.top - (bounds.height - height) / 2) / height
  if (x >= 0 && x <= 1 && y >= 0 && y <= 1) void toggleZoom(x, y)
}

let drag: { id: number; x: number; y: number; left: number; top: number } | null = null
function beginPan(event: PointerEvent) {
  const viewport = imageViewport.value
  if (!zoomed.value || !viewport || !event.isPrimary || event.button !== 0) return
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY, left: viewport.scrollLeft, top: viewport.scrollTop }
  viewport.setPointerCapture(event.pointerId)
}
function pan(event: PointerEvent) {
  if (!drag || event.pointerId !== drag.id || !imageViewport.value) return
  imageViewport.value.scrollTo(drag.left + drag.x - event.clientX, drag.top + drag.y - event.clientY)
}
function select(index: number, automatic = false) {
  if (!automatic) playing.value = false
  if (index >= 0 && index < props.photos.length && index !== props.currentIndex) emit('select', index)
  else if (index === props.currentIndex + 1 && nextPageNeeded.value && !props.loadingMore) emit('load-next', index)
}

function focusableElements() {
  return Array.from(dialog.value?.querySelectorAll<HTMLElement>(
    'button:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])',
  ) || []).filter(element => element.getClientRects().length > 0)
}
function handleKeyDown(event: KeyboardEvent) {
  if (!isOpen.value || event.altKey || event.ctrlKey || event.metaKey) return
  // The focused detail viewport uses native arrow-key scrolling in both axes.
  if (zoomed.value && event.target === imageViewport.value && event.key.startsWith('Arrow')) {
    event.stopPropagation()
    return
  }
  if (event.key === 'Tab') {
    const elements = focusableElements()
    const first = elements[0]
    const last = elements[elements.length - 1]
    if (!first) {
      event.preventDefault()
      dialog.value?.focus()
    } else if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog.value)) {
      event.preventDefault()
      last?.focus()
    } else if (!event.shiftKey && (document.activeElement === last || document.activeElement === dialog.value)) {
      event.preventDefault()
      first.focus()
    }
    return
  }
  const actions: Record<string, () => void> = {
    Escape: () => emit('close'),
    ArrowLeft: () => select(props.currentIndex - 1),
    ArrowRight: () => select(props.currentIndex + 1),
    Home: () => select(0),
    End: () => select(props.photos.length - 1),
  }
  if (actions[event.key]) {
    event.preventDefault()
    event.stopPropagation()
    actions[event.key]()
  }
}

let previousFocus: HTMLElement | null = null
let restoreBody: (() => void) | null = null
let disposed = false
function lockBody() {
  if (restoreBody) return
  const body = document.body
  const properties = ['overflow', 'position', 'top', 'left', 'width', 'padding-right']
  const saved = properties.map(name => ({
    name, value: body.style.getPropertyValue(name), priority: body.style.getPropertyPriority(name),
  }))
  const x = window.scrollX
  const y = window.scrollY
  const scrollbar = Math.max(0, window.innerWidth - document.documentElement.clientWidth)
  const padding = parseFloat(getComputedStyle(body).paddingRight) || 0
  body.style.setProperty('overflow', 'hidden')
  body.style.setProperty('position', 'fixed')
  body.style.setProperty('top', `${-y}px`)
  body.style.setProperty('left', `${-x}px`)
  body.style.setProperty('width', '100%')
  if (scrollbar) body.style.setProperty('padding-right', `${padding + scrollbar}px`)
  restoreBody = () => {
    for (const { name, value, priority } of saved) {
      if (value) body.style.setProperty(name, value, priority)
      else body.style.removeProperty(name)
    }
    window.scrollTo({ left: x, top: y, behavior: 'instant' })
  }
}
function releaseModal() {
  dialog.value?.close()
  restoreBody?.()
  restoreBody = null
  clearPreload()
  gesture = null
  if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true })
  previousFocus = null
}
watch(isOpen, async open => {
  if (!open) {
    releaseModal()
    return
  }
  await nextTick()
  if (disposed || !isOpen.value || !dialog.value || dialog.value.open) return
  previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
  lockBody()
  dialog.value.showModal()
  closeButton.value?.focus({ preventScroll: true })
}, { immediate: true, flush: 'post' })

// A moving thumbnail window or disabled boundary arrow may remove the focused control.
watch(() => props.currentIndex, async (index, previous) => {
  arrivalDirection.value = Math.sign(index - previous)
  await nextTick()
  if (isOpen.value && (!dialog.value?.contains(document.activeElement) ||
    document.activeElement?.matches(':disabled'))) closeButton.value?.focus({ preventScroll: true })
})
onBeforeUnmount(() => {
  disposed = true
  releaseModal()
})

function startGesture(event: PointerEvent) {
  if (zoomed.value) return
  if (!event.isPrimary) {
    gesture = null
    return
  }
  if (event.pointerType !== 'touch' || (event.target as Element).closest('button, a')) return
  gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, axis: null }
}
function moveGesture(event: PointerEvent) {
  if (!gesture || gesture.id !== event.pointerId) return
  const x = Math.abs(event.clientX - gesture.x)
  const y = Math.abs(event.clientY - gesture.y)
  if (!gesture.axis && Math.max(x, y) > 12) gesture.axis = x > y * 1.3 ? 'x' : 'y'
}
function endGesture(event: PointerEvent) {
  if (!gesture || gesture.id !== event.pointerId) return
  moveGesture(event)
  const { x, y, axis } = gesture
  gesture = null
  const dx = event.clientX - x
  const dy = event.clientY - y
  if (axis === 'x' && Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.5) {
    select(props.currentIndex + (dx < 0 ? 1 : -1))
  }
}
function fallbackPreview(event: Event, thumbnailUrl?: string | null) {
  const image = event.currentTarget as HTMLImageElement
  if (thumbnailUrl && image.getAttribute('src') !== thumbnailUrl) image.src = thumbnailUrl
  else image.hidden = true
}
</script>

<template>
  <Teleport to="body">
    <dialog
      v-if="isOpen && photo"
      ref="dialog"
      class="lightbox-overlay"
      :class="{ 'light-scene': lightScene, 'is-album-reader': editorial, 'is-embedded': embedded }"
      aria-modal="true"
      :aria-labelledby="titleId"
      :aria-describedby="helpId"
      tabindex="-1"
      @keydown="handleKeyDown"
      @cancel.prevent="emit('close')"
      @click.self="emit('close')"
    >
      <header class="lightbox-topbar">
        <div class="photo-indicator" aria-live="polite" aria-atomic="true">
          <span class="sr-only">第 </span><span class="index-current">{{ currentIndex + 1 }}</span>
          <span class="index-divider"> / </span>{{ totalPhotos }}<span class="sr-only"> 张</span>
        </div>
        <div class="topbar-actions">
          <template v-if="totalPhotos > 1">
            <button class="zoom-button playback" type="button" :aria-pressed="playing"
              :aria-label="playing ? '暂停幻灯片' : canAdvance ? '播放幻灯片' : '从头播放幻灯片'" @click="togglePlayback">
              <Icon :name="playing ? 'pause' : 'play'" :size="18" />
              <span>{{ playing ? '暂停' : '幻灯片' }}</span>
            </button>
            <button v-if="playing" class="pace" type="button" :aria-label="`每张停留 ${interval} 秒，点击切换时长`"
              @click="interval = interval === 5 ? 8 : interval === 8 ? 3 : 5">{{ interval }} 秒</button>
          </template>
          <button ref="zoomButton" class="zoom-button" type="button" :disabled="status !== 'ready'"
            :aria-label="zoomed ? '还原整张照片' : '放大照片'" :title="zoomed ? '还原整张照片' : '放大照片'" @click="toggleZoom()">
            <Icon :name="zoomed ? 'zoom-out' : 'zoom-in'" :size="18" />
            <span>{{ zoomed ? '还原' : '放大' }}</span>
          </button>
          <a
            v-if="allowDownload && photo.mediumUrl"
            :href="photo.mediumUrl"
            :download="photo.title || 'photo'"
            target="_blank"
            rel="noopener noreferrer"
            class="download-action-btn"
            aria-label="下载照片"
          >
            <Icon name="download" :size="16" /><span>下载</span>
          </a>
          <button ref="closeButton" type="button" class="close-btn" aria-label="关闭大图 (Esc)" @click="emit('close')">
            <Icon name="x" :size="20" />
          </button>
        </div>
        <span v-if="playing && status === 'ready' && !waitingForNext" :key="currentIndex + '-' + interval" class="timer-bar" :style="{animationDuration: interval + 's'}" aria-hidden="true"></span>
        <span class="reading-track" aria-hidden="true"><i :style="{ transform: 'scaleX(' + (currentIndex + 1) / totalPhotos + ')' }" /></span>
      </header>

      <div
        class="lightbox-stage"
        :class="{ 'detail-stage': zoomed }"
        @pointerdown="startGesture"
        @pointermove="moveGesture"
        @pointerup="endGesture"
        @pointercancel="gesture = null"
      >
        <button type="button" class="nav-btn prev-btn" :disabled="currentIndex === 0" aria-label="上一张" @click="select(currentIndex - 1)">
          <Icon name="arrow-left" :size="24" />
        </button>
        <div ref="imageViewport" class="image-wrapper" :class="{ 'is-zoomed': zoomed }"
          :style="{ '--image-ratio': imageRatio, '--arrival-x': arrivalDirection * 12 + 'px' }"
          :role="zoomed ? 'region' : undefined" :aria-label="zoomed ? '照片细节' : undefined"
          :tabindex="zoomed ? 0 : undefined" :aria-busy="status === 'loading'"
          @pointerdown="beginPan" @pointermove="pan" @lostpointercapture="drag = null" @dblclick="togglePhotoDetail">
          <img
            v-if="(photo.previewUrl || photo.thumbnailUrl) && status === 'loading'"
            :key="'preview-' + imageKey"
            :src="photo.previewUrl || photo.thumbnailUrl || undefined"
            alt=""
            class="image-preview"
            aria-hidden="true"
            draggable="false"
            @error="fallbackPreview($event, photo.thumbnailUrl)"
          />
          <img
            v-if="imageUrl && status !== 'error'"
            :key="imageKey"
            ref="mainImage"
            :src="imageUrl"
            :alt="photoLabel(photo.title, currentIndex)"
            class="main-image"
            :class="{ 'is-ready': status === 'ready' }"
            decoding="async"
            fetchpriority="high"
            draggable="false"
            @load="onImageLoad"
            @error="onImageError"
          />
          <div v-if="status === 'error'" class="image-message">
            <p role="alert">照片加载失败</p>
            <p class="message-detail">请检查网络后重试，或浏览其他照片。</p>
            <button type="button" class="retry-btn" @click="retry">重新加载</button>
          </div>
        </div>
        <div class="loading-status" role="status" aria-live="polite">
          <span v-if="waitingForNext" class="loading-label">正在加载下一张…</span>
          <span v-else-if="nextPageNeeded && paginationError" class="loading-label">加载失败，点击下一张重试</span>
          <span v-else-if="status === 'loading'" class="loading-label">正在加载照片…</span>
          <span v-else-if="status === 'ready'" class="sr-only">照片已加载</span>
        </div>
        <button type="button" class="nav-btn next-btn" :disabled="!canAdvance" :aria-disabled="waitingForNext || undefined"
          aria-label="下一张" @click="select(currentIndex + 1)">
          <Icon name="arrow-right" :size="24" />
        </button>
      </div>

      <footer class="lightbox-bottombar">
        <h2 :id="titleId" class="photo-title">{{ photoLabel(photo.title, currentIndex) }}</h2>
        <div v-if="photo.width && photo.height" class="photo-meta">{{ photo.width }} × {{ photo.height }} px</div>
        <nav v-if="photos.length > 1" class="thumbnail-nav" aria-label="照片缩略图导航">
          <button
            v-for="entry in thumbnails"
            :key="entry.index"
            type="button"
            class="thumbnail-btn"
            :aria-label="`查看第 ${entry.index + 1} 张：${photoLabel(entry.item.title, entry.index)}`"
            :aria-current="entry.index === currentIndex ? 'true' : undefined"
            @click="select(entry.index)"
          >
            <span aria-hidden="true">{{ entry.index + 1 }}</span>
            <img
              v-if="entry.item.previewUrl || entry.item.thumbnailUrl"
              :src="entry.item.previewUrl || entry.item.thumbnailUrl || undefined"
              alt=""
              loading="lazy"
              decoding="async"
              draggable="false"
              @error="fallbackPreview($event, entry.item.thumbnailUrl)"
            />
          </button>
        </nav>
        <p :id="helpId" class="sr-only">{{ zoomed ? '拖动照片或在照片上使用方向键查看细节。' : '左右方向键或左右滑动切换照片，Home 跳到首张，End 跳到已加载的末张。' }}Esc 关闭。</p>
      </footer>
    </dialog>
  </Teleport>
</template>

<style scoped>
.lightbox-overlay {
  position: fixed;
  inset: 0;
  box-sizing: border-box;
  width: 100%;
  max-width: none;
  height: 100%;
  height: 100dvh;
  max-height: none;
  margin: 0;
  padding: 0;
  border: 0;
  background: radial-gradient(ellipse at 50% 43%, #252c27 0%, #111713 75%);
  color: #f3f3ec;
  overflow: auto;
  overscroll-behavior: contain;
  user-select: none;
}
.lightbox-overlay[open] {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
}
.lightbox-overlay::backdrop { background: #171d1ae6; }
.lightbox-topbar {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: max(12px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) 12px max(16px, env(safe-area-inset-left));
}
.reading-track { position: absolute; bottom: 0; inset-inline: 16px; height: 2px; background: currentColor; color: #39453c; }
.reading-track i { display: block; height: 100%; background: #bdd7bb; transform-origin: left; }
.light-scene .reading-track { color: #d2dfcf; }
.light-scene .reading-track i { background: #436f52; }
.zoom-button { display: inline-flex; align-items: center; justify-content: center; gap: 7px; min-width: 44px; min-height: 44px; border-radius: 24px; color: inherit; font-size: .875rem; }
.timer-bar { position: absolute; bottom: 4px; left: 16px; right: 16px; height: 2px; background: currentColor; opacity: .65; transform-origin: left; animation: playback linear both; }
@keyframes playback { from { transform: scaleX(0); } to { transform: scaleX(1); } }
@media (prefers-reduced-motion: reduce) { .timer-bar { display: none; } }
.pace { color: inherit; min-height: 40px; padding: 0 8px; background: #87968926; border-radius: 18px; font-size: 13px; white-space: nowrap; }
.zoom-button:disabled { opacity: .45; }
.zoom-button:is(:focus-visible, :hover):not(:disabled) { background: #87968926; }
.photo-indicator { font: 12px var(--font-mono); font-variant-numeric: tabular-nums; color: #8f9c91; letter-spacing: .04em; }
.index-current { color: #f3f3ec; font-weight: 600; }
.index-divider { margin: 0 4px; }
.topbar-actions { display: flex; align-items: center; gap: 12px; }
.close-btn, .nav-btn, .retry-btn, .download-action-btn {
  box-sizing: border-box;
  min-width: 44px;
  min-height: 44px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid #ffffff24;
  border-radius: 24px;
  background: #ffffff06;
  color: #f3f3ec;
  cursor: pointer;
  transition: background 0.15s ease;
}
.download-action-btn, .retry-btn { gap: 8px; padding: 8px 16px; font-size: 13px; text-decoration: none; }
.close-btn:hover, .nav-btn:hover:not(:disabled, [aria-disabled='true']), .retry-btn:hover, .download-action-btn:hover { background: #415448; }
button:focus-visible, a:focus-visible { outline: 2px solid #a0c5b2; outline-offset: 4px; }
.lightbox-stage {
  position: relative;
  min-width: 0;
  min-height: 0;
  display: grid;
  grid-template-columns: 44px minmax(0, 1fr) 44px;
  align-items: center;
  gap: 8px;
  padding: 8px max(8px, env(safe-area-inset-right)) 8px max(8px, env(safe-area-inset-left));
  touch-action: pan-y pinch-zoom;
}
.image-wrapper { position: relative; width: 100%; height: 100%; min-height: 0; min-width: 0; display: grid; place-items: center; container-type: size; }
.detail-stage { touch-action: pinch-zoom; }
.image-wrapper.is-zoomed { display: flex; overflow: auto; overscroll-behavior: contain; touch-action: pinch-zoom; cursor: grab; }
.image-wrapper.is-zoomed:active { cursor: grabbing; }
.image-wrapper.is-zoomed:focus-visible { outline: 2px solid #7b9d88; outline-offset: -2px; }
.is-zoomed .main-image.is-ready { flex: none; width: min(200cqw, calc(200cqh * var(--image-ratio))); height: auto; margin: auto; animation: none; cursor: inherit; }
.image-preview { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; opacity: .68; }
.main-image { position: relative; width: 100%; height: 100%; min-height: 0; object-fit: contain; opacity: 0; }
.main-image.is-ready { opacity: 1; }
@supports (width: 1cqw) {
  .main-image.is-ready { width: min(100cqw, calc(100cqh * var(--image-ratio))); height: auto; cursor: zoom-in; }
}
@media (prefers-reduced-motion: no-preference) {
  .main-image.is-ready { animation: image-arrive .22s cubic-bezier(.2,.75,.2,1); }
  .reading-track i { transition: transform .22s ease-out; }
  @keyframes image-arrive { from { opacity: .75; transform: translateX(var(--arrival-x)); } to { opacity: 1; transform: none; } }
}
.nav-btn { width: 44px; height: 44px; border-radius: 50%; }
.nav-btn:disabled { opacity: 0.25; cursor: default; }
.nav-btn[aria-disabled='true'] { opacity: .5; cursor: wait; }
.loading-status { position: absolute; inset: 0; display: grid; place-items: end center; padding-bottom: 18px; pointer-events: none; }
.loading-label { padding: 10px 16px; border: 1px solid #ffffff14; border-radius: 24px; background: #171d1ad9; color: #c2cbc1; font-size: 12px; }
.image-message { max-width: 100%; padding: 12px; text-align: center; overflow-wrap: anywhere; }
.image-message p { margin: 0 0 12px; }
.message-detail { color: #b4c0b6; font-size: 13px; }
.lightbox-bottombar { min-width: 0; padding: 22px 16px max(24px, env(safe-area-inset-bottom)); text-align: center; }
.photo-title { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; margin: 0 0 6px; overflow: hidden; overflow-wrap: anywhere; text-wrap: balance; font: 400 20px/1.5 var(--font-serif); color: #f3f3ec; }
.photo-meta { font-size: 11px; color: #b4c0b6; font-variant-numeric: tabular-nums; }
.thumbnail-nav { display: flex; align-items: center; justify-content: center; gap: 10px; margin-top: 18px; }
.thumbnail-btn { flex: 0 0 48px; position: relative; display: grid; place-items: center; width: 48px; height: 44px; overflow: hidden; padding: 0; border: 2px solid transparent; border-radius: 2px; background: #222a25; color: #b4c0b6; cursor: pointer; opacity: .48; transition: opacity .2s, border-color .2s; }
.thumbnail-btn[aria-current='true'] { border-color: #bfd5c7; opacity: 1; }.thumbnail-btn:hover { opacity: 1; }
.thumbnail-btn img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.thumbnail-btn img[hidden] { display: none; }
.light-scene { background: radial-gradient(ellipse at 50% 43%, #fdfef9, #e6efe4 76%); color: #243d2f; }
.light-scene::backdrop { background: #e1eddf; }
.light-scene :is(.index-current, .photo-title, .close-btn, .nav-btn, .retry-btn, .download-action-btn) { color: #243d2f; }
.light-scene :is(.photo-indicator, .photo-meta, .message-detail) { color: #506758; }
.light-scene :is(.close-btn, .nav-btn, .retry-btn, .download-action-btn, .loading-label) { border-color: #bfcec0; background: #f5f8f1; }
.light-scene :is(.close-btn, .nav-btn:not(:disabled, [aria-disabled='true']), .retry-btn, .download-action-btn):hover { background: #dcebdd; }
.light-scene .loading-label { color: #385142; }
.light-scene .thumbnail-btn { background: #dbe8dc; color: #385142; }
.light-scene .thumbnail-btn[aria-current='true'] { border-color: #57856a; }
.light-scene :is(button, a):focus-visible { outline-color: #488064; }
.is-album-reader { color-scheme: dark; color: #f5f6fa; }
.is-album-reader, .is-album-reader::backdrop { background: #191a1e; }
.is-album-reader :is(.lightbox-topbar, .lightbox-bottombar) { background: #22242b; }
.is-album-reader :is(.photo-indicator, .photo-meta, .message-detail) { color: #b7bfcd; }
.is-album-reader .reading-track { color: #414652; }
.is-album-reader .reading-track i { background: #b7df97; }
.is-album-reader :is(.close-btn, .nav-btn, .retry-btn, .zoom-button):hover:enabled:not([aria-disabled='true']),
.is-album-reader .download-action-btn:hover { background: #394353; }
.is-album-reader :is(button, a, .image-wrapper):focus-visible { outline-color: #bde6a5; }
.is-album-reader .loading-label { color: #d1d6e2; background: #22242bef; }
.is-album-reader .photo-title { font-family: var(--editorial-display); }
.is-album-reader .thumbnail-btn { border-radius: 4px; background: #2c303a; color: #b7bfcd; opacity: .7; }
.is-album-reader .thumbnail-btn:is(:hover, [aria-current='true']) { opacity: 1; }
.is-album-reader .thumbnail-btn[aria-current='true'] { border-color: #b7df97; }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0; }
@media (max-width: 600px) {
  .lightbox-topbar { padding-top: max(8px, env(safe-area-inset-top)); padding-bottom: 8px; }
  .lightbox-stage { grid-template-columns: 1fr 1fr; grid-template-rows: minmax(0, 1fr) 44px; gap: 8px; }
  .image-wrapper { grid-column: 1 / -1; grid-row: 1; }
  .prev-btn { grid-column: 1; grid-row: 2; justify-self: end; }
  .next-btn { grid-column: 2; grid-row: 2; justify-self: start; }
  .loading-status { bottom: 60px; }
  .lightbox-bottombar { padding-top: 10px; padding-bottom: max(12px, env(safe-area-inset-bottom)); }
  .photo-title { font-size: 16px; }
  .thumbnail-nav { gap: clamp(5px, 2vw, 10px); margin-top: 10px; }
}
@media (max-width: 560px) {
  .topbar-actions { gap: 2px; }
  .zoom-button span, .download-action-btn span { display: none; }
  .download-action-btn { padding: 0; }
  .lightbox-topbar { gap: 4px; padding-inline: 8px; }
  .photo-indicator { letter-spacing: 0; }
  .index-divider { margin: 0; }
}
@media (max-height: 440px) {
  .lightbox-topbar { padding-top: max(4px, env(safe-area-inset-top)); padding-bottom: 4px; }
  .lightbox-bottombar { padding-top: 4px; padding-bottom: max(4px, env(safe-area-inset-bottom)); }
  .thumbnail-nav, .photo-meta { display: none; }
  .lightbox-stage { grid-template-columns: 44px minmax(0, 1fr) 44px; grid-template-rows: minmax(0, 1fr); }
  .image-wrapper { grid-column: 2; grid-row: 1; }
  .prev-btn { grid-column: 1; grid-row: 1; }
  .next-btn { grid-column: 3; grid-row: 1; }
  .loading-status { bottom: 0; }
}
@media (prefers-reduced-motion: reduce) {
  .main-image, .close-btn, .nav-btn, .retry-btn, .download-action-btn, .thumbnail-btn { transition: none; animation: none; }
  .main-image.is-ready { animation: none; }
}
/* The creator's preview toolbar overlaps the top of the iframe. */
.is-embedded .lightbox-topbar { padding-top: 66px; }
@media (max-width: 520px) {
  .is-embedded .lightbox-topbar { padding-top: 94px; }
}
</style>
