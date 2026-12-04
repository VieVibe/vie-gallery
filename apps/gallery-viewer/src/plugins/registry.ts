/** Artwork code is loaded only after a visitor enters spatial mode. */
export const pluginRegistry = {
  CollectionStage: () => import('./CollectionStagePlugin').then(m => new m.CollectionStagePlugin())
}
