<script setup lang="ts">
import { RouterLink } from 'vue-router'
import BrandMark from './BrandMark.vue'
import Icon from './Icon.vue'
defineProps<{ galleryId: string; galleryName?: string; active: 'workspace' | 'config'; canReadConfig: boolean }>()
</script>

<template>
  <header class="gallery-navigation">
    <div class="gallery-navigation-inner">
      <RouterLink to="/" class="gallery-brand"><BrandMark :size="28" /><span>阳光明媚</span></RouterLink>
      <div class="gallery-location"><RouterLink to="/">我的空间</RouterLink><span aria-hidden="true">/</span><span class="gallery-name" :title="galleryName">{{ galleryName || '展厅' }}</span></div>
      <nav aria-label="展厅导航" class="gallery-tabs">
        <RouterLink :to="{ name: 'gallery-workspace', params: { id: galleryId } }" :class="{ selected: active === 'workspace' }" :aria-current="active === 'workspace' ? 'page' : undefined"><Icon name="gallery" :size="16" />展厅工作区</RouterLink>
        <RouterLink v-if="canReadConfig" :to="{ name: 'gallery-config', params: { id: galleryId } }" :class="{ selected: active === 'config' }" :aria-current="active === 'config' ? 'page' : undefined"><Icon name="settings" :size="16" />展厅配置</RouterLink>
      </nav>
      <div v-if="$slots.default" class="gallery-account"><slot /></div>
    </div>
  </header>
</template>

<style scoped>
.gallery-navigation { position:relative; z-index:5; background:var(--bg-surface); border-bottom:1px solid var(--border-strong); }
.gallery-navigation-inner { width:min(var(--studio-width),calc(100% - 2 * var(--studio-gutter))); min-height:76px; margin:auto; display:flex; align-items:center; gap:24px; }
.gallery-brand { display:flex; align-items:center; gap:8px; flex-shrink:0; font-weight:650; }
.gallery-location { display:flex; align-items:center; gap:10px; min-width:0; font-size:13px; }
.gallery-location a { flex-shrink:0; padding-block:12px; }
.gallery-name { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; max-width:220px; }
.gallery-tabs { display:flex; gap:4px; margin-left:auto; flex-shrink:0; }
.gallery-tabs a { display:flex; align-items:center; justify-content:center; gap:7px; min-height:44px; padding:8px 16px; border-radius:6px; font-size:14px; }
.gallery-tabs a:hover { background:var(--brand-accent-subtle); }
.gallery-tabs a.selected { color:var(--text-inverse); background:var(--primary-fill); }
.gallery-account { flex-shrink:0; }
@media(max-width:900px) {
  .gallery-navigation-inner { display:grid; grid-template-columns:1fr auto; gap:4px 12px; padding-block:10px; }
  .gallery-brand { grid-column:1; grid-row:1; }
  .gallery-account { grid-column:2; grid-row:1; }
  .gallery-location { grid-column:1 / -1; grid-row:2; }
  .gallery-name { max-width:none; }
  .gallery-tabs { grid-column:1 / -1; grid-row:3; margin:0; }
  .gallery-tabs a { flex:1; padding-inline:8px; }
}
@media(max-width:520px) { .gallery-navigation-inner { width:calc(100% - 24px); } }
</style>
