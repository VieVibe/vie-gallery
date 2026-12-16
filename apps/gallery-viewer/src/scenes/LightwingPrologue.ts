import * as THREE from 'three'

export const INTRO_SHARDS_PER_ANCHOR = 3
const DUST_COUNT = 420

// A separate opening pass in the same renderer. Samples only the public
// photographs already in the texture pool and lands on the wing's live lattice.
export function createLightwingPrologue(root: THREE.Group, scene: THREE.Scene, path: THREE.DataTexture, textures: THREE.Texture[]) {
  const bg = scene.background
  scene.background = new THREE.Color(0x000000)
  let energy = 0
  const clock = { value: 0 }, attraction = { value: new THREE.Vector3() }
  const pointer = new THREE.Vector2()
  const stage = { value: -1 }
  const dustGeometry = new THREE.BufferGeometry()
  const noise = (n: number) => { const v = Math.sin(n * 12.9898 + 19.397) * 43758.5453; return v - Math.floor(v) }
  const seeds = Float32Array.from({ length: DUST_COUNT * 3 }, (_, i) => noise(i + 1))
  dustGeometry.setAttribute('position', new THREE.BufferAttribute(seeds, 3))
  const dustMaterial = new THREE.ShaderMaterial({
    uniforms: { clock, attraction, stage }, transparent:true, blending:THREE.AdditiveBlending, depthTest:false, depthWrite:false,
    vertexShader:`
      uniform float clock,stage; uniform vec3 attraction; varying float shade; varying float warmth;
      void main(){
        float k=position.z,a=position.x*6.283185;
        vec2 p=fract(position.xy+vec2(.0015,.0045)*(clock*(1.+k)))*2.-1.;
        p+=.017*vec2(sin(a+clock*.6),cos(a+clock*.52));
        vec2 ray=attraction.xy-p;
        float distance=dot(ray,ray);
        p+=ray*attraction.z*(.16+.55*exp(-distance*1.6));
        p+=vec2(-ray.y,ray.x)*.055*attraction.z*sin(clock*1.2+k*8.);
        shade=(.03+.24*pow(k,3.))*(1.+attraction.z*.9)*(1.-smoothstep(1.1,1.85,stage));
        warmth=k;
        gl_Position=vec4(p,.99,1.);
        gl_PointSize=1.+k*k*2.2;
      }`,
    fragmentShader:`
      varying float shade,warmth;
      void main(){
        vec2 q=gl_PointCoord*2.-1.; float w=exp(-dot(q,q)*4.5);
        gl_FragColor=vec4(mix(vec3(.42,.53,.67),vec3(1.,.82,.59),pow(warmth,5.)),w*shade);
      }`
  })
  const dust = new THREE.Points(dustGeometry, dustMaterial)
  dust.renderOrder = -30
  dust.frustumCulled = false
  dust.name = 'intro-dust'
  scene.add(dust)
  // Linear feathered rays from beyond the viewport. They follow the field,
  // not the cursor pixel, so a visitor can still read the title.
  const raysGeo = new THREE.PlaneGeometry(2,2)
  const raysMaterial = new THREE.ShaderMaterial({
    uniforms:{clock, attraction, stage}, transparent:true, depthTest:false, depthWrite:false, blending:THREE.AdditiveBlending,
    vertexShader:'varying vec2 screen; void main(){screen=position.xy;gl_Position=vec4(position.xy,1.,1.);}',
    fragmentShader:`
      uniform float clock,stage; uniform vec3 attraction; varying vec2 screen;
      void main(){
        vec2 focus=mix(vec2(.32,.22),attraction.xy*.72,attraction.z);
        vec2 p=screen-focus;
        float r=length(p), theta=atan(p.y,p.x);
        float stripes=pow(.5+.5*sin(theta*7.+clock*.33),24.)+pow(.5+.5*cos(theta*13.-.7),32.)*.55;
        float beam=stripes*smoothstep(.08,.36,r)*exp(-r*1.35);
        float heat=smoothstep(-.05,1.05,stage)*(1.-smoothstep(1.25,1.85,stage));
        float opacity=(attraction.z*.17+heat*.32)*beam;
        gl_FragColor=vec4(mix(vec3(.35,.53,.79),vec3(1.,.74,.48),heat),opacity);
      }`
  })
  const rays = new THREE.Mesh(raysGeo, raysMaterial)
  rays.renderOrder = -31
  rays.frustumCulled = false
  rays.name = 'intro-distant-rays'
  scene.add(rays)
  const tiles = new THREE.Group()
  tiles.name = 'intro-photo-fragments'
  tiles.visible = false
  root.add(tiles)
  const card = new THREE.PlaneGeometry(1,1)
  const { width, height } = path.image
  const count = width*height*INTRO_SHARDS_PER_ANCHOR
  const meshes = textures.map((texture,slot) => {
    const geo = new THREE.InstancedBufferGeometry()
    geo.setIndex(card.getIndex()!.clone())
    for (const name of ['position','uv']) geo.setAttribute(name, card.getAttribute(name).clone())
    const seeds = new Float32Array(Math.ceil((count-slot)/textures.length)*4)
    for (let i=slot,j=0;i<count;i+=textures.length) {
      seeds[j++] = Math.floor(i / INTRO_SHARDS_PER_ANCHOR)
      seeds[j++] = i % INTRO_SHARDS_PER_ANCHOR
      seeds[j++] = noise(i+1000)
      seeds[j++] = noise(i+4803)
    }
    geo.setAttribute('shard',new THREE.InstancedBufferAttribute(seeds,4))
    geo.instanceCount = seeds.length/4
    const material = new THREE.ShaderMaterial({
      uniforms: { picture: { value: texture }, path:{ value: path }, stage, clock, attraction },
      side:THREE.DoubleSide, forceSinglePass:true, transparent:true, depthWrite:false,
      blending:THREE.AdditiveBlending, toneMapped:false,
      vertexShader:`
        attribute vec4 shard;
        uniform sampler2D path;
        uniform float stage,clock; uniform vec3 attraction;
        varying vec2 crop, cardUv; varying float alpha, warmth;
        void main(){
          float k=shard.z,g=shard.w;
          float col=mod(shard.x,${width}.), row=floor(shard.x/${width}.);
          vec3 anchor=texture2D(path,(vec2(col,row)+.5)/vec2(${width}.,${height}.)).xyz;
          float phase=k*6.283185+shard.y*2.09;
          anchor+=vec3(cos(phase),sin(phase),cos(phase*2.))*.11*(1.-smoothstep(.9,1.65,stage));
          vec3 landing=(modelViewMatrix*vec4(anchor,1.)).xyz;
          float depth=9.+g*18.;
          vec2 far=vec2(cos(phase),sin(phase))*(.35+k*1.35)+attraction.xy*.24;
          far+=.18*vec2(cos(phase*.9+clock),sin(phase*.9+clock*.76));
          vec3 start=vec3(far*depth/vec2(projectionMatrix[0][0],projectionMatrix[1][1]),-depth);
          float t=smoothstep(0.,1.,clamp((stage-(.09+.46*g))/(1.02+.12*k),0.,1.));
          vec3 p=mix(start,landing,t);
          float angle=phase+(1.-t)*4.;
          float s=sin(angle), c=cos(angle); vec2 xy=mat2(c,-s,s,c)*position.xy;
          xy.x*=.28+.7*abs(cos(phase+clock*2.));
          p.xy+=xy*mix(.075+.13*g,.065,t);
          gl_Position=projectionMatrix*vec4(p,1.);
          alpha=smoothstep(0.,.22,stage)*(1.-smoothstep(1.45,1.82,stage))*(.36+.49*k);
          crop=vec2(.13+.52*g,.16+.49*k)+uv*.22;
          cardUv=uv;
          warmth=abs((col/(${width}.-1.))-.5)*2.;
        }`,
      fragmentShader:`
        uniform sampler2D picture;
        varying vec2 crop, cardUv; varying float alpha,warmth;
        void main(){
          vec3 image=texture2D(picture,crop).rgb;
          float edge=min(min(cardUv.x,1.-cardUv.x),min(cardUv.y,1.-cardUv.y));
          vec3 glow=mix(vec3(.20,.60,1.),vec3(1.,.54,.22),smoothstep(.48,.99,warmth));
          gl_FragColor=vec4((.25+image*.84)*glow*(1.+.78*exp(-18.*edge)),alpha);
        }`
    })
    const mesh = new THREE.Mesh(geo,material)
    mesh.frustumCulled=false
    mesh.renderOrder=8
    tiles.add(mesh)
    return mesh
  })
  card.dispose()
  return {
    update(time: number, age: number, x: number, y: number, step: number, pull: number) {
      clock.value = time
      stage.value = age
      const ease = 1-Math.exp(-step*5)
      pointer.x += (x-pointer.x)*ease; pointer.y += (y-pointer.y)*ease
      energy += (pull-energy)*ease
      attraction.value.set(pointer.x,pointer.y,energy)
      tiles.visible = age >= 0 && age < 1.82
      dust.visible = rays.visible = age < 1.85
    },
    refresh() { meshes.forEach((mesh,i)=>{mesh.material.uniforms.picture.value=textures[i]}) },
    dispose() {
      scene.background=bg
      dust.removeFromParent(); dustGeometry.dispose(); dustMaterial.dispose()
      rays.removeFromParent(); raysGeo.dispose(); raysMaterial.dispose()
      tiles.removeFromParent()
      for (const mesh of meshes) {mesh.geometry.dispose();mesh.material.dispose()}
    }
  }
}
