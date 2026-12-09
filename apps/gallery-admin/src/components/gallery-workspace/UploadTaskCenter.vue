<script setup lang="ts">
import { computed, onUnmounted, ref, useId, watch } from 'vue'
import type { TaskFilter, UploadTask, UploadTaskSummary } from '@vie/gallery-contracts'
import { isFinishedTask } from '../../composables/useUploadTasks'
import Icon from '../Icon.vue'

const props = withDefaults(defineProps<{
  tasks: UploadTask[]
  summary: UploadTaskSummary
  loading: boolean
  refreshing?: boolean
  uploadProgress?: number
  error?: Error | null
  canWrite?: boolean
  filter: TaskFilter
}>(), { refreshing: false, error: null, canWrite: false })

const emit = defineEmits<{
  (event: 'update:filter', value: TaskFilter): void
  (event: 'refresh'): void
  (event: 'retry', task: UploadTask): void
  (event: 'cancel', task: UploadTask): void
}>()

const completedOpen = ref(false)
const completedListId = useId()
const queued = computed(() => props.tasks.filter(task => task.status === 'QUEUED'))
const processing = computed(() => props.tasks.filter(task => task.status === 'PROCESSING' || task.status === 'CANCEL_REQUESTED'))
const finished = computed(() => props.tasks.filter(isFinishedTask))
const failed = computed(() => finished.value.filter(task => task.status === 'FAILED'))
const total = computed(() => Object.values(props.summary).reduce((sum, count) => sum + count, 0))

const filters = computed(() => ({
  ALL: { label: '全部', count: props.tasks.length, empty: '还没有上传记录。' },
  ACTIVE: { label: '进行中', count: queued.value.length + processing.value.length, empty: '当前记录中没有进行中的任务。' },
  FAILED: { label: '失败', count: failed.value.length, empty: '当前记录中没有失败的任务。' },
  COMPLETED: { label: '已结束', count: finished.value.length, empty: '当前记录中没有已结束的任务。' }
}))

const groups = computed(() => {
  const showActive = props.filter === 'ALL' || props.filter === 'ACTIVE'
  return [
    { title: '排队中', tasks: queued.value, visible: showActive, collapsible: false },
    { title: '处理中', tasks: processing.value, visible: showActive, collapsible: false },
    { title: '失败任务', tasks: failed.value, visible: props.filter === 'FAILED' || props.filter === 'ALL', collapsible: false },
    { title: '已结束', tasks: props.filter === 'ALL' ? finished.value.filter(task => task.status !== 'FAILED') : finished.value, visible: props.filter === 'ALL' || props.filter === 'COMPLETED', collapsible: true }
  ].filter(group => group.visible && group.tasks.length)
})

watch(() => props.filter, filter => { completedOpen.value = filter === 'COMPLETED' })

function fileLabel(task: UploadTask) {
  return task.filename || '未命名文件'
}

const resultIcons: Partial<Record<UploadTask['status'], string>> = {
  SUCCEEDED: 'check',
  FAILED: 'alert-circle',
  CANCELLED: 'x'
}

function statusCopy(task: UploadTask) {
  switch (task.status) {
    case 'QUEUED': return '等待处理'
    case 'PROCESSING': return '处理中'
    case 'CANCEL_REQUESTED': return '正在取消…'
    case 'FAILED': return task.errorMessage || '处理失败'
    case 'CANCELLED': return '已取消'
    default: return '已完成'
  }
}

const copyFeedback = ref<{ taskId: string; manual: boolean } | null>(null)
let feedbackTimer: number | undefined
let copyAttempt = 0
onUnmounted(() => window.clearTimeout(feedbackTimer))

