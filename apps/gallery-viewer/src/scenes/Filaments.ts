import * as THREE from 'three'

// The inspection pass resamples this exact vertex path with the anchors frozen.
function particleDrift(bodyRow: number | null) {
  return `
  vec2 drift(float k, float row, float seconds) {
    float jitter=fract(sin(k*731.+row)*4387.);
    float spread=${bodyRow === null ? '.012+.25*pow(jitter,4.)' : `row>=${bodyRow}. ? .008 : .012+.28*pow(jitter,4.)`};
    return spread*vec2(sin(k*345.+seconds*.57),cos(k*91.+seconds*.67));
  }`
}

// Each row is a strand of the sculpture. Interpolate between its moving
// anchors on the GPU so the highlights follow the actual folds during a morph.
export function createFilaments(parent: THREE.Group, rows: number, columns: number, mode: 'life' | 'wing' | 'symphony', wingRows = 0, grade?: THREE.Matrix3) {
  const wing = mode === 'wing'
  const drift = particleDrift(wing ? wingRows : null)
  const count = rows * columns
  const anchors = new Float32Array(count * 4)
  const path = new THREE.DataTexture(anchors, columns, rows, THREE.RGBAFormat, THREE.FloatType)
  const geometry = new THREE.BufferGeometry()
  const particles = count * 26
  const seeds = new Float32Array(particles * 3)
  for (let i = 0; i < particles; i++) {
    seeds[i*3] = (i * .7548776662) % 1
    seeds[i*3+1] = i % rows
    seeds[i*3+2] = (i * .569840291) % 1
  }
  geometry.setAttribute('position', new THREE.BufferAttribute(seeds, 3))
  const uniforms = {
    ...(grade && { grade: { value: grade } }),
    path: { value: path }, clock: { value: 0 }, intensity: { value: 1 }, scale: { value: 1 }, scatter: { value: 0 }
  }
  let pointScale: number | undefined
  let budgetScale = 1
  const material = new THREE.ShaderMaterial({
    uniforms, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    vertexShader: `
      uniform sampler2D path;
      uniform float clock, intensity, scale, scatter;
      ${grade ? 'uniform mat3 grade;' : ''}
      varying vec3 light;
      varying float glare;
      const float steps=${columns - 1}.;
      const bool life=${mode !== 'symphony'};
      vec4 anchor(float col) {
        return texture2D(path,(vec2(col,position.y)+.5)/vec2(steps+1.,${rows}.));
      }
      ${drift}
      void main(){
        float u=position.x, k=position.z, row=position.y;
        float a=floor(u*steps);
        vec4 pt=mix(anchor(a),anchor(a+1.),fract(u*steps));
        float pulse=sin(clock*1.9-u*11.+row*.61);
        float ember=pow(.5+.5*pulse,6.);
        float halo=step(.92,k);
        float jitter=fract(sin(k*731.+row)*4387.);
        pt.xy+=drift(k,row,clock);
        pt.z+=.14;
        // Return a subset of the existing sparks to the same moving wing
        // anchors, staggering their arrival along a curved path in depth.
        float glint=1.;
        if(life && scatter>0. && k>.61 && k<.74) {
          float drift=smoothstep(0.,.57,scatter-.43*jitter);
          float arc=sin(drift*3.14159);
          float angle=6.28318*fract(u*27.+row*.325)+.077*clock+1.14*drift;
          float radius=5.4+6.8*fract(k*103.+row*.68);
          vec3 source=vec3(cos(angle)*radius,sin(angle)*radius*.8,7.*jitter-3.5);
          pt.xyz=mix(pt.xyz,source,drift);
          pt.z+=arc*2.8;
          glint+=1.36*arc-.64*drift;
        }
        vec4 view=modelViewMatrix*vec4(pt.xyz,1.);
        gl_Position=projectionMatrix*view;
        float focus=clamp(16./max(1.,-view.z),.52,1.42);
        float hot=life ? smoothstep(.48,.84,abs(u-.5)*2.+.15*sin(row*.56)) : smoothstep(.03,.96,.46+.58*cos(u*6.283+row*.41));
        vec3 ice=life ? vec3(.13,.69,1.) : vec3(.43,.41,1.);
        vec3 gold=life ? vec3(1.,.52,.15) : vec3(1.,.42,.24);
        vec3 hue=mix(ice,gold,hot);
        ${wing ? `
        if (row>=${wingRows}.) hue=mix(vec3(1.,.64,.21),vec3(1.,.94,.72),ember);
        ` : ''}
        glare=step(.992,k);
        gl_PointSize=scale*focus*(1.4+2.1*k+halo*16.+glare*22.+ember*1.7);
        float gain=(.22+ember*.63+jitter*.17)*(.42+.58*focus);
        gain*=glint;
        light=mix(hue,vec3(1.,.94,.8),ember*.55)*gain*pt.a*intensity*mix(1.,.19,halo);
        ${grade ? 'light=grade*light;' : ''}
      }`,
    fragmentShader: `
      varying vec3 light;
      varying float glare;
      void main(){
        vec2 p=gl_PointCoord*2.-1.;
        float spark=exp(-abs(p.y)*37.-abs(p.x)*3.)+exp(-abs(p.x)*38.-abs(p.y)*6.);
        gl_FragColor=vec4(light,exp(-dot(p,p)*5.)+glare*1.8*spark);
      }`
  })
  const object = new THREE.Points(geometry, material)
  object.name = 'filaments'
  object.frustumCulled = false
  object.renderOrder = 1
  const surface = createSurface(path, columns, rows, wingRows, wing, grade)
  surface.name = "filament-surface"
  parent.add(object, surface)
  return {
    object, surface, path, driftGLSL: drift,
    setPointScale(size: number) {
      pointScale = size
      uniforms.scale.value = size * budgetScale
    },
    setLayers(lightVisible: boolean, surfaceVisible: boolean, wireframe = false) {
      surface.material.wireframe = wireframe
      object.visible = lightVisible
      surface.visible = surfaceVisible
    },
    set(index: number, x: number, y: number, z: number, gain: number) {
      const k = index * 4
      anchors[k] = x
      anchors[k+1] = y
      anchors[k+2] = z
      anchors[k+3] = gain
    },
    update(seconds: number, strength: number, low: boolean, portrait: boolean, opacity = 1, scatter = 0) {
      surface.material.uniforms.clock.value = seconds
      surface.material.uniforms.amount.value = opacity
      surface.geometry.setDrawRange(0, opacity > .001 ? Infinity : 0)
      path.needsUpdate = true
      uniforms.clock.value = seconds
      uniforms.scatter.value = scatter
      uniforms.intensity.value = strength * (low ? 1.45 : 1)
      budgetScale = low ? .85 : 1
      uniforms.scale.value = (pointScale ?? (portrait ? .78 : 1)) * budgetScale
      geometry.setDrawRange(0, low ? count * 8 : particles)
    },
    dispose() {
      surface.removeFromParent()
      surface.geometry.dispose()
      surface.material.dispose()
      object.removeFromParent()
      geometry.dispose()
      material.dispose()
      path.dispose()
    }
  }
}

