import type { SceneContext, SceneInput, MemoryScene } from './types'
import { smoothStep } from './chapterTiming'
import { createEffectTrails } from './EffectTrails'
import * as shaders from './PortalShaders'

const corridors = [
  { name: '裂隙开启', lobes: 5, relief: .026, twist: .72, swell: .12, tint: '#9de8ff' },
  { name: '折纸长廊', lobes: 4, relief: -.13, twist: -.4, swell: .12, tint: '#ffe7b9' },
  { name: '螺旋回廊', lobes: 3, relief: .14, twist: 4.3, swell: .24, tint: '#aec6ff' },
  { name: '花瓣拱门', lobes: 7, relief: .125, twist: -.95, swell: .13, tint: '#ffceed' },
  { name: '波浪通道', lobes: 2, relief: -.16, twist: 1.68, swell: .22, tint: '#76ffe5' },
  { name: '光井抵达', lobes: 10, relief: .09, twist: -.23, swell: -.1, tint: '#fff0c8' }
]
const depth = 14
const tau = Math.PI * 2
const tangent = Math.tan(Math.PI / 8)

export function createMomentPortal({ THREE, scene, camera, textures, report, onIndex, portalChapter = 0, hasNextPortalGroup, crossPortalGroup, getQuality }: SceneContext): MemoryScene {
  const root = new THREE.Group()
  root.name = 'moment-portal'
  root.matrixAutoUpdate = false
  scene.add(root)
  scene.background = new THREE.Color('#06121e')
  camera.fov = 45
  camera.near = .04
  camera.far = 160
  camera.rotation.set(0, 0, 0)

  let world = 0, chapter = portalChapter
  let progress = 0, arrival = 0, phase = 0
  let automatic = false, waitForRelease = false, reduced = false
  let narrow = false, compact = false, immersive = false
  let pointerX = 0, pointerY = 0, lastStep = -1, trailEnergy = 0

  const shared = {
    phase: { value: 0 }, drive: { value: 0 }, silver: { value: new THREE.Color() },
    centre: { value: new THREE.Vector2() }, extent: { value: new THREE.Vector2() },
    detail: { value: 1 }
  }
  const current = { ...shared, photograph: { value: textures[0] }, size: { value: new THREE.Vector2() }, opening: { value: 0 } }
  const next = { ...shared, photograph: { value: textures[0] }, size: { value: new THREE.Vector2() }, opening: { value: 0 } }
  const destinationIndex = () => world === textures.length - 1 && hasNextPortalGroup?.() ? world : (world + 1) % textures.length

  // One continuous indexed surface, from the polished outer lip down to the
  // far plate. Only changing the chapter reshapes it. Flight is camera motion.
  const slices = 160, lip = 20, rings = 80
  const geometry = new THREE.PlaneGeometry(1, 1, slices, lip + rings)
  const iris = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    uniforms: current, side: THREE.DoubleSide, vertexShader: shaders.irisVertex, fragmentShader: shaders.irisFragment
  }))
  root.add(iris)
  function sculpt() {
    const { lobes, relief, twist, swell, tint } = corridors[chapter]
    shared.silver.value.set(tint)
    const { position, uv } = geometry.attributes
    for (let row = -lip; row <= rings; row++) {
      const s = row / (row < 0 ? lip : rings)
      const u = Math.max(0, s)
      const radius = row < 0 ? 1 - s * .36 : 1 + Math.sin(u * Math.PI) * swell
      const z = row < 0 ? -.29 * Math.sin(s * Math.PI) : -depth * u
      for (let i = 0; i <= slices; i++) {
        const a = i / slices * tau
        const angle = a + (row < 0 ? s * .36 : u * twist)
        const fold = Math.cos(a * lobes + Math.sin(u * 8.) * .6)
        const fluting = Math.sin(a * 20 + s * 5) * .016
        const r = radius * (1 + relief * (1 + u * .4) * fold + fluting + .035 * Math.sin(u * 16 * tau))
        const k = (row + lip) * (slices + 1) + i
        position.setXYZ(k, Math.cos(angle) * r, Math.sin(angle) * r, z + .1 * fold * Math.sin(s * Math.PI))
        uv.setXY(k, i / slices, s)
      }
    }
    position.needsUpdate = uv.needsUpdate = true
    geometry.computeVertexNormals()
  }

  const plane = new THREE.PlaneGeometry(2, 2)
  const sky = new THREE.Mesh(plane, new THREE.ShaderMaterial({
    uniforms: current, vertexShader: shaders.nightVertex, fragmentShader: shaders.nightFragment, depthWrite: false, depthTest: false
  }))
  sky.renderOrder = -10
  function plate(uniforms: typeof current, z: number) {
    const photo = new THREE.Mesh(plane, new THREE.ShaderMaterial({
      uniforms: { ...uniforms, destination: { value: z < 0 } }, vertexShader: shaders.plateVertex, fragmentShader: shaders.plateFragment
    }))
    photo.position.z = z
    return photo
  }
  const front = plate(current, 0), far = plate(next, -depth)
  root.add(sky, front, far)
  const trails = createEffectTrails(root, '#bfffe8', getQuality)

  const seeds = new Float32Array(1200)
  const points = new Float32Array(seeds.length * 3)
  for (let i = 0; i < seeds.length; i++) {
    const a = tau * (i * .618033989 % 1)
    const r = 1.12 + 1.5 * (i * .457 % 1)
    seeds[i] = i * .35215 % 1
    points.set([Math.cos(a) * r, Math.sin(a) * r, 2 - (i * .193 % 1) * 4], i * 3)
  }
  const dust = new THREE.BufferGeometry()
  dust.setAttribute('position', new THREE.BufferAttribute(points, 3))
  dust.setAttribute('seed', new THREE.BufferAttribute(seeds, 1))
  const motes = new THREE.Points(dust, new THREE.ShaderMaterial({
    uniforms: shared, vertexShader: shaders.motesVertex, fragmentShader: shaders.motesFragment,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
  }))
  root.add(motes)
  for (const child of root.children) child.frustumCulled = false

  function fit(uniforms: typeof current, index: number) {
    const texture = textures[index]
    const img = texture.image as { width: number; height: number } | undefined
    const ratio = img?.width && img.height ? img.width / img.height : 1.5
    const frame = uniforms === next ? (chapter + 1) % corridors.length : chapter
    const reach = .989 - Math.abs(corridors[frame].relief) * .8
    const height = reach / Math.hypot(1, ratio)
    uniforms.photograph.value = texture
    uniforms.size.value.set(height * ratio, height)
  }
  function refreshTextures() {
    fit(current, world)
    fit(next, destinationIndex())
  }
  function detail() {
    const quality = getQuality?.()
    dust.setDrawRange(0, quality === 'low' ? 160 : quality === 'high' ? 1200 : 560)
    shared.detail.value = quality === 'low' ? 0 : 1
    trails.commit(trailEnergy, reduced)
  }

  function pose() {
    const aspect = camera.aspect
    const radius = immersive ? Math.min(.605, aspect * .60) : narrow ? Math.min(compact ? .238 : .31, aspect * .64) : Math.min(.53, aspect * .414)
    const distance = 1 / (radius * tangent)
    // At the cut the two photographs are the same size at the same eye
    // distance. The pullback from the new plate reveals the next architecture.
    const cut = Math.min(.28, 1 / aspect)
    const pullback = THREE.MathUtils.lerp(distance, cut, smoothStep(arrival))
    const z = THREE.MathUtils.lerp(pullback, cut - depth, smoothStep(progress))
    const steer = (1 - smoothStep((progress - .68) / .26)) * (1 - arrival)
    camera.position.set(pointerX * .17 * steer, pointerY * .11 * steer, z)
    camera.rotation.z = Math.sin(progress * Math.PI) * .08
    // Off-axis projection keeps the aperture circular and frees up space for
    // the controls. A local shear leaves the shared camera's lens untouched.
    const centre = shared.centre.value
    centre.set(narrow ? 0 : .30, narrow ? (compact ? .025 : -.012) : 0).multiplyScalar(immersive ? 0 : steer)
    const dx = centre.x * tangent * aspect, dy = centre.y * tangent
    root.matrix.makeShear(0, 0, 0, 0, -dx, -dy).setPosition(dx * z, dy * z, 0)
    root.matrixWorldNeedsUpdate = true
    shared.extent.value.set(aspect, 1).multiplyScalar(Math.max(.01, z * tangent) / camera.zoom)
    shared.phase.value = phase
    shared.drive.value = progress
    current.opening.value = smoothStep(progress / .32)
    front.visible = z > 0 && current.opening.value < 1
    motes.visible = z > 0
    trails.object.material.color.copy(shared.silver.value)
    trailEnergy = reduced ? 0 : smoothStep(progress / .22) * (1 - smoothStep((progress - .68) / .22))
    detail()
    if (!trails.object.visible) return
    for (let i = 0; i < trails.count; i++) {
      const s = (i * .618033989 + phase * .38) % 1
      const a = i * 2.399963 + s * corridors[chapter].twist
      const r = .56 + (i % 5) * .06
      const x = Math.cos(a) * r, y = Math.sin(a) * r
      const k = i * 6
      trails.positions[k] = trails.positions[k + 3] = x
      trails.positions[k + 1] = trails.positions[k + 4] = y
      trails.positions[k + 2] = -s * depth - .4 - progress * .64
      trails.positions[k + 5] = -s * depth
    }
  }

  function arrive() {
    progress = 0
    automatic = false
    lastStep = -1
    if (world === textures.length - 1 && hasNextPortalGroup?.()) {
      waitForRelease = true
      crossPortalGroup?.()
      return
    }
    arrival = reduced ? 0 : 1
    chapter = (chapter + 1) % corridors.length
    world = (world + 1) % textures.length
    onIndex?.(world)
    sculpt()
    refreshTextures()
    report(`已进入第 ${world + 1} 幅影像 · ${corridors[chapter].name}。继续按住，穿过下一刻。`)
  }
  function resize(width: number, height: number) {
    camera.aspect = width / Math.max(1, height)
    narrow = camera.aspect <= 1 || (width <= 700 && height > 550)
    compact = height <= 714
    camera.updateProjectionMatrix()
    pose()
  }
  function update(_t: number, dt: number, input: SceneInput) {
    const changedMotion = reduced !== input.reducedMotion
    reduced = input.reducedMotion
    const delta = reduced ? 0 : THREE.MathUtils.clamp(dt, 0, .06)
    if (!input.down) waitForRelease = false
    if (!delta && !changedMotion && !input.pressed) { pose(); return }
    if (reduced) {
      phase = progress = arrival = pointerX = pointerY = 0
      if (input.pressed || automatic) arrive()
    } else {
      phase += delta
      const smoothing = 1 - Math.exp(-delta * 5)
      pointerX += (input.x - pointerX) * smoothing
      pointerY += (input.y - pointerY) * smoothing
      if (input.pressed) progress += .035
      if (input.down && !waitForRelease) progress += delta * .25 + Math.max(0, input.dy) * .24
      if (automatic) progress += delta * (.38 + progress * .33)
      arrival = Math.max(0, arrival - delta * .95)
    }
    if (progress >= 1) arrive()
    if (input.down && !automatic) {
      const step = Math.floor(progress * 3)
      if (step !== lastStep) {
        lastStep = step
        if (step === 1) report('影像正在展开。继续按住，进入深处。')
        if (step === 2) report('下一幕就在前方。')
      }
    }
    pose()
  }
  function seekChapter(index: number) {
    chapter = index
    automatic = waitForRelease = false
    progress = arrival = phase = pointerX = pointerY = 0
    lastStep = -1
    sculpt()
    refreshTextures()
    pose()
    report(`${corridors[chapter].name} · 按住画面，穿过这一刻。`)
  }
  function action(name: string) {
    if (name === 'primary') {
      if (reduced) arrive()
      else { automatic = true; report(`${corridors[chapter].name} · 正在穿过影像。`) }
      pose()
    }
    if (name === 'reset') {
      world = 0
      onIndex?.(0)
      seekChapter(0)
    }
  }

  resize(1024, 700)
  seekChapter(portalChapter)
  return {
    update, resize, action, seekChapter, refreshTextures,
    chapters: corridors.map(item => item.name),
    getChapter: () => chapter,
    setImmersive(enabled: boolean) { immersive = enabled; pose() },
    setIndex(index) {
      world = THREE.MathUtils.clamp(Math.floor(index), 0, textures.length - 1)
      progress = arrival = 0
      automatic = waitForRelease = false
      refreshTextures()
      pose()
    },
    dispose() {
      root.removeFromParent()
      geometry.dispose()
      plane.dispose()
      dust.dispose()
      trails.dispose()
      for (const object of [sky, iris, front, far, motes]) object.material.dispose()
    }
  }
}
