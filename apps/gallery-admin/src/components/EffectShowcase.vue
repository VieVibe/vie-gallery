<script setup lang="ts">
import { nextTick, ref } from 'vue'
import BrandMark from './BrandMark.vue'
import Icon from './Icon.vue'

const base = import.meta.env.BASE_URL
const previewOpen = ref(false)
const previewFailed = ref(false)
const playButton = ref<HTMLButtonElement | null>(null)
const closeButton = ref<HTMLButtonElement | null>(null)

async function openPreview() {
  previewFailed.value = false
  previewOpen.value = true
  await nextTick()
  closeButton.value?.focus({ preventScroll: true })
}

async function closePreview() {
  previewOpen.value = false
  await nextTick()
  playButton.value?.focus({ preventScroll: true })
}

function handlePreviewError() {
  previewFailed.value = true
  void closePreview()
}
</script>

<template>
  <section class="showcase" aria-label="照片展厅">
    <img class="showcase-cover" :src="`${base}login-bg-c.jpg`" alt="" width="1920" height="1080" fetchpriority="high" />
    <div v-show="!previewOpen" class="showcase-content">
      <div class="auth-brand-mark"><BrandMark :size="30" /><span>阳光明媚</span></div>
      <div class="showcase-story">
        <h1>把那天的光，<br />送给想念的人。</h1>
        <p class="showcase-summary">选一组照片，做成一本画册，或一场可以走进去的影展。</p>
        <button ref="playButton" class="showcase-play" type="button" @click="openPreview">
          <span class="play-glyph" aria-hidden="true"></span>观看特效演示
        </button>
        <p v-if="previewFailed" class="showcase-error" role="status">暂时无法播放，请重试。</p>
      </div>
    </div>

    <div v-if="previewOpen" class="showcase-player" @keydown.esc.stop.prevent="closePreview">
      <button ref="closeButton" class="showcase-close" type="button" @click="closePreview">
        <Icon name="x" :size="16" aria-hidden="true" />返回封面
      </button>
      <video
        :src="`${base}showcase/moment-portal.webm`"
        aria-label="穿过这一刻特效演示"
        autoplay muted playsinline controls
        @error="handlePreviewError"
      ></video>
    </div>
  </section>
</template>

<style scoped>
.showcase { position: relative; isolation: isolate; display: grid; min-width: 0; min-height: 100svh; color: #fff; background: #edf5f2; }
.showcase-cover, .showcase-player { position: absolute; inset: 0; width: 100%; height: 100%; }
.showcase-cover { display: block; object-fit: cover; object-position: 37% center; }
.showcase-content {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  align-items: flex-start;
  gap: 64px;
  padding: clamp(24px, 4vw, 64px);
  background: linear-gradient(12deg, #0c1d22ed, #0d22276e 45%, transparent 74%);
}
.auth-brand-mark {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 12px 6px 6px;
  border-radius: 11px;
  color: #263939;
  background: #fffffff0;
  font-size: 16px;
  font-weight: 680;
  white-space: nowrap;
}
.auth-brand-mark :deep(.sun-mark) { display: flex; }
.showcase-story h1 { font: 400 clamp(2.2rem, 4.15vw, 4.15rem)/1.32 Georgia, 'Songti SC', 'SimSun', serif; letter-spacing: .025em; }
.showcase-summary { margin-top: 14px; color: #f6fbfa; font-size: clamp(.875rem, 1.2vw, 1.0625rem); line-height: 1.65; }
.showcase-story { text-shadow: 0 2px 16px #182c33a6; }
.showcase-play, .showcase-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 44px;
  padding: 0 15px;
  border-radius: 9px;
  background: #fff;
  color: #244440;
  font-size: .875rem;
  font-weight: 650;
}
.showcase-play { margin-top: 22px; border-radius: 24px; padding: 0 18px; }
.showcase-play:hover, .showcase-close:hover { background: #e5f8ef; }
.showcase-play:focus-visible, .showcase-close:focus-visible { outline-color: #d0f5e8; }
.play-glyph { width: 0; height: 0; border-block: 5px solid transparent; border-inline-start: 8px solid currentColor; }
.showcase-error { margin-top: 8px; font-size: .875rem; }
.showcase-player { display: grid; grid-template-rows: auto minmax(0, 1fr); align-items: center; gap: 12px; padding: clamp(12px, 2vw, 32px); background: #0a1318; }
.showcase-player video { display: block; width: 100%; max-height: 100%; min-height: 0; aspect-ratio: 11 / 7; border-radius: 10px; object-fit: contain; }
.showcase-close { justify-self: end; }
.showcase-close:focus-visible { outline-color: var(--border-focus); }

@media (max-width: 760px) {
  .showcase { min-height: clamp(282px, 52vw, 400px); }
  .showcase-content { gap: 30px; padding: 17px 20px 20px; }
  .showcase-story h1 { font-size: clamp(1.85rem, 6vw, 2.7rem); }
  .showcase-summary { margin-top: 8px; }
  .showcase-play { margin-top: 12px; }
}
</style>
