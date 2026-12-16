import * as THREE from 'three'
import type { createFilaments } from './Filaments'
import type { InspectionLayer } from './types'

type Filaments = ReturnType<typeof createFilaments>
export interface WingEvidence {
  batches: number; instances: number; vertices: number; triangles: number; particles: number
  fold: number; controls: number; sample: string; original: string; deformed: string
  instanceCode: string; materialCode: string; surfaceCode: string; motionCode: string; driftCode: string
}

// Use the shader strings actually assigned to the displayed meshes, including
// values interpolated into GLSL at construction. Do not maintain example shaders.
function excerpt(source: string, first: string, length: number) {
  const lines = source.split('\n').map(line => line.trim())
  const start = lines.findIndex(line => line.startsWith(first))
  return start < 0 ? '' : lines.slice(start, start + length).join('\n')
}

export function readWingEvidence(f: Filaments, group: THREE.Group, rows: number, rest: Float32Array,
  stride: number, outline: THREE.SplineCurve, fold: number): WingEvidence {
  const meshes = group.children.filter((m): m is THREE.InstancedMesh => m instanceof THREE.InstancedMesh)
  const film = meshes[0]?.material as THREE.ShaderMaterial | undefined
  const columns = f.path.image.width
  const sample = 2 * columns + columns - 1
  const triple = (array: ArrayLike<number>, index: number) =>
    [0,1,2].map(offset => array[index+offset].toFixed(2)).join(', ')
  return {
    batches: meshes.length, instances: meshes.reduce((s,m) => s + m.count, 0),
    vertices: rows * columns, triangles: (f.surface.geometry.index?.count ?? 0) / 3,
    particles: f.object.geometry.drawRange.count, fold, controls: outline.points.length,
    sample: '#' + sample, original: triple(rest, sample * stride), deformed: triple(f.path.image.data!, sample * 4),
    instanceCode: excerpt(film?.vertexShader ?? '', 'mat4 mv=', 3),
    materialCode: excerpt(f.surface.material.fragmentShader, 'vec3 blue=', 4),
    surfaceCode: excerpt(f.surface.material.vertexShader, 'vec2 grid=', 6),
    motionCode: excerpt(f.object.material.vertexShader, 'float a=floor', 2),
    driftCode: excerpt(f.object.material.vertexShader, 'vec2 drift(', 5)
  }
}

