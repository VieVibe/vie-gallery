import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { createMemoryLife } from '../src/scenes/MemoryLife'
import { createMomentPortal } from '../src/scenes/MomentPortal'
import { createPhotoSymphony } from '../src/scenes/PhotoSymphony'
import { makePhotoInstances } from '../src/scenes/PhotoInstances'
import { makeWingScales } from '../src/scenes/WingScales'
import { blank, edgeIndex, handles, inks, rows, sculpt, stroke, type Drawing } from '../src/art/wingSculpt'
import { DEFAULT_WING_STUDY as referencePose } from '../src/scenes/wingStudy'
import type { MemoryScene, SceneContext, SceneInput } from '../src/scenes/types'

const input = (): SceneInput => ({ x: 0, y: 0, down: false, pressed: false, released: false, dx: 0, dy: 0, speed: 0, active: true, reducedMotion: false })
function fixture(factory: (context: SceneContext) => MemoryScene, count = 3, getQuality?: SceneContext['getQuality'], allowFocalPrint = true, lifeComposition: SceneContext['lifeComposition'] = 'cycle') {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(45, 1024 / 700, .1, 200)
  const textures = Array.from({ length: count }, () => new THREE.Texture())
  const indices: number[] = []
  const reports: string[] = []
  let entrances = 0
  const api = factory({ THREE, scene, camera, textures, getQuality, allowFocalPrint, lifeComposition, makePhotos: makePhotoInstances(textures),
    report: text => reports.push(text), onIndex: index => indices.push(index), onIntroComplete: () => entrances++ })
  api.resize(1024, 700)
  const controls = input()
  api.update(0, 0, controls)
  return { scene, camera, textures, indices, reports, api, controls, entrances: () => entrances }
}
function transforms(scene: THREE.Object3D) {
  const matrices: number[] = []
  scene.traverse(object => { if (object instanceof THREE.InstancedMesh) matrices.push(...object.instanceMatrix.array) })
  return matrices
}
function tick(api: MemoryScene, controls: SceneInput, frames = 120) {
  for (let n = 1; n <= frames; n++) { api.update(n / 60, 1 / 60, controls); controls.pressed = controls.released = false }
}

test('contour editor resamples the real wing, keeps the body and original intact, and folds the same draft', () => {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera()
  const api = createMemoryLife({ THREE, scene, camera, textures: [], makePhotos: makeWingScales,
    allowFocalPrint: false, lifeComposition: 'wing', report() {} })
  api.resize(320,568)
  api.update(0,0,input())
  const original = transforms(scene)
  const vertices = (root: THREE.Object3D) => {
    const surface = root.getObjectByName('filament-surface') as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
    assert.equal(surface.geometry.index!.count, 3480)
    return surface.material.uniforms.path.value.image.data as Float32Array
  }
  const before = vertices(scene).slice()
  const edit = (shape:Drawing, fold = 0, wireframe = false) => {
    api.experiment!({ ...referencePose, fold }, { ...shape, wireframe })
    return vertices(scene.getObjectByName('wing-experiment')!).slice()
  }
  try {
    const base = edit(blank)
    const points = Array.from({length:rows},(_,row)=>{
      const i = edgeIndex(row)*4
      return {x:base[i],y:base[i+1]}
    })
    // Repeated extreme drags toward the thorax and past neighbouring grips.
    let seed = 7
    const random = () => (seed = (Math.imul(seed,1664525)+1013904223)>>>0) / 4294967296
    let offsets = blank.offsets
    for (let n=0;n<1200;n++) {
      const index = n%handles.length
      offsets = sculpt(points,index ? offsets : blank.offsets,index,{x:12*random(),y:18*random()-9})
      const grips = handles.map(({row})=>({x:points[row].x+offsets[row].x,y:points[row].y+offsets[row].y}))
      for (let i=1;i<grips.length;i++) {
        const p = grips[i-1], q = grips[i]
        assert.ok(Math.atan2(p.y,p.x)>Math.atan2(q.y,q.x))
        assert.ok(Math.hypot(p.x-q.x,p.y-q.y)>.7)
      }
    }
    const draft = scene.getObjectByName('wing-experiment')!
    const colors = () => (draft.getObjectByName('wing-instances')!.children[0] as THREE.InstancedMesh).instanceColor!.array.slice()
    const untouched = colors()
    let drawing = blank
    for (const [index,{row}] of handles.entries()) {
      const target = {x:points[row].x+.537, y:points[row].y-.316}
      drawing = { ...drawing, offsets:sculpt(points,drawing.offsets,index,target) }
      const data = edit(drawing)
      const i = edgeIndex(row)*4
      assert.ok(Math.abs(data[i]-target.x)<1e-5 && Math.abs(data[i+1]-target.y)<1e-5)
      assert.equal(data[edgeIndex(row,true)*4],-data[i])
      assert.deepEqual(data.slice(630*4),base.slice(630*4))
      assert.deepEqual(edit(drawing,0,true),data)
      assert.notDeepEqual(edit(drawing,-44),data)
      assert.deepEqual(edit(drawing),data)
      const m = transforms(draft)
      for (let j=0;j<840;j++) {
        assert.equal(m[j*16+12],data[j*4])
        assert.equal(m[j*16+13],data[j*4+1])
      }
    }
    const longTail = sculpt(points,blank.offsets,5,{x:2.8,y:-6.5})
    const tail = edit({...blank,offsets:longTail})
    assert.ok(tail[509*4+1] < base[509*4+1]-2.3)
    assert.deepEqual(tail.slice(0,10*30*4),base.slice(0,10*30*4))
    const paint = blank.paint.slice()
    paint[509] = inks[0].rgb
    assert.deepEqual(edit({offsets:longTail,paint}),tail)
    assert.notDeepEqual(colors(),untouched)
    assert.deepEqual(edit(blank),base)
    assert.deepEqual(colors(),untouched)
    api.experiment!(null)
    assert.deepEqual(vertices(scene),before)
    assert.deepEqual(transforms(scene),original)
    assert.equal(scene.getObjectByName('wing-experiment'),undefined)
  } finally { api.dispose() }
})

