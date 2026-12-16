import { createApp } from 'vue'
import { createRouter, createWebHistory } from 'vue-router'
import PrivateEntry from './views/PrivateEntry.vue'
import './styles.css'
import './styles/studio-navigation.css'
import './styles/buttons.css'

const router = createRouter({
  history: createWebHistory('/app/'),
  routes: [{ path: '/private-space', name: 'private-home', component: PrivateEntry }]
})

createApp(PrivateEntry).use(router).mount('#app')
