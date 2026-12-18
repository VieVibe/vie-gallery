import * as THREE from 'three'
import type { SceneContext } from './types'

/** One instanced batch. Shape, grooves and iridescence are generated from coordinates, not bitmaps. */
export const makeWingScales: SceneContext['makePhotos'] = (count, width, height, _finish, grade) => {
  const group = new THREE.Group()
  const geometry = new THREE.PlaneGeometry(width, height)
  const material = new THREE.ShaderMaterial({
    uniforms: { reveal: { value: 1 }, grade: { value: grade ?? new THREE.Matrix3() } },
    side: THREE.DoubleSide, toneMapped: false,
    vertexShader: /* glsl */`
      varying vec2 vUv;
      varying vec3 tint, shine;
      void main(){
        mat4 mv=modelViewMatrix*instanceMatrix;
        vec4 view=mv*vec4(position,1.);
        vec3 n=normalize(mv[2].xyz);
        vec3 reflection=reflect(normalize(view.xyz),n);
        float sheen=pow(max(0.,dot(reflection,normalize(vec3(.28,.45,1.)))),16.);
        float rim=pow(1.-abs(dot(n,normalize(view.xyz))),2.);
        float depth=smoothstep(11.,21.,-view.z);
        tint=instanceColor*(1.-depth*.64);
        shine=vec3(.15,.4,.65)*(rim*.23+sheen*.3);
        vUv=uv;
        gl_Position=projectionMatrix*view;
      }`,
    fragmentShader: /* glsl */`
      uniform float reveal;
      uniform mat3 grade;
      varying vec2 vUv;
      varying vec3 tint, shine;
      void main(){
        if(reveal<1. && reveal<fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))) discard;
        vec2 q=vUv*2.-1.;
        float edge=1.-q.x*q.x-abs(q.y+.085*(1.-q.x*q.x));
        if(edge<0.) discard;
        float ribs=.5+.5*cos(28.*q.y+11.*q.x*q.x);
        float grain=.67+.18*ribs+.15*exp(-2.7*q.x*q.x);
        float warmth=smoothstep(.27,.86,tint.r);
        vec3 cold=mix(vec3(.18,.39,.64),vec3(.43,.69,.91),grain);
        vec3 warm=mix(vec3(.42,.28,.14),vec3(.87,.62,.32),grain);
        vec3 light=mix(vec3(.12,.68,1.),vec3(1.,.62,.23),warmth);
        vec3 c=mix(cold,warm,warmth)*tint;
        c+=light*(.005+(.055+.065*max(0.,q.y))*exp(-edge*12.));
        gl_FragColor=vec4(grade*(c+shine),1.);
        #include <colorspace_fragment>
      }`
  })
  const mesh = new THREE.InstancedMesh(geometry, material, count)
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.frustumCulled = false
  group.add(mesh)
  return {
    group,
    setMatrix(index, matrix) { mesh.setMatrixAt(index, matrix) },
    setReveal(value) { material.uniforms.reveal.value = value },
    setColor(index, color) { mesh.setColorAt(index, color) },
    flush() {
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    },
    refreshTextures() {},
    dispose() { group.removeFromParent(); mesh.dispose(); geometry.dispose(); material.dispose() }
  }
}