test('the main butterfly keeps its full size and design through hold, release and gestures and restores the original in place', () => {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera()
  const reports:string[] = []
  let design: (Drawing & {wireframe:false}) | undefined
  const api = createMemoryLife({ THREE, scene, camera, textures: [], makePhotos: makeWingScales,
    allowFocalPrint:false, lifeComposition:'wing', report:name=>reports.push(name) },undefined,()=>design)
  const root = scene.getObjectByName('memory-life')!
  const mesh = root.getObjectByName('wing-instances')!.children[0] as THREE.InstancedMesh
  const tail = edgeIndex(16)
  const position = () => new THREE.Vector3().fromArray(mesh.instanceMatrix.array,tail*16+12)
  const color = () => new THREE.Color().fromArray(mesh.instanceColor!.array,tail*3)
  const still = {...input(),reducedMotion:true}
  try {
    api.resize(320,568)
    api.update(0,0,still)
    const original = position(), originalColor = color(), scale = root.scale.x
    const offsets = blank.offsets.slice(), paint = blank.paint.slice()
    offsets[16] = {x:.6,y:-2.2}
    paint[tail] = inks[0].rgb
    design = {offsets,paint,wireframe:false}
    api.update(0,0,still)
    const changed = position(), painted = color()
    assert.ok(changed.y < original.y-2 && root.scale.x < scale)
    assert.notDeepEqual(painted,originalColor)
    const hand = {...input(),pressed:true,down:true,x:.3}
    tick(api,hand,50)
    assert.ok(position().length() > changed.length()*.85)
    camera.updateMatrixWorld()
    const tip = root.localToWorld(position()).project(camera)
    hand.x = tip.x
    hand.y = tip.y
    hand.down=false
    hand.released=true
    tick(api,hand,2)
    assert.ok(color().r > painted.r + .4, 'the hand-shaped tail catches light at its new location')
    tick(api,hand,100)
    assert.deepEqual(color(),painted)
    assert.ok(position().length() > changed.length()*.85)
    for (const name of ['振翅','回旋','流光']) {
      api.action('primary')
      tick(api,hand,24)
      assert.equal(reports.at(-1),name)
      assert.notDeepEqual(position(),changed)
    }
    api.update(0,0,still)
    assert.deepEqual(position(),changed)
    assert.deepEqual(color(),painted)
    assert.equal(scene.getObjectByName('wing-experiment'),undefined)
    design = undefined
    api.update(0,0,still)
    assert.deepEqual(position(),original)
    assert.deepEqual(color(),originalColor)
    assert.equal(root.scale.x,scale)
  } finally { api.dispose() }
})

test('the touched wing lights locally, the body pulses twice and dragging does not trigger a tap', () => {
  const f = fixture(ctx => createMemoryLife({...ctx, makePhotos: makeWingScales}), 0, undefined, false, 'wing')
  const root = f.scene.getObjectByName('memory-life')!
  const mesh = root.getObjectByName('wing-instances')!.children[0] as THREE.InstancedMesh
  const red = (index: number) => mesh.instanceColor!.getX(index)
  const tap = (index: number) => {
    f.camera.updateMatrixWorld()
    const point = new THREE.Vector3().fromArray(mesh.instanceMatrix.array, index*16+12)
    const {x,y} = root.localToWorld(point).project(f.camera)
    Object.assign(f.controls,{x,y,pressed:true,released:true})
    tick(f.api, f.controls, 3)
  }
  try {
    const left = 4*30+5, right = 4*30+24, body = 630+3*30+6
    const initial = [red(left),red(right),red(body)]
    tap(left)
    assert.ok(red(left)>initial[0]+1)
    assert.equal(red(right),initial[1])
    assert.equal(red(body),initial[2])
    tick(f.api, f.controls, 100)
    tap(right)
    assert.equal(red(left),initial[0])
    assert.ok(red(right)>initial[1]+1)
    tick(f.api, f.controls, 100)
    tap(body)
    assert.ok(red(body)>initial[2]+1)
    tick(f.api, f.controls, 14)
    assert.ok(red(body)<initial[2]+.4)
    tick(f.api, f.controls, 9)
    assert.ok(red(body)>initial[2]+1)
    // Perspective gives the two sides different distances from the thorax.
    let reachedLeft = false, reachedRight = false
    for (let i = 0; i < 60; i++) {
      tick(f.api,f.controls,1)
      reachedLeft ||= red(left)>initial[0]+.5
      reachedRight ||= red(right)>initial[1]+.5
    }
    assert.ok(reachedLeft && reachedRight)
    tick(f.api, f.controls, 100)
    const home = root.position.x
    Object.assign(f.controls,{x:-.9,y:-.75,pressed:true,released:true})
    tick(f.api,f.controls,32)
    assert.ok(root.position.x < home-1)
    tick(f.api,f.controls,180)
    assert.ok(Math.abs(root.position.x-home)<.3)
    Object.assign(f.controls,{down:true,dragging:true,x:.95,y:-.9})
    tick(f.api,f.controls,40)
    assert.ok(root.position.x>home+.4)
    f.controls.down = false
    tap(body)
    assert.deepEqual([red(left),red(right),red(body)],initial)
    f.api.action('primary')
    assert.equal(f.reports.at(-1),'振翅')
  } finally { f.api.dispose() }
})

test('a fast stroke crosses intermediate scales, mirrors its paint and leaves the old drawing undoable', () => {
  const dots = Array.from({length:630},(_,i)=>({x:i%30,y:Math.floor(i/30)}))
  const a = {x:2,y:5}, b = {x:2,y:19}
  const paint = stroke(blank.paint,dots,a,b,.75,inks[1].rgb)
  assert.equal(paint.filter(Boolean).length,30)
  for (let row=5;row<=19;row++) {
    assert.equal(paint[row*30+2],inks[1].rgb)
    assert.equal(paint[row*30+27],inks[1].rgb)
  }
  assert.deepEqual(stroke(paint,dots,b,a,.75,undefined),blank.paint)
  assert.equal(blank.paint.some(Boolean),false)
  assert.equal(paint.filter(Boolean).length,30)
})

