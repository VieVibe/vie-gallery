<script setup lang="ts">
interface Props {
  name: string
  size?: number | string
  color?: string
  strokeWidth?: number | string
}

withDefaults(defineProps<Props>(), {
  size: 18,
  color: 'currentColor',
  strokeWidth: 2
})
</script>

<template>
  <svg
    xmlns="http://www.w3.org/2000/svg"
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    fill="none"
    :stroke="color"
    :stroke-width="strokeWidth"
    stroke-linecap="round"
    stroke-linejoin="round"
    class="vie-icon"
    aria-hidden="true"
    focusable="false"
  >
    <g v-if="name === 'play'"><path d="m8 5 11 7-11 7V5Z" /></g>
    <g v-else-if="name === 'pause'"><path d="M8 5v14M16 5v14" /></g>
    <g v-else-if="name === 'zoom-in' || name === 'zoom-out'">
      <circle cx="10" cy="10" r="6.5" /><path d="m15 15 5.5 5.5M7 10h6" />
      <path v-if="name === 'zoom-in'" d="M10 7v6" />
    </g>
    <g v-else-if="name === 'download'"><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4" /></g>
    <g v-else-if="name === 'memory-life'">
      <path d="M12 12C9 6 3 3 2 4c0 6 2 9 6 9-3 1-4 5-3 7 4 0 6-3 7-8Zm0 0c3-6 9-9 10-8 0 6-2 9-6 9 3 1 4 5 3 7-4 0-6-3-7-8Z" />
    </g>
    <g v-else-if="name === 'moment-portal'">
      <circle cx="12" cy="12" r="9.5" /><ellipse cx="12" cy="12" rx="5" ry="7" transform="rotate(35 12 12)" />
    </g>
    <g v-else-if="name === 'photo-symphony'"><path d="M2 12v1m4-5v8m4-13v18m4-15v12m4-9v6m4-4v2" /></g>
    <g v-else-if="name === 'sound' || name === 'mute'">
      <path d="M3 9h4l5-4v14l-5-4H3Z" />
      <path v-if="name === 'sound'" d="M16 8q4 4 0 8m3-11q6 7 0 14" />
      <path v-else d="m16 10 5 5m0-5-5 5" />
    </g>
    <path v-else-if="name === 'down'" d="m6 9 6 6 6-6" />
    <!-- 3D Cube -->
    <g v-else-if="name === '3d' || name === 'cube'">
      <path d="m21 16-9 5-9-5V8l9-5 9 5v8Z" />
      <path d="M3.27 6.96 12 12.01l8.73-5.05" />
      <path d="M12 22.08V12" />
    </g>

    <!-- 2D Grid / Layout -->
    <g v-else-if="name === 'grid'">
      <rect width="7" height="7" x="3" y="3" rx="1" />
      <rect width="7" height="7" x="14" y="3" rx="1" />
      <rect width="7" height="7" x="14" y="14" rx="1" />
      <rect width="7" height="7" x="3" y="14" rx="1" />
    </g>

    <!-- Maximize / Fullscreen -->
    <g v-else-if="name === 'maximize'">
      <path d="M8 3H5a2 2 0 0 0-2 2v3" />
      <path d="M21 8V5a2 2 0 0 0-2-2h-3" />
      <path d="M3 16v3a2 2 0 0 0 2 2h3" />
      <path d="M16 21h3a2 2 0 0 0 2-2v-3" />
    </g>

    <!-- Share -->
    <g v-else-if="name === 'share'">
      <circle cx="18" cy="5" r="3" />
      <circle cx="6" cy="12" r="3" />
      <circle cx="18" cy="19" r="3" />
      <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
      <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
    </g>

    <!-- Sparkles / Magic -->
    <g v-else-if="name === 'sparkles'">
      <path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z" />
      <path d="M5 3v4" />
      <path d="M19 17v4" />
      <path d="M3 5h4" />
      <path d="M17 19h4" />
    </g>

    <!-- Lock -->
    <g v-else-if="name === 'lock'">
      <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </g>

    <!-- Eye -->
    <g v-else-if="name === 'eye'">
      <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
      <circle cx="12" cy="12" r="3" />
    </g>

    <!-- Eye Off -->
    <g v-else-if="name === 'eye-off'">
      <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
      <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
      <path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
      <line x1="2" x2="22" y1="2" y2="22" />
    </g>

    <!-- Refresh -->
    <g v-else-if="name === 'refresh'">
      <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
      <path d="M3 3v5h5" />
      <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
      <path d="M16 21h5v-5" />
    </g>

    <!-- Arrow Left -->
    <g v-else-if="name === 'arrow-left'">
      <line x1="19" y1="12" x2="5" y2="12" />
      <polyline points="12 19 5 12 12 5" />
    </g>

    <!-- Arrow Right -->
    <g v-else-if="name === 'arrow-right'">
      <line x1="5" y1="12" x2="19" y2="12" />
      <polyline points="12 5 19 12 12 19" />
    </g>

    <!-- Close / X -->
    <g v-else-if="name === 'x'">
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </g>

    <!-- Alert Warning -->
    <g v-else-if="name === 'warning' || name === 'alert'">
      <circle cx="12" cy="12" r="10" />
      <line x1="12" y1="8" x2="12" y2="12" />
      <line x1="12" y1="16" x2="12.01" y2="16" />
    </g>

    <!-- Photo -->
    <g v-else-if="name === 'photo' || name === 'image'">
      <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
      <circle cx="9" cy="9" r="2" />
      <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
    </g>

    <!-- Check -->
    <g v-else-if="name === 'check'">
      <polyline points="20 6 9 17 4 12" />
    </g>

    <g v-else>
      <circle cx="12" cy="12" r="3" />
    </g>
  </svg>
</template>

<style scoped>
.vie-icon {
  display: inline-block;
  vertical-align: middle;
  flex-shrink: 0;
}
</style>
