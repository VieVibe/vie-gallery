<script setup lang="ts">
import { computed, ref } from 'vue'
import type { PublicPhoto } from '../types/api'
import { albumRows } from '../lib/albumRows'
import { exhibitionTitle, photoLabel } from '../lib/photoTitle'
import AlbumImage from './AlbumImage.vue'
import Icon from './Icon.vue'

const props = defineProps<{ photos: PublicPhoto[]; prioritizeFirstPhotos?: boolean; compact?: boolean }>()
const emit = defineEmits<{ select: [index: number]; firstPhotoRendered: [] }>()
const rows = computed(() => albumRows(props.photos))
const wall = ref<HTMLElement | null>(null)

function focusPhoto(index: number) {
  wall.value?.querySelectorAll<HTMLButtonElement>('.photo-card')[index]?.focus()
}

let lastReadingPhoto: HTMLButtonElement | undefined
function captureReadingPhoto(top: number) {
  if (!wall.value) return
  const bounds = wall.value.getBoundingClientRect()
  if (bounds.top >= top || bounds.bottom <= top) {
    lastReadingPhoto = undefined
    return
  }
  const first = Array.from(wall.value.querySelectorAll<HTMLButtonElement>('.photo-card'))
    .find(card => card.getBoundingClientRect().bottom > top)
  // A compact row can contain several works. Keep the original one on a round trip.
  if (first && lastReadingPhoto?.isConnected &&
    Math.abs(lastReadingPhoto.getBoundingClientRect().top - first.getBoundingClientRect().top) < 1) return lastReadingPhoto
  lastReadingPhoto = first
  return first
}
defineExpose({ focusPhoto, captureReadingPhoto })
</script>

<template>
  <div ref="wall" class="photo-wall" :class="{ compact }">
    <div
      v-for="row in rows"
      :key="row.items[0].index"
      class="photo-row"
      :style="{ '--columns': row.items.map(item => `minmax(0, ${item.ratio}fr)`).join(' '), '--row-width': `${row.ratio * 490}px` }"
    >
      <button
        v-for="{ photo, index, ratio } in row.items"
        :key="index"
        type="button"
        class="photo-card"
        :aria-label="`查看照片 ${index + 1}：${photoLabel(photo.title, index)}`"
        @click="emit('select', index)"
      >
        <span class="photo-frame" :style="{ '--photo-ratio': ratio }">
          <AlbumImage
            :sources="[photo.previewUrl, photo.thumbnailUrl, photo.mediumUrl, photo.textureUrl]"
            :alt="photoLabel(photo.title, index)"
            :eager="prioritizeFirstPhotos && index < 2"
            :priority="prioritizeFirstPhotos && index === 0"
            @loaded="index === 0 && emit('firstPhotoRendered')"
          />
          <span class="open-photo" aria-hidden="true"><Icon name="maximize" :size="15" /></span>
        </span>
        <span class="photo-credit">
          <span class="photo-number" aria-hidden="true">{{ String(index + 1).padStart(2, '0') }}</span>
          <span v-if="exhibitionTitle(photo.title)" class="photo-caption">{{ exhibitionTitle(photo.title) }}</span>
        </span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.photo-wall { display: grid; gap: clamp(24px, 3.5vw, 56px); }
.photo-row {
  display: grid;
  grid-template-columns: var(--columns);
  align-items: start;
  gap: clamp(12px, 1.8vw, 24px);
  width: min(100%, var(--row-width));
  margin-inline: auto;
}
.photo-card { min-width: 0; padding: 0; color: var(--text-main); text-align: left; }
.photo-frame {
  position: relative;
  display: block;
  width: 100%;
  aspect-ratio: var(--photo-ratio);
  outline: 1px solid transparent;
  outline-offset: 4px;
  overflow: hidden;
  border-radius: 6px;
  background: var(--editorial-tint);
  transition: outline-color .25s ease, transform .2s var(--ease-smooth);
}
.open-photo {
  position: absolute;
  right: 10px;
  top: 10px;
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  color: var(--editorial-accent);
  background: #fff;
  opacity: 0;
  transform: translateY(-4px);
  transition: opacity .18s, transform .2s var(--ease-smooth);
}
@media (hover: hover) {
  .photo-card:hover .photo-frame { outline-color: var(--editorial-control); }
  .photo-card:hover .open-photo { opacity: 1; transform: none; }
}
@media (hover: none) and (pointer: coarse) {
  .open-photo {
    opacity: .82;
    transform: none;
    background: #fffffff0;
    box-shadow: 0 1px 7px #242a3b33;
  }
  .compact .open-photo { right: 6px; top: 6px; width: 25px; height: 25px; }
}
.photo-card:active .photo-frame { outline-color: var(--editorial-accent); transform: scale(.985); }
.photo-card:focus-visible .open-photo { opacity: 1; transform: none; }
.photo-card:focus-visible { outline: 2px solid var(--accent); outline-offset: 5px; }
.photo-credit { display: flex; align-items: baseline; gap: 10px; padding-top: 10px; color: var(--editorial-ink); line-height: 1.45; }
.photo-number { color: var(--editorial-muted); font: .75rem/1.5 var(--font-mono); }
.photo-caption { font-size: .9375rem; font-weight: 550; overflow-wrap: anywhere; }
.photo-wall.compact { grid-template-columns: repeat(auto-fill, minmax(min(155px, 100%), 1fr)); align-items: start; gap: 20px clamp(10px, 1.5vw, 22px); }
.compact .photo-row { display: contents; }
.compact .photo-frame { aspect-ratio: 16/11; }
.compact .photo-frame :deep(img) { object-fit: cover; }
.compact .photo-caption { font-size: .8125rem; }
.compact .photo-credit { gap: 6px; }
@media (max-width: 640px) {
  .photo-row { grid-template-columns: minmax(0, 1fr); gap: 28px; width: 100%; }
  .photo-frame { max-height: 78svh; }
  .photo-wall.compact { grid-template-columns: repeat(auto-fill, minmax(min(104px, 100%), 1fr)); }
}
@media (prefers-reduced-motion: reduce) {
  .photo-frame, .open-photo { transition: none; }
  .open-photo { transform: none; }
  .photo-card:active .photo-frame { transform: none; }
}
</style>
