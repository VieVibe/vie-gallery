import { createApp } from 'vue'
import App from './App.vue'
import './styles.css'
import '../../../packages/gallery-ui/surface-motion.css'
import { installSurfaceRipples } from '../../../packages/gallery-ui/surface-motion'

createApp(App).mount('#app')
installSurfaceRipples('.is-editorial:not(.is-embedded) .ripple-surface, .is-editorial:not(.is-embedded), .visitor-state .ripple-surface, .is-album-share .ripple-surface')
