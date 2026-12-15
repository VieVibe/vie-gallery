<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { galleryMediaUrl } from '@vie/gallery-contracts'
import type { PublicGalleryResponse, PublicPhoto } from '../types/api'
import { albumAspectRatio } from '../lib/albumRows'
import { photoLabel } from '../lib/photoTitle'
import AlbumImage from './AlbumImage.vue'
import PhotoWall from './PhotoWall.vue'
import Icon from './Icon.vue'

const props = defineProps<{
  gallery: PublicGalleryResponse | null
  photos: PublicPhoto[]
  total: number
  lastViewed: number
  loadingMore: boolean
  error: string | null
}>()
const emit = defineEmits<{
  start: []
  select: [index: number]
  'load-more': []
  'first-photo-rendered': []
}>()

const title = computed(() => props.gallery?.title?.trim() || '照片相册')
const longTitle = computed(() => title.value.length > 48)
const cover = computed(() => props.gallery?.cover)
const coverRatio = computed(() => {
  const dimensions = cover.value ?? props.photos[0]
  return albumAspectRatio(dimensions?.width, dimensions?.height)
})
const coverDisplayUrl = computed(() => cover.value?.displayUrl ? galleryMediaUrl(cover.value.displayUrl) : null)
const coverPreviewUrl = computed(() => cover.value?.previewUrl ? galleryMediaUrl(cover.value.previewUrl) : null)
const responsiveCover = computed(() => {
  const previewWidth = cover.value?.previewWidth
  const displayWidth = cover.value?.displayWidth
  const preview = coverPreviewUrl.value
  const display = coverDisplayUrl.value
  if (!preview || !display || !previewWidth || !displayWidth || previewWidth >= displayWidth) return null
  return {
    src: display,
    preview,
    srcset: [preview + ' ' + previewWidth + 'w', display + ' ' + displayWidth + 'w'].join(', '),
    sizes: `(min-width: 860px) min(${longTitle.value ? 'calc(100vw - 112px), 1380px' : 'calc(70vw - 78px), 985px'}, calc(clamp(240px, 62svh, 660px) * ${coverRatio.value})), min(calc(100vw - 52px), calc(clamp(168px, 36svh, 380px) * ${coverRatio.value}))`
  }
})
const coverSources = computed(() => {
  const first = props.photos[0]
  return [coverDisplayUrl.value, coverPreviewUrl.value, cover.value?.url ? galleryMediaUrl(cover.value.url) : null,
    first?.previewUrl, first?.mediumUrl, first?.thumbnailUrl, first?.textureUrl]
})
const ambient = ref('')
const coverIndex = computed(() => {
  if (!cover.value) return props.photos.length ? 0 : -1
  const urls = [cover.value.url, cover.value.previewUrl, cover.value.displayUrl].filter(Boolean).map(url => galleryMediaUrl(url!))
  return props.photos.findIndex(p => [p.thumbnailUrl, p.previewUrl, p.textureUrl].some(url => url && urls.includes(url)))
})
const highlights = computed(() => {
  const entries = props.photos.slice(0, 6).map((photo, index) => ({ photo, index }))
  return entries.filter(({index}) => index !== coverIndex.value).slice(0, 4)
})
const photosPending = computed(() => !props.photos.length && props.total > 0)
const titleHeading = ref<HTMLElement | null>(null)
const photoHeading = ref<HTMLElement | null>(null)
const photoToolbar = ref<HTMLElement | null>(null)

const compact = defineModel<boolean>('compact', { default: false })
const moreButton = ref<HTMLButtonElement | null>(null)
const photoWall = ref<InstanceType<typeof PhotoWall> | null>(null)

function scrollBehavior() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
}

function showIndex() {
  photoHeading.value?.focus({ preventScroll: true })
  photoHeading.value?.scrollIntoView({ behavior: scrollBehavior() })
}

function showCover() {
  titleHeading.value?.focus({ preventScroll: true })
  window.scrollTo({ top: 0, behavior: scrollBehavior() })
}

async function changeLayout(nextCompact: boolean) {
  if (compact.value === nextCompact) return
  const toolbar = photoToolbar.value
  const anchor = toolbar && photoWall.value?.captureReadingPhoto(toolbar.getBoundingClientRect().bottom)
  compact.value = nextCompact
  if (!anchor || !toolbar) return
  await nextTick()
  if (anchor.isConnected) {
    const offset = anchor.getBoundingClientRect().top - toolbar.getBoundingClientRect().bottom - 8
    window.scrollBy({ top: offset, behavior: 'instant' })
  }
}

