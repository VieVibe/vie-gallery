import * as THREE from 'three'
import type { createFilaments } from './Filaments'
import type { InspectionLayer } from './types'

type Filaments = ReturnType<typeof createFilaments>
// The readout and the ring both follow the last anchor in the third row.
const sampleIndex = (columns: number) => 3 * columns - 1

export interface WingEvidence {
  batches: number; instances: number; vertices: number; triangles: number; particles: number
  fold: number; controls: number; sample: string; original: string; deformed: string
  instanceCode: string; cropCode: string; materialCode: string; surfaceCode: string; motionCode: string; driftCode: string
}

const photoMeshes = (group: THREE.Group) =>
  group.children.filter((m): m is THREE.InstancedMesh => m instanceof THREE.InstancedMesh)
const triple = (array: ArrayLike<number>, i: number) =>
  `${array[i].toFixed(2)}, ${array[i+1].toFixed(2)}, ${array[i+2].toFixed(2)}`

// Use the shader strings actually assigned to the displayed meshes, including
// values interpolated into GLSL at construction. Do not maintain example shaders.
function excerpt(source: string, first: string, length: number) {
  const lines = source.split('\n').map(line => line.trim())
  const start = lines.findIndex(line => line.startsWith(first))
  return start < 0 ? '' : lines.slice(start, start + length).join('\n')
}