test('holding living memory contracts the artwork and release changes its form', () => {
  const f = fixture(createMemoryLife)
  const original = transforms(f.scene)
  const radius = (data: number[]) => Math.max(...Array.from({ length: data.length / 16 }, (_, n) => Math.hypot(data[n * 16 + 12], data[n * 16 + 13])))
  f.controls.down = f.controls.pressed = true; tick(f.api, f.controls)
  assert.ok(radius(transforms(f.scene)) < radius(original) * .4)
  f.controls.down = false; f.controls.released = true; tick(f.api, f.controls)
  assert.notDeepEqual(transforms(f.scene), original)
  f.api.action('reset'); f.api.update(0, 0, input())
  assert.deepEqual(transforms(f.scene), original)
  f.api.dispose()
})

test('the prologue waits on the butterfly, gathers its lights and hands the same scene to the visitor once', () => {
  const f = fixture(createMemoryLife)
  try {
    const strands = f.scene.getObjectByName('filaments') as THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>
    const print = f.scene.getObjectByName('focal-print') as THREE.Mesh
    f.textures[0].image = { width: 900, height: 600 }
    f.api.action('intro-idle')
    const original = transforms(f.scene)
    for (let i = 0; i < 450; i++) {
      f.api.update(i / 20, .05, f.controls)
      assert.equal(print.geometry.drawRange.count, 0)
    }
    assert.equal(f.api.getChapter?.(), 0)
    assert.deepEqual(f.indices, [])
    assert.notDeepEqual(transforms(f.scene), original)
    assert.equal(strands.material.uniforms.scatter.value, 1)
    f.api.action('intro-wake')
    tick(f.api, f.controls, 25)
    const scatter = strands.material.uniforms.scatter.value
    assert.ok(scatter > 0 && scatter < 1)
    f.api.action('intro-wake')
    tick(f.api, f.controls, 51)
    assert.ok(f.camera.position.z < 8)
    assert.equal(strands.material.uniforms.scatter.value, 0)
    assert.equal(f.entrances(), 0)
    tick(f.api, f.controls, 75)
    assert.ok(f.camera.position.z > 14)
    assert.equal(f.scene.getObjectByName('filaments'), strands)
    assert.equal(f.entrances(), 1)
    tick(f.api, f.controls, 240)
    assert.equal(print.geometry.drawRange.count, 6)
    f.api.action('primary')
    assert.equal(f.api.getChapter?.(), 1)
    f.api.action('intro-idle')
    f.api.action('intro-wake')
    tick(f.api, f.controls, 75)
    f.api.action('intro-skip')
    f.api.action('intro-skip')
    f.api.update(0, 0, f.controls)
    assert.equal(f.entrances(), 2)
    assert.equal(f.api.getChapter?.(), 0)
    assert.ok(f.camera.position.z > 14)
    assert.equal(print.geometry.drawRange.count, 0)
  } finally { f.api.dispose() }
})

test('reduced motion bypasses flight both from rest and during a replay', () => {
  const f = fixture(createMemoryLife)
  try {
    f.controls.reducedMotion = true
    f.api.action('intro-idle')
    f.api.update(0, 0, f.controls)
    const pose = transforms(f.scene)
    f.api.setIntroPointer?.(-1, 1)
    tick(f.api, f.controls, 5)
    assert.deepEqual(transforms(f.scene), pose)
    f.api.action('intro-wake')
    f.api.update(0, 0, f.controls)
    assert.equal(f.entrances(), 1)
    assert.equal(f.camera.position.z, 15)
    f.controls.reducedMotion = false
    f.api.action('intro-idle')
    tick(f.api, f.controls, 5)
    f.api.action('intro-wake')
    tick(f.api, f.controls, 77)
    f.controls.reducedMotion = true
    f.api.update(0, 0, f.controls)
    assert.equal(f.entrances(), 2)
    assert.equal(f.camera.position.z, 15)
  } finally { f.api.dispose() }
})

test('a frozen wing follows a rotated viewport without advancing any anchor or losing the inspection layer', () => {
  const f = fixture(createMemoryLife, 7, undefined, false, 'wing')
  try {
    f.api.resize(1440, 900)
    tick(f.api, f.controls, 35)
    f.api.inspectLayer!('wireframe')
    const pose = transforms(f.scene)
    const root = f.scene.getObjectByName('memory-life')!
    const original = root.position.clone()
    for (const [width, height] of [[375, 812], [768, 1024], [320, 568]]) {
      // The inspector holds playback, so resize cannot rely on a subsequent update.
      f.api.resize(width, height)
      f.camera.updateMatrixWorld()
      assert.ok(Math.abs(root.position.clone().project(f.camera).x) < .08, 'portrait should have a centered wing')
      assert.deepEqual(transforms(f.scene), pose)
    }
    f.api.resize(1440, 900)
    assert.ok(root.position.distanceTo(original) < 1e-6)
    assert.equal(f.scene.getObjectByName('wing-instances')!.visible, false)
  } finally { f.api.dispose() }
})

