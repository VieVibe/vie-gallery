// Local visual review only. Uses repository sample images and an in-memory fixture.
// It never connects to production and refuses business mutations.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { resolve, extname, sep } from 'node:path'
import { applyCuratedStyle, createRecommendedViewerConfig, normalizeViewerConfig } from '@vie/gallery-contracts'

const root = process.cwd()
const port = 4175
const config = applyCuratedStyle(createRecommendedViewerConfig(), 'carousel')
config.camera.autoRotate = false
config.particles.enabled = false
config.effects.photo = { ...config.effects.photo, style: 'none' }
const freeConfig = normalizeViewerConfig({ layout: { mode: 'sphere' }, particles: { enabled: false }, background: { mode: 'color', color: '#14231b' }, camera: { autoRotate: false } }).config
const covers = ['coast', 'forest', 'lake', 'stream', 'bamboo', 'courtyard', 'gallery', 'coast']
const titles = ['海岸来信', '林间薄雾', '湖面微光', '溪流慢行', '竹影', '庭院', '光的回廊', '潮汐']
const photos = covers.map((_, index) => ({ id: `photo-${index}`, galleryId: 'studio', title: titles[index], sortOrder: index, cover: index === 0, status: 'READY', width: 1280, height: 720, thumbnailUrl: `/fixtures/photo-${index}.jpg`, textureUrl: `/fixtures/photo-${index}.jpg`, mediumUrl: `/fixtures/photo-${index}.jpg` }))
const gallery = { id: 'studio', slug: 'review-gallery', name: '山海之间', photoCount: photos.length, visibility: 'PUBLIC', status: 'PUBLISHED', hasUnpublishedConfig: true, coverUrl: photos[0].thumbnailUrl, createdAt: '2026-10-16T00:00:00Z', updatedAt: '2026-10-17T00:00:00Z' }
const mime: Record<string, string> = { '.html':'text/html; charset=utf-8', '.css':'text/css', '.js':'text/javascript', '.svg':'image/svg+xml', '.png':'image/png', '.jpg':'image/jpeg', '.webp':'image/webp', '.woff2':'font/woff2', '.json':'application/json' }

createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://127.0.0.1:${port}`)
  const path = url.pathname
  const json = (data: unknown, status = 200) => { res.writeHead(status, { 'Content-Type':'application/json', 'Cache-Control':'no-store' }); res.end(JSON.stringify(data)) }
  if (path.startsWith('/api/')) {
    if (req.method !== 'GET' && !path.endsWith('/preview-token')) return json({ message: 'Visual review is read only' }, 405)
    if (path === '/api/me') return json({ role: 'OWNER', capabilities: ['GALLERY_READ','GALLERY_CREATE','PHOTO_READ','PHOTO_WRITE','CONFIG_READ','CONFIG_WRITE','PUBLISH','SHARE_MANAGE'], user: { id:'review', displayName:'林小满' }, tenant: { id:'review-space', name:'山海摄影' } })
    if (path === '/api/me/workspaces') return json([{ id:'review-space', name:'山海摄影', role:'OWNER' }])
    if (path === '/api/auth/csrf') return json({ token:'local-visual-review' })
    if (path === '/api/galleries') return json([gallery])
    if (path === '/api/galleries/studio') return json(gallery)
    if (path.endsWith('/preview-token')) return json({ token:'local-preview', expiresAt:'2099-01-01T00:00:00Z' })
    if (path.endsWith('/viewer-config/versions')) return json({ items:[], total:0 })
    if (path.endsWith('/viewer-config/versions/v1')) return json({ id:'v1', title:'线上配置', versionNumber:1, createdAt:'2026-10-16T00:00:00Z' })
    if (path.endsWith('/viewer-config')) return json({ enabled:true, configJson:JSON.stringify(path.includes('/free-layout/') ? freeConfig : config), publishedVersionId:'v1', publishedConfigJson:JSON.stringify(freeConfig), schemaVersion:1 })
    if (path.includes('/photo-tasks')) return json({ items:[], total:0, summary:{} })
    if (path.endsWith('/publish-readiness')) return json({ galleryStatus:'PUBLISHED', galleryPublishable:true, readyPhotoCount:8, configDraftChanged:true, blockers:[], publishedAt:'2026-10-16T00:00:00Z' })
    if (path.endsWith('/photos')) return json(path.startsWith('/api/public/') ? { items:photos, page:0, pageSize:50, total:8 } : photos)
    if (/^\/api\/public\/g\/(review-gallery|free-layout)$/.test(path)) return json({ slug:path.split('/').pop(), title:'山海之间', visibility:'PUBLIC', accessState:'READY', photoCount:8, cover:photos[0] })
    return json({}, 404)
  }
  try {
    const fixture = path.match(/^\/fixtures\/photo-(\d+)\.jpg$/)
    if (fixture) {
      const data = await readFile(resolve(root, 'apps/gallery-admin/public/covers', `${covers[Number(fixture[1]) % covers.length]}.png`))
      res.writeHead(200, { 'Content-Type':data[0] === 255 ? 'image/jpeg' : 'image/png' }); return res.end(data)
    }
    const app = path.startsWith('/app/') ? 'gallery-admin' : path.startsWith('/g/') ? 'gallery-viewer' : null
    if (!app) { res.writeHead(302, { Location:'/app/' }); return res.end() }
    const dist = resolve(root, 'apps', app, 'dist')
    let file = resolve(dist, decodeURIComponent(path.replace(/^\/(app|g)\//, '')) || 'index.html')
    if (!file.startsWith(dist + sep)) { res.writeHead(403); return res.end() }
    let data = await readFile(file).catch(async () => { file = resolve(dist, 'index.html'); return readFile(file) })
    res.writeHead(200, { 'Content-Type':mime[extname(file)] || 'application/octet-stream', 'Cache-Control':'no-store' }); res.end(data)
  } catch { res.writeHead(404); res.end() }
}).listen(port, '127.0.0.1', () => console.log(`Visual review fixture: http://127.0.0.1:${port}/app/`))
