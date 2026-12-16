<script setup lang="ts">
import { defineAsyncComponent, onMounted, ref } from 'vue'
import { apiFetch } from '../api'
import { useAuth, type AuthState } from '../composables/useAuth'

const PrivateSpace = defineAsyncComponent(() => import('./PrivateSpaceView.vue'))
const auth = useAuth()
const email = ref('')
const password = ref('')
const pending = ref(false)
const error = ref('')
onMounted(() => { if (!auth.authChecked.value) void auth.checkAuth() })

async function login() {
  if (pending.value) return
  pending.value = true
  error.value = ''
  try {
    const response = await apiFetch('/api/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.value.trim(), password: password.value })
    })
    if (!response.ok) {
      error.value = response.status === 429 ? '登录尝试过多，请稍后重试。' : '无法登录，请检查邮箱和密码。'
      return
    }
    const session = await response.json() as AuthState
    auth.setUser(session)
  } catch { error.value = '网络中断，请重试。' }
  finally { pending.value = false; password.value = '' }
}
</script>

<template>
  <main aria-label="私人空间">
    <p v-if="!auth.authChecked.value" class="entry-status" role="status">正在检查登录状态…</p>
    <PrivateSpace v-else-if="auth.isAuthenticated.value" />
    <div v-else class="entry">
      <form @submit.prevent="login">
        <h1>私人空间</h1>
        <p>登录后查看、上传和下载原文件。</p>
        <label>邮箱地址<input v-model="email" type="email" autocomplete="username" required></label>
        <label>密码<input v-model="password" type="password" autocomplete="current-password" required></label>
        <p v-if="error" role="alert">{{ error }}</p>
        <button class="btn btn-primary" :disabled="pending">{{ pending ? '正在登录…' : '登录私人空间' }}</button>
      </form>
    </div>
  </main>
</template>

<style scoped>
.entry { display:grid; place-items:center; min-height:100dvh; padding:24px }
form { display:grid; width:min(100%,360px); gap:18px }
h1 { font-size:2rem }
label { display:grid; gap:6px }
input { width:100%; min-height:44px; padding:8px 12px; border:1px solid #87948d; border-radius:8px; font:inherit }
button { min-height:44px }
.entry-status { padding:24px }
</style>