test('three lightwing gestures perform two strokes, a bank and a travelling flash on the same wing', () => {
  const f = fixture(createMemoryLife, 7, undefined, false, 'wing')
  const idle = fixture(createMemoryLife, 7, undefined, false, 'wing')
  const root = f.scene.getObjectByName('memory-life')!
  const still = idle.scene.getObjectByName('memory-life')!
  const uniforms = (f.scene.getObjectByName('filaments') as THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>).material.uniforms
  const anchors = uniforms.path.value.image.data as Float32Array
  const fold = () => f.api.inspectionData!().fold - idle.api.inspectionData!().fold
  const step = (frames: number) => { tick(f.api, f.controls, frames); tick(idle.api, idle.controls, frames) }
  try {
    f.reports.length = 0
    f.api.action('primary')
    step(15)
    assert.ok(fold() < -.9)
    const nearTip = anchors[119 * 4 + 2]
    step(7)
    assert.ok(anchors[119 * 4 + 2] < nearTip - .5, 'the wing tip follows the root')
    step(13)
    assert.ok(fold() > .2)
    step(20)
    assert.ok(fold() < -.8)
    step(74)
    assert.deepEqual(transforms(f.scene), transforms(idle.scene))

    f.api.action('primary')
    step(36)
    assert.ok(root.position.y > still.position.y + .2)
    step(23)
    assert.ok(root.position.x > still.position.x + .8 && root.rotation.y < -.95)
    step(23)
    assert.ok(root.position.y < still.position.y - .2)
    step(48)
    assert.ok(root.position.equals(still.position) && root.rotation.equals(still.rotation))

    f.api.action('primary')
    step(18)
    const gain = (col: number) => anchors[4 * col + 3]
    assert.ok(gain(14) > 1.8 && gain(29) < 1)
    step(30)
    assert.ok(gain(14) < .5 && gain(22) > 2 && gain(29) < 1)
    step(34)
    assert.ok(gain(29) > 2 && uniforms.scatter.value > .4)
    step(48)
    assert.ok(gain(29) < 1 && uniforms.scatter.value === 0)
    assert.deepEqual(transforms(f.scene), transforms(idle.scene))
    f.api.action('primary')
    assert.deepEqual(f.reports, ['振翅','回旋','流光','振翅'])
    assert.equal(f.api.getChapter!(), 0)
    assert.deepEqual(f.indices, [])
  } finally { f.api.dispose(); idle.api.dispose() }
})

test('a new gesture continues from the paused pose and replay and reduced motion clear the action', () => {
  const f = fixture(createMemoryLife, 7, () => 'low', false, 'wing')
  const root = f.scene.getObjectByName('memory-life')!
  const uniforms = (f.scene.getObjectByName('filaments') as THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>).material.uniforms
  const snapshot = () => [root.position.toArray(), root.rotation.toArray(), uniforms.scatter.value,
    uniforms.path.value.image.data.slice(), transforms(f.scene)]
  try {
    for (const frames of [18,55,78,1,2,1,1,3,2]) {
      const before = snapshot()
      f.api.action('primary')
      f.api.update(90, 0, f.controls)
      assert.deepEqual(snapshot(), before)
      tick(f.api, f.controls, frames)
    }
    f.api.action('intro-idle')
    f.api.action('intro-skip')
    f.api.action('primary')
    assert.equal(f.reports.at(-1), '振翅')
    tick(f.api, f.controls, 16)
    f.controls.reducedMotion = true
    f.api.update(90, 0, f.controls)
    const still = snapshot()
    const count = f.reports.length
    f.api.action('primary')
    tick(f.api, f.controls)
    assert.equal(f.reports.length, count)
    assert.deepEqual(snapshot(), still)
    assert.equal(uniforms.scatter.value, 0)
    f.controls.reducedMotion = false
    f.api.update(90, 0, f.controls)
    f.api.action('primary')
    assert.equal(f.reports.at(-1), '振翅')
  } finally { f.api.dispose() }
})

test('the public butterfly leaves room for the title and tools throughout a sweep, all gestures and release', () => {
  const matrix = new THREE.Matrix4(), point = new THREE.Vector3()
  for (const [width, height] of [[320,568], [390,844], [768,1024], [640,320], [844,390], [1440,900]]) {
    const f = fixture(createMemoryLife, 7, undefined, false, 'wing')
    try {
      f.api.resize(width, height)
      const instances = f.scene.getObjectByName('wing-instances')!.children as THREE.InstancedMesh[]
      let minX = width, maxX = 0, minY = height, maxY = 0, toolClearance = height
      for (let t = 0; t < 365; t++) {
        f.controls.x = Math.sin(t / 25)
        f.controls.y = Math.cos(t / 25)
        if (t === 30 || t === 80 || t === 130) f.api.action('primary')
        f.controls.down = t >= 200 && t < 220
        f.controls.released = t === 220 || t === 344
        f.controls.dragging = t >= 240 && t <= 344
        if (f.controls.dragging) f.controls.down = t < 344
        f.api.update(t / 20, .05, f.controls)
        if (t % 4) continue
        f.scene.updateMatrixWorld()
        f.camera.updateMatrixWorld()
        for (const mesh of instances) for (let i = 0; i < mesh.count; i++) {
          mesh.getMatrixAt(i, matrix)
          for (const x of [-.5,.5]) for (const y of [-.5,.5]) {
            point.set(x,y,0).applyMatrix4(matrix).applyMatrix4(mesh.matrixWorld).project(f.camera)
            const px = (1 + point.x) * width / 2, py = (1 - point.y) * height / 2
            minX = Math.min(minX, px)
            maxX = Math.max(maxX, px)
            minY = Math.min(minY, py)
            maxY = Math.max(maxY, py)
            if (px > width - (height <= 520 ? 188 : 255 + width * .04)) toolClearance = Math.min(toolClearance, py)
          }
        }
      }
      assert.ok(minX >= 6 && maxX <= width - 6, `${width}×${height} wing tips at ${minX} and ${maxX}`)
      if (width < height) {
        assert.ok(minY > height * .25 && maxY < height * .80, `${width}×${height} overlaps portrait labels`)
      } else {
        assert.ok(toolClearance > (height <= 520 ? 48 : height * .04 + 44), `${width}×${height} under tools at y=${toolClearance}`)
      }
    } finally { f.api.dispose() }
  }
})

