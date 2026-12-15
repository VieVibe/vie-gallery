import * as THREE from 'three'

// Coordinates are measured in half-frame heights. Keeping the optical centre
// separate from the camera leaves room for captions on short and tall screens.
export function createExposure(scene: THREE.Scene, mode: 0 | 1 | 2, textures: THREE.Texture[]) {
  const uniforms = {
    clock: { value: 0 }, drive: { value: 0 }, aspect: { value: 1 },
    centre: { value: new THREE.Vector2() }, hand: { value: new THREE.Vector2() },
    frame: { value: new THREE.Vector2() }, plate: { value: textures[0] },
    dissolve: { value: 0 }
  }
  const header = `
    uniform float clock,drive,aspect,dissolve;
    uniform vec2 centre,hand,frame;
    varying vec2 coord;
    const float tau=6.2831853;
    const int mode=${mode};
  `
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(2,2,96,48), new THREE.ShaderMaterial({
    uniforms, depthWrite: false, depthTest: false,
    vertexShader: header + `void main(){
      coord=(position.xy-centre)*vec2(aspect,1.);
      gl_Position=vec4(position.xy,.999,1.);
    }`,
    fragmentShader: header + `
    void main(){
      vec2 p=coord-hand*.045;
      float t=clock*.24;
      float r=length(p);
      vec3 c=vec3(.0015,.002,.006);
      if(mode==0){
        float h=p.y+.34+.12*sin(3.*p.x+t)+.07*sin(5.*p.x-t);
        c+=vec3(.012,.104,.135)*exp(-2.6*r);
        c+=vec3(.26,.072,.021)*exp(-abs(h)*6.-abs(p.x)*1.45);
        c+=vec3(.015,.052,.09)*pow(max(0.,cos(9.*p.x+3.*p.y+t+sin(p.x*8.-t))),4.)*smoothstep(-.2,1.,p.y);
      }else if(mode==1){
        float a=atan(p.y,p.x);
        float ray=pow(.5+.5*sin(37.*a+sin(19.*a)*5.+r*3.-t),8.);
        c+=vec3(.014,.124,.11)*exp(-2.*r)*(1.+ray*2.);
        c+=vec3(.36,.14,.044)*exp(-12.*abs(r-.55-drive*.6))*(.4+ray);
      }else{
        float h=p.y+.25+.19*cos(p.x*2.+t);
        c+=mix(vec3(.08,.018,.24),vec3(.32,.027,.06),smoothstep(-.6,.7,p.x))*exp(-abs(h)*4.-abs(p.x)*.6);
        c+=vec3(.01,.04,.13)*exp(-r*1.5);
      }
      c*=1.-.85*smoothstep(.65,1.78,r);
      gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
    }`
  }))
  sky.renderOrder = -100
  // Interleaved rows keep the whole field covered when the draw range shrinks.
  const seeds = new Float32Array(24000 * 3)
  for (let i = 0; i < 24000; i++) {
    seeds[i*3] = i % 240 / 240
    seeds[i*3+1] = Math.floor(i / 240) * 37 % 100 / 100
    seeds[i*3+2] = (i * .618033989) % 1
  }
  const field = new THREE.BufferGeometry()
  field.setAttribute('position', new THREE.BufferAttribute(seeds,3))
  const grains = new THREE.Points(field,new THREE.ShaderMaterial({
    uniforms, transparent:true, blending:THREE.AdditiveBlending, depthWrite:false, depthTest:mode!==1,
    vertexShader:header + `
    uniform sampler2D plate;
    varying vec3 light;
    void main(){
      float u=position.x,v=position.y,k=position.z,t=clock;
      float a=tau*u;
      vec2 p;
      float z;
      if(mode==0){
        z=fract(v+t*.034);
        a+=t*.14+z*2.+drive*3.;
        float r=(.26+z*z*1.35)*(1.-drive*.72)+.065*sin(a*5.+t)+k*k*.13;
        p=vec2(cos(a)*r,sin(a)*r*.54+.17*sin(a*3.+z*7.+t*.42));
        p.y+=.15*p.x;
        light=mix(vec3(.22,.8,1.),vec3(1.,.48,.14),smoothstep(-.4,.3,p.x+sin(a*3.)));
      }else if(mode==1){
        z=fract(v+t*.042+drive*1.7);
        a+=z*.46+t*.05;
        p=vec2(cos(a),sin(a))*(.33+k*.07)/(1.12-z);
        light=mix(vec3(.09,.86,.82),vec3(1.,.65,.23),step(.84,k));
      }else{
        z=v;
        float x=(u-.5)*4.;
        float y=.19*sin(4.*x+v*5.-t)+.08*cos(7.*x-t*1.4+v*8.);
        p=vec2(x,y-.42+v*.42+drive*.39*cos(8.*x-t*3.));
        light=mix(vec3(.19,.32,1.),vec3(1.,.24,.11),.5+.5*sin(x*2.+v+t*.3));
      }
      p*=min(1.,aspect*1.47);
      if(mode==0 && dissolve<1.){
        vec2 cell=position.xy;
        float f=smoothstep(.0,.56,dissolve*1.56-cell.x*.73-cell.y*.27);
        vec2 origin=(cell*2.-1.)*frame*(1.+.04*sin(t));
        vec2 tangent=vec2(-origin.y,origin.x);
        p=mix(origin,p,f)+sin(f*3.14159)*(tangent*1.4+(k-.5)*.24);
        light=mix(texture2D(plate,cell).rgb*4.,light,f)*smoothstep(.0,.18,f);
      }
      p+=hand*(z-.4)*.13;
      vec2 d=p+centre*vec2(aspect,1.)-hand*vec2(aspect,1.);
      p+=vec2(-d.y,d.x)*exp(-dot(d,d)*9.)*(.48+drive);
      vec2 focus=mode==1 ? vec2(0.) : centre;
      gl_Position=vec4(focus+p/vec2(aspect,1.),.9999,1.);
      gl_PointSize=1.+z*z*(1.6+drive*3.)+step(.981,k)*3.;
      light*= (.24+.48*z+drive*.38)*(.6+.4*pow(k,4.));
    }`,
    fragmentShader:`varying vec3 light;
    void main(){
      vec2 d=gl_PointCoord-.5;
      gl_FragColor=vec4(light,exp(-dot(d,d)*15.));
    }`
  }))
  const print = new THREE.Mesh(sky.geometry,new THREE.ShaderMaterial({
    uniforms, transparent:true, depthTest:false, depthWrite:false,
    vertexShader:header+`
      varying float veil;
      void main(){
        coord=uv;
        float f=smoothstep(.0,.56,dissolve*1.56-uv.x*.73-uv.y*.27);
        vec2 p=position.xy*frame;
        float a=f*(1.9+uv.y*.8);
        p=mat2(cos(a),sin(a),-sin(a),cos(a))*p;
        p+=f*vec2(.24,sin(uv.x*8.+clock)*.24);
        p*=1.+.04*sin(clock)+f*.36;
        veil=f;
        gl_Position=vec4(centre+p/vec2(aspect,1.),0.,1.);
      }`,
    fragmentShader:header+`
      varying float veil;
      uniform sampler2D plate;
      void main(){
        vec3 color=texture2D(plate,coord).rgb;
        color+=vec3(1.,.48,.16)*sin(veil*3.14159);
        gl_FragColor=vec4(color,1.-smoothstep(.0,.85,veil));
        #include <colorspace_fragment>
      }`
  }))
  print.renderOrder=100
  for (const obj of [sky,grains,print]) { obj.frustumCulled=false; scene.add(obj) }
  print.visible=false
  return {
    update(t:number, aspect:number, power:number, x:number, y:number, low:boolean, reveal=1, index=0) {
      uniforms.clock.value=t
      uniforms.aspect.value=aspect
      uniforms.drive.value=power
      uniforms.hand.value.set(x,y)
      uniforms.centre.value.set(aspect < .85 ? 0 : .25, aspect < .85 ? -.17 : 0)
      field.setDrawRange(0, low ? 7200 : 24000)
      uniforms.dissolve.value=reveal
      print.visible=mode===0 && reveal<1
      const texture = textures[index % textures.length]
      uniforms.plate.value = texture
      if (!print.visible) return
      const img=texture.image as {width:number;height:number} | undefined
      const ratio=img?.height ? img.width/img.height : 1
      const h=Math.min(aspect < .85 ? .24 : .46, aspect * (aspect < .85 ? .8 : .41)/ratio)
      uniforms.frame.value.set(h*ratio,h)
    },
    dispose(){
      field.dispose()
      sky.geometry.dispose()
      for(const obj of [sky,grains,print]) { obj.removeFromParent(); obj.material.dispose() }
    }
  }
}
