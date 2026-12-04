import type * as Three from 'three'
import type { SceneContext, SceneInput, MemoryScene } from './types'

// A photographic organism. All artwork remains one connected, breathing gesture.
export function createMemoryLife({ THREE, scene, camera, makePhotos, report }: SceneContext): MemoryScene {
  const COLS = 30, ROWS = 21, BODY = COLS * ROWS, STREAMS = 7, STEPS = 30;
  const COUNT = BODY + STREAMS * STEPS, STRIDE = 8;
  const names = ['光翼', '深海之心', '旋生'];
  const root = new THREE.Group();
  root.name = 'memory-life';
  scene.add(root);
  scene.background = new THREE.Color('#060a11');
  scene.fog = new THREE.Fog('#060a11', 23, 54);
  camera.fov = 45;
  camera.near = 0.1;
  camera.far = 100;
  const photos = makePhotos(COUNT, 1, 1);
  root.add(photos.group);
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  const TAU = Math.PI * 2;
  const hash = (n: number) => { const x = Math.sin(n * 78.233 + 19.19) * 43758.5453; return x - Math.floor(x); };
  const shapes = [new Float32Array(COUNT * STRIDE), new Float32Array(COUNT * STRIDE), new Float32Array(COUNT * STRIDE)];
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
    const light = 0.58 + hash(i + 3) * 0.42;
    tint.setRGB(light * 0.96, light * 0.985, light);
    photos.setColor(i, tint);
  }

  const current = new Float32Array(shapes[0]);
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
  const lineGeometry = new THREE.BufferGeometry();
  lineGeometry.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
  const lineMaterial = new THREE.LineBasicMaterial({ color: '#b6d8e8', transparent: true, opacity: 0.18, depthWrite: false });
  const threads = new THREE.LineSegments(lineGeometry, lineMaterial);
  threads.frustumCulled = false;
  root.add(threads);

  const auraGeometry = new THREE.PlaneGeometry(22, 19);
  const auraMaterial = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { energy: { value: 0 } },
    vertexShader: 'varying vec2 uvv; void main(){ uvv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'varying vec2 uvv; uniform float energy; void main(){ vec2 p=(uvv-.5)*vec2(1.,1.1); float g=exp(-dot(p,p)*21.); float h=exp(-dot(p,p)*70.); gl_FragColor=vec4(vec3(.045,.12,.20)*g+vec3(.04,.12,.19)*h*energy,g*.45); }'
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

  let form = 0, charge = 0, wasDown = false, reduced = false, time = 0;
  let bloomAge = 100, steerX = 0, steerY = 0, portrait = false;
  let forceSnap = false, disposed = false;
  const announce = () => report(`${String(form + 1).padStart(2, '0')} / ${names[form]} · 长按收拢，松手蜕变`);
  function transform(fromButton = false) {
    form = (form + 1) % shapes.length;
    bloomAge = 0;
    if (fromButton) charge = reduced ? 0 : 0.92;
    if (reduced) forceSnap = true;
    announce();
  }

  function resize(width: number, height: number) {
    const aspect = width / Math.max(height, 1);
    portrait = aspect < 0.8;
    camera.aspect = aspect;
    camera.position.set(0, 0.12, portrait ? 15.8 : 15.0);
    camera.lookAt(0, -0.7, 0);
    camera.updateProjectionMatrix();
    root.scale.set(portrait ? Math.max(0.42, aspect / 1.06) : 0.88, portrait ? 0.67 : 0.90, 1);
    root.position.set(portrait ? 0 : 2.15, portrait ? -1.85 : -0.30, 0);
    aura.scale.x = root.scale.x;
  }

  function update(t: number, dt: number, input: SceneInput) {
    if (disposed) return;
    const step = Math.min(Math.max(dt || 0, 0), 0.05);
    reduced = !!input.reducedMotion;
    if (input.pressed || (input.down && !wasDown)) {
      report('正在收拢 · 松开，唤醒下一种生命形态');
    }
    if ((input.released || (!input.down && wasDown)) && wasDown) transform();
    wasDown = !!input.down;
    if (!reduced) { time += step; bloomAge += step; }
    const ease = reduced ? 1 : 1 - Math.exp(-step * 5.2);
    charge += ((input.down ? 1 : 0) - charge) * (reduced ? 1 : 1 - Math.exp(-step * (input.down ? 6.8 : 4.5)));
    steerX += ((input.x || 0) - steerX) * ease;
    steerY += ((input.y || 0) - steerY) * ease;
    const morph = forceSnap || reduced ? 1 : 1 - Math.exp(-step * 3.8);
    forceSnap = false;
    const target = shapes[form];
    const breathing = reduced ? 1 : 1 + Math.sin(time * 1.55) * 0.018;
    const burst = reduced ? 0 : Math.sin(Math.min(bloomAge, 1.25) * Math.PI / 1.25) * Math.exp(-bloomAge * 0.72) * 0.40;
    const contraction = (1 - charge * 0.86) * breathing * (1 + burst);
    const waveTime = reduced ? 0 : time;
    root.rotation.y = (portrait ? 0.12 : -0.18) + steerX * (portrait ? 0.18 : 0.28) + (reduced ? 0 : Math.sin(time * 0.24) * 0.065);
    root.rotation.x = 0.06 - steerY * 0.12;
    root.rotation.z = (portrait ? -0.055 : 0.12) - steerX * 0.06 + (form === 2 && !reduced ? Math.sin(time * 0.35) * 0.12 : 0);
    root.position.x = (portrait ? 0 : 2.15) + steerX * 0.25;
    auraMaterial.uniforms.energy.value = charge + burst;
    lineMaterial.opacity = form === 2 ? 0.055 : 0.17 + charge * 0.17;

    for (let i = 0; i < COUNT; i++) {
      const k = i * STRIDE;
      for (let j = 0; j < STRIDE; j++) {
        let delta = target[k + j] - current[k + j];
        if (j >= 3 && j <= 5) delta = Math.atan2(Math.sin(delta), Math.cos(delta));
        current[k + j] += delta * morph;
      }
      const v = i < BODY ? Math.floor(i / COLS) / (ROWS - 1) : ((i - BODY) % STEPS) / (STEPS - 1);
      const u = i < BODY ? (i % COLS) / (COLS - 1) * 2 - 1 : (Math.floor((i - BODY) / STEPS) - 3) / 3;
      const tissue = i < BODY ? 0.11 : 0.24 * v;
      const wave = reduced ? 0 : Math.sin(waveTime * 1.85 + v * 5.0 + u * 2.2) * tissue;
      let x = current[k], y = current[k + 1], z = current[k + 2];
      if (i < BODY) { y += wave * Math.abs(u); z += wave * 1.45; }
      else { x += wave; z += wave * 0.8; }
      // A hold pulls every part into the same knot; release sends a coherent pulse through it.
      const swirl = charge * (0.7 + v * 0.65);
      const cs = Math.cos(swirl), sn = Math.sin(swirl);
      const xx = (x * cs - y * sn) * contraction + steerX * charge * 1.65;
      const yy = (x * sn + y * cs) * contraction + steerY * charge * 1.6;
      const zz = z * contraction + charge * Math.sin(i * 0.55) * 0.30;
      dummy.position.set(xx, yy, zz);
      dummy.rotation.set(current[k + 3] + wave * 0.22, current[k + 4], current[k + 5] + swirl);
      const cellScale = (1 - charge * 0.49) * (1 + burst * 0.20);
      dummy.scale.set(current[k + 6] * cellScale, current[k + 7] * cellScale, 1);
      dummy.updateMatrix();
      photos.setMatrix(i, dummy.matrix);
      const p = i * 3;
      rendered[p] = xx; rendered[p + 1] = yy; rendered[p + 2] = zz + 0.025;
    }
    photos.flush();
    for (let i = 0; i < linePairs.length; i++) {
      const source = linePairs[i] * 3, dest = i * 3;
      linePositions[dest] = rendered[source];
      linePositions[dest + 1] = rendered[source + 1];
      linePositions[dest + 2] = rendered[source + 2];
    }
    lineGeometry.attributes.position.needsUpdate = true;
  }

  resize(1024, 700);
  announce();
  return {
    update,
    resize,
    action(name) {
      if (name === 'primary' || name === 'secondary') transform(true);
      if (name === 'reset') {
        form = 0; charge = 0; wasDown = false; time = 0; bloomAge = 100;
        steerX = 0; steerY = 0; current.set(shapes[0]); forceSnap = true;
        announce();
      }
    },
    refreshTextures() { photos.refreshTextures(); },
    dispose() {
      disposed = true;
      scene.remove(root, aura, dust);
      photos.dispose(); lineGeometry.dispose(); lineMaterial.dispose();
      auraGeometry.dispose(); auraMaterial.dispose(); dustGeometry.dispose(); dustMaterial.dispose();
    }
  };
}