test('idle wing tips stay on screen at both ends of the pointer sweep', () => {
  const f = fixture(createMemoryLife)
  try {
    const instances: THREE.InstancedMesh[] = []
    f.scene.traverse(object => { if (object instanceof THREE.InstancedMesh) instances.push(object) })
    const matrix = new THREE.Matrix4()
    const point = new THREE.Vector3()
    f.api.action('intro-idle')
    for (const [width, height] of [[320,568], [390,844], [768,1024], [844,390], [1024,720], [1440,900]]) {
      f.api.resize(width, height)
      let maxX = 0, maxY = 0
      for (let t = 0; t < 240; t++) {
        f.api.setIntroPointer!(Math.sin(t / 27), Math.cos(t / 27))
        f.api.update(t / 20, .05, f.controls)
        if (t % 8) continue
        f.scene.updateMatrixWorld()
        f.camera.updateMatrixWorld()
        for (const mesh of instances) for (let i = 0; i < mesh.count; i++) {
          mesh.getMatrixAt(i, matrix)
          for (const x of [-.5,.5]) for (const y of [-.5,.5]) {
            point.set(x,y,0).applyMatrix4(matrix).applyMatrix4(mesh.matrixWorld).project(f.camera)
            maxX = Math.max(maxX, Math.abs(point.x))
            maxY = Math.max(maxY, Math.abs(point.y))
          }
        }
      }
      assert.ok(maxX <= 1 && maxY <= 1, `at ${width}x${height} wing tips reach (${maxX}, ${maxY})`)
    }
  } finally { f.api.dispose() }
})

for (const [name, factory] of Object.entries({ life: createMemoryLife, symphony: createPhotoSymphony })) {
  test(`${name} presents six distinct compositions and returns smoothly to its opening pose`, () => {
    const f = fixture(factory)
    try {
      const sample = () => transforms(f.scene).filter((_, i) => i % 16 === 12 || i % 16 === 13 || i % 16 === 14)
      const distance = (a: number[], b: number[]) => Math.sqrt(a.reduce((sum, v, i) => sum + (v - b[i]) ** 2, 0) / a.length)
      const first = sample(), chapters = [first]
      let beforeSeam: number[] = []
      for (let n = 1; n <= 2160; n++) {
        f.api.update(n / 20, .05, f.controls)
        if (n % 360 === 0 && n < 2160) chapters.push(sample())
        if (n === 2159) beforeSeam = sample()
      }
      assert.deepEqual(f.indices, [1,2,0,1,2,0], 'a full automatic cycle should cue a new photograph at each chapter')
      for (let i = 1; i < chapters.length; i++) {
        assert.ok(chapters.slice(0, i).every(previous => distance(previous, chapters[i]) > .45), `chapter ${i + 1} repeats an earlier composition`)
      }
      assert.ok(distance(sample(), first) < .005, 'the unassisted sequence should return to its opening pose')
      assert.ok(distance(sample(), beforeSeam) < .035, 'the loop seam must not jump')
    } finally { f.api.dispose() }
  })
}

test('a single-photo portal traverses six different corridors before repeating', () => {
  const f = fixture(createMomentPortal, 1)
  try {
    const root = f.scene.getObjectByName('moment-portal')!
    const walls = root.children[0] as THREE.Mesh
    const positions = () => Array.from(walls.geometry.attributes.position.array)
    f.controls.reducedMotion = true; f.api.update(0, 0, f.controls)
    const first = positions(), chapters = new Set([first.join(',')])
    for (let i = 0; i < 6; i++) {
      f.api.action('primary')
      if (i < 5) chapters.add(positions().join(','))
    }
    assert.equal(chapters.size, 6)
    assert.deepEqual(positions(), first)
    assert.deepEqual(f.indices, [0, 0, 0, 0, 0, 0])
  } finally { f.api.dispose() }
})

test('portal advances to the next actual source photo and reset returns to the first', () => {
  const f = fixture(createMomentPortal)
  f.api.action('primary'); tick(f.api, f.controls, 240)
  assert.equal(f.indices.at(-1), 1)
  f.api.action('reset'); assert.equal(f.indices.at(-1), 0)
  f.controls.reducedMotion = true; f.api.update(0, 0, f.controls); f.api.action('primary')
  assert.equal(f.indices.at(-1), 1)
  f.api.dispose()
})

test('symphony retains drawn strokes after release and reset removes them', () => {
  const f = fixture(createPhotoSymphony)
  const initial = transforms(f.scene)
  f.controls.down = f.controls.pressed = true
  for (let n = 0; n < 30; n++) { f.controls.x = n / 30 - .5; f.controls.y = Math.sin(n / 5) * .3; f.api.update(n / 60, 1 / 60, f.controls); f.controls.pressed = false }
  f.controls.down = false; f.controls.released = true; f.api.update(1, 0, f.controls); f.controls.released = false
  const drawn = transforms(f.scene); assert.notDeepEqual(drawn, initial)
  f.api.update(1, 0, f.controls); assert.deepEqual(transforms(f.scene), drawn)
  f.api.action('reset'); f.api.update(0, 0, input()); assert.deepEqual(transforms(f.scene), initial)
  f.api.dispose()
})