// Diagnostic meshes borrow the frozen frame's actual texture and index buffer.
// Nothing is allocated for a visitor who only watches the work.
export function createWingAnatomy(parent: THREE.Group, f: Filaments, rest: Float32Array,
  stride: number, outline: THREE.SplineCurve) {
  const group = new THREE.Group()
  group.name = 'wing-anatomy'
  parent.add(group)
  const owned: Array<{dispose(): void}> = []
  function keep<T extends {dispose(): void}>(v: T) { owned.push(v); return v }
  const mesh = new THREE.Mesh(f.surface.geometry, keep(new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { path: { value: f.path }, edge: { value: false } },
    vertexShader: 'varying vec3 eye;\n' + f.surface.material.vertexShader.replace('distanceToLens=-view.z;', 'eye=view.xyz; distanceToLens=-view.z;'),
    fragmentShader: `
      varying vec3 eye;
      uniform bool edge;
      void main(){
        vec3 n=normalize(cross(dFdx(eye),dFdy(eye)));
        float sun=abs(dot(n,normalize(vec3(-.3,.7,.6))));
        vec3 clay=mix(vec3(.08,.24,.34),vec3(.79,.89,.85),sun);
        gl_FragColor=vec4(edge ? vec3(.45,.87,.99) : clay,1.);
      }`
  })))
  mesh.name = 'wing-facets'
  mesh.frustumCulled = false
  group.add(mesh)

  // Follow real seeds with the live anchor field, not a second hand-drawn
  // butterfly. A local time sweep isolates drift from the movement of the wing.
  const tracks = new THREE.Group()
  tracks.name = 'wing-particle-tracks'
  group.add(tracks)
  const seeds = f.object.geometry.getAttribute('position')
  const samples = Math.min(seeds.count, f.object.geometry.drawRange.count, 840)
  const path = f.path
  const steps = path.image.width - 1
  const uniforms = { path: { value: path }, clock: f.object.material.uniforms.clock }
  const trailVertex = `
    uniform sampler2D path;
    uniform float clock;
    attribute float age;
    varying float weight;
    const float steps=${steps}.;
    vec4 anchor(float col){
      return texture2D(path,(vec2(col,position.y)+.5)/vec2(steps+1.,${path.image.height}.));
    }
    ${f.driftGLSL}
    void main(){
      float u=position.x, k=position.z;
      float a=floor(u*steps);
      vec4 pt=mix(anchor(a),anchor(a+1.),fract(u*steps));
      pt.xy+=drift(k,position.y,clock-3.*age);
      pt.z+=.14;
      weight=1.-age;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(pt.xyz,1.);
      gl_PointSize=3.;
    }`
  const segments = 16
  for (const heads of [false, true]) {
    const n = heads ? 1 : segments * 2
    const vertices = new Float32Array(samples*n*3), ages = new Float32Array(samples*n)
    for (let i = 0; i < samples; i++) for (let j = 0; j < n; j++) {
      const at = i*n+j
      vertices[at*3] = seeds.getX(i)
      vertices[at*3+1] = seeds.getY(i)
      vertices[at*3+2] = seeds.getZ(i)
      ages[at] = Math.ceil(j/2) / segments
    }
    const geo = keep(new THREE.BufferGeometry())
    geo.setAttribute('position', new THREE.BufferAttribute(vertices,3))
    geo.setAttribute('age', new THREE.BufferAttribute(ages,1))
    const material = keep(new THREE.ShaderMaterial({
      uniforms, vertexShader: trailVertex, transparent:true, depthWrite:false,
      blending:THREE.AdditiveBlending,
      fragmentShader: heads
        ? 'void main(){gl_FragColor=vec4(1.,.69,.32,1.-smoothstep(.28,.5,length(gl_PointCoord-.5)));}'
        : 'varying float weight; void main(){gl_FragColor=vec4(.18,.75,1.,.12+.82*weight);}'
    }))
    const pass = heads ? new THREE.Points(geo,material) : new THREE.LineSegments(geo,material)
    pass.frustumCulled = false
    tracks.add(pass)
  }

  const math = new THREE.Group()
  math.name = 'wing-rest-coordinates'
  group.add(math)
  const plot = (coords: number[], color: number, size = 0, opacity = 1) => {
    const g = keep(new THREE.BufferGeometry())
    g.setAttribute('position',new THREE.Float32BufferAttribute(coords,3))
    const options = { color, transparent:true, opacity, depthWrite:false, depthTest:false }
    math.add(size ? new THREE.Points(g, keep(new THREE.PointsMaterial({ ...options, size, sizeAttenuation:false })))
      : new THREE.LineSegments(g, keep(new THREE.LineBasicMaterial(options))))
  }
  const cloud: number[] = [], axes = [-6,0,0,6,0,0, 0,-4.6,0,0,4.6,0, 0,0,-1.4,0,0,1.4]
  for (let j=-5;j<=5;j++) axes.push(j,-.08,0,j,.08,0)
  for (let j=-4;j<=4;j++) axes.push(-.08,j,0,.08,j,0)
  for (let i=0;i<rest.length;i+=stride) cloud.push(rest[i],rest[i+1],rest[i+2])
  plot(axes,0x8fb5c5,0,.48)
  plot(cloud,0x82e5ff,2.6,.84)
  const curve = outline.getPoints(160)
  for (const sign of [-1, 1]) {
    const coords: number[] = []
    for (let i=1;i<curve.length;i++) coords.push(sign*curve[i-1].x,curve[i-1].y,0,sign*curve[i].x,curve[i].y,0)
    plot(coords,0xffce84,0,.86)
    plot(outline.points.flatMap(v => [v.x*sign,v.y,0]),0xffde8e,5)
  }
  const sample = (3 * path.image.width - 1)*stride
  plot([rest[sample],rest[sample+1],rest[sample+2]],0xffffff,7)
  return {
    show(layer: InspectionLayer) {
      mesh.visible = layer === 'geometry' || layer === 'wireframe'
      mesh.material.wireframe = mesh.material.uniforms.edge.value = layer === 'wireframe'
      tracks.visible = layer === 'trajectories'
      math.visible = layer === 'coordinates'
      group.visible = mesh.visible || tracks.visible || math.visible
    },
    dispose() {
      group.removeFromParent()
      owned.forEach(item => item.dispose())
    }
  }
}
