import type { PublicPhoto } from '@vie/gallery-contracts'
import life from './stills/life.jpg'
import portal from './stills/portal.jpg'
import symphony from './stills/symphony.jpg'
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

export const worlds = [
  {
    id: 'memory-life', title: '光之生命', english: 'Life in Light', still: life,
    hint: '拖动牵引，按住聚拢，松开蜕变', action: '蜕变', accent: '#efce94',
    note: '我想让一张照片像生物一样呼吸。先用曲线勾出四片翅膀，再让影像沿着翼脉排列。试着按住画面，看光点收拢到你指尖的位置。',
    detail: '840 枚影像碎片共享几何体。每一枚都有独立的位置、转角和颜色。振翅时，两侧碎片沿翼根转动，翼尖在深度方向上划出的弧线更长。',
    source: 'MemoryLife.ts'
  },
  {
    id: 'moment-portal', title: '时间之门', english: 'Through Time', still: portal,
    hint: '按住向前，拖动转向', action: '穿越', accent: '#b7e5f1',
    note: '从湖边走入森林，中间会经过怎样的空间？我把两张照片安放在一条曲面的两端，让镜头沿着光线前进。',
    detail: '镜面的明暗来自视线和曲面法线的夹角。接近出口时，下一张照片与新场景的首帧在镜头中等大，切换发生在两幅画面重合的瞬间。',
    source: 'MomentPortal.ts · PortalShaders.ts'
  },
  {
    id: 'photo-symphony', title: '影像交响', english: 'A Symphony of Images', still: symphony,
    hint: '拖动书写，轻点泛起回声', action: '拨动', accent: '#f2cbdc',
    note: '把胶片想成琴弦，手势就是一小段旋律。开启声音后，试着从画面左侧一路点到右侧，听音高和声像如何改变。',
    detail: '三条胶片沿预先采样的曲线展开。每次敲击，浏览器会用 Web Audio 合成一个有短促起音和余韵的音符。音高与左右声道的位置由手指横坐标决定。',
    source: 'PhotoSymphony.ts · CollectionStagePlugin.ts'
  }
] as const
export type World = typeof worlds[number]
