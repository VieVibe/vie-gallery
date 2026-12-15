import { createExposure } from './Exposure'
import type * as Three from 'three'
import type { SceneContext, SceneInput, MemoryScene } from './types'
import { CHAPTER_SECONDS, CYCLE_SECONDS, chapterAt, smoothStep } from './chapterTiming'
import { createEffectTrails } from './EffectTrails'

// A photographic organism. All artwork remains one connected, breathing gesture.
export function createMemoryLife({ THREE, scene, camera, textures, makePhotos, report, getQuality }: SceneContext): MemoryScene {
  const COLS = 30, ROWS = 21, BODY = COLS * ROWS, STREAMS = 7, STEPS = 30;
  const COUNT = BODY + STREAMS * STEPS, STRIDE = 8;
  const names = ['光翼', '深海之心', '旋生', '花冠绽放', '双螺旋', '星群聚合'];
  const root = new THREE.Group();
  root.name = 'memory-life';
  scene.add(root);
  const exposure = createExposure(scene, 0, textures);
  scene.background = new THREE.Color('#060a11');
  scene.fog = new THREE.Fog('#060a11', 23, 54);
  camera.fov = 45;
  camera.near = 0.1;
  camera.far = 100;
  const photos = makePhotos(COUNT, 1, 1);
  root.add(photos.group);
  const trails = createEffectTrails(root, '#99dfff', getQuality);
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  const TAU = Math.PI * 2;
  const hash = (n: number) => { const x = Math.sin(n * 78.233 + 19.19) * 43758.5453; return x - Math.floor(x); };
  const shapes = names.map(() => new Float32Array(COUNT * STRIDE));
  const lights = new Float32Array(COUNT);
  const put = (array: Float32Array, i: number, x: number, y: number, z: number, rx: number, ry: number, rz: number, sx: number, sy: number) => {
    const k = i * STRIDE;
    array[k] = x; array[k + 1] = y; array[k + 2] = z;
    array[k + 3] = rx; array[k + 4] = ry; array[k + 5] = rz;
    array[k + 6] = sx; array[k + 7] = sy;
  };

  for (let i = 0; i < COUNT; i++) {
    const size = 0.73 + hash(i + 41) * 0.52;
    if (i < BODY) {
      const gridU = (i % COLS) / (COLS - 1) * 2 - 1;
      const gridV = Math.floor(i / COLS) / (ROWS - 1);
      const u = gridU + (hash(i + 900) - 0.5) * 0.054 * (1 - Math.abs(gridU));
      const v = gridV + (hash(i + 400) - 0.5) * 0.034 * Math.sin(gridV * Math.PI);
      const edge = Math.abs(u), spread = 0.14 + 0.86 * Math.pow(Math.sin(Math.PI * (v * 0.88 + 0.10)), 1.35);
      const grain = hash(i + 1400) - 0.5;
      // Swept wings, a raised spine and tapered, trailing tissue.
      put(shapes[0], i,
        5.8 * u * spread,
        1.65 - 3.4 * v + 1.3 * Math.pow(edge, 1.4) * Math.sin(v * Math.PI) + 0.36 * Math.sin(u * 2.8 + v * 2.4),
        2.0 * Math.cos(u * Math.PI * 0.5) * Math.sin(v * Math.PI) - 1.65 * u * u + 0.35 * Math.sin(u * 3.8 + v * 5) + grain * 0.32,
        -0.28 + v * 0.50 + grain * 0.25, -u * 0.52 + grain * 0.30,
        Math.atan2(1.82 * Math.pow(edge, 0.4) * Math.sign(u) * Math.sin(v * Math.PI), 5.8 * spread) + grain * 0.35,
        11.6 / COLS * spread * 1.16 * size, (0.22 + hash(i + 650) * 0.10) * size);

      // A translucent-looking bell built from overlapping photographic scales.
      const bell = Math.sqrt(Math.max(0.009, 1 - (1 - v) * (1 - v)));
      put(shapes[1], i,
        4.5 * u * bell,
        3.15 - 2.55 * v,
        1.8 * Math.sqrt(Math.max(0, 1 - u * u)) * Math.sin(v * Math.PI * 0.93) - 0.45 * u * u,
        -0.18 + 0.4 * v, -u * 0.44, -u * (1 - v) * 0.40,
        9 / COLS * bell * 1.17 * size, 0.176 * size);

      // Five thick spiral limbs: three parallel strands in each limb.
      const arm = Math.floor(i / 126), local = i % 126;
      const band = Math.floor(local / 42) - 1, p = (local % 42) / 41;
      const a = arm * TAU / 5 + p * 2.45 + 0.20;
      const r = 0.38 + p * 4.70;
      const offset = band * (0.14 + 0.22 * p);
      put(shapes[2], i,
        Math.cos(a) * r - Math.sin(a) * offset,
        Math.sin(a) * r * 0.84 + Math.cos(a) * offset + 0.05,
        1.1 * Math.sin(a * 1.6 + p * 2) + (1 - p) * 1.3,
        Math.sin(a) * 0.35, Math.cos(a) * 0.40, a + 1.10,
        (0.23 + p * 0.35) * size, (0.22 + p * 0.13) * size);
    } else {
      const j = i - BODY, ribbon = Math.floor(j / STEPS), p = (j % STEPS) / (STEPS - 1);
      const s = ribbon - (STREAMS - 1) / 2;
      const phase = ribbon * 0.62;
      put(shapes[0], i,
        s * 0.13 * (1 + p) + (Math.sin(p * 4.3 + phase) - Math.sin(phase)) * p * 0.46,
        -1.59 - p * 2.88,
        -0.25 + 0.65 * Math.sin(p * Math.PI + phase * 0.3) - p * 0.45,
        0.08, s * 0.05, 0.12 * Math.cos(p * 4 + phase),
        (0.19 - p * 0.105) * size, (0.22 - p * 0.07) * size);
      const ripple = Math.sin(p * 5.8 + phase) - Math.sin(phase);
      put(shapes[1], i,
        s * 0.55 * (1 + p * 0.22) + ripple * p * 0.55,
        0.66 - p * (4.75 + 0.2 * Math.cos(phase)),
        0.6 * Math.cos(phase) + Math.sin(p * 5 + phase) * 0.65,
        0.1, Math.sin(p * 3 + phase) * 0.35, -Math.cos(p * 5.8 + phase) * 0.17,
        (0.25 - p * 0.13) * size, (0.27 - p * 0.10) * size);
      const a = ribbon * TAU / STREAMS + p * 3.2;
      const r = 0.35 + p * 2.1;
      put(shapes[2], i,
        Math.cos(a) * r, Math.sin(a) * r * 0.84 + 0.05,
        1.7 + Math.sin(a * 2 + p) * 0.55,
        Math.sin(a) * 0.28, Math.cos(a) * 0.28, a + 1.18,
        (0.16 + p * 0.15) * size, (0.14 + p * 0.06) * size);
    }
    const body = i < BODY;
    const strand = body ? Math.floor(i / 90) : Math.floor((i - BODY) / STEPS);
    const part = body ? i % 90 : (i - BODY) % STEPS;
    const along = body ? (part % 30) / 29 : part / (STEPS - 1);
    const lane = body ? Math.floor(part / 30) - 1 : 0;
    const petal = strand * TAU / STREAMS + lane * (0.10 + along * 0.15);
    const petalRadius = (body ? 0.45 : 2.1) + along * (body ? 4.8 : 2.35);
    put(shapes[3], i,
      Math.cos(petal) * petalRadius, Math.sin(petal) * petalRadius * .77,
      Math.sin(along * Math.PI) * (body ? 2.3 : -1.2) + lane * .28,
      -.42 * Math.sin(petal), .46 * Math.cos(petal), petal + .3,
      .32 * size, (body ? .26 : .15) * size);

    const axial = body ? ((i % 315) % 45) / 44 : along;
    const coil = axial * TAU * 1.32 + (body ? Math.floor(i / 315) * Math.PI : strand * TAU / STREAMS);
    const coilLane = body ? (Math.floor(i / 45) % 7 - 3) * .13 : 0;
    const coilRadius = body ? 1.9 + coilLane : .27 + (strand % 3) * .34;
    put(shapes[4], i,
      (axial - .5) * 10, Math.cos(coil) * coilRadius + (axial - .5) * 1.5,
      Math.sin(coil) * coilRadius + coilLane, Math.cos(coil) * .4, Math.sin(coil) * .45,
      Math.atan2(-Math.sin(coil) * coilRadius * .83 + .15, 1), .3 * size, .23 * size);

    const orbit = strand * TAU / STREAMS + along * (body ? 1.85 : 2.8);
    const orbitRadius = (body ? 1.25 : 3.4) + along * 2.1 + lane * .35;
    const speckle = (hash(i + 2200) - .5) * .65;
    put(shapes[5], i,
      Math.cos(orbit) * orbitRadius + speckle, Math.sin(orbit) * orbitRadius * .69 + speckle,
      Math.sin(orbit * 2 + strand) * 1.25 + lane * .72,
      Math.sin(orbit) * .4, Math.cos(orbit) * .4, orbit + 1.57, .27 * size, .2 * size);

    const light = 0.58 + hash(i + 3) * 0.42;
    lights[i] = light;
    tint.setRGB(light * 0.96, light * 0.985, light);
    photos.setColor(i, tint);
  }

  const current = new Float32Array(shapes[0]);
  const manualStart = new Float32Array(current.length);
  const rendered = new Float32Array(COUNT * 3);
  const linePairs: number[] = [];
  for (let r = 0; r < STREAMS; r++) {
    for (let p = 0; p < STEPS - 1; p++) linePairs.push(BODY + r * STEPS + p, BODY + r * STEPS + p + 1);
  }
  // These are shared contours, never individual photo frames.
  for (let row = 0; row < ROWS - 1; row++) {
    linePairs.push(row * COLS, (row + 1) * COLS);
    linePairs.push(row * COLS + COLS - 1, (row + 1) * COLS + COLS - 1);
  }
  const linePositions = new Float32Array(linePairs.length * 3);
  const lineColors = new Float32Array(linePositions.length);
  const lineGeometry = new THREE.BufferGeometry();
  lineGeometry.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
  lineGeometry.setAttribute('color', new THREE.BufferAttribute(lineColors, 3).setUsage(THREE.DynamicDrawUsage));
  const lineMaterial = new THREE.LineBasicMaterial({ color: '#b6d8e8', vertexColors: true, transparent: true, opacity: 0.32, depthWrite: false });
  const threads = new THREE.LineSegments(lineGeometry, lineMaterial);
  threads.frustumCulled = false;
  root.add(threads);

  const auraGeometry = new THREE.PlaneGeometry(22, 19);
  const auraMaterial = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { energy: { value: 0 }, pulse: { value: 0 }, radius: { value: .1 } },
    vertexShader: 'varying vec2 uvv; void main(){ uvv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec2 uvv; uniform float energy, pulse, radius;
      void main(){
        vec2 p=(uvv-.5)*vec2(1.,1.1);
        float g=exp(-dot(p,p)*21.);
        float h=exp(-dot(p,p)*70.);
        float ring=exp(-pow((length(p)-radius)*34.,2.))*pulse;
        vec3 light=vec3(.045,.12,.20)*g+vec3(.04,.16,.24)*h*energy+vec3(.08,.27,.38)*ring;
        gl_FragColor=vec4(light,clamp(g*.5+ring*.3,0.,.8));
      }`
  });
  const aura = new THREE.Mesh(auraGeometry, auraMaterial);
  aura.position.set(0, -0.1, -4);
  scene.add(aura);

  const dustGeometry = new THREE.BufferGeometry();
  const dustPositions = new Float32Array(150 * 3);
  for (let i = 0; i < 150; i++) {
    dustPositions[i * 3] = (hash(i + 1000) - 0.5) * 27;
    dustPositions[i * 3 + 1] = (hash(i + 2000) - 0.5) * 17;
    dustPositions[i * 3 + 2] = -3 - hash(i + 3000) * 13;
  }
  dustGeometry.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  const dustMaterial = new THREE.PointsMaterial({ color: '#afcddc', size: 0.022, transparent: true, opacity: 0.27, depthWrite: false });
  const dust = new THREE.Points(dustGeometry, dustMaterial);
  scene.add(dust);

  let form = 0, charge = 0, wasDown = false, reduced = false, time = 0, playhead = 0;
  let bloomAge = 100, steerX = 0, steerY = 0, portrait = false;
  let disposed = false;
  let buttonPulse = false;
  const motion = [.23, .42, .32, .55, .34, .70];
  const announce = () => report(`${String(form + 1).padStart(2, '0')} / ${names[form]} · 长按收拢，松手蜕变`);
  function transform(fromButton = false, target = (form + 1) % shapes.length) {
    form = target;
    playhead = form * CHAPTER_SECONDS;
    manualStart.set(current);
    bloomAge = 0;
    buttonPulse = fromButton && !reduced;
    announce();
  }

  function resize(width: number, height: number) {
    const aspect = width / Math.max(height, 1);
    portrait = aspect < 0.8;
    camera.aspect = aspect;
    camera.position.set(0, 0.12, portrait ? 15.8 : 15.0);
    camera.lookAt(0, -0.7, 0);
    camera.updateProjectionMatrix();
    // The title and photo controls leave a shorter viewing area on compact phones.
    const compact = portrait && height <= 700;
    const scaleX = Math.min(.54, Math.max(.32, aspect / 1.13));
    root.scale.set(portrait ? scaleX : .88, compact ? .53 : portrait ? .63 : .90, 1);
    root.position.set(portrait ? 0 : 2.15, compact ? -1.27 : portrait ? -1.85 : -.30, 0);
    aura.scale.x = root.scale.x;
  }

  function update(t: number, dt: number, input: SceneInput) {
    if (disposed) return;
    const step = Math.min(Math.max(dt || 0, 0), 0.05);
    reduced = !!input.reducedMotion;
    if (input.pressed || (input.down && !wasDown)) {
      report('正在收拢 · 松开，唤醒下一种生命形态');
    }
    if (input.released && (wasDown || input.pressed)) transform();
    wasDown = !!input.down;
    if (!reduced) { time += step; bloomAge += step; }
    const ease = reduced ? 1 : 1 - Math.exp(-step * 5.2);
    const pulse = buttonPulse ? Math.sin(Math.min(1, bloomAge / .9) * Math.PI) ** 2 * .72 : 0;
    charge += ((input.down ? 1 : pulse) - charge) * (reduced ? 1 : 1 - Math.exp(-step * (input.down ? 6.8 : 4.5)));
    steerX += ((reduced ? 0 : input.x || 0) - steerX) * ease;
    steerY += ((reduced ? 0 : input.y || 0) - steerY) * ease;
    if (!reduced && !input.down) playhead = (playhead + step) % CYCLE_SECONDS;
    const chapter = chapterAt(playhead);
    if (form !== chapter.from) { form = chapter.from; announce(); }
    const manual = !reduced && bloomAge < 1.6;
    const from = manual ? manualStart : shapes[form];
    const to = shapes[reduced || manual ? form : chapter.to];
    const blend = reduced ? 0 : manual ? smoothStep(bloomAge / 1.6) : chapter.mix;
    const phase = reduced ? 0 : chapterAt(time).phase;
    const activity = motion[form] + (motion[chapter.to] - motion[form]) * chapter.mix;
    const breathing = reduced ? 1 : 1 + Math.sin(phase * 23) * 0.018;
    const burst = reduced ? 0 : Math.sin(Math.min(bloomAge / 1.6, 1) * Math.PI) ** 2;
    const beat = playhead % CHAPTER_SECONDS;
    const reveal = reduced || manual || input.down ? 1 : 1 - smoothStep((beat - 1.6) / 2.1) * smoothStep((8 - beat) / 2.6);
    exposure.update(time, camera.aspect, Math.max(charge, burst), steerX, steerY, getQuality?.() === 'low', reveal,
      (Math.floor(time / CYCLE_SECONDS) * names.length + form) % textures.length);
    const orbit = reduced ? 0 : Math.sin(phase * 6);
    camera.position.set(orbit * (portrait ? .35 : 1.45), .12 + orbit * .48,
      (portrait ? 15.8 : 15) + (1 - reveal) * 3 - charge * 1.7 - orbit * .65);
    camera.lookAt(0, -.7, 0);
    const contraction = (.28 + .72 * reveal) * (1 - charge * 0.86) * breathing * (1 + burst * .14);
    root.rotation.y = (portrait ? 0.12 : -0.18) + steerX * (portrait ? 0.18 : 0.28) + Math.sin(phase * 4) * .12;
    root.rotation.x = 0.06 - steerY * 0.12;
    root.rotation.z = (portrait ? -0.055 : 0.12) - steerX * 0.06 + Math.sin(phase * 5) * activity * .23;
    root.position.x = (portrait ? 0 : 2.15) + steerX * 0.25;
    auraMaterial.uniforms.energy.value = charge + burst + (reduced ? 0 : (.5 - .5 * Math.cos(phase * 9)) * activity);
    auraMaterial.uniforms.pulse.value = burst;
    auraMaterial.uniforms.radius.value = .09 + Math.min(bloomAge, 1.6) * .13;
    aura.position.x = root.position.x;
    aura.position.y = root.position.y;
    lineMaterial.opacity = .3 + charge * .22 + burst * .22;

    for (let i = 0; i < COUNT; i++) {
      const k = i * STRIDE;
      const v = i < BODY ? Math.floor(i / COLS) / (ROWS - 1) : ((i - BODY) % STEPS) / (STEPS - 1);
      // Stagger inside the common transition window, so every layer still meets the loop seam.
      const layeredBlend = smoothStep((blend - v * .16) / (1 - v * .16));
      for (let j = 0; j < STRIDE; j++) {
        const start = from[k + j];
        let delta = to[k + j] - start;
        if (j >= 3 && j <= 5) delta -= TAU * Math.round(delta / TAU);
        current[k + j] = start + delta * layeredBlend;
      }
      const u = i < BODY ? (i % COLS) / (COLS - 1) * 2 - 1 : (Math.floor((i - BODY) / STEPS) - 3) / 3;
      const tissue = i < BODY ? 0.11 : 0.24 * v;
      const wave = reduced ? 0 : Math.sin(phase * 31 + v * 5 + u * 2.2) * tissue
        + Math.sin(phase * 11 + v * 7 - u * 2) * activity * (.35 + .65 * v);
      let x = current[k], y = current[k + 1], z = current[k + 2];
      x *= 1 + Math.sin(phase * 7) * activity * .14;
      if (i < BODY) { y += wave * Math.abs(u); z += wave * 1.45; }
      else { x += wave; z += wave * 0.8; }
      const release = reduced ? 0 : Math.sin(Math.PI * Math.max(0, Math.min(1, (bloomAge - v * .35) / 1.15))) ** 2;
      x *= 1 + release * .16;
      y += (v - .5) * release * .8;
      z += release * Math.sin(u * 3 + v * 2) * .55;
      // A hold pulls every part into the same knot; release sends a coherent pulse through it.
      const swirl = charge * (0.7 + v * 0.65);
      const cs = Math.cos(swirl), sn = Math.sin(swirl);
      const xx = (x * cs - y * sn) * contraction + steerX * charge * 1.65;
      const yy = (x * sn + y * cs) * contraction + steerY * charge * 1.6;
      const zz = z * contraction + charge * Math.sin(i * 0.55) * 0.30;
      dummy.position.set(xx, yy, zz);
      dummy.rotation.set(current[k + 3] + wave * 0.22, current[k + 4], current[k + 5] + swirl);
      const cellScale = (.2 + .8 * reveal) * (1 - charge * 0.49) * (1 + burst * 0.20);
      dummy.scale.set(current[k + 6] * cellScale, current[k + 7] * cellScale, 1);
      dummy.updateMatrix();
      photos.setMatrix(i, dummy.matrix);
      const light = lights[i] * (1 + release * .18);
      tint.setRGB(light * .96, light * .985, light);
      photos.setColor(i, tint);
      const p = i * 3;
      rendered[p] = xx; rendered[p + 1] = yy; rendered[p + 2] = zz + 0.025;
    }
    photos.flush();
    for (let i = 0; i < linePairs.length; i++) {
      const source = linePairs[i] * 3, dest = i * 3;
      linePositions[dest] = rendered[source];
      linePositions[dest + 1] = rendered[source + 1];
      linePositions[dest + 2] = rendered[source + 2];
      const glow = reduced ? .45 : .28 + .72 * Math.max(0, Math.cos(i * .12 - phase * 28)) ** 8;
      lineColors[dest] = glow * .7; lineColors[dest + 1] = glow * .9; lineColors[dest + 2] = glow;
    }
    lineGeometry.attributes.position.needsUpdate = true;
    lineGeometry.attributes.color.needsUpdate = true;
    for (let i = 0; i < trails.count; i++) {
      const angle = i * 2.399963, lane = (i % 7) / 6;
      const r = .65 + Math.min(bloomAge, 1.6) * (2.2 + lane * 1.8);
      const length = (.16 + burst * .85) * (portrait || getQuality?.() === 'low' ? .6 : 1);
      const z = Math.sin(i * 1.7) * 1.5;
      const k = i * 6, cs = Math.cos(angle), sn = Math.sin(angle);
      trails.positions[k] = cs * (r - length); trails.positions[k + 1] = sn * (r - length) * .7; trails.positions[k + 2] = z;
      trails.positions[k + 3] = cs * r; trails.positions[k + 4] = sn * r * .7; trails.positions[k + 5] = z + length * .3;
    }
    trails.commit(burst, reduced);
  }

  resize(1024, 700);
  announce();
  return {
    update,
    resize,
    chapters: names,
    getChapter: () => form,
    seekChapter(index) { transform(true, index); },
    action(name) {
      if (name === 'primary' || name === 'secondary') transform(true);
      if (name === 'reset') {
        form = 0; charge = 0; wasDown = false; time = 0; playhead = 0; bloomAge = 100; buttonPulse = false;
        steerX = 0; steerY = 0; current.set(shapes[0]);
        announce();
      }
    },
    refreshTextures() { photos.refreshTextures(); },
    dispose() {
      exposure.dispose();
      disposed = true;
      scene.remove(root, aura, dust);
      photos.dispose(); lineGeometry.dispose(); lineMaterial.dispose();
      trails.dispose();
      auraGeometry.dispose(); auraMaterial.dispose(); dustGeometry.dispose(); dustMaterial.dispose();
    }
  };
}

