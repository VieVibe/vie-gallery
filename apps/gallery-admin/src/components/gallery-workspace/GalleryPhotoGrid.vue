<script setup lang="ts">
import { ref, watch, onUnmounted } from 'vue'
import Sortable from 'sortablejs'
import type { WorkspacePhoto } from '../../composables/useGalleryWorkspace'
import GalleryPhotoCard from './GalleryPhotoCard.vue'

const props = defineProps<{
  photos: WorkspacePhoto[]
  canWrite: boolean
  sortable: boolean
  selectedIds: ReadonlySet<string>
}>()

const emit = defineEmits<{
  (event: 'open', photo: WorkspacePhoto): void
  (event: 'set-cover', photo: WorkspacePhoto): void
  (event: 'delete', photo: WorkspacePhoto): void
  (event: 'toggle-select', id: string, range: boolean): void
  (event: 'move-photo', payload: { id: string; direction: 'up' | 'down' }): void
  (event: 'reorder', payload: { fromIndex: number; toIndex: number }): void
}>()

const gridRef = ref<HTMLElement | null>(null)

// 拖拽排序：仅在"全部"视图且可写时启用。
let sortableInstance: Sortable | null = null

watch([gridRef, () => props.canWrite, () => props.sortable], ([element, canWriteValue, sortable]) => {
  sortableInstance?.destroy()
  sortableInstance = null
  if (!element || !canWriteValue || !sortable) return
  sortableInstance = new Sortable(element, {
    draggable: '.photo-card',
    filter: 'button, input, a',
    preventOnFilter: false,
    animation: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 150,
    ghostClass: 'sortable-ghost',
    chosenClass: 'sortable-chosen',
    onEnd: event => {
      const { oldDraggableIndex: oldIndex, newDraggableIndex: newIndex } = event
      if (oldIndex === undefined || newIndex === undefined || oldIndex === newIndex) return
      emit('reorder', { fromIndex: oldIndex, toIndex: newIndex })
    }
  })
}, { immediate: true, flush: 'post' })

onUnmounted(() => {
  sortableInstance?.destroy()
  sortableInstance = null
})
</script>

<template>
  <div ref="gridRef" class="photos-masonry-grid photo-grid">
    <GalleryPhotoCard
      v-for="(photo, index) in photos"
      :key="photo.id"
      :photo="photo"
      :can-write="canWrite"
      :selected="selectedIds.has(photo.id)"
      :can-move-up="sortable && index > 0"
      :can-move-down="sortable && index < photos.length - 1"
      @open="emit('open', photo)"
      @set-cover="$emit('set-cover', photo)"
      @delete="$emit('delete', photo)"
      @toggle-select="emit('toggle-select', photo.id, $event)"
      @move-up="$emit('move-photo', { id: photo.id, direction: 'up' })"
      @move-down="$emit('move-photo', { id: photo.id, direction: 'down' })"
    />
  </div>
</template>

<style scoped>
.photos-masonry-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 16px;
}

/* 拖拽排序反馈 */
.photo-card.sortable-ghost {
  opacity: 0.35;
}

.photo-card.sortable-chosen {
  cursor: grabbing;
  box-shadow: 0 12px 28px rgba(15, 23, 42, 0.18);
}

@media (max-width: 1200px) {
  .photos-masonry-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 768px) {
  .photos-masonry-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
