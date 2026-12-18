import { createApp } from 'vue'
import Artwork from './Artwork.vue'
import './entry.css'

document.title = 'VIE · 记忆的形状 · The Shape of Memory'
// A late response must not remove a retry button that is already in use.
if (!document.getElementById('wing-retry')) createApp(Artwork).mount('#app')