function loadMore() {
  if (props.loadingMore) return
  emit('load-more')
}

watch(() => props.photos.length, async (count, firstNew) => {
  if (count <= firstNew || !moreButton.value || document.activeElement !== moreButton.value) return
  await nextTick()
  photoWall.value?.focusPhoto(firstNew)
})
</script>

<template>
  <main class="album-main">
    <section class="album-opening ripple-surface" :class="{ 'long-title': longTitle }" aria-labelledby="album-title">
      <img v-if="ambient" class="ambient" :src="ambient" alt="" aria-hidden="true" />
      <figure class="album-cover" :style="{ '--cover-ratio': coverRatio }">
        <div class="album-print">
          <AlbumImage
            v-if="!photosPending || coverSources.some(Boolean)"
            :sources="coverSources"
            :alt="`${title}的封面`"
            :responsive="responsiveCover"
            eager
            priority
            @loaded="ambient = $event; emit('first-photo-rendered')"
          >封面暂不可用</AlbumImage>
          <button v-if="coverIndex >= 0" class="cover-open" type="button" aria-label="放大封面照片" @click="emit('select', coverIndex)">
            <Icon name="maximize" :size="18" />
          </button>
        </div>
      </figure>
      <div class="album-intro">
        <div class="album-title-block">
          <div class="album-meta">
            <p class="album-count">{{ total }} 张照片</p>
            <span class="album-progress" role="status">{{ photosPending ? '正在加载照片…' : '' }}</span>
          </div>
          <h1 id="album-title" ref="titleHeading" tabindex="-1">{{ title }}</h1>
        </div>
        <div v-if="highlights.length" class="album-samples" role="group" aria-label="选一张开始">
          <button v-for="{ photo, index } in highlights" :key="index" type="button"
            :aria-label="`从第 ${index + 1} 张开始，${photoLabel(photo.title, index)}`" @click="emit('select', index)">
            <AlbumImage :sources="[photo.previewUrl, photo.thumbnailUrl]" alt="">{{ index + 1 }}</AlbumImage>
          </button>
        </div>
        <div class="album-actions">
          <button class="album-start" type="button" :disabled="!photos.length" @click="emit('start')">
            <Icon name="play" :size="16" /> 开始浏览
          </button>
          <button v-if="photos.length > 1" type="button" class="album-index-link" @click="showIndex">
            <Icon name="grid" :size="15" /> 查看全部
          </button>
          <button v-if="lastViewed > 0 && photos[lastViewed]" type="button" class="resume-reading" @click="emit('select', lastViewed)">
            继续看第 {{ lastViewed + 1 }} 张 <Icon name="arrow-right" :size="15" />
          </button>
        </div>
      </div>
    </section>

    <section v-if="photos.length" id="album-photos" class="album-photos ripple-surface" aria-labelledby="album-photos-title" :aria-busy="loadingMore">
      <header ref="photoToolbar" class="album-photos-heading">
        <h2 id="album-photos-title" ref="photoHeading" tabindex="-1">全部照片</h2>
        <div v-if="total > 1" class="album-layout" role="group" aria-label="照片排列方式" :class="{ compact }">
          <button type="button" :aria-pressed="!compact" aria-controls="album-wall" @click="changeLayout(false)">
            <Icon name="photo" :size="16" />画册
          </button>
          <button type="button" :aria-pressed="compact" aria-controls="album-wall" @click="changeLayout(true)">
            <Icon name="grid" :size="16" />缩略图
          </button>
        </div>
      </header>
      <PhotoWall id="album-wall" ref="photoWall" :photos="photos" :compact="compact" @select="emit('select', $event)" @first-photo-rendered="emit('first-photo-rendered')" />
      <p v-if="error" class="album-error" role="alert">{{ error }}</p>
      <button v-if="photos.length < total" ref="moreButton" type="button" class="album-more" :aria-disabled="loadingMore || undefined" @click="loadMore">
        {{ loadingMore ? '正在加载…' : error ? '重试加载照片' : `加载更多 · 还有 ${total - photos.length} 张` }}
      </button>
    </section>

    <footer v-if="photos.length" class="album-footer">
      <span role="status">已显示 {{ photos.length }} / {{ total }} 张</span>
      <button type="button" @click="showCover">回到封面 <Icon name="arrow-left" :size="16" /></button>
    </footer>
  </main>
