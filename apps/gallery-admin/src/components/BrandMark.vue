<script setup lang="ts">
withDefaults(defineProps<{ size?: number }>(), { size: 28 })
</script>

<template>
  <span class="sun-mark" aria-hidden="true">
    <svg :width="size" :height="size" viewBox="0 0 64 64"><circle cx="32" cy="32" r="30" fill="#ff622e"/><path d="M2 32h60M5 40h54M9 48h46M17 56h30" stroke="#fff5de" stroke-width="3"/></svg>
  </span>
</template>