export function readWingEvidence(f: Filaments, group: THREE.Group, rows: number, rest: Float32Array,
  stride: number, outline: THREE.SplineCurve, fold: number): WingEvidence {
  const meshes = photoMeshes(group)
  const film = meshes[0]?.material as THREE.ShaderMaterial | undefined
  const columns = f.path.image.width
  const sample = sampleIndex(columns)
  return {
    batches: meshes.length, instances: meshes.reduce((s,m) => s + m.count, 0),
    vertices: rows * columns, triangles: (f.surface.geometry.index?.count ?? 0) / 3,
    particles: f.object.geometry.drawRange.count, fold, controls: outline.points.length,
    sample: '#' + sample, original: triple(rest, sample * stride), deformed: triple(f.path.image.data!, sample * 4),
    instanceCode: excerpt(film?.vertexShader ?? '', 'mat4 mv=', 3),
    cropCode: excerpt(film?.fragmentShader ?? '', 'vec2 q=vUv', 5),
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
  const path = f.path
  const steps = path.image.width - 1
  // The last seven rows of the texture belong to the body and antennae.
  // Only the indexed cells form the membrane.
  const wingSteps = f.surface.geometry.index!.count / (steps * 6)
  const mesh = new THREE.Mesh(f.surface.geometry, keep(new THREE.ShaderMaterial({
    side: THREE.DoubleSide, forceSinglePass:true, transparent:true,
    uniforms: { path: { value: path }, edge: { value: false }, guide: { value: false } },
    vertexShader: 'varying vec3 eye;\n' + f.surface.material.vertexShader.replace('distanceToLens=-view.z;', 'eye=view.xyz; distanceToLens=-view.z;'),
    fragmentShader: `
      varying vec3 eye;
      varying vec2 coord;
      uniform bool edge,guide;
      void main(){
        float span=abs(2.*coord.x-1.);
        float boundary=min((1.-span)*.5*${steps}.,min(coord.y,${wingSteps}.-coord.y));
        vec3 gold=vec3(1.,.77,.42);
        if(edge){
          vec3 wire=mix(vec3(.16,.46,.62),vec3(.57,.91,1.),sqrt(span));
          gl_FragColor=vec4(mix(wire,gold,1.-smoothstep(.001,.03,boundary)),1.);
          return;
        }
        float rim=1.-smoothstep(0.,max(.001,1.5*fwidth(boundary)),boundary);
        if(guide){
          gl_FragColor=vec4(vec3(.38,.81,.99),.46*rim);
          return;
        }
        vec3 n=normalize(cross(dFdx(eye),dFdy(eye)));
        float sun=max(0.,dot(n,normalize(vec3(.32,.76,.65))));
        vec3 facet=mix(vec3(.04,.15,.29),vec3(.1,.56,.79),sun);
        facet=mix(facet,vec3(.8,.95,1.),smoothstep(.48,1.,sun));
        gl_FragColor=vec4(mix(facet,gold,.9*rim),1.);
      }`
  })))
  mesh.name = 'wing-facets'
  mesh.frustumCulled = false
  mesh.renderOrder = -1
  group.add(mesh)

  // Follow real seeds with the live anchor field, not a second hand-drawn
  // butterfly. A local time sweep isolates drift from the movement of the wing.
  const tracks = new THREE.Group()
  tracks.name = 'wing-particle-tracks'
  group.add(tracks)
  const seeds = f.object.geometry.getAttribute('position')
  const samples = Math.min(seeds.count, 840)
  const paths: { geometry: THREE.BufferGeometry; stride: number }[] = []
  const uniforms = { path: { value: path }, clock: f.object.material.uniforms.clock, scale: f.object.material.uniforms.scale }
  const trailVertex = `
    uniform sampler2D path;
    uniform float clock,scale;
    attribute float age;
    varying float weight, emphasis;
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
      // Keep short paths visible without letting their heads cover long arcs.
      float travel=length(drift(k,position.y,clock)-drift(k,position.y,clock-3.));
      emphasis=smoothstep(.035,.24,travel);
      weight=1.-age;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(pt.xyz,1.);
      gl_PointSize=mix(1.9,2.9,scale)+1.15*emphasis;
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
    paths.push({ geometry: geo, stride: n })
    const material = keep(new THREE.ShaderMaterial({
      uniforms, vertexShader: trailVertex, transparent:true, depthWrite:false,
      fragmentShader: heads
        ? `varying float emphasis;
           void main(){
             float dotAlpha=1.-smoothstep(.22,.5,length(gl_PointCoord-.5));
             gl_FragColor=vec4(1.,.79,.4,dotAlpha*mix(.64,1.,emphasis));
           }`
        : `varying float weight,emphasis;
           void main(){
             vec3 blue=mix(vec3(.14,.6,1.),vec3(.42,.96,1.),weight);
             gl_FragColor=vec4(blue,mix(.45,1.,emphasis)*(.52+.48*weight));
           }`
    }))
    const pass = heads ? new THREE.Points(geo,material) : new THREE.LineSegments(geo,material)
    pass.frustumCulled = false
    pass.renderOrder = heads ? 1 : 0
    tracks.add(pass)
  }

  const math = new THREE.Group()
  math.name = 'wing-rest-coordinates'
  group.add(math)
  const plot = (coords: number[], color: number, size = 0, opacity = 1) => {
    const g = keep(new THREE.BufferGeometry())
    g.setAttribute('position',new THREE.Float32BufferAttribute(coords,3))
    const options = { color, transparent:true, opacity, depthWrite:false, depthTest:false, toneMapped:false }
    math.add(size ? new THREE.Points(g, keep(new THREE.PointsMaterial({ ...options, size, sizeAttenuation:false })))
      : new THREE.LineSegments(g, keep(new THREE.LineBasicMaterial(options))))
  }
  const cloud: number[] = [], axes = [-6,0,0,6,0,0, 0,-4.6,0,0,4.6,0, 0,0,-1.4,0,0,1.4]
  for (let j=-5;j<=5;j++) axes.push(j,-.08,0,j,.08,0)
  for (let j=-4;j<=4;j++) axes.push(-.08,j,0,.08,j,0)
  for (let i=0;i<rest.length;i+=stride) cloud.push(rest[i],rest[i+1],rest[i+2])
  plot(axes,0x8fb5c5,0,.46)
  plot(cloud,0x6ed8ff,2,.72)
  const curve = outline.getPoints(160)
  const coords: number[] = [], controls: number[] = []
  for (const sign of [-1, 1]) {
    for (let i=1;i<curve.length;i++) coords.push(sign*curve[i-1].x,curve[i-1].y,0,sign*curve[i].x,curve[i].y,0)
    controls.push(...outline.points.flatMap(v => [v.x*sign,v.y,0]))
  }
  plot(coords,0xffc678)
  plot(controls,0xffd188,5)
  const sample = sampleIndex(path.image.width)*stride
  const marker = keep(new THREE.BufferGeometry())
  marker.setAttribute('position',new THREE.Float32BufferAttribute(rest.subarray(sample,sample+3),3))
  const ring = new THREE.Points(marker,keep(new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, depthTest:false,
    vertexShader: `void main(){
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      gl_PointSize=18.;
    }`,
    fragmentShader: `void main(){
      float r=length(gl_PointCoord-.5);
      float ink=1.-min(smoothstep(.10,.16,r),smoothstep(.02,.08,abs(r-.39)));
      float alpha=mix(.56,1.,ink)*(1.-smoothstep(.42,.5,r));
      gl_FragColor=vec4(mix(vec3(.02,.07,.13),vec3(1.),ink),alpha);
    }`
  })))
  ring.name = 'wing-rest-sample'
  ring.renderOrder = 1
  math.add(ring)
  return {
    show(layer: InspectionLayer) {
      tracks.visible = layer === 'trajectories'
      if (tracks.visible) {
        const count = Math.min(samples, f.object.geometry.drawRange.count)
        for (const path of paths) path.geometry.setDrawRange(0, count * path.stride)
      }
      mesh.visible = layer === 'geometry' || layer === 'wireframe' || tracks.visible
      // A faint silhouette registers the tracks to the exact frozen frame.
      // It must never occlude a particle passing behind a folded triangle.
      mesh.material.uniforms.guide.value = tracks.visible
      mesh.material.depthWrite = !tracks.visible
      mesh.material.wireframe = mesh.material.uniforms.edge.value = layer === 'wireframe'
      math.visible = layer === 'coordinates'
      group.visible = mesh.visible || math.visible
    },
    dispose() {
      group.removeFromParent()
      owned.forEach(item => item.dispose())
    }
  }
}
