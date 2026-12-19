import * as THREE from 'three'

// The same optical centre is used by the lens, the sculpture and the backlight.
export function stageFrame(width: number, height: number, immersive: boolean) {
  const aspect = width / Math.max(1, height)
  const portrait = aspect <= 1 || (width <= 700 && height > 550)
  return { aspect, portrait, x: portrait || immersive ? 0 : .30, y: portrait && !immersive ? (height <= 714 ? .025 : -.012) : 0 }
}

// A small repeatable noise tile feeds several scales of illuminated haze. No
// screen-sized buffers, background downloads, or time source outside playback.
function noiseTile() {
  const pixels = new Uint8Array(128 * 128)
  let seed = 524287
  for (let i = 0; i < pixels.length; i++) {
    seed = Math.imul(seed, 1664525) + 1013904223 | 0
    pixels[i] = seed >>> 24
  }
  const texture = new THREE.DataTexture(pixels, 128, 128, THREE.RedFormat)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.minFilter = texture.magFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return texture
}

export function createExposure(scene: THREE.Scene, mode: 'life' | 'symphony') {
  const noise = noiseTile()
  const uniforms = {
    beacon: { value: new THREE.Vector4(0,0,0,0) },
    clock: { value: 0 }, energy: { value: 0 }, aspect: { value: 1 },
    centre: { value: new THREE.Vector2() }, hand: { value: new THREE.Vector2() },
    reveal: { value: 1 }, tile: { value: noise }, economy: { value: false }
  }
  const header = `
    uniform float clock,energy,aspect,reveal;
    uniform vec2 centre,hand;
    uniform bool economy;
    const bool life=${mode === 'life'};
    const vec3 blue=life?vec3(.12,.64,.89):vec3(.35,.32,.90);
    const vec3 gold=life?vec3(1.,.49,.17):vec3(1.,.29,.28);
  `
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(2,2), new THREE.ShaderMaterial({
    uniforms, depthWrite: false, depthTest: false,
    vertexShader: header + `
      varying vec2 coord;
      void main(){
        coord=(position.xy-centre)*vec2(aspect,1.);
        gl_Position=vec4(position.xy,.999,1.);
      }`,
    fragmentShader: header + `
      uniform sampler2D tile;
      uniform vec4 beacon;
      varying vec2 coord;
      float noise(vec2 p) { return texture2D(tile,p/128.).r; }
      float mist(vec2 p){
        mat2 octave=mat2(1.76,1.25,-1.25,1.76);
        float f=.53*noise(p);
        p=octave*p; f+=.27*noise(p);
        p=octave*p; f+=.13*noise(p);
        return f+(economy?.035:.07*noise(octave*p));
      }
      void main(){
        vec2 p=coord-hand*.046;
        float t=clock*.038;
        float k=min(1.,aspect*1.52);
        p/=k;
        vec2 flow=vec2(p.x-.4*p.y,p.y+.13*p.x);
        float warp=mist(flow*3.+vec2(t,-t));
        float cloud=mist(flow*vec2(4.,8.)+warp*2.4-vec2(t,.4*t));
        float radius=length(p*vec2(.81,1.04));
        // Broken shafts of backlight through the upper layer.
        float angle=(p.x-.48)/(1.92-min(p.y,1.55));
        float beams=mist(vec2(16.*angle+t*.65,.46*t));
        beams=beams*beams*(.46+noise(vec2(83.*angle-t,.6*t))*.54);
        float vault=exp(-1.55*length(p-vec2(.42,.96)));
        float rim=exp(-2.2*radius);
        float fog=(.06+1.6*cloud*cloud)*(.65+warp);
        vec3 c=vec3(.0011,.0023,.006)+blue*.006;
        c+=blue*(vault*beams*(.78+.38*warp)+(.085+.12*energy)*rim*fog);
        c+=vec3(.63,.9,1.)*vault*vault*beams*beams*1.25;
        float h=p.y+.39+.16*sin(2.8*p.x-t*2.)+.28*(cloud-.5);
        float bank=exp(-abs(h)*6.6-abs(p.x-.13)*1.45);
        c+=gold*bank*(.04+.25*cloud*cloud*warp);
        c+=blue*.058*exp(-abs(h+.24)*4.-abs(p.x+.53)*2.4)*fog;
        c*=1.-.89*smoothstep(.55,1.85,radius);
        if(beacon.z>0.){
          vec2 d=coord-(beacon.xy-centre)*vec2(aspect,1.);
          float r=length(d);
          float spark=exp(-r*210.)*8.+exp(-r*32.)*.48;
          float ray=exp(-abs(d.x*d.y)*21000.-r*48.);
          float ripple=exp(-abs(r-.12*beacon.w)*620.)*(1.-beacon.w);
          c+=vec3(1.,.62,.26)*beacon.z*(spark+ray+.54*ripple);
        }
        c=1.-exp(-c);
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
        float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005838))));
        gl_FragColor.rgb=(gl_FragColor.rgb+(grain-.5)*.013)*reveal;
      }`
  }))
  sky.renderOrder = -100
  // Sparse out-of-focus motes in front of the distant stars.
  const count = 3000
  const seeds = new Float32Array(count * 3)
  for (let i = 0; i < seeds.length; i++) seeds[i] = (Math.sin(i * 27.394 + .75) * 48151.922) % 1 * .5 + .5
  const field = new THREE.BufferGeometry()
  field.setAttribute('position', new THREE.BufferAttribute(seeds,3))
  const dust = new THREE.Points(field, new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: header + `
      varying vec3 tint;
      varying float blur;
      void main(){
        float z=position.z, t=clock*(.15+z*.19);
        vec2 p=(position.xy-.5)*vec2(4.9,2.6);
        p+=.064*vec2(sin(t+z*75.),cos(t*.68+z*93.))+hand*.11*(z-.4);
        float sparkle=.53+.47*sin(z*440.+t*4.);
        blur=smoothstep(.92,1.,z);
        tint=mix(blue,gold,smoothstep(-.1,.5,.35-p.y+.34*sin(z*100.)));
        tint=mix(tint,vec3(1.),.24)*reveal*(.16+sparkle*.6)*(1.-.8*blur);
        gl_Position=vec4(centre+p/vec2(aspect,1.),.9999,1.);
        gl_PointSize=1.3+sparkle*z*3.5+blur*blur*(economy?6.:24.);
      }`,
    fragmentShader: `
      varying vec3 tint;
      varying float blur;
      void main(){
        vec2 d=gl_PointCoord*2.-1.;
        float r=dot(d,d);
        float bokeh=(1.-smoothstep(.26,.86,r))*(.25+.44*r);
        gl_FragColor=vec4(tint,mix(exp(-r*4.6),bokeh,blur));
      }`
  }))
  dust.renderOrder = -50
  sky.frustumCulled = dust.frustumCulled = false
  scene.add(sky, dust)
  function reframe(frame: ReturnType<typeof stageFrame>) {
    uniforms.aspect.value = frame.aspect
    uniforms.centre.value.set(frame.x,frame.y)
  }
  return {
    reframe,
    update(time: number, frame: ReturnType<typeof stageFrame>, energy: number, x: number, y: number, low: boolean) {
      uniforms.clock.value = time
      reframe(frame)
      uniforms.energy.value = energy
      uniforms.hand.value.set(x,y)
      uniforms.economy.value = low
      field.setDrawRange(0, low ? 700 : count)
    },
    setBeacon(value: THREE.Vector4) { uniforms.beacon.value.copy(value) },
    setReveal(value: number) { uniforms.reveal.value = value },
    setVisible(visible: boolean) { sky.visible = dust.visible = visible },
    dispose() {
      scene.remove(sky, dust)
      noise.dispose()
      sky.geometry.dispose()
      sky.material.dispose()
      field.dispose()
      dust.material.dispose()
    }
  }
}
