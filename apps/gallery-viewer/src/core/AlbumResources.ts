import { PhotoScene } from './PhotoScene'
import { TexturePool, loadPhotoTexture } from './TexturePool'
import type { CreateAlbumResources } from './ViewerEngine'

/** Only the legacy album creates a photo loader or photo meshes. */
export const createAlbumResources: CreateAlbumResources = (scene, budget, ready, wake) => {
  const pool = new TexturePool(budget, loadPhotoTexture)
  const photos = new PhotoScene(scene, pool, ready, wake)
  photos.setFlatCards(true)
  return { pool, photos }
}
