import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { normalizeViewerConfig, mergeViewerConfig } from '@vie/gallery-contracts'
import { PluginManager } from '../src/core/PluginManager'
import { createViewerContext, photo } from './helpers/viewerContext'
test('late plugin installation and loading after dispose release resources', async () => {
  for (const lazy of [false, true]) {
    const manager = new PluginManager()
    manager.setContext(createViewerContext(normalizeViewerConfig({}).config))
    let finish!: () => void, removed = 0
    const plugin = { name: 'Slow', version: '1', install: lazy ? () => {} : () => new Promise<void>(resolve => { finish = resolve }), uninstall: () => removed++ }
    if (lazy) manager.setRegistry({ Slow: () => new Promise(resolve => { finish = () => resolve(plugin) }) })
    else manager.register(plugin)
    const pending = manager.install('Slow')
    manager.dispose(); finish(); await pending
    assert.equal(removed, 1)
    assert.equal(manager.getInstalled().length, 0)
  }
})
test('failed install releases its partial resources and ordered updates run fade before layout', async () => {
  const manager = new PluginManager()
  manager.setContext(createViewerContext(normalizeViewerConfig({}).config))
  let removed = 0
  manager.register({ name: 'Bad', version: '1', install: () => { throw Error('expected failure') }, uninstall: () => removed++ })
  await assert.rejects(manager.install('Bad'))
  assert.equal(removed, 1)
  const order: string[] = []
  for (const name of ['Layout', 'PhotoFade', 'Other']) { manager.register({ name, version: '1', install: () => {}, uninstall: () => {}, update: () => order.push(name) }); await manager.install(name) }
  manager.update(.1, .1)
  assert.deepEqual(order, ['PhotoFade', 'Layout', 'Other'])
})