for (const [name, factory] of Object.entries({ life: createMemoryLife, portal: createMomentPortal, symphony: createPhotoSymphony })) {
  test(`${name} bounds its action trails, freezes them on pause, and clears them on reset or reduced motion`, () => {
    let quality: 'high' | 'low' = 'high'
    const f = fixture(factory, 3, () => quality)
    try {
      const trails = f.scene.getObjectByName('effect-trails') as THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>
      assert.ok(trails, 'the action must have a bounded light-trail layer')
      assert.equal(trails.visible, false)
      f.api.action('primary'); tick(f.api, f.controls, 30)
      assert.equal(trails.visible, true)
      const snapshot = Array.from(trails.geometry.attributes.position.array)
      const opacity = trails.material.opacity
      f.api.update(20, 0, f.controls)
      assert.deepEqual(Array.from(trails.geometry.attributes.position.array), snapshot, 'pause freezes light-trail positions')
      assert.equal(trails.material.opacity, opacity)
      quality = 'low'; f.api.update(20, 0, f.controls)
      assert.ok(trails.geometry.drawRange.count <= 64)
      quality = 'high'; tick(f.api, f.controls, 150)
      assert.equal(trails.visible, false, 'the burst must settle rather than persist')
      const ids: string[] = []; f.scene.traverse(o => ids.push(o.uuid))
      for (let i = 0; i < 12; i++) { f.api.action('primary'); tick(f.api, f.controls, 5) }
      const after: string[] = []; f.scene.traverse(o => after.push(o.uuid))
      assert.deepEqual(after, ids, 'repeated actions reuse the existing artwork')
      assert.ok(Array.from(trails.geometry.attributes.position.array).every(Number.isFinite))
      f.controls.reducedMotion = true; f.api.update(20, 0, f.controls)
      assert.equal(trails.visible, false)
      f.api.action('reset'); f.controls.reducedMotion = false; f.api.update(0, 0, f.controls)
      assert.equal(trails.visible, false)
    } finally { f.api.dispose() }
  })

  test(`${name} refreshes shared photo textures, stays finite on mobile, and disposes only its own artwork`, () => {
    const f = fixture(factory)
    let textureDisposals = 0
    for (const texture of f.textures) texture.addEventListener('dispose', () => textureDisposals++)
    f.textures[0] = new THREE.Texture(); f.api.refreshTextures()
    f.api.resize(320, 740); f.controls.reducedMotion = true; f.api.update(0, 0, f.controls)
    f.api.action('primary'); f.api.update(0, 0, f.controls)
    assert.ok(transforms(f.scene).every(Number.isFinite))
    assert.ok(f.camera.projectionMatrix.elements.every(Number.isFinite))
    f.api.dispose(); assert.equal(f.scene.children.length, 0); assert.equal(textureDisposals, 0)
  })
}

test('symphony brush stays under the pointer after desktop and portrait framing', () => {
  for (const [width, height] of [[1440, 960], [320, 740]]) {
    const f = fixture(createPhotoSymphony)
    f.api.resize(width, height)
    Object.assign(f.controls, { x: .35, y: -.3, pressed: true, down: true, reducedMotion: true })
    f.api.update(0, 0, f.controls)
    f.scene.updateMatrixWorld(true); f.camera.updateMatrixWorld(true)
    let mesh!: THREE.InstancedMesh
    f.scene.traverse(object => { if (!mesh && object instanceof THREE.InstancedMesh) mesh = object })
    const matrix = new THREE.Matrix4(); mesh.getMatrixAt(624 / 3, matrix)
    const point = new THREE.Vector3().setFromMatrixPosition(matrix).applyMatrix4(mesh.matrixWorld).project(f.camera)
    assert.ok(Math.abs(point.x - .35) < .025, `brush x ${point.x} at ${width}`)
    assert.ok(Math.abs(point.y + .3) < .025, `brush y ${point.y} at ${width}`)
    f.api.dispose()
  }
})

test('symphony freezes residual hand deformation when the pointer moves during pause', () => {
  const f = fixture(createPhotoSymphony)
  try {
    Object.assign(f.controls, { down: true, pressed: true, x: .4, y: -.25 })
    tick(f.api, f.controls, 30)
    Object.assign(f.controls, { down: false, released: true })
    f.api.update(1, 0, f.controls)
    f.controls.released = false
    const paused = transforms(f.scene)
    f.controls.x = -.6; f.controls.y = .5
    f.api.update(2, 0, f.controls)
    assert.deepEqual(transforms(f.scene), paused)
    f.api.update(2, 1 / 60, f.controls)
    assert.notDeepEqual(transforms(f.scene), paused)
  } finally { f.api.dispose() }
})

for (const [name, factory] of Object.entries({ life: createMemoryLife, symphony: createPhotoSymphony })) {
  test(`${name} frames the selected photograph at its original ratio and recentres in immersive mode`, () => {
    const f = fixture(factory)
    try {
      const print = f.scene.getObjectByName('focal-print') as THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>
      const strands = f.scene.getObjectByName('filaments') as THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>
      let releases = 0
      strands.material.uniforms.path.value.addEventListener('dispose', () => releases++)
      f.controls.reducedMotion = true
      for (const [w,h] of [[320,568], [390,844], [1280,800], [844,390]]) {
        f.api.resize(w,h)
        for (const [i,ratio] of [1.85,.58,4.2].entries()) {
          f.textures[i].image = { width: ratio * 1000, height: 1000 }
          f.api.setIndex!(i)
          for (const immersive of [false,true]) {
            f.api.setImmersive!(immersive)
            f.api.update(0,0,f.controls)
            assert.equal(print.material.uniforms.plate.value, f.textures[i])
            assert.equal(print.geometry.drawRange.count, 6)
            f.camera.updateMatrixWorld()
            f.scene.updateMatrixWorld()
            const corner = (s: number) => new THREE.Vector3(s,s,0).applyMatrix4(print.matrixWorld).project(f.camera)
            const a = corner(-.5), b = corner(.5)
            assert.ok(a.x > -.95 && b.x < .95 && a.y > -.65 && b.y < .65)
            assert.ok(Math.abs((b.x-a.x)*w/((b.y-a.y)*h) - ratio) < .0001)
            if (immersive) assert.ok(Math.abs(a.x+b.x)+Math.abs(a.y+b.y) < .0001)
          }
        }
      }
      f.api.action('reset')
      f.api.update(0,0,f.controls)
      assert.equal(print.geometry.drawRange.count, 0)
      f.api.dispose()
      assert.equal(releases, 1)
    } finally {
      if (f.scene.children.length) f.api.dispose()
    }
  })
}

