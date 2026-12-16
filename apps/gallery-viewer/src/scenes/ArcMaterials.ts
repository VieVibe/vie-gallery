import * as THREE from 'three'

const surfaceVertex = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
  }`

const grain = `
  float grain(vec2 p) {
    return fract(52.982 * fract(dot(p, vec2(.06711056, .00583715)))) - .5;
  }`

// A single pass intersects the eye ray with the fluted back wall and the
// polished floor. All measurements use the same units as the photo mounts.
export function galleryInterior() {
  return new THREE.ShaderMaterial({
    uniforms: { viewSize: { value: new THREE.Vector2() }, floorY: { value: -2 } },
    depthTest: false, depthWrite: false,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy * 2., .999, 1.);
      }`,
    fragmentShader: `
      varying vec2 vUv;
      uniform vec2 viewSize;
      uniform float floorY;
      ${grain}
      const vec3 blue = vec3(.31,.69,1.);
      const vec3 brass = vec3(1.,.59,.29);
      float pool(float x) { return exp(-x*x); }
      void main() {
        vec2 ray = (vUv - .5) * viewSize;
        vec2 wall = ray * 1.42;
        float y = wall.y - floorY;
        float lampX = min(6.5, viewSize.x * .54);
        float noise = grain(gl_FragCoord.xy);
        vec3 light;
        if (y > 0.) {
          float drop = max(0.,4.35-wall.y);
          float shaft = abs(wall.x + .11 * drop);
          float skylight = pool(shaft/(1.3 + drop * .64));
          float side = pool((abs(wall.x) - lampX)/(1. + .15 * drop));
          float ribs = sin(wall.x*60.) * .07 + sin(wall.x*120.) * .04;
          float relief = 1. + ribs - .22 * smoothstep(.489,.5,abs(fract(wall.x*.52+.5)-.5));
          light = (blue * (.012 + .20 * skylight / (1.+drop*.7))
                   + brass * side * .066 / (1.+drop*.35)) * (relief + noise*.08);
          // Recessed ceiling slot and low brass cove light.
          light *= smoothstep(0.,.10,drop)*smoothstep(.02,.33,y);
          light += blue * (.35*skylight+.024) * exp(-abs(wall.y-4.34)*11.);
          light += brass * (.09 + side*.32) * (exp(-abs(y-.12)*60.) + .24*exp(-y*3.));
        } else {
          vec2 tile = vec2(ray.x,10.) * (floorY / ray.y);
          float depth = 14.2 - tile.y;
          float side = pool((abs(tile.x)-lampX)*.76);
          float sheen = .87 + .22 * grain(vec2(floor(gl_FragCoord.x*.035),gl_FragCoord.y));
          light = blue * (.011 + .073 * pool(tile.x*.34)) + brass * .08 * side;
          light *= exp(-depth*.21) * (sheen + .27 * noise);
          light += brass * (.06+side*.12) * exp(-depth*2.2);
          vec2 seam = abs(fract(tile*vec2(.45,.63)+vec2(.5,.25))-.5);
          light *= 1. - .44 * smoothstep(.493,.5,max(seam.x,seam.y));
        }
        float vignette = smoothstep(.18,.75,length(vUv-.5));
        gl_FragColor = vec4((vec3(.0017,.004,.008) + light) * (1.-vignette*.92), 1.);
        #include <colorspace_fragment>
        gl_FragColor.rgb += noise * .013;
      }`
  })
}

export function metalFrame() {
  return new THREE.ShaderMaterial({
    uniforms: { size: { value: new THREE.Vector2() }, illumination: { value: 1 } },
    vertexShader: surfaceVertex,
    fragmentShader: `
      varying vec2 vUv;
      uniform vec2 size;
      uniform float illumination;
      void main() {
        vec2 inset = (.5 - abs(vUv-.5)) * size;
        float edge = min(inset.x,inset.y);
        float spec = .5 + .5 * cos(6.*vUv.x+2.*vUv.y);
        vec3 steel = mix(vec3(.40,.63,.77),vec3(1.,.77,.47),spec);
        float bevel = .08 + .79 * exp(-edge * 87.) + .37 * exp(-abs(edge-.032)*150.);
        gl_FragColor = vec4(steel * bevel * illumination, 1.);
        #include <colorspace_fragment>
      }`
  })
}

// The virtual print is mirrored around floorY. Increasing the mip bias along
// the reflection simulates roughness without a second render target.
export function polishedReflection(fallback: THREE.Texture) {
  return new THREE.ShaderMaterial({
    uniforms: { image: { value: fallback }, size: { value: new THREE.Vector2() }, strength: { value: 0 } },
    transparent: true, depthWrite: false,
    vertexShader: surfaceVertex,
    fragmentShader: `
      varying vec2 vUv;
      uniform sampler2D image;
      uniform vec2 size;
      uniform float strength;
      ${grain}
      void main() {
        float depth = (1. - vUv.y) * size.y;
        float streak = grain(vec2(floor(gl_FragCoord.x*.035),gl_FragCoord.y));
        vec2 coord = vec2(vUv.x,1.-vUv.y) + vec2(.005,.016) * streak * depth;
        vec3 color = texture2D(image,coord,min(5.,1.7+depth*3.4)).rgb;
        float edge = min(vUv.x,1.-vUv.x) * size.x;
        float falloff = smoothstep(0.,.019+depth*.12,edge) * smoothstep(0.,.25,vUv.y);
        float alpha = strength * exp(-depth*1.88) * (.95 + .14*streak) * falloff;
        gl_FragColor = vec4(color * vec3(.71,.88,1.),alpha);
        #include <colorspace_fragment>
      }`
  })
}
