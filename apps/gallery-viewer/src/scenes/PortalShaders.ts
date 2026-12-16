// The gate, the distant plate, and the water share a linear-light palette.
// Material highlights are local to the lens. The photograph itself bypasses
// both the renderer's tone map and the optical highlights.
const light = `
  uniform float phase, drive;
  uniform vec3 silver;
  uniform sampler2D photograph;
  uniform vec2 size;
  const vec3 gold = vec3(1., .51, .17);
  const vec3 ink = vec3(.0016, .0055, .012);
  float square(float x) { return x*x; }
  float hash(vec2 p) {
    vec3 p3 = fract(p.xyx * vec3(.1031, .11369, .13787));
    p3 += dot(p3, p3.yzx+19.19);
    return fract((p3.x+p3.y)*p3.z);
  }
  float noise(vec2 p) {
    vec2 i=floor(p), f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(hash(i), hash(i+vec2(1,0)), f.x),
               mix(hash(i+vec2(0,1)), hash(i+1.), f.x), f.y);
  }
  vec3 arcLight(float a) {
    float turn = a+.13*sin(phase*.4);
    float warm = .5+.5*sin(turn*2.+.65);
    float sparkle = .5+.5*cos(turn*4.+.4*sin(a*9.-phase));
    return mix(silver,gold,smoothstep(.2,.94,warm))*(.22+square(sparkle));
  }
`

export const nightVertex = `
  varying vec2 view;
  void main() {
    view = position.xy;
    gl_Position = vec4(position.xy, .99999, 1.);
  }`

export const nightFragment = light + `
  uniform vec2 centre, extent;
  uniform float detail;
  varying vec2 view;
  vec3 water(vec2 p) {
    float depth = max(.0, -p.y-1.26);
    vec2 q = vec2(p.x*3., 19.*log(1.+depth));
    float t=phase*.23;
    float swell = noise(q+vec2(0.,t))-.5;
    float wave = noise(q*vec2(2.3,5.)+vec2(t,swell-t))-.5;
    if(detail>0.) wave+=.52*(noise(q*vec2(4.,12.)+vec2(-t,t))-.5);
    vec2 reflected = vec2(p.x+.06*swell, -1.26+depth*1.3 + (wave+.4*swell)*(.34+depth));
    float radius=length(reflected);
    vec3 rim = arcLight(atan(reflected.y,reflected.x));
    vec3 plate=texture2D(photograph, .5+.5*reflected/size, 2.).rgb;
    vec3 c=ink+silver*.018*exp(-abs(p.x));
    c+=rim*(.34*exp(-32.*abs(radius-1.1))+.072*exp(-4.*abs(radius-1.1)));
    c+=plate*.18*(1.-smoothstep(.6,1.1,radius));
    return c*(.72+wave*.6)*exp(-1.7*depth);
  }
  void main() {
    vec2 p=(view-centre)*extent;
    float r=length(p);
    float a=atan(p.y,p.x);
    vec3 key=arcLight(a);
    float t=phase*.024;
    float mist=noise(p*2.+t);
    if(detail>0.) mist+=.4*noise(p*6.+mist-t);
    float shaft=noise(vec2(a*22.+r*.3,t*8.));
    float ray = square(shaft)*(.25+.75*noise(vec2(a*58.+t,r*.8)));
    vec3 c=ink+silver*vec3(.012,.036,.065)*exp(-.8*r)*mist;
    c+=key*(.072+ray*.44)*exp(-2.8*abs(r-1.14))*(.38+mist);
    c+=silver*.04*exp(-abs(p.y+1.25)*5.-abs(p.x)*.65)*mist;
    if(p.y < -1.26) c=mix(c,water(p),smoothstep(1.26,1.33,-p.y));
    c=mix(c,ink,smoothstep(1.45,3.4,r));
    c*=1.-.73*smoothstep(.58,1.4,length(view));
    c+=.0008*(hash(gl_FragCoord.xy)-.5);
    gl_FragColor=vec4(c,1.);
    #include <colorspace_fragment>
  }`

export const irisVertex = `
  uniform float phase, drive;
  varying vec2 surface;
  varying vec3 eye;
  varying vec3 vNormal;
  void main() {
    surface=uv;
    vec3 p=position;
    float turn=drive*.7+sin(phase*.2)*.055;
    float angle=turn*(.45+.55*uv.y);
    p.xy=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*p.xy;
    vec4 projected = modelViewMatrix * vec4(p,1.);
    eye=projected.xyz;
    vNormal=normalMatrix*vec3(mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*normal.xy,normal.z);
    gl_Position=projectionMatrix*projected;
  }`