test('standalone life and symphony do not create any album focal-print geometry', () => {
  for (const create of [createMemoryLife, createPhotoSymphony]) {
    const f = fixture(create, 3, undefined, false)
    try {
      f.api.action('primary')
      tick(f.api, f.controls, 250)
      f.api.seekChapter?.(1)
      tick(f.api, f.controls, 250)
      assert.equal(f.scene.getObjectByName('focal-print'), undefined)
      assert.ok(f.scene.getObjectByName('filaments'))
    } finally { f.api.dispose() }
  }
})

test('lightwing inspection isolates actual layers while holding the same rendered frame', () => {
  const f = fixture(createMemoryLife, 3, undefined, false)
  try {
    tick(f.api, f.controls, 22)
    const photo = f.scene.getObjectByName('wing-instances')!
    const lights = f.scene.getObjectByName('filaments')!
    const membrane = f.scene.getObjectByName('filament-surface')!
    const poses = transforms(f.scene)
    const camera = f.camera.matrixWorld.clone()
    for (const [layer, visible] of [
      ['photos', [true, false, false]],
      ['filaments', [false, true, false]],
      ['membrane', [false, false, true]],
      ['combined', [true, true, true]]
    ] as const) {
      f.api.inspectLayer?.(layer)
      assert.deepEqual([photo.visible, lights.visible, membrane.visible], visible)
      assert.deepEqual(transforms(f.scene), poses)
      assert.deepEqual(f.camera.matrixWorld.elements, camera.elements)
    }
  } finally { f.api.dispose() }
})

test('wing study uses a fixed opening pose, removes its temporary figure and restores the original frame', () => {
  const f = fixture(createMemoryLife, 3, undefined, false)
  try {
    tick(f.api, f.controls, 40)
    const original = transforms(f.scene)
    const camera = f.camera.position.clone()
    const body = f.scene.getObjectByName('memory-life')!
    f.api.experiment?.({ yaw: 12, glow: 125 })
    const sample = f.scene.getObjectByName('wing-experiment')!
    const pose = sample.getObjectByName('memory-life')!
    const first = pose.rotation.y
    assert.equal(body.visible, false)
    const light = sample.getObjectByName('filaments') as THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>
    const intensity = light.material.uniforms.intensity.value
    f.api.experiment?.({ yaw: -12, glow: 80 })
    assert.equal(f.scene.getObjectByName('wing-experiment'), sample)
    assert.ok(first > pose.rotation.y)
    assert.ok(intensity > light.material.uniforms.intensity.value)
    f.api.inspectLayer?.('wireframe')
    const wire = sample.getObjectByName('filament-surface') as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
    assert.equal(wire.material.wireframe, true)
    f.api.inspectLayer?.('combined')
    f.api.experiment?.(null)
    assert.equal(f.scene.getObjectByName('wing-experiment'), undefined)
    assert.equal(body.visible, true)
    assert.deepEqual(transforms(f.scene), original)
    assert.ok(f.camera.position.equals(camera))
  } finally { f.api.dispose() }
})

test('wing study code rejects incompatible or out-of-range edits', async () => {
  const { decodeWingStudy, encodeWingStudy } = await import('../src/scenes/wingStudy')
  assert.deepEqual(decodeWingStudy(encodeWingStudy({ yaw: -30, glow: 140 })), { yaw: -30, glow: 140 })
  for (const code of ['VIE-W2:0:100', 'VIE-W1:31:100', 'VIE-W1:0:141', 'VIE-W1:0:59', 'VIE-W1:1.5:100', 'VIE-W1:0:100:extra']) {
    assert.equal(decodeWingStudy(code), null)
  }
})

test('public wing mode keeps the first butterfly after gestures, direct chapter commands and a complete cycle', () => {
  const f = fixture(createMemoryLife, 3, undefined, false, 'wing')
  try {
    const initial = transforms(f.scene)
    assert.equal(f.api.chapters?.length, 1)
    f.api.action('primary')
    f.api.seekChapter?.(4)
    f.controls.down = f.controls.pressed = true
    tick(f.api, f.controls, 25)
    assert.notDeepEqual(transforms(f.scene), initial)
    f.controls.down = false
    f.controls.released = true
    tick(f.api, f.controls, 6800)
    assert.equal(f.api.getChapter?.(), 0)
    assert.deepEqual(f.indices, [])
    const wing = f.scene.getObjectByName('filament-surface') as THREE.Mesh
    assert.ok(wing.geometry.drawRange.count > 0)
  } finally { f.api.dispose() }
})

