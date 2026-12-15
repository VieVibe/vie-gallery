import * as THREE from 'three'
import type { PhotoMesh } from '../core/types'

// A second camera layer lets the visitor step out of the sculpture, then
// return to the exact chapter and pose without replaying it.
export function createPhotoArc(scene: THREE.Scene, camera: THREE.PerspectiveCamera, fallback: THREE.Texture) {
  const original = camera.clone()
  const background = scene.background
  const root = new THREE.Group()
  root.name = 'photo-arc'
  scene.add(root)
  scene.background = new THREE.Color('#090e16')
  camera.layers.set(1)
  camera.fov = 44
  camera.position.set(0, 0, 10)
  camera.lookAt(0, 0, 0)

  const plane = new THREE.PlaneGeometry()
  const glow = new THREE.ShaderMaterial({
    uniforms: { image: { value: fallback } },
    depthWrite: false,
    vertexShader: `varying vec2 vUv;
      void main() { vUv = uv; gl_Position = vec4(position.xy * 2., .999, 1.); }`,
    fragmentShader: `uniform sampler2D image;
      varying vec2 vUv;
      void main() {
        vec3 tint = vec3(0.);
        for(int i = 0; i < 5; ++i) {
          float u = (float(i)+.5)/5.;
          tint += texture2D(image, vec2(u, .42)).rgb * .2;
        }
        vec2 d = vUv - vec2(.5,.52);
        float light = exp(-dot(d,d)*9.);
        float floorLight = exp(-abs(d.y+.27)*11.) * exp(-d.x*d.x*6.);
        gl_FragColor = vec4(vec3(.003,.005,.01) + (.018+tint*.24) * (light + floorLight*.55),1.);
        #include <colorspace_fragment>
      }`
  })
  const sky = new THREE.Mesh(plane, glow)
  sky.frustumCulled = false
  sky.renderOrder = -2
  root.add(sky)
  const frames = Array.from({ length: 5 }, () => {
    const mount = new THREE.Group()
    const face = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ map: fallback, toneMapped: false, fog: false }))
    const border = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ color: '#fffaf0', toneMapped: false, fog: false }))
    border.position.z = -.012
    const reflection = new THREE.Mesh(plane, new THREE.ShaderMaterial({
      uniforms: { image: { value: fallback }, strength: { value: 0 } },
      transparent: true, depthWrite: false,
      vertexShader: `varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
      fragmentShader: `uniform sampler2D image;
        uniform float strength;
        varying vec2 vUv;
        void main() {
          float fade = 1. - vUv.y;
          gl_FragColor = vec4(texture2D(image, vec2(vUv.x,fade)).rgb, strength*exp(-fade*10.));
          #include <colorspace_fragment>
        }`
    }))
    mount.add(border, face, reflection)
    root.add(mount)
    return { mount, face, border, reflection }
  })
  root.traverse(node => node.layers.set(1))
  const ray = new THREE.Raycaster()
  ray.layers.set(1)
  let target = 0, position = 0, drag = 0
  let photos: PhotoMesh[] = []
  let maxWidth = 0, maxHeight = 0
  function resize(width: number, height: number) {
    camera.aspect = width / Math.max(1, height)
    camera.updateProjectionMatrix()
    const view = 20 * Math.tan(camera.fov * Math.PI / 360)
    maxWidth = view * camera.aspect * (camera.aspect < .85 ? .79 : .62)
    maxHeight = view * (height < 500 ? .46 : .55)
  }
  function texture(photo: PhotoMesh) {
    return (photo.material as THREE.MeshStandardMaterial).map ?? fallback
  }
  function widthFor(photo: PhotoMesh) {
    const image = texture(photo).image as { width: number; height: number } | undefined
    const geometry = photo.geometry as THREE.PlaneGeometry
    const ratio = image && image.width > 1 && image.height > 1 ? image.width / image.height
      : geometry.parameters.width / geometry.parameters.height
    const width = Math.min(maxWidth, maxHeight * ratio)
    return { width, height: width / ratio }
  }
  function select(items: PhotoMesh[], index: number, snap = false) {
    photos = items
    target = index
    drag = 0
    if (snap || Math.abs(position - target) > 1.5) position = target
    for (let i = 0; i < photos.length; i++) {
      const distance = Math.abs(i - target)
      if (distance <= 2) photos[i].userData.worldUsage = distance ? 'fragment' : 'full'
    }
  }
  function update(dt: number, reduced: boolean) {
    if (!photos[target]) return
    const goal = target + drag
    position = reduced ? target : THREE.MathUtils.lerp(position, goal, 1 - Math.exp(-Math.min(.08, dt) * 13))
    if (Math.abs(position - goal) < .001) position = goal
    glow.uniforms.image.value = texture(photos[target])
    const gap = Math.min(.88, maxWidth * .09)
    const centers = [0, 0, 0, 0, 0]
    for (const sign of [-1, 1]) {
      let last = widthFor(photos[target]).width
      for (let step = 1; step <= 2; step++) {
        const slot = 2 + sign * step
        const next = photos[target + sign * step]
        if (!next) break
        const width = widthFor(next).width
        centers[slot] = centers[slot - sign] + sign * ((last + width) / 2 + gap)
        last = width
      }
    }
    const offset = position - target
    const shift = centers[offset < 0 ? 1 : 3] * Math.abs(offset)
    frames.forEach(({ mount, face, border, reflection }, slot) => {
      const index = target + slot - 2
      const photo = photos[index]
      mount.visible = !!photo
      if (!photo) return
      const distance = index - position
      const tilt = Math.min(1, Math.abs(distance))
      const { width, height } = widthFor(photo)
      const map = texture(photo)
      mount.position.set(centers[slot] - shift, .26, -tilt * Math.min(1.9, maxWidth * .42) - Math.max(0, Math.abs(distance) - 1))
      mount.rotation.y = -Math.sign(distance) * tilt * .48
      face.userData.index = index
      face.material.map = map
      face.material.color.setScalar(1 - tilt * .62)
      face.scale.set(width, height, 1)
      border.scale.set(width + .045, height + .045, 1)
      border.material.color.setScalar(.88 - tilt * .75)
      reflection.position.y = -height - .09
      reflection.scale.copy(face.scale)
      reflection.material.uniforms.image.value = map
      reflection.material.uniforms.strength.value = .22 - tilt * .14
    })
  }
  return {
    resize, select, update,
    moving: () => drag !== 0 || Math.abs(position - target) > .001,
    drag(value: number) { drag = THREE.MathUtils.clamp(value, -.85, .85) },
    hit(x: number, y: number): number | undefined {
      ray.setFromCamera(new THREE.Vector2(x, y), camera)
      return ray.intersectObjects(frames.filter(f => f.mount.visible).map(f => f.face), false)[0]?.object.userData.index
    },
    dispose() {
      root.removeFromParent()
      camera.copy(original)
      scene.background = background
      plane.dispose()
      glow.dispose()
      for (const frame of frames) {
        frame.face.material.dispose()
        frame.border.material.dispose()
        frame.reflection.material.dispose()
      }
    }
  }
}