export const irisFragment = light + `
  varying vec2 surface;
  varying vec3 eye;
  varying vec3 vNormal;
  void main() {
    vec3 n=normalize(vNormal);
    float s=surface.y, a=surface.x*6.2831853;
    float depth=max(0.,s);
    float angle=a+depth*8.;
    vec3 ray=reflect(normalize(eye),n);
    vec2 source=.5+ray.xy*.47;
    vec3 reflection=texture2D(photograph,source,1.5).rgb;
    float line=s<0. ? s*5. : s*16.;
    float flutes=.5+.5*cos(a*42.+line*1.2);
    float fine=.5+.5*cos(line*98.+a*3.);
    float falloff=1.-smoothstep(.08,.75,fwidth(line));
    float surfaceLight=square(.5+.5*sin(ray.y*5.+ray.x*2.-phase*.35));
    float reflectedKey=square(.5+.5*cos(ray.x*8.+angle));
    float bevel=exp(-19.*abs(fract(line+.5)-.5));
    float filament=exp(-23.*abs(fract(line+.33)-.5));
    vec3 key=arcLight(angle+line*.04);
    float shaft=.75+.25*sin(a*31.+phase*.55);
    float travelling=exp(-6.*abs(line-drive*17.));
    float light=(.045+reflectedKey*.65)*surfaceLight;
    float seams=bevel*(.4+flutes*.8)+filament*.24+fine*.024;
    float rim=exp(-4.*abs(line+.35));
    vec3 color=ink + reflection*(.07+surfaceLight*.24)*(.4+flutes*.6);
    color+=key*(light + seams*falloff*(.33+light)+.08*flutes*shaft);
    color+=key*((1.5+drive)*rim + travelling*.5);
    color+=silver*.083*depth;
    gl_FragColor=vec4(color,1.);
    #include <colorspace_fragment>
  }`

export const plateVertex = `
  varying vec2 coord;
  void main() {
    coord=position.xy*1.36;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(coord,0.,1.);
  }`

export const plateFragment = light + `
  varying vec2 coord;
  uniform float opening;
  uniform bool destination;
  void main() {
    float r=length(coord);
    float aperture=opening*(1.35+.08*sin(atan(coord.y,coord.x)*8.+phase*3.));
    if(r<aperture || (r>1.01 && !destination)) discard;
    vec2 point=coord/size;
    vec2 uv=.5+.5*point;
    float edge=max(abs(point.x),abs(point.y));
    float border=smoothstep(.998,1.002,edge);
    float glint=exp(-210.*abs(edge-1.));
    vec3 color=texture2D(photograph,uv).rgb;
    vec3 halo=texture2D(photograph,.5+.45*coord,5.).rgb;
    float a=atan(coord.y,coord.x);
    float rays=.3+.7*noise(vec2(a*23.,r*3.+phase*.35));
    vec3 reflection=ink+halo*(.055+.14*exp(-9.*abs(edge-1.)));
    reflection+=arcLight(a+phase*.06)*exp(-10.*abs(r-1.))*(.19+rays*.38);
    color=mix(color,reflection,border)+glint*silver*.34;
    if(opening>0.) color+=gold*(1.-exp(-opening*15.))*exp(-26.*abs(r-aperture));
    gl_FragColor=vec4(color,1.);
    #include <colorspace_fragment>
  }`

export const motesVertex = `
  uniform float phase, drive;
  attribute float seed;
  varying float brightness;
  void main() {
    float t=phase*.28+seed*6.28318;
    vec3 p=position+vec3(.13*sin(t),.1*cos(t),.1*sin(2.*t));
    vec4 eye=modelViewMatrix*vec4(p,1.);
    brightness=(.5+.3*sin(t*6.))*(1.-smoothstep(4.,12.,-eye.z));
    gl_PointSize=(1.+6.*pow(seed,8.))*clamp(3./-eye.z,.75,3.);
    gl_Position=projectionMatrix*eye;
  }`

export const motesFragment = `
  uniform vec3 silver;
  varying float brightness;
  void main() {
    vec2 d=gl_PointCoord-.5;
    gl_FragColor=vec4(mix(vec3(1.,.64,.28),silver,brightness),brightness*exp(-12.*dot(d,d)));
  }`
