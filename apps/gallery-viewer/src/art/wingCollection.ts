import type { WingContour } from '../scenes/types'

export type Point = { x:number; y:number }
export type Ink = NonNullable<WingContour['paint']>[number]
export type Drawing = { offsets: Point[]; paint: Ink[] }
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

const key = 'vie.lightwing.designs.v1'
type Collection = { designs: Drawing[]; selected: number }
const empty = ():Collection => ({ designs:[], selected:0 })

// Only data survives a round trip. Map palette indices back to the unique RGB
// tuples used by the brush, including the eraser for unpainted scales.
function decode(value:unknown): Drawing {
  const item = value as { offsets:Point[]; paint:string }
  if (!Array.isArray(item?.offsets) || item.offsets.length!==rows ||
    !item.offsets.every(p=>p && Number.isFinite(p.x) && Number.isFinite(p.y) &&
      Math.abs(p.x)<=9 && Math.abs(p.y)<=12) ||
    typeof item.paint!=='string' || item.paint.length!==rows*columns || /[^0-5]/.test(item.paint)) {
    throw new TypeError('Invalid wing design')
  }
  return { offsets:item.offsets.map(({x,y})=>({x,y})), paint:Array.from(item.paint,n=>inks[Number(n)].rgb) }
}
function encode(drawing:Drawing) {
  return { offsets:drawing.offsets, paint:drawing.paint.map(color=>inks.findIndex(i=>i.rgb===color)).join('') }
}
function read():Collection {
  const raw = localStorage.getItem(key)
  if (!raw) return empty()
  const { designs, selected } = JSON.parse(raw)
  if (!Array.isArray(designs) || !Number.isInteger(selected) || selected<0 || selected>designs.length)
    throw new TypeError('Invalid wing collection')
  return { designs:designs.map(decode), selected }
}
export function loadWings():Collection {
  try { return read() } catch { return empty() }
}

// Refresh before appending so another tab's earlier save is retained. Don't
// overwrite unreadable data, or report a save until the write succeeds.
export function storeWing(drawing:Drawing|null, activate:boolean) {
  const collection = read()
  let id = 0
  if (drawing) {
    const fingerprint = JSON.stringify(encode(drawing))
    id = collection.designs.findIndex(item=>JSON.stringify(encode(item))===fingerprint)+1
    if (!id) id = collection.designs.push(drawing)
  }
  if (activate) collection.selected = id
  localStorage.setItem(key,JSON.stringify({ designs:collection.designs.map(encode), selected:collection.selected }))
  return { id, designs:collection.designs }
}
export const wingName = (id:number) => id ? '我的蝴蝶 '+String(id).padStart(2,'0') : '原作'
