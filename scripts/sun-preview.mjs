// Run from the repository root with node scripts/sun-preview.mjs.
// Only fixture reads and a dummy preview ticket are served on loopback.
import { createServer } from 'vite'
import { resolve } from 'node:path'
import { readFileSync } from 'node:fs'

const titles = ['听海', '林间', '静水', '溯溪', '竹影', '午后', '展厅']
const names = ['coast', 'forest', 'lake', 'stream', 'bamboo', 'courtyard', 'gallery']
const prints = new Map(names.map(name => [
  '/prints/' + name + '.jpg', readFileSync('apps/gallery-admin/public/covers/' + name + '.png')
]))
const urls = [...prints.keys()]
const photos = Array.from({ length: 24 }, (_, i) => {
  const url = urls[i % urls.length]
  return {
    id: 'p' + i, title: titles[i % titles.length], width: 1280, height: 720, byteSize: prints.get(url).length,
    thumbnailUrl: url, mediumUrl: url, textureUrl: url, sortOrder: i, status: 'READY', cover: !i
  }
})
const album = {
  id: 'sun', slug: 'sun', title: '风经过的地方', name: '风经过的地方', visibility: 'PUBLIC',
  accessState: 'READY', photoCount: photos.length, status: 'PUBLISHED', coverThumbnailUrl: urls[0],
  cover: null, createdAt: new Date(), updatedAt: new Date()
}
const tenant = { id: 'one', name: '光影手记' }
const account = {
  role: 'OWNER', capabilities: ['GALLERY_READ', 'PHOTO_READ', 'PHOTO_WRITE', 'CONFIG_READ', 'CONFIG_WRITE'],
  user: { id: 'demo', displayName: '晴天', email: 'demo@example.org' }, tenant
}
function sample(path, viewer) {
  if (path.endsWith('/csrf')) return { token: 'demo' }
  if (path.endsWith('/workspaces')) return [tenant]
  if (path.endsWith('/me')) return account
  if (path.endsWith('/access')) return { allowed: false }
  if (path.endsWith('/viewer-config')) return {
    enabled: true, configJson: JSON.stringify({ presetName: 'memory-life' }), schemaVersion: 1
  }
  if (path.endsWith('/photos')) return viewer ? { items: photos, total: photos.length, page: 0, pageSize: 50 } : photos
  if (path.endsWith('/galleries')) return [album]
  if (path.includes('tasks')) return { items: [], total: 0, summary: {} }
  return album
}
function fixturePlugin(viewer) {
  return {
    name: 'local-sample',
    transformIndexHtml(html) {
      if (!viewer) return html
      return html.replace('<head>', `<head><script>
        const mode = new URLSearchParams(location.search).get('mode')
        if (mode==='3d'||mode==='2d') localStorage.setItem('vie:view-mode',mode)
      </script>`)
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = req.url.split('?')[0]
        if (prints.has(path)) {
          res.setHeader('Content-Type', 'image/jpeg')
          return res.end(prints.get(path))
        }
        if (!path.startsWith('/api/')) return next()
        res.setHeader('Content-Type', 'application/json')
        if (path === '/api/me' && req.headers.referer?.includes('login=1')) {
          res.statusCode = 401
          return res.end('{}')
        }
        if (path.endsWith('/preview-token')) {
          return res.end(JSON.stringify({ token: 'sun-demo', expiresAt: new Date(Date.now() + 3600000) }))
        }
        if (req.method !== 'GET') {
          res.statusCode = 405
          return res.end('{}')
        }
        res.end(JSON.stringify(sample(path, viewer)))
      })
    }
  }
}
process.env.VITE_VIEWER_ORIGIN = 'http://127.0.0.1:6714'
process.env.VITE_ADMIN_ORIGIN = 'http://127.0.0.1:6713'
for (const [name, port] of [['viewer', 6714], ['admin', 6713]]) {
  const server = await createServer({
    root: resolve('apps/gallery-' + name), cacheDir: resolve('node_modules/.vite/sun-' + name),
    server: { host: '127.0.0.1', port, strictPort: true },
    plugins: [fixturePlugin(name === 'viewer')]
  })
  await server.listen()
}
console.log('http://127.0.0.1:6714/g/sun?mode=3d\nhttp://127.0.0.1:6713/app/')

