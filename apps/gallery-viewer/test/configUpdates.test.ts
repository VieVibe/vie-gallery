import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeViewerConfig, applyViewerPreset } from '@vie/gallery-contracts'
import { ViewerEngine } from '../src/core/ViewerEngine'
import { ConfigManager } from '../src/core/ConfigManager'
import { PluginManager } from '../src/core/PluginManager'
import { QualityController } from '../src/core/QualityController'
import { createViewerContext } from './helpers/viewerContext'

test('a crossfade between metrics ticks starts a fresh playback window without disabling sustained low-FPS fallback', () => {
  const start = performance.now() - 5000
  const quality = new QualityController('low', 'low', start)
  const slow = (nowMs: number) => quality.sample({ nowMs, fps: 15, idle: false, hidden: false,
    loading: false, transitioning: false, contextLost: false }).fallback2D
  const engine = Object.create(ViewerEngine.prototype) as ViewerEngine
  Object.assign(engine, { activeTransitionsCount: 0, qualityController: quality, wakeUp() {} })
  for (let i = 1; i <= 4; i++) assert.equal(slow(start + i * 1000), false)
  engine.notifyTransitionStart()
  engine.notifyTransitionEnd()
  const end = performance.now()
  for (let i = 1; i <= 4; i++) assert.equal(slow(end + i * 1000), false)
  assert.equal(slow(end + 5000), true)
})

test('engine serializes world updates without losing newer settings or rewriting historical requests', async () => {
  const priorWindow = globalThis.window
  Object.assign(globalThis, { window: { location: { search: '', hash: '' } } })
  try {
    const config = normalizeViewerConfig({ layout: { params: { arrangement: 'fold' } } }).config
    const manager = new PluginManager(), context = createViewerContext(config)
    let finish!: () => void, installations = 0
    manager.register({ name: 'CollectionStage', version: '2', install: () => {
      installations++; return new Promise<void>(resolve => { finish = resolve })
    }, uninstall() {} })
    manager.setContext(context)
    const engine = Object.create(ViewerEngine.prototype) as ViewerEngine
    Object.assign(engine, { pluginManager: manager, configManager: new ConfigManager(config), pluginContext: context,
      wakeUp() {}, eventBus: context.bus, disposed: false, pendingConfig: null, configDrain: null,
      effectsStarted: false, effectsReadyEmitted: false, effectsDeadlineTimer: null,
      effectiveQuality: 'mid', qualityRequest: 'auto', qualityController: new QualityController('mid', 'high', 0),
      texturePool: { setBudget() {}, getBudget: () => ({ maxEdge: 0 }) }, viewport: { x: 1280, y: 720 },
      renderer: { setDrawingBufferSize() {}, getPixelRatio: () => 1 } })
    const a = engine.applyConfig({ visitorAllowDownload: true })
    const b = engine.applyConfig({ layout: { params: { arrangement: 'photo-symphony' } } })
    for (let i = 0; i < 100 && !finish; i++) await Promise.resolve()
    assert.equal(typeof finish, 'function'); finish(); await Promise.all([a, b])
    assert.equal(installations, 1)
    assert.equal(engine.getRequestedConfig().visitorAllowDownload, true)
    assert.equal(engine.getRequestedConfig().layout.params?.arrangement, 'photo-symphony')
    await assert.rejects(engine.applyConfig({ quality: 'invalid' } as never))
    assert.equal(engine.getRequestedConfig().quality, 'auto')
    await engine.replaceConfig(applyViewerPreset('moment-portal', engine.getRequestedConfig()))
    assert.equal(context.config.layout.params?.arrangement, 'moment-portal')
    assert.equal(engine.getRequestedConfig().visitorAllowDownload, true)
    manager.dispose()
  } finally { globalThis.window = priorWindow }
})
