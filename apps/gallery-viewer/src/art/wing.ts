import still from './stills/life.jpg'

export const wing = {
  id: 'memory-life',
  title: '光之生命',
  english: 'Life in Light',
  still,
  hint: '拖动牵引，按住收拢，松手舒展',
  note: '我想看看，记忆能不能像蝴蝶一样落在掌心。按住时，散落的光屑向指尖聚拢。松开，它们又长出翅膀。',
  detail: '我用曲线画出翅膀，让程序生成的鳞片和光丝跟随 840 个锚点振动。点「解构作品」就能停在这一帧，沿着翼面的光，找到画出它的曲线和代码。'
} as const
