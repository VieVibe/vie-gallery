import type { InspectionLayer } from '../scenes/types'
import type { WingEvidence } from '../scenes/WingAnatomy'

export const layers = [
  { id: 'combined', name: '最终渲染画面', label: '成片', title: '用曲线和光生成的翅膀', text: '沿着翼脉看鳞片的轮廓与微纹路。如果只留下翼膜，翼尖那道金边还在吗？' },
  { id: 'material', name: '光影与材质', label: '材质', title: '鳞片退去，金边还在', text: '金边和眼斑都画在半透明的翼膜上。沿着蓝色翼脉聚散的细小光点，来自另一层光丝。' },
  { id: 'geometry', name: '几何结构', label: '几何', title: '一次振翅的折痕', text: '看翼根到翼尖的明暗变化。每块小平面的亮度取决于朝向，折痕勾出了翅膀弯曲的方向。' },
  { id: 'wireframe', name: '线框模型', label: '线框', title: '翼脉下面的三角网', text: '顺着金边往里看，每个小格都被对角线分成两片。630 个锚点撑起了整张翼膜。' },
  { id: 'trajectories', name: '粒子运动轨迹', label: '轨迹', title: '光点从哪里来？', text: '浅蓝线勾出定格的翼面。金点停在此刻，蓝色尾迹回推光点自身 3 秒的漂移。' },
  { id: 'coordinates', name: '数学曲线与原始坐标', label: '坐标', title: '回到第一条曲线', text: '金线决定双翼轮廓，蓝点是振翅前的锚点。打开技术实现，看看白圈里那枚鳞片的坐标。' }
] as const satisfies readonly {id: InspectionLayer; name:string; label:string; title:string; text:string}[]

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
      equation:'θ = 0.34 sin(29φ − 0.52u²) − 0.12\nx′ = x cos θ    z′ = z + |x| sin θ',
      math:'自然振翅时，φ 为 108 秒循环相位，|u| 从翼根的 0 增至翼尖的 1。翼尖比翼根晚约 0.31 秒。当前翼根折角 ' + (d.fold*180/Math.PI).toFixed(1) + '°。减少动态时折角为零。轻点翼面时，光波经过的鳞片还会局部抬起。',
      tradeoff:'CPU 只更新锚点和鳞片姿态。GPU 使用同一批坐标铺出翼面；这里用屏幕空间导数计算面法线，直接显出折痕。'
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
      equation:'r = |u|^0.83    w = 1 + 0.022 cos(18πv)\nx = sign(u) (0.04 + Cₓ(v) r w)',
      math:'每侧以 ' + d.controls + ' 个控制点生成 Catmull–Rom 样条 C。v 沿轮廓取样，u 表示带方向的展翼位置。白点 ' + d.sample + ' 的局部坐标：\n原始 (' + d.original + ')\n此帧 (' + d.deformed + ')',
      tradeoff:'原始形状只在构造时计算一次；变形后按网格写入一张浮点纹理。纹理坐标加半个像素，正好读到每个锚点的中心。'
    }
    default: return {
      source:'WingScales.ts · 顶点与片元 GLSL', code:d.instanceCode + '\n\n' + d.cropCode,
      equation:'裁剪坐标 = P × MV × Mᵢ × 顶点',
      math:'每枚鳞片都有独立的姿态矩阵 Mᵢ。顶点着色器把鳞片放到翼面上；片元着色器用两条抛物线画出轮廓，用余弦生成细纹。',
      tradeoff:d.instances + ' 枚鳞片由 ' + d.batches + ' 批实例绘制。它们共享几何和材质，不需要解码外部图像。下方总计还包含翼膜、光丝和背景。'
    }
  }
}
