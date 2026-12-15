import { createExposure } from './Exposure'
import type * as Three from 'three'
import type { SceneContext, SceneInput, MemoryScene } from './types'
import { CHAPTER_SECONDS, chapterAt, smoothStep } from './chapterTiming'
import { createEffectTrails } from './EffectTrails'

export function createPhotoSymphony({ THREE, scene, camera, textures, makePhotos, report, getQuality }: SceneContext): MemoryScene {
  const TAU = Math.PI * 2;
  const BASE = 624;
  const TRAIL = 216;
  const chapters = ['舒展丝带', '对向双流', '环形合奏', '编织波面', '螺旋高潮', '散落归位'];
  const accents = [.22, .38, .16, .6, .44, .75];
  const root = new THREE.Group();
  root.name = 'photo-symphony';
  scene.add(root);
  const exposure = createExposure(scene, 2, textures);
  scene.background = new THREE.Color('#120b27');
  scene.fog = new THREE.FogExp2('#120b27', 0.018);

  const photos = makePhotos(BASE + TRAIL, 0.67, 0.26);
  root.add(photos.group);
  const trails = createEffectTrails(root, '#ffcae8', getQuality);
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  const palette = [new THREE.Color('#ffd6b6'), new THREE.Color('#e8d2ff'), new THREE.Color('#b4dcff')];
  const nodes = new Float32Array(TRAIL * 7);
  let head = 0;
  let nodeCount = 0;
  let stroke = 0;
  let drawing = false;
  let lastX = 0;
  let lastY = 0;
  let time = 0;
  let announcedChapter = 0;
  let chord = 0;
  let chordAge = 20;
  let score = 0;
  let reduced = false;
  let mobile = false;
  let viewW = 20;
  let viewH = 14;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let hand = 0, handX = 0, handY = 0, burstX = 0, burstY = 0;

  const linePositions = new Float32Array(1500 * 6);
  const lineColors = new Float32Array(1500 * 6);
  const lineGeometry = new THREE.BufferGeometry();
  lineGeometry.setAttribute('position', new THREE.BufferAttribute(linePositions, 3).setUsage(THREE.DynamicDrawUsage));
  lineGeometry.setAttribute('color', new THREE.BufferAttribute(lineColors, 3).setUsage(THREE.DynamicDrawUsage));
  const lineMaterial = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false });
  const lines = new THREE.LineSegments(lineGeometry, lineMaterial);
  lines.frustumCulled = false;
  root.add(lines);
  let lineCount = 0;

  const glowGeometry = new THREE.PlaneGeometry(29, 17);
  const glowMaterial = new THREE.ShaderMaterial({
    uniforms: { uChord: { value: 0 }, uPhase: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader: `varying vec2 vUv; uniform float uChord, uPhase;
      void main(){
        vec2 p=(vUv-.5)*vec2(1.6,1.0);
        float violet=exp(-dot(p-vec2(-.17,.02),p-vec2(-.17,.02))*13.0);
        float rose=exp(-dot(p-vec2(.25,-.06),p-vec2(.25,-.06))*25.0);
        float flow=exp(-pow((p.y-sin(p.x*6.+uPhase)*.10)*11.,2.))*exp(-p.x*p.x*6.);
        vec3 c=vec3(.24,.055,.52)*violet+vec3(.38,.07,.18)*rose+vec3(.10,.07,.22)*flow;
        gl_FragColor=vec4(c*(.44+uChord*.28),max(violet,rose)*.75);
      }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false
  });
  const glow = new THREE.Mesh(glowGeometry, glowMaterial);
  glow.position.z = -6;
  root.add(glow);

  const dustPositions = new Float32Array(180 * 3);
  const dustColors = new Float32Array(180 * 3);
  for (let i = 0; i < 180; i++) {
    const seed = Math.sin(i * 127.1 + 43.7) * 43758.5453;
    const a = (seed - Math.floor(seed)) * TAU;
    const r = 4 + ((i * 0.61803398875) % 1) * 6.5;
    dustPositions[i * 3] = Math.cos(a) * r;
    dustPositions[i * 3 + 1] = Math.sin(a) * r * 0.55;
    dustPositions[i * 3 + 2] = Math.sin(i * 14.3) * 3 - 1;
    dustColors[i * 3] = 0.35 + (i % 3) * 0.16;
    dustColors[i * 3 + 1] = 0.23 + (i % 4) * 0.09;
    dustColors[i * 3 + 2] = 0.56;
  }
  const dustGeometry = new THREE.BufferGeometry();
  dustGeometry.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  dustGeometry.setAttribute('color', new THREE.BufferAttribute(dustColors, 3));
  const dustMaterial = new THREE.PointsMaterial({ size: 0.035, vertexColors: true, transparent: true, opacity: 0.62, blending: THREE.AdditiveBlending, depthWrite: false });
  const dust = new THREE.Points(dustGeometry, dustMaterial);
  root.add(dust);

  function line(x1: number, y1: number, z1: number, x2: number, y2: number, z2: number, r: number, g: number, b: number, strength: number) {
    const k = lineCount++ * 6;
    linePositions[k] = x1; linePositions[k + 1] = y1; linePositions[k + 2] = z1;
    linePositions[k + 3] = x2; linePositions[k + 4] = y2; linePositions[k + 5] = z2;
    lineColors[k] = lineColors[k + 3] = r * strength;
    lineColors[k + 1] = lineColors[k + 4] = g * strength;
    lineColors[k + 2] = lineColors[k + 5] = b * strength;
  }

  const POINTS = BASE + 3 * 2 * 101;
  const poses = chapters.map(() => new Float32Array(POINTS * 6));
  const angles = new Float32Array(POINTS);
  const bands = new Uint8Array(POINTS);
  const center = new THREE.Vector3(), tangent = new THREE.Vector3();
  function path(form: number, a: number, band: number, out: Three.Vector3) {
    const lane = band - 1;
    switch (form) {
      case 0: return out.set(6.8 * Math.sin(a) * (1 - band * .115),
        (2.32 + band * .2) * Math.sin(2 * a + band * .19) + lane * .42,
        (2.2 - band * .34) * Math.cos(a) + lane * .56);
      case 1: {
        const side = band === 1 ? -1 : 1;
        return out.set(Math.sin(a * side) * (6.2 - band * .28), (Math.cos(a) * 1.18 + 1.1) * side + lane * .6,
          Math.sin(a * 2 + band) * 1.4 + lane * .7);
      }
      case 2: {
        const r = 1 - band * .19;
        return out.set(Math.cos(a) * 5.8 * r, Math.sin(a) * 3.45 * r, Math.sin(a + band * .5) * 1.5 + lane * .6);
      }
      case 3: return out.set(Math.sin(a) * (6.15 - band * .27), Math.cos(a * 3 + band * 1.5) * 1.4 + lane * 1.3,
        Math.sin(a * 3 + band * 1.5) * 1.8 + Math.cos(a) * 1.15);
      case 4: {
        const x = (a / TAU - .5) * 11.8;
        const turn = a * 2.5 + band * TAU / 3;
        return out.set(x, 2.1 * Math.sin(turn) + x * .26, 2.55 * Math.cos(turn));
      }
      default: {
        const spin = a + band * TAU / 3;
        const r = 2.2 + 2.65 * (.5 + .5 * Math.cos(a)) + .52 * Math.sin(a * 7);
        return out.set(Math.cos(spin) * r * 1.22, Math.sin(spin) * r * .65,
          2.8 * Math.sin(a * 2 + band) + .45 * Math.cos(a * 11));
      }
    }
  }

  // Cache both the photo poses and the matching contours, so new chapters do not add geometry.
  function prepare(i: number, a: number, band: number, edge: number) {
    angles[i] = a; bands[i] = band;
    const k = i * 6;
    for (let form = 0; form < poses.length; form++) {
      path(form, a, band, center);
      path(form, a + .001, band, tangent).sub(center);
      const heading = Math.atan2(tangent.y, tangent.x);
      const twist = .5 * Math.cos(a + band * .8 + form * .7);
      const across = edge * Math.cos(twist);
      poses[form].set([
        center.x - Math.sin(heading) * across, center.y + Math.cos(heading) * across,
        center.z + edge * Math.sin(twist), twist, -Math.atan2(tangent.z, Math.hypot(tangent.x, tangent.y)), heading
      ], k);
    }
  }
  for (let i = 0; i < BASE; i++) {
    const row = i % 4;
    prepare(i, Math.floor((i % 208) / 4) / 52 * TAU + row * .006, Math.floor(i / 208), (row - 1.5) * .245);
  }
  for (let edge = 0; edge < 6; edge++) {
    for (let j = 0; j <= 100; j++) prepare(BASE + edge * 101 + j, j / 100 * TAU, Math.floor(edge / 2), (edge % 2 ? 1 : -1) * .58);
  }

  const p = new Float64Array(6);
  function curve(i: number, chapter: ReturnType<typeof chapterAt>, pulse: number) {
    const { from, to, mix, phase } = chapter;
    const a = angles[i], band = bands[i], k = i * 6;
    for (let j = 0; j < 6; j++) {
      const first = poses[from][k + j];
      let delta = poses[to][k + j] - first;
      if (j >= 3) delta -= TAU * Math.round(delta / TAU);
      p[j] = first + delta * (reduced ? 0 : mix);
    }
    if (reduced) return;
    const ripple = pulse * Math.sin(a * 3 - chordAge * 4.4 + band * 1.3);
    const distance = Math.atan2(Math.sin(a - chordAge * 5 + band * .45), Math.cos(a - chordAge * 5 + band * .45));
    const wavefront = pulse * Math.exp(-distance * distance * 3);
    const drift = Math.sin(phase * 13 + a * 2 + band);
    const amount = .32 + accents[from] + (accents[to] - accents[from]) * mix;
    p[0] += ripple * Math.sin(a) * .7 + Math.sin(phase * 6) * p[0] * amount * .12;
    p[1] += drift * amount + ripple * .52;
    p[2] += Math.cos(phase * 19 - a * 3) * amount + ripple * 1.4 + wavefront * .65;
    p[3] += drift * .13 + wavefront * .25;
    const dx = handX - p[0], dy = handY - p[1];
    const pull = hand * Math.exp(-(dx * dx + dy * dy) / 8);
    p[0] += dx * pull * .12; p[1] += dy * pull * .12; p[2] += pull * .8;
  }

  function addNode(x: number, y: number, angle: number, z: number, strength = 1) {
    const k = head * 7;
    nodes[k] = x; nodes[k + 1] = y; nodes[k + 2] = z;
    nodes[k + 3] = angle; nodes[k + 4] = time;
    nodes[k + 5] = stroke; nodes[k + 6] = strength;
    head = (head + 1) % TRAIL;
    nodeCount = Math.min(TRAIL, nodeCount + 1);
  }

  function localPointer(x: number, y: number) {
    const perspective = (camera.position.z - 2.6 * root.scale.z) / camera.position.z;
    const px = x * viewW * 0.5 * perspective - root.position.x;
    const py = y * viewH * 0.5 * perspective - root.position.y;
    const c = Math.cos(root.rotation.z), s = Math.sin(root.rotation.z);
    lastPointerX = (px * c + py * s) / root.scale.x;
    lastPointerY = (-px * s + py * c) / root.scale.y;
  }

  // Each gesture strikes a three-note chord. Prints leave the ribbon in
  // succession and settle back into it, upright even on the portrait stage.
  const noteGeometry = new THREE.PlaneGeometry(1, 1);
  const notes = Array.from({ length: Math.min(3, textures.length) }, () => {
    const face = new THREE.Mesh(noteGeometry, new THREE.MeshBasicMaterial({
      map: textures[0], transparent: true, depthWrite: false, toneMapped: false, fog: false
    }));
    face.frustumCulled = false;
    face.visible = false;
    scene.add(face);
    return face;
  });
  function renderNotes() {
    const solo = mobile || notes.length === 1;
    const beat = time % CHAPTER_SECONDS;
    const age = stroke && chordAge <= beat ? chordAge : beat - 3;
    for (let i = 0; i < notes.length; i++) {
      const note = notes[i];
      const lane = solo ? 0 : i - (notes.length - 1) / 2;
      const t = age - i * .24;
      const envelope = smoothStep(t / .85) * smoothStep((3.8 - t) / .92);
      note.visible = true;
      if ((solo && i > 0) || envelope <= .002) {
        note.material.map = textures[0];
        note.scale.setScalar(0);
        note.material.opacity = 0;
        continue;
      }

      const texture = textures[(stroke + announcedChapter * 3 + i) % textures.length];
      const img = texture.image as { width?: number; height?: number } | undefined;
      const aspect = img?.height && img.width ? img.width / img.height : 1;
      const height = Math.min(solo ? 4.4 : 2.75, (solo ? Math.min(viewW * .53, 6.2) : 2.85) / aspect);
      const lift = envelope * (1 + .09 * Math.sin(t * 5) * Math.exp(-t));
      const spread = Math.min(3.14, viewW * .15);
      note.position.set(root.position.x + lane * spread * envelope,
        root.position.y + envelope * (.68 - lane * lane * .75) + Math.sin(t * 2) * .14, 1 + lift * 3.3);
      note.scale.set(height * aspect * lift, height * lift, 1);
      note.rotation.set((1 - envelope) * 1.1, -lane * .19, -lane * .085);
      note.material.map = texture;
      note.material.opacity = envelope;
    }
  }

  function render() {
    renderNotes();
    const pulse = reduced ? 0 : chord * (1 - smoothStep(chordAge / 1.6));
    const chapter = chapterAt(time);
    exposure.update(time, camera.aspect, pulse + hand * .45, handX / 6, handY / 5, getQuality?.() === 'low');
    const sway = reduced ? 0 : Math.sin(chapter.phase * 6);
    camera.position.y = sway * 1.2;
    camera.position.z = (mobile ? 23 : 17.4) - pulse * 1.45;
    camera.lookAt(0, 0, 0);
    lineCount = 0;
    for (let i = 0; i < BASE; i++) {
      const band = bands[i], a = angles[i];
      curve(i, chapter, pulse);
      dummy.position.set(p[0], p[1], p[2]);
      dummy.rotation.set(p[3], p[4], p[5], 'ZYX');
      const stitch = 0.96 + Math.sin(i * 7.31) * 0.055;
      dummy.scale.set(stitch * (1 + pulse * 0.13), stitch, 1);
      dummy.updateMatrix();
      photos.setMatrix(i, dummy.matrix);
      const glint = reduced ? 0 : Math.max(0, Math.cos(a - chapter.phase * 12 + band)) ** 12 * .12;
      tint.copy(palette[band]).multiplyScalar(0.78 + 0.17 * Math.cos(a) + glint + pulse * 0.18);
      photos.setColor(i, tint);
    }

    for (let edge = 0; edge < 6; edge++) {
      const start = BASE + edge * 101, band = bands[start];
      curve(start, chapter, pulse);
      let x = p[0], y = p[1], z = p[2];
      for (let j = 1; j <= 100; j++) {
        curve(start + j, chapter, pulse);
        const flow = reduced ? 0 : Math.max(0, Math.cos(j / 100 * TAU - chapter.phase * 12 + band)) ** 8;
        line(x, y, z, p[0], p[1], p[2], 0.9, 0.69 + band * 0.09, 0.67 + band * 0.14, .30 + flow * .45 + pulse * .2);
        x = p[0]; y = p[1]; z = p[2];
      }
    }

    let previousX = 0, previousY = 0, previousZ = 0, previousStroke = -1;
    for (let i = 0; i < TRAIL; i++) {
      if (i >= nodeCount) {
        dummy.position.set(0, 0, -40); dummy.scale.set(0, 0, 0); dummy.updateMatrix();
        photos.setMatrix(BASE + i, dummy.matrix);
        continue;
      }
      const index = (head - nodeCount + i + TRAIL) % TRAIL;
      const k = index * 7;
      const a = nodes[k + 3];
      const age = Math.max(0, time - nodes[k + 4]);
      const breath = Math.sin(age * 0.8 + i * 0.23) * (reduced ? 0 : 0.11);
      const x = nodes[k] - Math.sin(a) * breath;
      const y = nodes[k + 1] + Math.cos(a) * breath;
      const z = nodes[k + 2] + Math.sin(age * 0.7 + i * 0.15) * (reduced ? 0 : 0.17);
      dummy.position.set(x, y, z);
      dummy.rotation.set(0.3 * Math.sin(i * 0.13 + (reduced ? 0 : time * 0.3)), 0.15, a, 'ZYX');
      const width = nodes[k + 6];
      dummy.scale.set(0.56 * width, (1.1 + 0.4 * Math.sin(i * 0.2)) * width, 1);
      dummy.updateMatrix();
      photos.setMatrix(BASE + i, dummy.matrix);
      tint.setRGB(1.12, 0.84 + 0.12 * Math.sin(i * 0.12), 0.97);
      photos.setColor(BASE + i, tint);
      const tail = reduced ? 0 : 1 - smoothStep(age / 1.2);
      if (previousStroke === nodes[k + 5]) line(previousX, previousY, previousZ, x, y, z, 1, 0.8, 0.62, .65 + tail * .35);
      previousX = x; previousY = y; previousZ = z; previousStroke = nodes[k + 5];
    }

    if (pulse > 0.025) {
      for (let ring = 0; ring < 3; ring++) {
        const r = (reduced ? 4.4 : 1.2 + chordAge * 4.5) + ring * 0.38;
        const strength = pulse * (1 - ring * 0.2);
        let x = r, y = 0, z = 0;
        for (let i = 1; i <= 96; i++) {
          const a = i / 96 * TAU;
          const nx = Math.cos(a) * r;
          const ny = Math.sin(a) * r * 0.65;
          const nz = Math.sin(a) * 1.7;
          line(x, y, z, nx, ny, nz, 1, 0.76, 0.54 + ring * 0.14, strength);
          x = nx; y = ny; z = nz;
        }
      }
    }
    lineGeometry.setDrawRange(0, lineCount * 2);
    lineGeometry.attributes.position.needsUpdate = true;
    lineGeometry.attributes.color.needsUpdate = true;
    glowMaterial.uniforms.uChord.value = pulse;
    glowMaterial.uniforms.uPhase.value = reduced ? 0 : chapter.phase * 8;
    for (let i = 0; i < trails.count; i++) {
      const a = i * 2.399963 + chordAge * .25;
      const r = 1.2 + Math.min(chordAge, 1.6) * (2.1 + (i % 5) * .25);
      const length = (.18 + pulse * .5) * (mobile || getQuality?.() === 'low' ? .6 : 1);
      const k = i * 6, cs = Math.cos(a), sn = Math.sin(a), z = Math.sin(a * 3) * 1.4;
      trails.positions[k] = burstX + cs * (r - length); trails.positions[k + 1] = burstY + sn * (r - length) * .65; trails.positions[k + 2] = z;
      trails.positions[k + 3] = burstX + cs * r; trails.positions[k + 4] = burstY + sn * r * .65; trails.positions[k + 5] = z + .2;
    }
    trails.commit(pulse, reduced);
    dust.rotation.z = reduced ? 0 : Math.sin(chapter.phase) * .26;
    photos.flush();
  }

  function resize(w: number, h: number) {
    mobile = w / h < 0.85;
    camera.aspect = w / h;
    camera.position.set(0, 0, mobile ? 23 : 17.4);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    viewH = 2 * Math.tan(camera.fov * Math.PI / 360) * camera.position.z;
    viewW = viewH * camera.aspect;
    root.rotation.z = mobile ? Math.PI / 2 : -0.075;
    root.position.x = mobile ? 0 : 2.4;
    const compact = mobile && h <= 700;
    root.position.y = compact ? -1.15 : mobile ? -2.1 : -.8;
    root.scale.set(compact ? .37 : mobile ? .46 : .82, mobile ? .62 : .82, mobile ? .62 : .82);
  }

  function action(name: string) {
    if (name === 'reset') {
      head = nodeCount = stroke = score = announcedChapter = 0;
      chord = 0; chordAge = 20; time = 0; drawing = false; hand = handX = handY = burstX = burstY = 0;
      report('乐谱已重置。拖动，在照片之间写下新的轨迹。');
      return;
    }
    if (name === 'primary' || name === 'secondary') {
      chord = 1.3;
      burstX = burstY = 0;
      chordAge = reduced ? 0.8 : 0;
      score = (score + 1) % 16;
      stroke++;
      // A keyboard chord also leaves a new, permanent phrase in the score.
      const offset = score * 0.7;
      for (let i = 0; i < 42; i++) {
        const a = i / 41 * Math.PI * 1.65 + offset;
        const r = 2.1 + i / 41 * 2.7;
        const x = Math.cos(a) * r;
        const y = Math.sin(a) * r * 0.58;
        const angle = Math.atan2(Math.cos(a) * 0.58, -Math.sin(a));
        addNode(x, y, angle, 2.4 + Math.sin(a * 2) * 0.55, 1.1);
      }
      report('新的和弦已留下。继续拖动，把你的笔迹编进这段交响。');
    }
  }

  resize(1024, 700);
  return {
    chapters,
    getChapter: () => announcedChapter,
    seekChapter(index) {
      time = index * CHAPTER_SECONDS;
      announcedChapter = index;
      report(chapters[index] + ' · 拖动留下笔迹');
      render();
    },
    update(_t, dt, input) {
      reduced = !!input.reducedMotion;
      if (!reduced) {
        time += Math.min(dt, 0.05); chordAge += Math.min(dt, 0.05);
        const { from } = chapterAt(time);
        if (from !== announcedChapter) {
          announcedChapter = from;
          report(chapters[from] + ' · 拖动留下笔迹');
        }
      }
      localPointer(input.x || 0, input.y || 0);
      // Hover can move while paused; the residual deformation must keep its last playing pose.
      if (dt > 0) { handX = lastPointerX; handY = lastPointerY; }
      hand += ((input.down && !reduced ? 1 : 0) - hand) * (reduced ? 1 : 1 - Math.exp(-Math.max(0, dt) * 7));
      if (input.pressed || (input.down && !drawing)) {
        drawing = true; stroke++;
        lastX = lastPointerX; lastY = lastPointerY;
        addNode(lastX, lastY, 0, 2.8, 1);
        chord = Math.max(chord, 0.32); chordAge = 0;
        burstX = lastX; burstY = lastY;
      }
      if (input.down && drawing) {
        const dx = lastPointerX - lastX, dy = lastPointerY - lastY;
        const distance = Math.hypot(dx, dy);
        if (distance > 0.13) {
          const steps = Math.min(18, Math.ceil(distance / 0.19));
          const angle = Math.atan2(dy, dx);
          for (let j = 1; j <= steps; j++) {
            const amount = j / steps;
            addNode(lastX + dx * amount, lastY + dy * amount, angle, 2.4 + 0.35 * Math.sin(stroke + nodeCount * 0.04), 0.9 + Math.min(input.speed || 0, 2) * 0.2);
          }
          lastX = lastPointerX; lastY = lastPointerY;
        }
      }
      if (input.released || (!input.down && drawing)) {
        drawing = false;
        report('这道笔迹已留在空间里。继续书写，或按下演奏，让整组照片一起回应。');
      }
      render();
    },
    resize,
    action,
    refreshTextures() { photos.refreshTextures(); },
    dispose() {
      exposure.dispose();
      scene.remove(root);
      for (const note of notes) { note.removeFromParent(); note.material.dispose(); }
      noteGeometry.dispose();
      photos.dispose();
      trails.dispose();
      lineGeometry.dispose(); lineMaterial.dispose();
      glowGeometry.dispose(); glowMaterial.dispose();
      dustGeometry.dispose(); dustMaterial.dispose();
    }
  };
}
