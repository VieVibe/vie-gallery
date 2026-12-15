<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import type { WorkspacePhoto } from '../../composables/useGalleryWorkspace'
import Icon from '../Icon.vue'

defineProps<{ photos: WorkspacePhoto[]; saving: boolean; error: string }>()
const emit = defineEmits<{ close: []; cover: [photo: WorkspacePhoto] }>()
const dialog = ref<HTMLDialogElement>()
const zoom = ref(false)
const x = ref(50)
const y = ref(50)
const failedUrls = ref(new Set<string>())

function source(photo: WorkspacePhoto) {
  return [zoom.value && photo.originalUrl, photo.thumbnailUrl, photo.originalUrl]
    .find((url): url is string => !!url && !failedUrls.value.has(url))
}

function point(event: PointerEvent) {
  if (!zoom.value || (event.pointerType !== 'mouse' && !event.buttons)) return
  const box = (event.currentTarget as HTMLElement).getBoundingClientRect()
  x.value = Math.max(0, Math.min(100, (event.clientX - box.left) / box.width * 100))
  y.value = Math.max(0, Math.min(100, (event.clientY - box.top) / box.height * 100))
}
function move(event: KeyboardEvent) {
  if (!zoom.value) return
  const delta = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }[event.key]
  if (!delta) return
  event.preventDefault()
  x.value = Math.max(0, Math.min(100, x.value + delta[0]))
  y.value = Math.max(0, Math.min(100, y.value + delta[1]))
}
onMounted(() => dialog.value?.showModal())
onBeforeUnmount(() => dialog.value?.close())
</script>

<template>
  <Teleport to="body">
    <dialog ref="dialog" aria-label="对比选片" class="comparison" @cancel.prevent="emit('close')" @keydown="move">
      <header>
        <h2>对比选片</h2>
        <button type="button" :aria-pressed="zoom" @click="zoom = !zoom; x = y = 50">
          {{ zoom ? '还原全图' : '同步放大' }}
        </button>
        <button type="button" aria-label="关闭对比" @click="emit('close')"><Icon name="x" /></button>
      </header>
      <div class="proofs" :data-count="photos.length">
        <figure v-for="(photo, index) in photos" :key="photo.id">
          <div class="print" :class="{ zoom }" @pointerdown="point" @pointermove="point">
            <img v-if="source(photo)" :key="source(photo)" :src="source(photo)" :alt="photo.title || '未命名照片'"
              :style="{ transformOrigin: x + '% ' + y + '%', '--ratio': photo.width && photo.height ? photo.width / photo.height : 1 }" draggable="false"
              @error="failedUrls.add(($event.target as HTMLImageElement).getAttribute('src')!)" />
            <span v-else>预览暂不可用</span>
          </div>
          <figcaption>
            <div><strong>{{ index + 1 }}　{{ photo.title || '未命名照片' }}</strong>
              <small v-if="photo.width && photo.height">{{ photo.width }} × {{ photo.height }}</small>
            </div>
            <button type="button" :disabled="photo.cover || saving" @click="emit('cover', photo)">
              <Icon name="star" :size="15" />{{ photo.cover ? '当前封面' : '设为封面' }}
            </button>
          </figcaption>
        </figure>
      </div>
      <p role="status">{{ error || (saving ? '正在设置封面…' : zoom ? '在照片上移动或用方向键，同步查看相同位置。' : '放大后可同时查看每张照片的细节。') }}</p>
    </dialog>
  </Teleport>
</template>

<style scoped>
:global(body:has(.comparison[open])) { overflow: hidden; }
.comparison {
  position: fixed; inset: 0; width: 100%; max-width: none; height: 100dvh; max-height: none;
  margin: 0; border: none; background: #10181b; color: #f8faf8; padding: 0 clamp(12px, 3vw, 48px);
  overscroll-behavior: contain; color-scheme: dark;
}
.comparison[open] { display: grid; grid-template-rows: auto 1fr auto; }
.comparison::backdrop { background: #10181b; }
header, figcaption, button { display: flex; align-items: center; gap: 12px; }
header { padding-block: max(12px, env(safe-area-inset-top)) 16px; }
h2 { margin-right: auto; font-size: clamp(17px, 2vw, 24px); font-weight: 500; }
button { min-width: 44px; min-height: 44px; justify-content: center; padding: 0 12px; border-radius: 6px; border: 1px solid #ffffff42; color: inherit; font-size: 14px; gap: 6px; white-space: nowrap; }
button:not(:disabled):hover, button[aria-pressed=true] { background: #ffffff22; }
button:disabled { color: #a3dec4; }
button:focus-visible { outline: 2px solid #a3dec4; outline-offset: 2px; }
.proofs { display: grid; gap: 16px; grid-template-columns: repeat(2, minmax(0,1fr)); grid-auto-rows: minmax(184px,1fr); }
.proofs[data-count="3"] { grid-template-columns: repeat(3, minmax(0,1fr)); }
figure { display: grid; grid-template-rows: minmax(0,1fr) auto; margin: 0; }
.print { display: grid; place-items: center; min-height: 0; overflow: hidden; background: #070c0e; position: relative; }
.print img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; }
.print { container-type: size; }
.print.zoom img { width: min(100cqw, calc(100cqh * var(--ratio))); height: auto; margin: auto; }
.print.zoom { touch-action: none; cursor: crosshair; }
.zoom img { transform: scale(2.5); }
figcaption { justify-content: space-between; padding: 12px 0; }
figcaption div { min-width: 0; }
strong { display: block; font-size: 15px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
small, p { color: #b2c2c1; font-size: 13px; }
p { padding: 10px 0 max(18px, env(safe-area-inset-bottom)); text-align: center; }
@media(max-width: 800px) {
  .proofs, .proofs[data-count="3"] { grid-template-columns: repeat(2, minmax(0,1fr)); gap: 8px; }
  .proofs[data-count="2"] { grid-template-columns: 1fr; }
  figcaption { padding: 6px 0; gap: 5px; }
  .proofs:not([data-count="2"]) figcaption { display: grid; grid-template-columns: minmax(0,1fr); }
  strong, button { font-size: 13px; }
  small { display: none; }
}
</style>
