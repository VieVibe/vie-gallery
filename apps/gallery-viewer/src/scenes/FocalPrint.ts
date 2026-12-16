import * as THREE from 'three'
import type { stageFrame } from './Exposure'

// A single in-focus print condenses from the moving strands. Its physical
// dimensions follow the decoded image, including portrait and panoramic work.
export function createFocalPrint(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
  const uniforms = {
    plate: { value: null as THREE.Texture | null }, reveal: { value: 0 },
    size: { value: new THREE.Vector2() }
  }
  const header = `
    uniform sampler2D plate;
    uniform float reveal;
    uniform vec2 size;
    float wave(vec2 uv){
      return 1.42*reveal-.18-uv.x*.82-uv.y*.18
        +sin(uv.y*15.+uv.x*6.)*.027+sin(uv.y*61.-uv.x*37.)*.012;
    }
  `
  const face = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, toneMapped: false,
    vertexShader: `
      varying vec2 coord;
      void main(){
        coord=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: header + `
      varying vec2 coord;
      void main(){
        float d=wave(coord);
        float a=smoothstep(-.075,.075,d);
        vec3 color=texture2D(plate,coord).rgb;
        vec2 edge=min(coord,1.-coord)*size;
        color+=vec3(1.,.5,.16)*exp(-abs(d)*31.);
        color+=vec3(.55,.74,.85)*.72*exp(-min(edge.x,edge.y)*160.);
        gl_FragColor=vec4(color,a);
        #include <colorspace_fragment>
      }`
  }))
  face.name = 'focal-print'
  face.frustumCulled = false
  face.renderOrder = 8
  const seeds = new Float32Array(4800 * 3)
  for (let i = 0; i < 4800; i++) {
    seeds[i*3] = (i * .754877666) % 1
    seeds[i*3+1] = (i * .56984029) % 1
    seeds[i*3+2] = (i * .1864287) % 1
  }
  const particles = new THREE.BufferGeometry()
  particles.setAttribute('position', new THREE.BufferAttribute(seeds, 3))
  const sparks = new THREE.Points(particles, new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: header + `
      varying vec3 tint;
      void main(){
        vec2 uv=position.xy;
        float k=position.z;
        float d=wave(uv);
        float f=smoothstep(0.,.66,-d);
        vec3 p=vec3(uv-.5,0.);
        p.xy+=vec2(1.35*k-.2,sin(uv.x*5.+k*8.))*f/size*3.;
        p.z=f*(k-.5)*5.;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        gl_PointSize=2.+k*k*4.;
        tint=mix(vec3(1.,.52,.16),vec3(.4,.82,1.),k);
        tint*=smoothstep(.0,.24,reveal)*(1.-smoothstep(-.02,.095,d))*(1.-f);
      }`,
    fragmentShader: `
      varying vec3 tint;
      void main(){
        vec2 d=gl_PointCoord-.5;
        gl_FragColor=vec4(tint,exp(-dot(d,d)*17.));
      }`
  }))
  sparks.frustumCulled = false
  sparks.renderOrder = 9
  face.add(sparks)
  scene.add(face)
  const offset = new THREE.Vector3()
  return {
    show(texture: THREE.Texture, frame: ReturnType<typeof stageFrame>, amount: number, low: boolean) {
      const image = texture.image as { width?: number; height?: number } | undefined
      const w = image?.width ?? 0, h = image?.height ?? 0
      // Warm both buffers with empty draw ranges on the first frame. Keep
      // them resident so revealing a print never allocates during a gesture.
      const visible = amount > 0 && w > 1 && h > 1
      face.geometry.setDrawRange(0, visible ? 6 : 0)
      particles.setDrawRange(0, visible && amount < .97 ? (low ? 1200 : 4800) : 0)
      uniforms.plate.value = texture
      if (!visible) return
      const distance = camera.position.z * .69
      const half = distance * Math.tan(camera.fov * Math.PI / 360)
      const maxHeight = frame.portrait ? .32 : .48
      const maxWidth = frame.portrait ? .76 : frame.x ? .42 : .56
      const height = 2 * half * Math.min(maxHeight, frame.aspect * maxWidth * h / w) * (.8 + .2 * amount)
      uniforms.size.value.set(height * w / h, height)
      uniforms.reveal.value = amount
      offset.set(frame.x * half * frame.aspect, frame.y * half, -distance).applyQuaternion(camera.quaternion)
      face.position.copy(camera.position).add(offset)
      face.quaternion.copy(camera.quaternion)
      face.rotateY((amount - 1) * .45)
      face.scale.set(height * w / h, height, 1)
    },
    dispose() {
      face.removeFromParent()
      face.geometry.dispose()
      face.material.dispose()
      particles.dispose()
      sparks.material.dispose()
    }
  }
}
