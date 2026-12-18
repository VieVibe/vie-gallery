import { Matrix4, Vector3, type Camera, type Object3D } from 'three'
import type { WingContour } from '../scenes/types'

export type Point = { x:number; y:number }
export type Ink = NonNullable<WingContour['paint']>[number]
export type Drawing = { offsets: Point[]; paint: Ink[] }
export const handles = [
  { row:2, name:'翼肩' }, { row:4, name:'翼尖' }, { row:7, name:'外缘' },
  { row:9, name:'翼腰' }, { row:12, name:'后翼' }, { row:16, name:'尾翼' }
]
export const inks = [
  { name:'蔷薇', color:'#ff689e', rgb:[3.6,.09,1.1] },
  { name:'琥珀', color:'#ffb944', rgb:[3.4,1.6,.04] },
  { name:'薄荷', color:'#52f5bb', rgb:[.05,3.2,1.0] },
  { name:'紫藤', color:'#bc84ff', rgb:[1.45,.18,4.5] },
  { name:'月白', color:'#f8f8db', rgb:[3.2,3.6,5] },
  { name:'擦除', color:'transparent', rgb:undefined }
] as const
export const columns = 30, rows = 21
export const blank: Drawing = {
  offsets: Array.from({length:rows}, () => ({x:0,y:0})),
  paint: Array<Ink>(rows*columns).fill(undefined)
}
export const edgeIndex = (row:number, left = false) => row*columns + (left ? 0 : columns-1)
const clamp = (n:number, min:number, max:number) => Math.max(min, Math.min(max,n))
const angle = (p:Point) => Math.atan2(p.y,p.x)
const radius = (p:Point) => Math.hypot(p.x,p.y)
const add = (p:Point,d:Point) => ({x:p.x+d.x, y:p.y+d.y})
const knots = [0,...handles.map(h=>h.row),rows-1]

// Drag an actual membrane vertex. Order the spokes around the body so a tight
// bend can't pull the contour through the next handle. Redistribute the angles
// between neighbours while retaining the small scallops of the resting wing.
export function sculpt(base:Point[], start:Point[], index:number, requested:Point) {
  const k = index+1, end = knots.length-1, row = knots[k]
  const point = { x:Math.max(.5,requested.x), y:requested.y }
  const r = clamp(radius(point), row===9 ? 1.05 : 2.25, 10.5)
  const radii = knots.map((i,j)=> j===k ? r : radius(add(base[i],start[i])))
  // Allow tighter angles for unequal radii. For handles on the same arc,
  // reserve a chord of .95 units (about 17 px on the smallest layout).
  const gaps = [0]
  for (let j=1; j<=end; j++) {
    const a = radii[j-1], b = radii[j]
    const sine = Math.sqrt(Math.max(0,.95**2-(a-b)**2)/(4*a*b))
    const gap = j===1 || j===end ? .17 : Math.max(.17,2*Math.asin(sine))
    gaps.push(gaps[j-1]+gap)
  }
  const theta = clamp(angle(point),angle(base[knots[end]])+gaps[end]-gaps[k],angle(base[0])-gaps[k])
  const result = start.slice()
  const polar = (i:number, t:number, length:number) => {
    length = Math.min(length,8.15/Math.cos(t),6.6/Math.abs(Math.sin(t)))
    const x = Math.cos(t)*length
    const y = Math.sin(t)*length
    return { x:x-base[i].x, y:y-base[i].y }
  }
  result[row] = polar(row,theta,r)
  // Let a neighbour yield on a large gesture instead of stopping the pointer
  // when there is still room between that neighbour and the wing root.
  for (const sign of [-1,1]) {
    for (let j=k+sign; j>0 && j<end; j+=sign) {
      const i = knots[j], p = add(base[i],start[i])
      const boundary = theta+gaps[k]-gaps[j]
      if (sign*(angle(p)-boundary) <= 0) break
      result[i] = polar(i,boundary,radius(p))
    }
  }
  for (let j=0; j<end; j++) {
    const lo = knots[j], hi = knots[j+1]
    if (result[lo]===start[lo] && result[hi]===start[hi]) continue
    const p = add(base[lo],result[lo]), q = add(base[hi],result[hi])
    const span = angle(base[hi])-angle(base[lo])
    for (let i=lo+1; i<hi; i++) {
      const u = (i-lo)/(hi-lo)
      const mix = u*u*(3-2*u)
      const ratio = .85*clamp((angle(base[i])-angle(base[lo]))/span,0,1) + .15*u
      const t = angle(base[i]) + (angle(p)-angle(base[lo]))*(1-ratio) + (angle(q)-angle(base[hi]))*ratio
      const scale = (1-mix)*radius(p)/radius(base[lo]) + mix*radius(q)/radius(base[hi])
      result[i] = polar(i,t,radius(base[i])*scale)
    }
  }
  return result
}

// Perspective picking in the local plane of the selected outer spoke.
// MemoryLife's depth changes by -.13 for every unit of outward displacement.
export function projection(root:Object3D, camera:Camera, box:DOMRect) {
  root.updateMatrixWorld(true)
  camera.updateMatrixWorld(true)
  const matrix = new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(root.matrixWorld)
  const inverse = matrix.clone().invert()
  const v = new Vector3()
  function screen(data:ArrayLike<number>, i:number) {
    v.fromArray(data,i*4).applyMatrix4(matrix)
    return { x:box.left+(1+v.x)*box.width/2, y:box.top+(1-v.y)*box.height/2 }
  }
  function local(p:Point, data:ArrayLike<number>, i:number, left:boolean) {
    const x = 2*(p.x-box.left)/box.width-1, y = 1-2*(p.y-box.top)/box.height
    const near = new Vector3(x,y,-1).applyMatrix4(inverse)
    const dir = new Vector3(x,y,1).applyMatrix4(inverse).sub(near)
    const slope = left ? -.13 : .13
    const distance = (data[4*i+2]-near.z + slope*(data[4*i]-near.x))/(dir.z+slope*dir.x)
    return near.addScaledVector(dir,distance)
  }
  return {screen,local}
}

// Brush across the whole pointer segment, even when a fast swipe skips frames.
// Store ink by scale index so it follows the wing through all future edits.
export function stroke(paint:Ink[], dots:Point[], from:Point, to:Point, size:number, ink:Ink) {
  const dx = to.x-from.x, dy = to.y-from.y
  const lenSq = dx*dx+dy*dy || 1
  let result = paint
  for (let i=0; i<dots.length; i++) {
    if (paint[i] === ink) continue
    const x = dots[i].x-from.x, y = dots[i].y-from.y
    const t = clamp((x*dx+y*dy)/lenSq,0,1)
    if ((x-t*dx)**2 + (y-t*dy)**2 > size*size) continue
    if (result===paint) result = paint.slice()
    result[i] = result[i+columns-1-2*(i%columns)] = ink
  }
  return result
}
