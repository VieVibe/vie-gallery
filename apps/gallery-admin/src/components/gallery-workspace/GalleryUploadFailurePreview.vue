<script setup lang="ts">
import { onUnmounted, ref } from 'vue'

const props = defineProps<{ file: File; label: string }>()
const source = URL.createObjectURL(props.file)
const failed = ref(false)
onUnmounted(() => URL.revokeObjectURL(source))
</script>

<template>
  <span class="failure-preview">
    <img v-if="!failed" :src="source" :alt="label" loading="lazy" @error="failed = true" />
    <span v-else>预览不可用</span>
  </span>
</template>

<style scoped>
.failure-preview { display: grid; flex: 0 0 48px; place-items: center; width: 48px; height: 48px; overflow: hidden; border-radius: 5px; background: #eadfd5; font-size: .625rem; text-align: center; }
.failure-preview img { width: 100%; height: 100%; object-fit: contain; }
</style>