async function copyRequestId(task: UploadTask, event: MouseEvent) {
  if (!task.requestId) return
  const attempt = ++copyAttempt
  const button = event.currentTarget as HTMLButtonElement
  const focus = document.activeElement
  let manual = false
  try {
    await navigator.clipboard.writeText(task.requestId)
  } catch {
    manual = true
  }
  if (attempt !== copyAttempt || !button.isConnected) return
  if (manual && document.activeElement === focus) {
    const input = button.parentElement?.querySelector('input')
    input?.focus({ preventScroll: true })
    input?.select()
  }
  window.clearTimeout(feedbackTimer)
  copyFeedback.value = { taskId: task.id, manual }
  if (!manual) feedbackTimer = window.setTimeout(() => { copyFeedback.value = null }, 2000)
}
</script>

<template>
  <section class="task-panel ripple-surface" aria-label="上传任务中心">
    <Transition name="transfer">
      <div v-if="uploadProgress !== undefined" class="transfer-status green-flow">
        <Icon name="upload" :size="18" aria-hidden="true" />
        <span>正在上传 {{ uploadProgress }}%</span>
        <progress :value="uploadProgress" max="100" aria-label="本批照片上传进度" />
      </div>
    </Transition>
    <header class="task-head">
      <div class="task-summary-bar" role="group" aria-label="相册任务总数">
        <span class="summary-chip queued">排队 <strong>{{ summary.queued }}</strong></span>
        <span class="summary-chip processing">处理中 <strong>{{ summary.processing + summary.cancelRequested }}</strong></span>
        <span class="summary-chip succeeded">已完成 <strong>{{ summary.succeeded }}</strong></span>
        <span v-if="summary.failed" class="summary-chip failed">失败 <strong>{{ summary.failed }}</strong></span>
        <span v-if="summary.cancelled" class="summary-chip">已取消 <strong>{{ summary.cancelled }}</strong></span>
      </div>
      <button class="refresh-btn" type="button" :title="refreshing ? '正在刷新…' : '刷新任务列表'"
        :aria-disabled="loading || refreshing" @click="!loading && !refreshing && emit('refresh')">
        <Icon name="refresh" :size="16" :class="{ spinning: refreshing }" />
        {{ refreshing ? '刷新中' : '刷新' }}
      </button>
    </header>

    <p v-if="tasks.length && total > tasks.length" class="record-range">显示最近 {{ tasks.length }} 条记录，共 {{ total }} 条。</p>
    <div class="task-filter-chips" role="group" aria-label="筛选上传记录">
      <button v-for="(option, key) in filters" :key="key" class="filter-chip" type="button"
        :aria-pressed="filter === key" @click="emit('update:filter', key)">
        {{ option.label }} <span class="filter-count">{{ option.count }}</span>
      </button>
    </div>

    <p v-if="loading && !tasks.length" class="task-empty" role="status">正在读取上传记录…</p>
    <div v-else-if="error" class="task-empty task-error">
      <p role="alert">{{ error.message }}</p>
      <button class="btn btn-secondary" type="button" :aria-disabled="refreshing" @click="!refreshing && emit('refresh')">
        {{ refreshing ? '正在重试…' : '重试加载' }}
      </button>
    </div>
    <p v-else-if="!filters[filter].count" class="task-empty" role="status">
      {{ filters[filter].empty }}<span v-if="filter === 'ALL' && canWrite">添加照片后，可在这里查看处理进度。</span>
    </p>

    <div v-else class="task-groups">
      <section v-for="group in groups" :key="group.title" class="task-group">
        <button v-if="group.collapsible" class="collapse" type="button" :aria-expanded="completedOpen"
          :aria-controls="completedListId" @click="completedOpen = !completedOpen">
          {{ group.title }} · {{ group.tasks.length }}
          <Icon name="chevron-down" :size="16" :class="{ rotated: !completedOpen }" />
        </button>
        <h3 v-else>{{ group.title }} · {{ group.tasks.length }}</h3>
        <ul v-show="!group.collapsible || completedOpen" :id="group.collapsible ? completedListId : undefined" class="task-list">
          <li v-for="task in group.tasks" :key="task.id" class="task-item" :data-status="task.status">
            <span class="task-thumb" aria-hidden="true">
              <Icon :name="resultIcons[task.status] || 'photo'" :size="18" />
              <img v-if="!isFinishedTask(task) && (task.thumbnailUrl || task.photoThumbnailUrl)" :key="task.thumbnailUrl || task.photoThumbnailUrl || undefined"
                :src="task.thumbnailUrl || task.photoThumbnailUrl || undefined" alt="" loading="lazy" decoding="async"
                @error="($event.currentTarget as HTMLImageElement).hidden = true" />
            </span>
            <div class="task-copy">
              <strong :title="fileLabel(task)">{{ fileLabel(task) }}</strong>
              <span class="task-state">{{ statusCopy(task) }}</span>
              <div v-if="task.status === 'PROCESSING'" class="task-progress">
                <progress :value="task.progress" max="100" :aria-label="fileLabel(task) + '的处理进度'" />
                <span aria-hidden="true">{{ task.progress }}%</span>
              </div>
            </div>
            <button v-if="canWrite && (task.status === 'QUEUED' || task.status === 'PROCESSING')" class="task-action"
              type="button" title="取消任务" :aria-label="'取消任务：' + fileLabel(task)" @click="emit('cancel', task)">取消</button>
            <button v-else-if="canWrite && task.status === 'FAILED' && task.retryable" class="task-action retry-btn"
              type="button" title="重试任务" :aria-label="'重试任务：' + fileLabel(task)" @click="emit('retry', task)">
              <Icon name="refresh" :size="14" />重试
            </button>
            <div v-if="task.status === 'FAILED' && task.requestId" class="request-details">
              <div class="request-id-row">
                <label>请求编号<input :value="task.requestId" readonly spellcheck="false" /></label>
                <button class="task-action copy-req-btn" type="button" aria-label="复制请求编号" @click="copyRequestId(task, $event)">复制</button>
              </div>
              <p v-if="copyFeedback?.taskId === task.id" class="copy-feedback" role="status">
                {{ copyFeedback.manual ? '可手动复制上方编号。' : '请求编号已复制。' }}
              </p>
            </div>
          </li>
        </ul>
      </section>
    </div>
  </section>