test('the six views expose the active shaders, topology and motion seeds without mutating the work', () => {
  const f = fixture(createMemoryLife, 7, undefined, false, 'wing')
  try {
    tick(f.api, f.controls, 22)
    const poses = transforms(f.scene)
    const data = f.api.inspectionData!()
    assert.deepEqual([data.instances, data.batches, data.vertices, data.triangles, data.controls], [840,7,630,1160,12])
    assert.match(data.instanceCode, /instanceMatrix/)
    assert.match(data.cropCode, /edge=.*\.085.*\nif\(edge<0\.\) discard;/)
    assert.match(data.materialCode, /smoothstep/)
    assert.match(data.surfaceCode, /texture2D/)
    assert.match(data.motionCode, /mix\(anchor/)
    assert.match(data.driftCode, /sin\(/)
    assert.notEqual(data.original, data.deformed)
    assert.equal(f.scene.getObjectByName('wing-anatomy'), undefined)
    const membrane = f.scene.getObjectByName('filament-surface') as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
    const particles = f.scene.getObjectByName('filaments') as THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>
    f.api.inspectLayer!('material')
    assert.ok(membrane.visible && particles.visible)
    f.api.inspectLayer!('geometry')
    const facets = f.scene.getObjectByName('wing-facets') as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
    assert.equal(facets.geometry, membrane.geometry)
    assert.equal(facets.material.uniforms.path.value, membrane.material.uniforms.path.value)
    assert.equal(facets.material.wireframe, false)
    f.api.inspectLayer!('wireframe')
    assert.equal(facets.material.wireframe, true)
    f.api.inspectLayer!('combined', true)
    assert.equal(facets.visible, false)
    f.api.inspectLayer!('wireframe')
    assert.equal(f.scene.getObjectByName('wing-facets'), facets, 'a comparison reuses the same diagnostic mesh')
    assert.equal(facets.visible, true)
    f.api.inspectLayer!('trajectories')
    const tracks = f.scene.getObjectByName('wing-particle-tracks')!
    assert.equal(tracks.visible, true)
    const lines = tracks.children[0] as THREE.LineSegments<THREE.BufferGeometry, THREE.ShaderMaterial>
    const seeds = particles.geometry.getAttribute('position')
    assert.ok(facets.visible && !facets.material.depthWrite, 'the frozen outline must not hide any drift path')
    assert.equal(lines.material.uniforms.clock, particles.material.uniforms.clock)
    assert.equal(lines.material.uniforms.scale, particles.material.uniforms.scale)
    assert.equal(lines.material.uniforms.path.value, membrane.material.uniforms.path.value)
    assert.equal(lines.geometry.getAttribute('position').count, 840 * 16 * 2)
    assert.equal(lines.geometry.getAttribute('position').getZ(32), seeds.getZ(1))
    f.api.inspectLayer!('geometry')
    assert.equal(facets.material.depthWrite, true)
    f.api.inspectLayer!('coordinates')
    assert.equal(tracks.visible, false)
    assert.equal(f.scene.getObjectByName('wing-rest-coordinates')!.visible, true)
    const marker = f.scene.getObjectByName('wing-rest-sample') as THREE.Points
    const point = new THREE.Vector3().fromBufferAttribute(marker.geometry.getAttribute('position'), 0)
    assert.equal(point.toArray().map(n => n.toFixed(2)).join(', '), data.original)
    let disposed = false
    lines.geometry.addEventListener('dispose', () => { disposed = true })
    f.api.inspectLayer!('combined')
    assert.equal(disposed, true)
    assert.equal(f.scene.getObjectByName('wing-anatomy'), undefined)
    assert.deepEqual(transforms(f.scene), poses)
  } finally { f.api.dispose() }
})

test('standalone opening keeps the wing hidden until 2520 procedural GPU light shards reach its live lattice', () => {
  const f = fixture(createMemoryLife, 7, undefined, false, 'wing')
  try {
    const background = f.scene.background
    const wing = f.scene.getObjectByName('wing-instances')!
    f.api.action('intro-idle')
    f.api.update(0,0,f.controls)
    const tiles = f.scene.getObjectByName('intro-light-shards')!
    const dust = f.scene.getObjectByName('intro-dust') as THREE.Points<THREE.BufferGeometry,THREE.ShaderMaterial>
    assert.equal(wing.visible,false)
    assert.equal(tiles.visible,false)
    assert.equal(dust.geometry.getAttribute('position').count,420)
    assert.equal((f.scene.background as THREE.Color).getHex(),0)
    f.api.setIntroPointer!(.65,-.65)
    tick(f.api,f.controls,14)
    assert.ok(dust.material.uniforms.attraction.value.x > .35)
    assert.ok(dust.material.uniforms.attraction.value.z > .5)
    f.api.action('intro-wake')
    tick(f.api,f.controls,36)
    assert.equal(tiles.visible,true)
    assert.equal(wing.visible,false)
    const shards = tiles.children as THREE.Mesh<THREE.InstancedBufferGeometry,THREE.ShaderMaterial>[]
    assert.equal(shards.reduce((sum,t) => sum+t.geometry.instanceCount,0),2520)
    assert.equal(shards.length,1)
    assert.deepEqual(Object.keys(shards[0].material.uniforms).sort(), ['attraction','clock','path','stage'])
    assert.doesNotMatch(shards[0].material.fragmentShader, /sampler2D|texture2D/)
    assert.equal(shards[0].material.uniforms.path.value,
      (f.scene.getObjectByName('filament-surface') as THREE.Mesh<THREE.BufferGeometry,THREE.ShaderMaterial>).material.uniforms.path.value)
    tick(f.api,f.controls,105)
    assert.equal(wing.visible,true)
    assert.ok(f.camera.position.z < 8)
    assert.equal(f.api.getChapter!(),0)
    assert.equal(tiles.visible,false)
    tick(f.api,f.controls,77)
    assert.equal(f.entrances(),1)
    assert.equal(f.scene.getObjectByName('intro-light-shards'),undefined)
    assert.equal(f.scene.background,background)
    f.api.action('intro-idle')
    f.api.action('intro-skip')
    assert.equal(f.entrances(),2)
    assert.equal(f.scene.getObjectByName('intro-dust'),undefined)
  } finally { f.api.dispose() }
})

test('procedural wing scales use one bitmap-free mesh and the same material in a W2 study', () => {
  const f = fixture(context => createMemoryLife({ ...context, textures: [], makePhotos: makeWingScales }), 0, undefined, false, 'wing')
  try {
    const mesh = f.scene.getObjectByName('wing-instances')!.children[0] as THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>
    assert.equal(mesh.parent!.children.length, 1)
    assert.equal(mesh.count, 840)
    assert.doesNotMatch(mesh.material.fragmentShader, /sampler2D|texture2D/)
    assert.match(mesh.material.fragmentShader, /float ribs=/)
    assert.match(f.api.inspectionData!()!.cropCode, /float ribs=/)
    const matrix = mesh.instanceMatrix.array.slice()
    f.api.experiment!({ yaw: -15, glow: 126, flap: 28, tip: 32, scale: 110, density: 75, palette: 1 })
    assert.deepEqual([f.api.inspectionData!()!.batches, f.api.inspectionData!()!.instances], [1, 840])
    assert.deepEqual(mesh.instanceMatrix.array, matrix)
    f.api.experiment!(null)
  } finally { f.api.dispose() }
})
