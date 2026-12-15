import { computed, ref, watch } from 'vue'
import type { WorkspacePhoto } from './useGalleryWorkspace'

export type PhotoStatusFilter = 'ALL' | 'READY' | 'PROCESSING' | 'FAILED'

export function usePhotoCuration(photos: () => WorkspacePhoto[]) {
  const activeFilter = ref<PhotoStatusFilter>('ALL')
  const orientation = ref<'all' | 'landscape' | 'portrait' | 'square'>('all')
  const searchQuery = ref('')
  let anchor: string | null = null
  const selectedPhotoIds = ref<Set<string>>(new Set())

  const statusCounts = computed(() => {
    const counts = { ALL: 0, READY: 0, PROCESSING: 0, FAILED: 0 }
    const collection = photos()
    counts.ALL = collection.length
    for (const { status } of collection) {
      if (status === 'READY' || status === 'PROCESSING' || status === 'FAILED') counts[status]++
    }
    return counts
  })

  const normalizedSearch = computed(() => searchQuery.value.trim().toLowerCase())
  const hasActiveFilter = computed(() => activeFilter.value !== 'ALL' || orientation.value !== 'all' || normalizedSearch.value !== '')

  const filteredPhotos = computed(() => {
    if (!hasActiveFilter.value) return photos()
    const search = normalizedSearch.value
    return photos().filter(p => {
      if (activeFilter.value !== 'ALL' && p.status !== activeFilter.value) return false
      if (orientation.value !== 'all') {
        if (!p.width || !p.height) return false
        const shape = p.width === p.height ? 'square' : p.width > p.height ? 'landscape' : 'portrait'
        if (shape !== orientation.value) return false
      }
      if (search && !(p.title || '').toLowerCase().includes(search)) return false
      return true
    })
  })

  const allFilteredSelected = computed(() => (
    filteredPhotos.value.length > 0 &&
    filteredPhotos.value.every(p => selectedPhotoIds.value.has(p.id))
  ))

  // 可见集合变化（切换筛选、修改搜索、照片增删）时修剪选择集。
  watch(filteredPhotos, (currentPhotos) => {
    if (selectedPhotoIds.value.size === 0) return
    const currentIdSet = new Set(currentPhotos.map(p => p.id))
    const next = new Set([...selectedPhotoIds.value].filter(id => currentIdSet.has(id)))
    if (next.size !== selectedPhotoIds.value.size) selectedPhotoIds.value = next
  })

  watch([activeFilter, orientation, normalizedSearch], () => { anchor = null })

  function toggleSelect(id: string, range = false) {
    const next = new Set(selectedPhotoIds.value)
    const items = filteredPhotos.value
    const start = range && anchor ? items.findIndex(item => item.id === anchor) : -1
    const end = items.findIndex(item => item.id === id)
    if (end < 0) return
    if (start >= 0 && start !== end) {
      for (const item of items.slice(Math.min(start, end), Math.max(start, end) + 1)) next.add(item.id)
    } else {
      if (next.has(id)) next.delete(id)
      else next.add(id)
      anchor = id
    }
    selectedPhotoIds.value = next
  }

  function selectAll() {
    anchor = null
    if (allFilteredSelected.value) {
      selectedPhotoIds.value = new Set()
    } else {
      selectedPhotoIds.value = new Set(filteredPhotos.value.map(p => p.id))
    }
  }

  function clearSelection() {
    anchor = null
    selectedPhotoIds.value = new Set()
  }

  function clearFilters() {
    orientation.value = 'all'
    activeFilter.value = 'ALL'
    searchQuery.value = ''
  }

  return {
    activeFilter,
    orientation,
    searchQuery,
    filteredPhotos,
    selectedPhotoIds,
    statusCounts,
    hasActiveFilter,
    allFilteredSelected,
    toggleSelect,
    selectAll,
    clearSelection,
    clearFilters
  }
}
