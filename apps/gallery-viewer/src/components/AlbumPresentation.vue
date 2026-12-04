<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { galleryMediaUrl } from '@vie/gallery-contracts'
import type { PublicGalleryResponse, PublicPhoto } from '../types/api'
import { albumAspectRatio } from '../lib/albumRows'
import AlbumImage from './AlbumImage.vue'
import PhotoWall from './PhotoWall.vue'
import Icon from './Icon.vue'

const props = defineProps<{
  gallery: PublicGalleryResponse | null
  photos: PublicPhoto[]
  total: number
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
const photosPending = computed(() => !props.photos.length && props.total > 0)
const titleHeading = ref<HTMLElement | null>(null)
const photoHeading = ref<HTMLElement | null>(null)

const compact = defineModel<boolean>('compact', { default: false })
const moreButton = ref<HTMLButtonElement | null>(null)
const photoWall = ref<InstanceType<typeof PhotoWall> | null>(null)
let keyboardLoadPending = false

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

function loadMore() {
  if (props.loadingMore) return
  keyboardLoadPending = document.activeElement === moreButton.value
  emit('load-more')
}

watch(() => props.photos.length, async (count, firstNew) => {
  if (count <= firstNew || !keyboardLoadPending) return
  keyboardLoadPending = false
  await nextTick()
  photoWall.value?.focusPhoto(firstNew)
})

watch(() => props.loadingMore, async (loading, wasLoading) => {
  if (loading || !wasLoading || !keyboardLoadPending) return
  await nextTick()
  if (!props.error) return
  keyboardLoadPending = false
  moreButton.value?.focus({ preventScroll: true })
})
</script>

<template>
  <main class="album-main">
    <section class="album-opening" :class="{ 'long-title': longTitle }" aria-labelledby="album-title">
      <figure class="album-cover" :style="{ '--cover-ratio': coverRatio }">
        <div class="album-print">
          <AlbumImage
            v-if="!photosPending || coverSources.some(Boolean)"
            :sources="coverSources"
            :alt="`${title}的封面`"
            :responsive="responsiveCover"
            eager
            priority
            @loaded="emit('first-photo-rendered')"
          >封面暂不可用</AlbumImage>
        </div>
      </figure>
      <div class="album-intro">
        <div class="album-title-block">
          <h1 id="album-title" ref="titleHeading" tabindex="-1">{{ title }}</h1>
          <div class="album-meta">
            <p class="album-count">{{ total }} 张照片</p>
            <span class="album-progress" role="status">{{ photosPending ? '正在加载照片…' : '' }}</span>
          </div>
        </div>
        <div class="album-actions">
          <button class="album-start" type="button" :disabled="!photos.length" @click="emit('start')">
            <Icon name="play" :size="16" /> 开始浏览
          </button>
          <button v-if="photos.length > 1" type="button" class="album-index-link" @click="showIndex">
            <Icon name="grid" :size="15" /> 查看全部
          </button>
        </div>
      </div>
    </section>

    <section v-if="photos.length" id="album-photos" class="album-photos" aria-labelledby="album-photos-title" :aria-busy="loadingMore">
      <header class="album-photos-heading">
        <h2 id="album-photos-title" ref="photoHeading" tabindex="-1">全部照片</h2>
        <div v-if="total > 1" class="album-layout" role="group" aria-label="照片排列方式" :class="{ compact }">
          <button type="button" :aria-pressed="!compact" aria-controls="album-wall" @click="compact = false">
            <Icon name="photo" :size="16" />画册
          </button>
          <button type="button" :aria-pressed="compact" aria-controls="album-wall" @click="compact = true">
            <Icon name="grid" :size="16" />缩略图
          </button>
        </div>
      </header>
      <PhotoWall id="album-wall" ref="photoWall" :photos="photos" :compact="compact" @select="emit('select', $event)" @first-photo-rendered="emit('first-photo-rendered')" />
      <p v-if="error" class="album-error" role="alert">{{ error }}</p>
      <button v-if="photos.length < total" ref="moreButton" type="button" class="album-more" :disabled="loadingMore" @click="loadMore">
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
  --album-stage: #edf6f4;
  --album-rule: #dae8e6;
  --album-ink: #263639;
  width: min(100%, 1520px);
  margin-inline: auto;
  padding: clamp(14px, 2.1vw, 32px) clamp(16px, 3.4vw, 56px) 24px;
}
.album-opening {
  display: grid;
  grid-template-areas: 'cover' 'intro';
  align-items: center;
  gap: clamp(18px, 3.2vw, 48px);
  padding-bottom: clamp(22px, 4vw, 60px);
  border-bottom: 1px solid var(--album-rule);
}
.album-cover {
  --print-height: clamp(168px, 36svh, 380px);
  grid-area: cover;
  min-width: 0;
  display: grid;
  place-items: center;
  padding: 10px;
  border-radius: clamp(12px, 1.6vw, 22px);
  background: var(--album-stage);
}
.album-print {
  position: relative;
  width: min(100%, calc(var(--print-height) * var(--cover-ratio)));
  aspect-ratio: var(--cover-ratio);
  overflow: hidden;
  border-radius: 5px;
  background: #e5efed;
  box-shadow: 0 12px 22px -15px #1a38327a;
}
.album-intro {
  grid-area: intro;
  display: grid;
  gap: clamp(16px, 2vw, 30px);
  min-width: 0;
}
.album-intro h1 {
  color: var(--album-ink);
  font: 710 clamp(2rem, 3.6vw, 3.65rem)/1.14 var(--font-sans);
  letter-spacing: -.035em;
  overflow-wrap: anywhere;
  text-wrap: balance;
}
.album-meta { display: flex; flex-wrap: wrap; gap: 4px 14px; margin-top: 10px; color: #4d645e; font-size: .875rem; }
.album-count { font-variant-numeric: tabular-nums; }
.album-progress { color: #365946; }
.album-progress:empty { display: none; }
.album-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; }
.album-start, .album-index-link, .album-more, .album-footer button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  min-height: 44px;
  font-size: .875rem;
  font-weight: 550;
}
.album-start { padding: 0 18px; border-radius: 10px; color: #163f36; background: #bcebd9; }
.album-start:disabled { opacity: .58; }
.album-start:hover:enabled { background: #a7e2cc; }
.album-index-link { padding: 0 13px; border: 1px solid #d2e2df; border-radius: 10px; color: #294d41; background: #fff; }
.album-index-link:hover, .album-more:hover:not(:disabled), .album-footer button:hover { background: var(--album-stage); }
.album-photos { margin-top: clamp(26px, 3.6vw, 54px); }
.album-photos-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 16px;
  margin-bottom: clamp(20px, 2.8vw, 42px);
}
.album-photos-heading h2 { color: var(--album-ink); font: 680 clamp(1.4rem, 2.4vw, 2.2rem)/1.3 var(--font-sans); }
.album-layout {
  position: relative;
  isolation: isolate;
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  border-radius: 10px;
  background: #e9f4f1;
}
.album-layout::before {
  content: '';
  position: absolute;
  z-index: -1;
  inset: 3px auto 3px 3px;
  width: calc(50% - 3px);
  background: #fff;
  border: 1px solid #c4d7cd;
  border-radius: 7px;
  transition: transform .24s var(--ease-smooth);
}
.album-layout.compact::before { transform: translateX(100%); }
.album-layout button {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 44px;
  padding: 0 12px;
  color: #4a5e4d;
  font-size: .8125rem;
  border-radius: 7px;
}
.album-layout button[aria-pressed='true'] { color: #193c29; font-weight: 650; }
.album-error { margin-top: 24px; color: #943d2c; text-align: center; }
.album-more { display: flex; width: fit-content; margin: 32px auto 0; padding: 0 20px; border: 1px solid #a9c0b4; border-radius: 100px; color: #284c38; }
.album-more:disabled { opacity: .65; cursor: wait; }
.album-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-top: clamp(40px, 6vw, 88px);
  padding-top: 12px;
  border-top: 1px solid var(--album-rule);
  color: #536558;
  font-size: .8125rem;
  font-variant-numeric: tabular-nums;
}
.album-footer button { padding-inline: 10px; border-radius: 8px; color: #314b39; }
.album-footer button svg { transform: rotate(90deg); }
@media (min-width: 860px) {
  .album-opening { grid-template: 'intro cover' / minmax(0, 1fr) minmax(0, 2.45fr); }
  .album-cover {
    --print-height: clamp(240px, 62svh, 660px);
    align-self: start;
    padding: 12px;
  }
  .album-opening.long-title { grid-template: 'cover' 'intro' / minmax(0, 1fr); }
}
@media (min-width: 860px) and (max-height: 560px) {
  .album-intro { gap: 16px; }
  .album-intro h1 { font-size: clamp(1.65rem, 3vw, 2.5rem); }
}
@media (max-width: 680px) { .album-layout button { padding: 0 9px; } }
@media (prefers-reduced-motion: reduce) {
  .album-layout::before { transition: none; }
}
</style>
