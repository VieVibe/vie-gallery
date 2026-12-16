import type { InspectionLayer } from '../scenes/types'
import type { WingEvidence } from '../scenes/WingAnatomy'

export const layers = [
  { id: 'combined', name: '最终渲染画面', title: '一只蝴蝶，许多张照片', text: '先记住这道金边。沿着它向里拆，照片会退去，最后只剩下决定蝶翼弧度的点。' },
  { id: 'material', name: '光影与材质', title: '金边从何而来？', text: '拿掉照片，留下发光的翼膜和粒子。由内向外，着色器把冷蓝融成琥珀，细小的高光沿翼脉起伏。' },
  { id: 'geometry', name: '几何结构', title: '一张会折叠的薄面', text: '褪去纹理，用明暗读出三角面的朝向。左右翼沿身体折叠，越靠近翼尖，同一角度带来的位移越大。' },
  { id: 'wireframe', name: '线框模型', title: '翼脉下面是三角形', text: '不再填充面，只画它们的边。每个小格沿对角线分成两片，身体和触角不在这张翼膜里。' },
  { id: 'trajectories', name: '粒子运动轨迹', title: '一个光点走过的弧线', text: '固定这一帧的翼面，单独回推粒子自身的漂移。金点是此刻，蓝色尾迹回溯 3 秒，不包含整只蝴蝶的位移。' },
  { id: 'coordinates', name: '数学曲线与原始坐标', title: '回到第一条曲线', text: '金线是镜像的样条，蓝点是加上厚度、还没有振翅的原始坐标。白点标出右翼一枚照片的中心。' }
] as const satisfies readonly {id: InspectionLayer; name:string; title:string; text:string}[]

export function explain(layer: InspectionLayer, data: WingEvidence) {
  const d = data
  switch (layer) {
    case 'material': return {
      source:'Filaments.ts · 翼膜片元 GLSL', code:d.materialCode,
      equation:'smoothstep(0.68, 0.84, stripe)',
      math:'由翼根向外取样，波纹扰动条带的位置。平滑权重从 0 到 1，把蓝光逐渐换成金光。',
      tradeoff:'边缘用 fwidth 根据屏幕像素宽度做抗锯齿。翼膜与光丝共用锚点纹理，不必逐帧重建整片翅膀。'
    }
    case 'geometry': return {
      source:'Filaments.ts · 翼膜顶点 GLSL', code:d.surfaceCode,
      equation:'θ = 0.34 sin(29φ) − 0.12\nx′ = x cos θ    z′ = z + |x| sin θ',
      math:'自然振翅时 φ 为 108 秒循环相位；两翼的深度同向变化。当前折角 ' + (d.fold*180/Math.PI).toFixed(1) + '°。减少动态时折角为零。收拢时还会叠加旋转和缩放。',
      tradeoff:'CPU 只更新锚点和照片姿态。GPU 使用同一批坐标铺出翼面；这里用屏幕空间导数计算面法线，直接显出折痕。'
    }
    case 'wireframe': return {
      source:'Filaments.ts · 共用顶点 GLSL', code:d.surfaceCode,
      equation:'(30 − 1) × (21 − 1) × 2 = ' + d.triangles,
      math:'翼面用 ' + d.vertices + ' 个锚点构成 ' + d.triangles + ' 个三角形。线框把每个三角形按边绘制，所以本帧的三角形绘制计数可能反而更低。',
      tradeoff:'诊断材质直接借用原翼膜的索引和坐标纹理；不复制第二份拓扑。退出时只释放解构层自己的资源。'
    }
    case 'trajectories': return {
      source:'Filaments.ts · 光丝顶点 GLSL', code:d.motionCode + '\n\n' + d.driftCode,
      equation:'P = (1 − t) A + t B + Δ(k, row, time)',
      math:'先在相邻锚点 A、B 之间插值，再分别用正弦和余弦偏移横纵坐标。取当前 ' + d.particles.toLocaleString() + ' 个粒子中的前 840 个，每条轨迹画 16 段。',
      tradeoff:'在固定锚点上用同一段 GLSL 重算局部运动，不缓存历史画面。这是局部运动的解析示意，不是用户手势录像。'
    }
    case 'coordinates': return {
      source:'Filaments.ts · 翼面采样 GLSL', code:d.surfaceCode,
      equation:'r = |u|^0.83    w = 1 + 0.05 cos(18πv)\nx = sign(u) (0.04 + Cₓ(v) r w)',
      math:'每侧以 ' + d.controls + ' 个控制点生成 Catmull–Rom 样条 C。v 沿轮廓取样，u 表示带方向的展翼位置。白点 ' + d.sample + ' 的局部坐标：\n原始 (' + d.original + ')\n此帧 (' + d.deformed + ')',
      tradeoff:'原始形状只在构造时计算一次；变形后按网格写入一张浮点纹理。纹理坐标加半个像素，正好读到每个锚点的中心。'
    }
    default: return {
      source:'PhotoInstances.ts · 照片顶点 GLSL', code:d.instanceCode,
      equation:'裁剪坐标 = P × MV × Mᵢ × 顶点',
      math:'每张照片都有独立的平移、旋转和缩放矩阵 Mᵢ。GPU 对同一份平面顶点应用不同矩阵，照片随翼面一起振动。',
      tradeoff:d.instances + ' 枚照片按纹理分成 ' + d.batches + ' 个实例批次，不是每枚照片发起一次绘制。下方总计还包含翼膜、光丝和背景。'
    }
  }
}
