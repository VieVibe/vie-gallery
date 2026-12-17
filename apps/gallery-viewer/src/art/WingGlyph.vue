<script setup lang="ts">
import type { layers } from './wingGuide'

defineProps<{ layer: typeof layers[number]['id'] }>()
</script>

<template>
  <svg aria-hidden="true" viewBox="0 0 44 36" fill="none" stroke="currentColor"
    stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round">
    <g v-if="layer === 'combined'">
      <g v-for="side in [1,-1]" :key="side" :transform="`translate(22 0) scale(${side} 1)`">
        <path d="M0 18Q6 5 20 3 19 16 8 18 18 20 7 33 3 31 0 18Z" fill="currentColor" fill-opacity=".16"/>
        <path d="M0 18 16 7Q13 14 0 18L7 28M0 16 3 10"/>
      </g>
      <path d="M22 15v11"/>
    </g>
    <g v-else-if="layer === 'material'">
      <path d="M5 30Q12 7 39 4 34 27 5 30Z" fill="currentColor" fill-opacity=".13" />
      <path d="M5 30Q26 24 34 9 19 12 5 30Zm0 0L29 13"/>
      <path d="M12 3q0 5 5 5-5 0-5 5 0-5-5-5 5 0 5-5Z" fill="currentColor"/>
    </g>
    <g v-else-if="layer === 'geometry' || layer === 'wireframe'">
      <path d="M5 30 14 14 26 7 39 4 34 18 24 26Z M5 30 22 17 39 4M14 14 22 17 24 26 34 18 22 17 26 7"/>
      <g v-if="layer === 'geometry'" fill="currentColor" stroke="none">
        <path d="M5 30 14 14 22 17 26 7 39 4 22 17Z" opacity=".85"/>
        <path d="M5 30 22 17 34 18 24 26Z" opacity=".4"/>
      </g>
    </g>
    <g v-else-if="layer === 'trajectories'">
      <path d="M5 25Q8 9 29 6M11 27Q33 25 38 13M15 16Q11 20 24 16T31 21"/>
      <g fill="currentColor"><circle cx="29" cy="6" r="1.8"/><circle cx="38" cy="13" r="1.8"/><circle cx="11" cy="27" r="1.8"/></g>
    </g>
    <g v-else>
      <path d="M5 4v26h34" opacity=".6"/>
      <path d="M5 24C15 2 32 0 38 20"/>
      <circle cx="5" cy="24" r="2"/><circle cx="22" cy="7" r="2.2"/><circle cx="38" cy="20" r="2"/>
    </g>
  </svg>
</template>
