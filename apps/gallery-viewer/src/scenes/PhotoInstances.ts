import * as THREE from 'three'
import type { PhotoInstances } from './types'

/** One draw per borrowed image. The small prints catch light on their bevels,
 * while the full-size photograph is shown separately, without a colour grade. */
export function makePhotoInstances(textures: THREE.Texture[]) {
  return (count: number, width: number, height: number, finish = 'scale', grade?: THREE.Matrix3): PhotoInstances => {
    const group = new THREE.Group()
    const geometry = new THREE.PlaneGeometry(width, height)
    const meshCount = Math.min(count, textures.length)
    const meshes = textures.slice(0, meshCount).map((texture, index) => {
      const material = new THREE.ShaderMaterial({
        uniforms: { film: { value: texture }, reveal: { value: 1 }, ...(grade && { grade: { value: grade } }) },
        side: THREE.DoubleSide, toneMapped: false,
        vertexShader: `
          varying vec2 vUv;
          varying vec3 tint;
          varying vec3 shine;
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
        fragmentShader: `
          uniform sampler2D film;
          ${grade ? 'uniform mat3 grade;' : ''}
          uniform float reveal;
          varying vec3 tint;
          varying vec2 vUv;
          varying vec3 shine;
          void main(){
            if(reveal<1. && reveal<fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))) discard;
            vec2 p=abs(vUv*2.-1.);
            float edge;
            vec3 light;
            ${finish === 'wing' ? `
              // A tapered scale with a narrow glint along one bevel. Keep the
              // middle clear so the source photograph still reads up close.
              vec2 q=vUv*2.-1.;
              edge=1.-q.x*q.x-abs(q.y+.085*(1.-q.x*q.x));
              if(edge<0.) discard;
              vec3 image=texture2D(film,vUv).rgb;
              float luma=dot(image,vec3(.21,.72,.07));
              light=mix(vec3(.12,.68,1.),vec3(1.,.62,.23),smoothstep(.24,.83,tint.r));
              vec3 c=mix(image,light*luma,.24)*tint;
              c+=light*(.005+(.055+.065*max(0.,q.y))*exp(-edge*12.));
            ` : finish === 'scale' ? `
              edge=1.-length(p*vec2(1.,.88));
              if(edge<0.) discard;
              light=mix(vec3(.07,.6,1.),vec3(1.,.52,.14),smoothstep(.3,.95,tint.r));
              vec3 image=texture2D(film,vUv).rgb;
              vec3 c=mix(image,light*dot(image,vec3(.3,.6,.1)),.58)*tint;
              c+=light*(.018+exp(-edge*9.)*.27);
            ` : `
              edge=1.-max(p.x,p.y);
              light=vec3(1.,.71,.38);
              vec3 c=texture2D(film,vUv).rgb*tint;
              c+=light*.16*exp(-edge*38.);
            `}
            gl_FragColor=vec4(c+shine,1.);
            ${grade ? 'gl_FragColor.rgb=grade*gl_FragColor.rgb;' : ''}
            #include <colorspace_fragment>
          }`
      })
      const mesh = new THREE.InstancedMesh(geometry, material, Math.ceil((count - index) / meshCount))
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      mesh.frustumCulled = false
      group.add(mesh)
      return mesh
    })
    return {
      group,
      setMatrix(index, matrix) { meshes[index % meshCount]?.setMatrixAt(Math.floor(index / meshCount), matrix) },
      setReveal(value) { for (const mesh of meshes) mesh.material.uniforms.reveal.value = value },
      setColor(index, color) { meshes[index % meshCount]?.setColorAt(Math.floor(index / meshCount), color) },
      flush() {
        for (const mesh of meshes) {
          mesh.instanceMatrix.needsUpdate = true
          if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
        }
      },
      refreshTextures() { meshes.forEach((mesh, i) => { mesh.material.uniforms.film.value = textures[i] }) },
      dispose() {
        group.removeFromParent()
        geometry.dispose()
        for (const mesh of meshes) {
          mesh.dispose()
          mesh.material.dispose()
        }
      }
    }
  }
}
