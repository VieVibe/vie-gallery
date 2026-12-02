<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import type { UploadFileResult } from '../../composables/useGalleryWorkspace'
import { formatBytes } from '../../lib/format'
import GalleryUploadFailurePreview from './GalleryUploadFailurePreview.vue'

const props = defineProps<{
  invalidFiles: { name: string; reason: string }[]
  failedFiles: UploadFileResult[]
  uploading: boolean
  canRetry: boolean
}>()
const emit = defineEmits<{
  (event: 'clear-invalid'): void
  (event: 'retry-all'): void
  (event: 'retry', entry: UploadFileResult): void
  (event: 'dismiss', entry: UploadFileResult): void
  (event: 'focus-fallback'): void
}>()

const failureNotice = ref<HTMLElement | null>(null)
const failureExpanded = ref(false)
const repeatedNames = computed(() => {
  const seen = new Set<string>()
  const repeated = new Set<string>()
  for (const entry of props.failedFiles) {
    if (seen.has(entry.file.name)) repeated.add(entry.file.name)
    else seen.add(entry.file.name)
  }
  return repeated
})

async function clearInvalid() {
  emit('clear-invalid')
  await nextTick()
  const summary = failureNotice.value?.querySelector<HTMLElement>('summary')
  if (summary) summary.focus()
  else emit('focus-fallback')
}

async function retryAll() {
  emit('retry-all')
  await nextTick()
  if (!failureNotice.value) emit('focus-fallback')
}

async function removeFailure(entry: UploadFileResult, index: number, action: 'retry' | 'dismiss') {
  if (action === 'retry') emit('retry', entry)
  else emit('dismiss', entry)
  await nextTick()
  const rows = failureNotice.value?.querySelectorAll<HTMLLIElement>('.upload-failures li')
  const row = rows?.[Math.min(index, rows.length - 1)]
  const retry = row?.querySelector<HTMLButtonElement>('[data-retry]')
  const dismiss = row?.querySelector<HTMLButtonElement>('[data-dismiss]')
  if (retry && !retry.disabled) retry.focus()
  else if (dismiss) dismiss.focus()
  else emit('focus-fallback')
}
</script>

<template>
  <div v-if="invalidFiles.length || failedFiles.length" class="upload-issue-notices">
    <div v-if="invalidFiles.length" class="issue-notice">
      <details class="upload-failures">
        <summary>{{ invalidFiles.length }} 个文件未上传</summary>
        <ul>
          <li v-for="(entry, index) in invalidFiles" :key="index">{{ entry.reason }}</li>
        </ul>
      </details>
      <button class="notice-action" type="button" aria-label="清除未上传文件提醒" @click="clearInvalid">清除提醒</button>
    </div>
    <div v-if="failedFiles.length" ref="failureNotice" class="issue-notice">
      <details class="upload-failures" @toggle="failureExpanded = ($event.target as HTMLDetailsElement).open">
        <summary>{{ failedFiles.length }} 张照片未确认上传</summary>
        <p class="upload-failures-hint">忽略提醒不会删除已上传的照片；重新选择文件上传可能产生重复。</p>
        <ul>
          <li v-for="(entry, index) in failedFiles" :key="entry.idempotencyKey">
            <span class="upload-failure-description">
              <GalleryUploadFailurePreview v-if="failureExpanded && repeatedNames.has(entry.file.name)" :file="entry.file" :label="`第 ${index + 1} 项照片预览`" />
              <span class="upload-failure-copy">
                <span>{{ entry.file.name }} · {{ entry.message }}</span>
                <small>第 {{ index + 1 }} 项 · 选择时第 {{ entry.selectionIndex }} 张 · {{ formatBytes(entry.file.size, '0 B') }}</small>
              </span>
            </span>
            <span class="upload-failure-actions">
              <button class="notice-action" data-retry type="button" :aria-label="`重试上传 ${entry.file.name}，第 ${index + 1} 项，选择时第 ${entry.selectionIndex} 张`" :disabled="uploading || !canRetry" @click="removeFailure(entry, index, 'retry')">重试</button>
              <button class="notice-action" data-dismiss type="button" :aria-label="`忽略 ${entry.file.name} 的上传提醒，第 ${index + 1} 项，选择时第 ${entry.selectionIndex} 张`" @click="removeFailure(entry, index, 'dismiss')">忽略</button>
            </span>
          </li>
        </ul>
      </details>
      <button class="notice-action" type="button" :disabled="uploading || !canRetry" @click="retryAll">重试上传</button>
    </div>
  </div>
</template>

<style scoped>
.upload-issue-notices { width: 100%; min-width: 0; }
.issue-notice { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 18px; margin-bottom: 16px; padding: 8px 16px; border: 1px solid #e5d2c6; border-radius: 8px; background: #f7ede4; color: #81432e; font-size: .875rem; }
.upload-failures { flex: 1 1 280px; min-width: 0; overflow-wrap: anywhere; }
.upload-failures summary { padding-block: 8px; cursor: pointer; }
.upload-failures ul { margin: 0; padding: 6px 0; list-style: none; }
.upload-failures li { display: flex; align-items: center; justify-content: space-between; gap: 8px 16px; flex-wrap: wrap; }
.upload-failures-hint { margin: 2px 0 6px; font-size: .8125rem; }
.upload-failure-description { display: flex; align-items: center; gap: 10px; min-width: 0; }
.upload-failure-copy { display: grid; gap: 3px; }
.upload-failure-copy small { font-size: .75rem; }
.upload-failure-actions { display: flex; flex-wrap: wrap; gap: 0 16px; }
.notice-action { min-height: 44px; padding: 4px 0; color: inherit; font-weight: 650; text-decoration: underline; text-underline-offset: .18em; }
.notice-action:disabled { opacity: .52; }
</style>
