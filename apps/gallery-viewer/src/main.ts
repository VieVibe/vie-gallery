if (/^\/g\/art\/memory\/?$/.test(location.pathname)) {
  void import('./art/entry').catch(() => {
    document.getElementById('app')?.dispatchEvent(new Event('artwork-unavailable'))
  })
} else if (import.meta.env.VITE_LEGACY_GALLERY_TEST_BUILD === 'true') {
  void import('./albumEntry')
} else {
  const message = document.createElement('p')
  message.textContent = '旧在线相册服务已下线。'
  document.querySelector('#app')?.append(message)
}
