import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeViewerConfig, applyViewerPreset } from '@vie/gallery-contracts'
import { ViewerEngine } from '../src/core/ViewerEngine'
import { ConfigManager } from '../src/core/ConfigManager'
import { PluginManager } from '../src/core/PluginManager'
import { QualityController } from '../src/core/QualityController'
import { createViewerContext } from './helpers/viewerContext'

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
      texturePool: { setBudget() {}, getBudget: () => ({ maxEdge: 0 }) }, renderer: { setPixelRatio() {}, getPixelRatio: () => 1 } })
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
