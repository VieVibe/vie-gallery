import type { PublicPhoto } from '@vie/gallery-contracts'
import coast from '../../../gallery-admin/public/covers/coast.png?url'
import forest from '../../../gallery-admin/public/covers/forest.png?url'
import lake from '../../../gallery-admin/public/covers/lake.png?url'
import stream from '../../../gallery-admin/public/covers/stream.png?url'
import bamboo from '../../../gallery-admin/public/covers/bamboo.png?url'
import courtyard from '../../../gallery-admin/public/covers/courtyard.png?url'
import gallery from '../../../gallery-admin/public/covers/gallery.png?url'

// These are public, bundled images. This entry never resolves a gallery slug.
const titles = ['海岸线', '薄雾', '静水', '涧', '风起', '归家', '回廊']
export const studies: PublicPhoto[] = [coast, forest, lake, stream, bamboo, courtyard, gallery]
  .map((url, i) => ({ thumbnailUrl: url, textureUrl: url, title: titles[i], width: 1280, height: 720, sortOrder: i }))