</template>

<style scoped>
.album-main {
  width: min(100%, var(--editorial-width));
  margin-inline: auto;
  padding: 0 var(--editorial-gutter) 24px;
}
.album-opening {
  position: relative;
  isolation: isolate;
  display: grid;
  grid-template-areas: 'cover' 'intro';
  align-items: center;
  gap: clamp(18px, 3vw, 44px);
  margin-inline: calc(-1 * var(--editorial-gutter));
  padding: clamp(14px, 2.4vw, 36px) var(--editorial-gutter) clamp(22px, 3.4vw, 52px);
  overflow: hidden;
  color: #fff;
  background: #223639;
}
.ambient {
  position: absolute;
  inset: -10%;
  width: 120%;
  height: 120%;
  object-fit: cover;
  filter: blur(42px) saturate(.86);
  z-index: -2;
}
.album-opening::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  background: linear-gradient(95deg, #071318de, #09141d73 70%, #11192040);
}
.cover-open {
  position: absolute;
  inset: 0;
  display: grid;
  align-items: end;
  justify-items: end;
  color: white;
  padding: 14px;
  cursor: zoom-in;
}
.cover-open svg { box-sizing: content-box; padding: 10px; background: #101a2080; border-radius: 100%; }
.album-opening button:focus-visible { outline-color: #fff; }
.album-opening .cover-open:focus-visible { outline-offset: -5px; }
.album-samples { display: flex; gap: 8px; }
.album-samples button {
  position: relative;
  width: min(21%, 76px);
  aspect-ratio: 1.24;
  min-height: 40px;
  border: 1px solid #ffffff73;
  padding: 0;
  border-radius: 3px;
  overflow: hidden;
}
.album-samples :deep(img) { object-fit: cover; }
.album-samples button:hover { border-color: white; }
.album-actions .resume-reading {
  display: flex;
  align-items: center;
  gap: 9px;
  flex-basis: 100%;
  padding: 0;
  min-height: 36px;
  color: #fff;
  font-size: 14px;
}
.resume-reading:hover { text-decoration: underline; text-underline-offset: 5px; }
.album-cover {
  --print-height: clamp(168px, 36svh, 380px);
  grid-area: cover;
  min-width: 0;
  display: grid;
  place-items: center;
  padding: 0;
}
.album-print {
  position: relative;
  width: min(100%, calc(var(--print-height) * var(--cover-ratio)));
  aspect-ratio: var(--cover-ratio);
  overflow: hidden;
  background: #12191a55;
  box-shadow: 0 14px 48px #050d1845, 0 0 0 1px #ffffff38;
}
.album-print :deep(.album-image-placeholder) { color: #fff;
}
.album-intro {
  grid-area: intro;
  display: grid;
  gap: clamp(16px, 2vw, 28px);
  min-width: 0;
}
.album-intro h1 {
  color: #fff;
  font: 400 clamp(2rem, 4.25vw, 4.1rem)/1.22 var(--editorial-display);
  overflow-wrap: anywhere;
  text-wrap: balance;
}
.album-meta { display: flex; flex-wrap: wrap; gap: 4px 14px; margin-bottom: 14px; color: #ffffffde; letter-spacing: .1em; font-size: .875rem; }
.album-count { font-variant-numeric: tabular-nums; }
.album-progress { color: inherit; }
.album-progress:empty { display: none; }
.album-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; }
.album-start, .album-index-link, .album-more, .album-footer button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  min-height: 44px;
  font-size: .875rem;
  font-weight: 600;
}
.album-start { padding: 0 18px; border-radius: 24px; color: #172926; background: #fff; }
.album-start:disabled { opacity: .58; }
.album-start:hover:enabled { background: #dcefe0; }
.album-index-link { padding: 0 15px; border: 1px solid #ffffff66; border-radius: 24px; color: white; }
.album-index-link:hover { background: #ffffff1a; }
.album-more:hover:not([aria-disabled='true']), .album-footer button:hover { background: var(--editorial-tint); }
.album-photos { margin-top: clamp(22px, 3vw, 46px); }
.album-photos-heading:has(.album-layout) {
  position: sticky;
  top: var(--editorial-header-height);
  z-index: 2;
}
.album-photos-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 16px;
  margin: 0 calc(-1 * var(--editorial-gutter)) clamp(14px, 1.8vw, 26px);
  padding: 6px var(--editorial-gutter);
  border-bottom: 1px solid var(--editorial-line);
  background: var(--editorial-paper);
}
.album-photos :deep(.photo-card) { scroll-margin-block-start: 32px; }
.album-photos-heading h2 { color: var(--editorial-ink); font: 500 clamp(1.25rem, 1.8vw, 1.6rem)/1.4 var(--font-sans); }
.album-layout {
  position: relative;
  isolation: isolate;
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  border-radius: 999px;
  background: var(--editorial-tint);
}
.album-layout::before {
  content: '';
  position: absolute;
  z-index: -1;
  inset: 3px auto 3px 3px;
  width: calc(50% - 3px);
  background: linear-gradient(150deg, #f0f9ef, #d7eddd);
  box-shadow: inset 0 1px 0 #fff, 0 2px 5px #28664a1a;
  border: 1px solid #accfb7;
  border-radius: 999px;
  transition: transform .38s cubic-bezier(.2,.85,.25,1.12);
}
.album-layout.compact::before { transform: translateX(100%); }
.album-layout button {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 44px;
  padding: 0 12px;
  color: var(--editorial-muted);
  font-size: .8125rem;
  border-radius: 999px;
}
.album-layout button[aria-pressed='true'] { color: var(--editorial-accent); font-weight: 650; }

.album-photos-heading { background: #f8fcf7f0; backdrop-filter: blur(14px) saturate(1.1); }
@media (prefers-reduced-motion: no-preference) {
  .album-start { transition: transform .22s var(--ease-smooth), box-shadow .22s; }
  .album-start:active:enabled { transform: scale(.97); }
  .album-layout button { transition: color .14s, scale .22s var(--ease-smooth); }
  .album-layout button:active { scale: .96; }
}
.album-error { margin-top: 24px; color: #943d2c; text-align: center; }
.album-more { display: flex; width: fit-content; margin: 32px auto 0; padding: 0 20px; border: 1px solid var(--editorial-line); border-radius: 8px; color: var(--editorial-ink); background: #fff; }
.album-more[aria-disabled='true'] { opacity: .65; cursor: wait; }
.album-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-top: clamp(40px, 6vw, 88px);
  padding-top: 12px;
  border-top: 1px solid var(--editorial-line);
  color: var(--editorial-muted);
  font-size: .8125rem;
  font-variant-numeric: tabular-nums;
}
.album-footer button { padding-inline: 10px; border-radius: 8px; color: var(--editorial-accent); }
.album-footer button svg { transform: rotate(90deg); }
@media (min-width: 860px) {
  .album-opening { grid-template: 'intro cover' / minmax(0, 1fr) minmax(0, 2.45fr); }
  .album-cover {
    --print-height: clamp(240px, 62svh, 660px);
    align-self: center;
  }
  .album-opening.long-title { grid-template: 'cover' 'intro' / minmax(0, 1fr); }
}
@media (min-width: 860px) and (max-height: 560px) {
  .album-samples { display: none; }
  .album-cover { align-self: start; }
  .album-intro { gap: 12px; }
  .album-intro h1 { font-size: clamp(1.5rem, 2.5vw, 2.1rem); }
}
@media (max-width: 859px) {
  .album-opening::before { background: linear-gradient(#11192040, #09141df0); }
  .album-intro { display: flex; flex-direction: column; }
  .album-meta { margin-bottom: 6px; font-size: 12px; }
  .album-actions { order: 1; }
  .album-samples { order: 2; }
}
@media (max-height: 680px) and (max-width: 859px) { .album-samples { display: none; } }
@media (max-width: 680px) { .album-layout button { padding: 0 9px; } }
@media (max-width: 420px) and (max-height: 640px) {
  .album-intro h1 { font-size: clamp(1.75rem, 9.5vw, 2rem); }
}
@media (prefers-reduced-motion: reduce) {
  .album-layout::before { transition: none; }
}
</style>