</template>

<style scoped>
.task-panel {
  display: grid;
  gap: 12px;
  padding: 0 clamp(0px, 1vw, 14px) 8px;
  color: var(--text-primary);
  font-size: .875rem;
}
.task-head, .task-summary-bar, .task-filter-chips, .task-progress, .request-id-row {
  display: flex;
  align-items: center;
}
.task-head {
  justify-content: space-between;
  gap: 8px;
  padding: 4px 4px 4px 12px;
  border-radius: var(--radius-md);
  background: var(--bg-surface-subtle);
}
.task-panel button { min-height: 44px; border-radius: var(--radius-md); }
.refresh-btn, .task-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-width: 44px;
  padding-inline: 10px;
  color: var(--brand-deep);
  font-size: .8125rem;
  font-weight: 600;
}
.refresh-btn:hover, .task-action:hover, .collapse:hover { background: var(--brand-accent-subtle); }
.refresh-btn { flex-shrink: 0; }
.task-panel button[aria-disabled='true'] { cursor: wait; color: var(--text-tertiary); }

.task-summary-bar {
  flex-wrap: wrap;
  gap: 2px 14px;
}
.summary-chip { display: inline-flex; align-items: baseline; gap: 6px; color: var(--text-secondary); font-size: .8125rem; }
.summary-chip strong { color: var(--text-primary); font-variant-numeric: tabular-nums; }
.summary-chip.failed strong, [data-status='FAILED'] .task-state { color: var(--status-error); }
.record-range { color: var(--text-secondary); font-size: .8125rem; }
.task-filter-chips { gap: 6px; flex-wrap: wrap; }
.filter-chip {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-inline: 12px;
  border: 1px solid var(--border-strong);
  color: var(--text-secondary);
  font-size: .8125rem;
  font-weight: 600;
}
.filter-chip:hover { background: var(--bg-surface-subtle); }
.filter-chip[aria-pressed='true'] { border-color: var(--brand-accent-border); background: var(--brand-accent-selected); color: var(--brand-deep); }
.task-panel .filter-chip { border-radius: 999px; }
.transfer-status {
  display: grid;
  grid-template-columns: auto auto minmax(24px, 1fr);
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: 8px 14px;
  border-radius: 999px;
  color: var(--brand-deep);
  font-weight: 650;
  font-variant-numeric: tabular-nums;
}
.transfer-status progress { width: 100%; height: 6px; accent-color: var(--brand-accent); }
.filter-count { font-variant-numeric: tabular-nums; }
.task-empty { padding: 20px 12px; border-block: 1px solid var(--border-subtle); color: var(--text-secondary); text-align: center; }
.task-error p { margin-bottom: 6px; color: var(--status-error); overflow-wrap: anywhere; }
.task-groups { display: grid; gap: 14px; }
.task-group h3, .collapse { color: var(--text-secondary); font-size: .8125rem; font-weight: 650; }
.collapse { display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; padding-inline: 6px; }
.collapse .rotated { transform: rotate(-90deg); }
.task-list { list-style: none; padding: 0; }
.task-item {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 6px 12px;
  padding-block: 10px;
  border-bottom: 1px solid var(--border-subtle);
}
.task-thumb {
  position: relative;
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: var(--radius-sm);
  overflow: hidden;
  color: var(--text-secondary);
  background: var(--bg-surface-subtle);
}
.task-thumb img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
[data-status='FAILED'] .task-thumb { color: var(--status-error); background: var(--status-error-surface); }
[data-status='SUCCEEDED'] .task-thumb { color: var(--status-success); background: var(--mint-soft); }
.task-copy { min-width: 0; }
.task-copy strong { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }
.task-state, .task-progress, .request-id-row, .copy-feedback { color: var(--text-secondary); font-size: .8125rem; overflow-wrap: anywhere; }
.task-progress { gap: 8px; max-width: 24rem; font-variant-numeric: tabular-nums; }
.task-progress progress { flex: 1; min-width: 0; height: 6px; accent-color: var(--brand-accent); }
.retry-btn { background: var(--brand-accent-subtle); }
.retry-btn:hover { background: var(--brand-accent-selected); }
.request-details { grid-column: 2 / -1; }
.request-id-row { gap: 8px; }
.request-id-row label { flex: 1; min-width: 0; max-width: 26rem; }
.request-id-row input {
  display: block;
  width: 100%;
  padding: 6px 8px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  background: var(--bg-app);
  color: var(--text-primary);
  font: .8125rem/1.5 var(--font-mono);
}
.copy-req-btn { align-self: end; }
@media (max-width: 480px) {
  .task-filter-chips { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 4px; }
  .filter-chip { justify-content: center; gap: 4px; padding-inline: 4px; }
  .task-item { column-gap: 8px; }
  .request-details { grid-column: 1 / -1; }
  .request-id-row input { font-size: 1rem; }
}
@media (max-width: 360px) {
  .task-filter-chips { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .filter-chip { justify-content: space-between; padding-inline: 12px; }
}
@media (prefers-reduced-motion: no-preference) {
  .transfer-enter-active { transition: clip-path .4s var(--ease-spring), opacity .22s; }
  .transfer-leave-active { transition: clip-path .26s ease, opacity .2s; }
  .transfer-enter-from, .transfer-leave-to { clip-path: inset(0 64% 0 0 round 999px); opacity: 0; }
  .transfer-enter-to, .transfer-leave-from { clip-path: inset(0 round 999px); }
  .spinning { animation: task-spin 1s linear infinite; }
  @keyframes task-spin { to { transform: rotate(360deg); } }
}
</style>
