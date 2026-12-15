<script setup lang="ts">
import { ref, watch, onUnmounted, nextTick } from 'vue'
import Sortable from 'sortablejs'
import type { WorkspacePhoto } from '../../composables/useGalleryWorkspace'
import Icon from '../Icon.vue'
import PhotoThumbnail from './PhotoThumbnail.vue'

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
  (event: 'update-title', payload: { photo: WorkspacePhoto; title: string }): void
}>()

const listRef = ref<HTMLElement | null>(null)
const editingTitleId = ref<string | null>(null)
const editingTitleValue = ref('')

watch(() => props.photos, () => {
  // 列表刷新后，正在编辑的行可能已不存在，退出编辑态避免悬挂输入框。
  if (editingTitleId.value && !props.photos.some(p => p.id === editingTitleId.value)) {
    editingTitleId.value = null
  }
})

let sortableInstance: Sortable | null = null

watch([listRef, () => props.canWrite, () => props.sortable], ([element, canWriteValue, sortable]) => {
  sortableInstance?.destroy()
  sortableInstance = null
  if (!element || !canWriteValue || !sortable) return
  sortableInstance = new Sortable(element, {
    draggable: '.photo-list-row',
    filter: 'button, input, a',
    preventOnFilter: false,
    handle: '.row-drag-handle',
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

function startEditTitle(photo: WorkspacePhoto) {
  if (!props.canWrite) return
  editingTitleId.value = photo.id
  editingTitleValue.value = photo.title || ''
  nextTick(() => {
    const input = listRef.value?.querySelector<HTMLInputElement>('.row-title-input')
    input?.focus()
    input?.select()
  })
}

function focusTitle(photo: WorkspacePhoto) {
  nextTick(() => {
    const row = Array.from(listRef.value?.querySelectorAll<HTMLElement>('.photo-list-row') || [])
      .find(element => element.dataset.photoId === photo.id)
    row?.querySelector<HTMLButtonElement>('.row-title')?.focus()
  })
}

function saveTitle(photo: WorkspacePhoto, restoreFocus = false) {
  if (editingTitleId.value !== photo.id) return
  const trimmed = editingTitleValue.value.trim()
  editingTitleId.value = null
  if (trimmed !== (photo.title || '')) {
    emit('update-title', { photo, title: trimmed })
  }
  if (restoreFocus) focusTitle(photo)
}

function cancelEditTitle(photo: WorkspacePhoto) {
  if (editingTitleId.value !== photo.id) return
  editingTitleId.value = null
  editingTitleValue.value = photo.title || ''
  focusTitle(photo)
}

function onTitleKeydown(event: KeyboardEvent, photo: WorkspacePhoto) {
  if (event.isComposing) return
  if (event.key === 'Enter') {
    event.preventDefault()
    saveTitle(photo, true)
  } else if (event.key === 'Escape') {
    event.preventDefault()
    cancelEditTitle(photo)
  }
}

function statusLabel(status?: string) {
  if (status === 'PROCESSING') return '处理中'
  if (status === 'FAILED') return '失败'
  if (status === 'DELETED') return '已删除'
  return '已就绪'
}
</script>

<template>
  <div ref="listRef" class="photo-rows">
    <div
      v-for="(photo, index) in photos"
      :key="photo.id"
      :data-photo-id="photo.id"
      class="photo-list-row"
      :class="{ 'is-selected': selectedIds.has(photo.id) }"
      @click="emit('open', photo)"
    >
      <button
        v-if="canWrite"
        class="row-select"
        type="button"
        :aria-label="selectedIds.has(photo.id) ? '取消选择' : '选择照片'"
        :aria-pressed="selectedIds.has(photo.id)"
        @click.stop="emit('toggle-select', photo.id, $event.shiftKey)"
      >
        <span class="select-box" :class="{ checked: selectedIds.has(photo.id) }">
          <Icon v-if="selectedIds.has(photo.id)" name="check" :size="12" />
        </span>
      </button>
      <span v-if="canWrite && sortable" class="row-drag-handle" aria-hidden="true" @click.stop>
        <Icon name="grip" :size="14" />
      </span>
      <button class="row-preview" type="button" :aria-label="`预览照片：${photo.title || '未命名照片'}`" @click.stop="emit('open', photo)">
        <PhotoThumbnail class="row-thumb" :photo="photo" compact />
      </button>

      <div class="row-main" @click.stop>
        <template v-if="editingTitleId === photo.id">
          <input
            class="row-title-input"
            v-model="editingTitleValue"
            type="text"
            maxlength="160"
            placeholder="输入照片标题"
            aria-label="照片标题"
            @blur="saveTitle(photo)"
            @keydown="onTitleKeydown($event, photo)"
          />
        </template>
        <button
          v-else
          class="row-title"
          type="button"
          :title="canWrite ? '点击修改标题' : ''"
          @click="canWrite ? startEditTitle(photo) : emit('open', photo)"
        >
          <span class="row-title-text">{{ photo.title || '未命名照片' }}</span>
          <Icon v-if="canWrite" name="edit" :size="12" class="row-edit-hint" />
        </button>
        <div class="row-meta">
          <span v-if="photo.width && photo.height" class="row-meta-tag">{{ photo.width }}×{{ photo.height }}</span>
          <span class="row-meta-tag" :class="`row-status-${(photo.status || '').toLowerCase()}`">
            {{ statusLabel(photo.status) }}
          </span>
          <span v-if="photo.cover" class="row-meta-tag is-cover">
            <Icon name="star" :size="10" />
            封面
          </span>
        </div>
      </div>

      <div v-if="canWrite" class="row-actions" @click.stop>
        <button
          v-if="!photo.cover && photo.status === 'READY'"
          class="row-action-btn"
          type="button"
          title="设为封面"
          @click="emit('set-cover', photo)"
        >
          <Icon name="star" :size="14" />
        </button>
        <button
          class="row-action-btn"
          type="button"
          title="前移"
          :disabled="!sortable || index === 0"
          @click="emit('move-photo', { id: photo.id, direction: 'up' })"
        >
          <Icon name="arrow-up" :size="14" />
        </button>
        <button
          class="row-action-btn"
          type="button"
          title="后移"
          :disabled="!sortable || index === photos.length - 1"
          @click="emit('move-photo', { id: photo.id, direction: 'down' })"
        >
          <Icon name="arrow-down" :size="14" />
        </button>
        <button class="row-action-btn is-danger" type="button" title="删除" @click="emit('delete', photo)">
          <Icon name="trash" :size="14" />
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.photo-rows {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.photo-list-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 14px;
  border-radius: 12px;
  background: var(--bg-surface);
  border: 1px solid rgba(226, 232, 240, 0.9);
  cursor: pointer;
  transition: box-shadow 0.15s ease, border-color 0.15s ease;
}

.photo-list-row:hover {
  border-color: var(--brand-accent-border);
  box-shadow: 0 4px 14px rgba(15, 23, 42, 0.06);
}

.photo-list-row.is-selected {
  border-color: var(--brand-accent);
  background: var(--brand-accent-subtle);
  box-shadow: inset 3px 0 var(--brand-accent);
}

.photo-list-row.sortable-ghost {
  opacity: 0.4;
}

.photo-list-row.sortable-chosen {
  box-shadow: 0 10px 24px rgba(15, 23, 42, 0.14);
}

.row-select {
  background: none;
  border: none;
  padding: 0;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 44px;
  min-height: 44px;
}

.row-preview {
  padding: 0;
  border: 0;
  border-radius: 8px;
  overflow: hidden;
  background: transparent;
  flex-shrink: 0;
  cursor: pointer;
}

.row-preview .row-thumb {
  display: block;
}

.select-box {
  width: 18px;
  height: 18px;
  border-radius: 5px;
  border: 1.5px solid #cbd5e1;
  background: var(--bg-surface);
  display: grid;
  place-items: center;
  color: var(--bg-surface);
  transition: background-color .18s, border-color .18s, color .18s;
}

.select-box.checked {
  background: var(--brand-accent);
  border-color: var(--brand-accent);
}

.row-drag-handle {
  display: flex;
  align-items: center;
  color: #cbd5e1;
  cursor: grab;
  padding: 4px 2px;
}

.row-drag-handle:active {
  cursor: grabbing;
}

.row-thumb {
  width: 64px;
  height: 44px;
  object-fit: cover;
  border-radius: 8px;
  flex-shrink: 0;
  background: var(--bg-app);
}

.row-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.row-title {
  background: none;
  border: none;
  padding: 0;
  min-height: 44px;
  font-family: inherit;
  text-align: left;
  font-size: 13.5px;
  font-weight: 600;
  color: var(--text-primary);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.row-title:hover {
  color: var(--brand-deep);
}

.row-title-text {
  overflow: hidden;
  text-overflow: ellipsis;
}

.row-edit-hint {
  opacity: 0.45;
  flex-shrink: 0;
}

.row-title-input {
  box-sizing: border-box;
  min-width: 0;
  min-height: 44px;
  font-family: inherit;
  padding: 4px 10px;
  border-radius: 6px;
  border: 1px solid var(--brand-accent);
  font-size: 13px;
  font-weight: 600;
  color: var(--text-primary);
  outline: none;
  width: min(320px, 100%);
}

.row-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.row-meta-tag {
  font-size: 11px;
  padding: 1px 7px;
  border-radius: 9999px;
  background: rgba(148, 163, 184, 0.14);
  color: var(--text-secondary);
  display: inline-flex;
  align-items: center;
  gap: 3px;
}

.row-status-ready {
  background: var(--mint-soft);
  color: var(--status-success);
}

.row-status-processing {
  background: var(--status-warning-surface);
  color: var(--status-warning);
}

.row-status-failed {
  background: var(--status-error-surface);
  color: var(--status-error);
}

.row-meta-tag.is-cover {
  background: var(--brand-accent-subtle);
  color: var(--brand-deep);
  font-weight: 700;
}

.row-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.row-action-btn {
  width: 44px;
  height: 44px;
  display: grid;
  place-items: center;
  border-radius: 8px;
  border: none;
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
  transition: background-color .18s, border-color .18s, color .18s;
}

.row-action-btn:hover:not(:disabled) {
  background: var(--bg-app);
  color: var(--text-primary);
}

.row-action-btn:disabled {
  opacity: 0.35;
  cursor: default;
}

.row-action-btn.is-danger:hover {
  background: rgba(239, 68, 68, 0.12);
  color: #dc2626;
}

@media (prefers-reduced-motion: reduce) {
  .photo-list-row,
  .row-action-btn,
  .select-box {
    transition: none !important;
  }
}

@media (max-width: 600px) {
  .row-title-input {
    font-size: 16px;
  }

  .row-main:has(.row-title-input) {
    flex-basis: 100%;
  }

  .photo-list-row {
    flex-wrap: wrap;
    gap: 8px;
    padding: 10px;
  }

  .row-main {
    flex-basis: calc(100% - 160px);
  }

  .row-actions {
    width: 100%;
    justify-content: flex-end;
    padding-top: 4px;
    border-top: 1px solid var(--border-subtle, var(--border-strong));
  }
}
</style>
