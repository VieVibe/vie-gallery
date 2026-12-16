// The public deployment serves only the private portal. Legacy tools remain in
// source for rollback and local compatibility tests, not in the production entry.
if (/^\/app\/private-space\/?$/.test(location.pathname)) {
  void import('./privateEntry')
} else if (import.meta.env.VITE_LEGACY_GALLERY_TEST_BUILD === 'true') {
  void import('./legacy')
} else {
  const message = document.createElement('p')
  message.textContent = '旧在线相册服务已下线。'
  document.querySelector('#app')?.append(message)
}