// The wing membrane and the three film strips use the same moving lattice
// as the light particles. The index buffer skips the gaps between strips.
function createSurface(path: THREE.DataTexture, columns: number, rows: number, wingRows: number, wing: boolean, grade?: THREE.Matrix3) {
  const life = wingRows > 0
  const geometry = new THREE.PlaneGeometry(1, 1, columns - 1, rows - 1)
  const triangles = []
  const index = geometry.getIndex()!
  const stride = (columns - 1) * 6
  for (let y = 0; y < (life ? wingRows : rows) - 1; y += life ? 1 : 2) {
    for (let j = 0; j < stride; j++) triangles.push(index.getX(y * stride + j))
  }
  geometry.setIndex(triangles)
  const material = new THREE.ShaderMaterial({
    uniforms: { path: { value: path }, clock: { value: 0 }, amount: { value: 1 }, ...(grade && { grade: { value: grade } }) },
    transparent: true, depthWrite: false, depthTest: !wing, side: THREE.DoubleSide, forceSinglePass: true,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      uniform sampler2D path;
      varying vec2 coord;
      varying float distanceToLens;
      void main(){
        vec2 grid=vec2(uv.x,1.-uv.y)*vec2(${columns-1}.,${rows-1}.);
        coord=vec2(uv.x,grid.y);
        vec3 p=texture2D(path,(grid+.5)/vec2(${columns}.,${rows}.)).xyz;
        vec4 view=modelViewMatrix*vec4(p,1.);
        distanceToLens=-view.z;
        gl_Position=projectionMatrix*view;
      }`,
    fragmentShader: `
      uniform float clock,amount;
      ${grade ? 'uniform mat3 grade;' : ''}
      varying vec2 coord;
      varying float distanceToLens;
      float ridge(float x,float width){
        float aa=fwidth(x);
        return (1.-smoothstep(width,width+aa+.0001,abs(x))) * width/(width+aa*.5);
      }
      void main(){
        float x=coord.x, y=coord.y;
        float depth=1.-smoothstep(13.,22.,distanceToLens)*.56;
        vec3 c;
        ${wing ? `
          float u=abs(x-.5)*2.;
          float v=y/${wingRows-1}.;
          float contour=min(min(v,1.-v),1.-u);
          // Branching radial ribs and scalloped cells, all in membrane
          // coordinates. The narrow strokes track the folds, even up close.
          float arc=y+.23*sin(4.6*u+v*13.)*sin(3.14159*u);
          float cell=abs(fract(arc*.5)-.5)*2.;
          float rib=ridge(cell,.013);
          float branch=ridge(cell-.58*smoothstep(.36,.94,u),.008);
          float stripe=u-.035*cos(arc*3.14159)-.012*sin(v*28.);
          float rim=ridge(contour,.0026)+.37*ridge(contour-.017,.0015);
          float gold=ridge(stripe-.865,.0038)+.42*ridge(stripe-.82,.002);
          float eye=length(vec2((u-.745)*9.,(1.-cell)*1.44));
          float pearl=ridge(eye,.14)+.58*ridge(eye-.32,.038);
          float gleam=pow(.5+.5*cos(u*8.-v*2.-clock*1.36),4.);
          vec3 blue=vec3(.045,.55,1.), amber=vec3(1.,.63,.21);
          vec3 silk=mix(blue,amber,smoothstep(.68,.84,stripe));
          c=silk*(.095+.15*gleam+.16*cell+.65*rib+.34*branch);
          c+=amber*(1.4*rim+.86*gold+.76*pearl);
          c+=vec3(.34,.87,1.)*(rib+.5*branch)*(.48+.52*gleam);
          c*=smoothstep(.01,.28,u);
        ` : life ? `
          float u=abs(x-.5)*2.;
          float v=y/${wingRows-1}.;
          float contour=min(min(v,1.-v),1.-u);
          float bend=sin(v*27.+u*7.)*.019;
          float ripple=sin(v*76.+u*10.+clock*.85)*.014;
          float stripe=u+bend+ripple;
          float cells=abs(fract(y+sin(u*6.)*.15)-.5);
          float border=ridge(contour,.003);
          float gold=ridge(stripe-.87,.009)+ridge(stripe-.81,.004);
          float fleck=ridge(length(vec2((stripe-.72)*8.,cells*1.7))-.32,.075);
          float vein=ridge(cells,.012)+ridge(cells-.08,.008);
          vec3 blue=vec3(.08,.51,.96), amber=vec3(1.,.57,.15);
          c=blue*(.09+sin(stripe*22.+v*52.-clock)*.06+vein*.55);
          c+=mix(blue,amber,smoothstep(.68,.84,stripe))*(.22+border*1.38+fleck*.8+gold);
          c*=smoothstep(.02,.44,u);
        ` : `
          float band=mod(y,2.);
          float margin=min(band,1.-band);
          float edge=ridge(margin,.013)+ridge(margin-.11,.006);
          float sprocket=ridge(margin-.065,.027)*ridge(fract(x*148.)-.5,.28);
          float flow=pow(.5+.5*cos(x*18.85-clock*1.8+y*.53),5.);
          vec3 light=mix(vec3(.29,.35,1.),vec3(1.,.57,.24),.5+.5*sin(x*6.28+y*.84));
          c=light*(.06+edge*.76+sprocket*.67+flow*.28);
        `}
        ${grade ? 'c=grade*c;' : ''}
        gl_FragColor=vec4(c,depth*amount);
      }`
  })
  const surface = new THREE.Mesh(geometry, material)
  surface.frustumCulled = false
  return surface
}
