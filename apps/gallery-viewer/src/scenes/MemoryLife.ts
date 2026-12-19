import { createLightwingPrologue } from './LightwingPrologue'
import { createWingAnatomy, readWingEvidence } from './WingAnatomy'
import { createExposure, stageFrame } from './Exposure'
import { createFilaments } from './Filaments'
import { createFocalPrint } from './FocalPrint'
import type * as Three from 'three'
import type { InspectionLayer, SceneContext, SceneInput, MemoryScene, WingContour } from './types'
import { CHAPTER_SECONDS, CYCLE_SECONDS, chapterAt, smoothStep } from './chapterTiming'
import { createEffectTrails } from './EffectTrails'
import { createWingTouch } from './wingTouch'
import { createWingActions } from './wingActions'
import { DEFAULT_WING_STUDY, type WingStudy } from './wingStudy'
import { emptySceneInput } from './types'

// A photographic organism. All artwork remains one connected, breathing gesture.
export function createMemoryLife({ THREE, scene, camera, textures, makePhotos, report, getQuality, onIndex, onIntroComplete, allowFocalPrint = true, lifeComposition = 'cycle' }: SceneContext,
  study?: Required<WingStudy>, readContour?: () => WingContour | undefined): MemoryScene {
  const COLS = 30, ROWS = 21, BODY = COLS * ROWS, STREAMS = 7, STEPS = 30;
  const COUNT = BODY + STREAMS * STEPS, STRIDE = 8;
  const wingOnly = lifeComposition === 'wing';
  const actions = wingOnly && !study ? createWingActions(COLS) : undefined;
  const pose = actions?.current;
  const names = wingOnly ? ['光翼'] : ['光翼', '深海之心', '旋生', '花冠绽放', '双螺旋', '星群聚合'];
  const root = new THREE.Group();
  root.name = 'memory-life';
  scene.add(root);
  const exposure = createExposure(scene, 'life');
  const print = allowFocalPrint ? createFocalPrint(scene, camera) : undefined;
  // Only the disposable study has a color transform. Its membrane, particles
  // and seven photo batches share this uniform, leaving the sky untouched.
  const grade = study ? new THREE.Matrix3() : undefined;
  const filaments = createFilaments(root, ROWS + STREAMS, COLS, wingOnly ? 'wing' : 'life', ROWS, grade);
  const touch = actions ? createWingTouch(root, camera, filaments.path.image.data!,
    filaments.surface.geometry.getIndex()!, BODY, COLS) : undefined;
  let selected = 0, focusTime = 0, immersive = false;
  let frame = stageFrame(1024, 700, immersive);
  let viewportWidth = 1024, viewportHeight = 700;
  scene.background = new THREE.Color('#060a11');
  scene.fog = new THREE.Fog('#060a11', 23, 54);
  camera.fov = 45;
  camera.near = 0.1;
  camera.far = 100;
  const photos = makePhotos(COUNT, 1, 1, wingOnly ? 'wing' : 'scale', grade);
  photos.group.name = "wing-instances";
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

  // A swallowtail in flight. Each spoke runs from the thorax to the
  // scalloped trailing edge, with a longer tail on each hindwing.
  const outline = new THREE.SplineCurve((wingOnly ? [
    [.74,1.52], [2.72,3.15], [5.56,3.94], [5.1,2.17], [4.28,.86], [2.32,.03],
    [3.87,-.74], [3.48,-2.05], [2.35,-2.64], [1.85,-3.97], [.98,-2.24], [.29,-1.36]
  ] : [
    [1.15,2.28], [3.1,3.33], [5.52,3.86], [5.28,2.32], [4.33,.98], [2.64,.04],
    [3.9,-.55], [3.74,-1.86], [2.54,-2.65], [1.98,-3.96], [1.24,-2.41], [.46,-1.73]
  ]).map(([x,y]) => new THREE.Vector2(x,y)));
  let offsets: WingContour['offsets'] | undefined;
  function seedAnchor(i: number) {
    const size = 0.73 + hash(i + 41) * 0.52;
    const light = 0.58 + hash(i + 3) * 0.42;
    lights[i] = light;
    tint.setRGB(light * 0.96, light * 0.985, light);
    photos.setColor(i, tint);
    if (i < BODY) {
      const gridU = (i % COLS) / (COLS - 1) * 2 - 1;
      const gridV = Math.floor(i / COLS) / (ROWS - 1);
      const u = gridU + (hash(i + 900) - 0.5) * 0.054 * (1 - Math.abs(gridU));
      const v = gridV + (hash(i + 400) - 0.5) * 0.034 * Math.sin(gridV * Math.PI);
      const edge = Math.abs(u);
      const wing = outline.getPoint(gridV);
      const radius = Math.pow(edge,.83), sign = Math.sign(u);
      const w = 1 + (wingOnly ? .022 : .05) * Math.cos(gridV * TAU * 9);
      // Offset the outer sample exactly, tapering each edit down its spoke to the thorax.
      const delta = offsets?.[Math.floor(i / COLS)];
      if (delta) {
        wing.x += delta.x / w;
        wing.y += delta.y;
      }
      const x = sign * (.04 + wing.x * radius * w);
      const y = wing.y * radius + .55 - .96 * v;
      // Leave a translucent margin around the outermost row of scales.
      const taper = wingOnly ? 1 - .78 * smoothStep((edge - .84) / .16) : 1;
      put(shapes[0], i, x, y,
        Math.sin(radius * Math.PI) * .8 - .13 * x * sign + .18 * Math.sin(v * TAU * 3),
        -.2 + v * .44, -.46 * u, Math.atan2(wing.y * sign, wing.x),
        (.27 + wing.length() * .045) * size * taper, (.08 + .275 * radius) * size * taper);
      if (wingOnly) return;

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
      const antenna = Math.abs(s) === 3;
      put(shapes[0], i,
        antenna ? Math.sign(s) * (.025 + (wingOnly ? .88 : .97) * p * p) : s * .065 * (1 - p * .72),
        antenna ? .64 + p * (wingOnly ? 1.85 : 1.48) : .79 - p * 2.61,
        1.08 + Math.sin(p * Math.PI) * .34,
        .08, s * .05, 0,
        (antenna ? .045 : .17 - p * .08) * size, (antenna ? .06 : .16) * size);
      if (wingOnly) return;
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
  }

  for (let i = 0; i < COUNT; i++) seedAnchor(i);
  const current = new Float32Array(shapes[0]);
  let wingFit = 1;
  function reshape(contour?: WingContour) {
    if (offsets === contour?.offsets) return;
    touch?.reset();
    offsets = contour?.offsets;
    for (let i = 0; i < BODY; i++) seedAnchor(i);
    current.set(shapes[0]);
    if (!study) {
      // Keep a long tail or extended tip within the original performance space.
      // Apply one uniform scale, leaving the saved coordinates untouched.
      wingFit = 1;
      if (offsets) for (let row = 0; row < ROWS; row++) {
        const k = ((row + 1) * COLS - 1) * STRIDE;
        const x = shapes[0][k], y = shapes[0][k+1];
        wingFit = Math.min(wingFit, 5.8/Math.abs(x), 4.3/Math.abs(y), 7.1/Math.hypot(x,y));
      }
      resize(viewportWidth,viewportHeight);
    }
  }
  const manualStart = new Float32Array(current.length);
  let form = 0, charge = 0, wasDown = false, reduced = false, time = 0, playhead = 0;
  let bloomAge = 100, steerX = 0, steerY = 0, portrait = false;
  let disposed = false;
  let lab: { group: Three.Group; frame: ReturnType<typeof buildStudy>; previousCamera: Three.PerspectiveCamera; settings: WingStudy } | undefined;
  let buttonPulse = false;
  let wingWeight = 1, initialWeight = 1;
  // The standalone prologue owns only the butterfly's opening pose. Keep the
  // sculpture clock running, but hold the album playhead until the handoff.
  let intro: { age: number | null; x: number; y: number; pointerAt: number; pulse: number } | null = null;
  const flightDuration = wingOnly ? 3.45 : 2.4;
  let prologue: ReturnType<typeof createLightwingPrologue> | undefined;
  function reset() {
    actions?.reset();
    touch?.reset();
    focusTime = 0; form = 0; charge = 0; wasDown = false; time = 0; playhead = 0; bloomAge = 100; buttonPulse = false;
    steerX = 0; steerY = 0; wingWeight = initialWeight = 1; current.set(shapes[0]);
  }
  function finishIntro() {
    if (!intro) return;
    intro = null;
    endPrologue();
    steerX = steerY = 0;
    onIntroComplete?.();
  }
  function endPrologue() {
    if (!prologue) return;
    prologue.dispose();
    prologue = undefined;
    photos.group.visible = true;
    photos.setReveal?.(1);
    filaments.setLayers(true,true);
    exposure.setReveal(1);
  }
  let foldAtFrame = 0;
  let anatomy: ReturnType<typeof createWingAnatomy> | undefined;
  const motion = [.23, .42, .32, .55, .34, .70];
  const announce = () => report(wingOnly ? '点蝶翼泛光，点空白引它飞近。' : `${String(form + 1).padStart(2, '0')} / ${names[form]} · 长按收拢，松手蜕变`);
  function transform(fromButton = false, target = (form + 1) % shapes.length) {
    if (wingOnly) return;
    focusTime = 0;
    form = target;
    playhead = form * CHAPTER_SECONDS;
    initialWeight = wingWeight;
    manualStart.set(current);
    bloomAge = reduced ? 100 : 0;
    buttonPulse = fromButton && !reduced;
    announce();
  }

  // Changing a lens while inspecting a frozen frame must not step the simulation.
  let distance = 15, alignment = 1, rise = 0;
  function compose() {
    const half = distance * Math.tan(camera.fov * Math.PI / 360);
    root.position.set(frame.x * alignment * half * frame.aspect + steerX * .13, frame.y * half + rise, 0);
    if (pose) {
      // Let the wing turn edge-on before the body slides sideways, keeping
      // the near tip clear of the viewport. The double beat recoils in depth.
      root.position.x += 1.04 * pose.bank ** 2 * root.scale.x;
      root.position.y += (.48 * pose.arc - .16 * pose.fold[0] - .14 * pose.recoil) * root.scale.y;
      root.position.z -= 3.12 * pose.bank + pose.recoil;
    }
  }
  function resize(width: number, height: number) {
    viewportWidth = width;
    viewportHeight = height;
    frame = stageFrame(width, height, immersive);
    portrait = frame.portrait;
    camera.aspect = frame.aspect;
    camera.updateProjectionMatrix();
    const half = 15 * Math.tan(camera.fov * Math.PI / 360);
    let limit = immersive ? .96 : .82;
    let widthFactor = portrait ? .137 : immersive ? .13 : .087;
    if (wingOnly && portrait) widthFactor = .124; // Leave space to follow the pointer.
    if (wingOnly && !portrait && !immersive) {
      // The upper wing reaches higher than the tail. Keep a clear strip for the toolbar.
      frame.y = -.066;
      limit = THREE.MathUtils.clamp(1 - 94 / Math.max(1, height), .60, limit);
    }
    const available = Math.min(limit, half * frame.aspect * widthFactor);
    const portraitLimit = height > 714 ? .55 : wingOnly ? .47 : .395;
    const sy = portrait ? Math.min(immersive ? .78 : portraitLimit, available * 1.19) : available;
    const sx = wingOnly && portrait ? Math.min(available, sy * 1.17) : available;
    root.scale.set(sx, sy, sx).multiplyScalar(wingFit);
    if (wingOnly) {
      // Point sprites are measured in pixels. Reduce overlap as the projected
      // wing shrinks, including when the inspector holds the simulation still.
      const projected = height * Math.sqrt(sx * sy) * wingFit;
      filaments.setPointScale(THREE.MathUtils.clamp(projected / 560, .48, 1));
    }
    compose();
    touch?.place(frame, width, height, immersive);
    exposure.reframe(frame);
    if (lab) lab.frame.render(lab.settings);
  }

  function update(t: number, dt: number, input: SceneInput) {
    if (disposed) return;
    const contour = readContour?.();
    if (readContour) reshape(contour);
    const step = Math.min(Math.max(dt || 0, 0), 0.05);
    reduced = !!input.reducedMotion;
    if (intro && intro.age !== null) {
      intro.age += step;
      if (reduced || intro.age >= flightDuration) finishIntro();
    }
    const age = intro?.age ?? 0;
    const gather = intro ? 1 - smoothStep(age / 1.12) : 0;
    const lift = wingOnly && intro ? age - 1.28 : age;
    const draw = smoothStep(lift / .4) * (1 - smoothStep((lift - .4) / .56));
    const flight = wingOnly ? smoothStep((lift - .35) / .82) * (1 - smoothStep((lift - 1.17) / 1.0))
      : smoothStep((age - .4) / .88) * (1 - smoothStep((age - 1.28) / (flightDuration - 1.28)));
    if (touch) {
      if (reduced) touch.reset();
      else if (!intro) touch.advance(input, step, frame, viewportWidth, viewportHeight);
      exposure.setBeacon(touch.beacon);
    }
    const down = !wingOnly && !intro && input.down;
    if (!wingOnly && !intro && (input.pressed || (down && !wasDown))) {
      focusTime = 0;
      report('正在收拢 · 松开，唤醒下一种生命形态');
    }
    if (!wingOnly && !intro && input.released && (wasDown || input.pressed)) transform();
    wasDown = down;
    if (!reduced) { time += step; bloomAge += step; }
    if (reduced) actions?.reset();
    else actions?.advance(step);
    const ease = reduced ? 1 : 1 - Math.exp(-step * 5.2);
    const pulse = buttonPulse ? Math.sin(Math.min(1, bloomAge / .9) * Math.PI) ** 2 * .72 : 0;
    charge += ((down ? 1 : pulse) - charge) * (reduced ? 1 : 1 - Math.exp(-step * (down ? 6.8 : 4.5)));
    const handX = intro ? intro.x * .45 * gather : input.x || 0;
    const handY = intro ? intro.y * .50 * gather : input.y || 0;
    steerX += ((reduced ? 0 : handX) - steerX) * ease;
    steerY += ((reduced ? 0 : handY) - steerY) * ease;
    if (!wingOnly && !intro && !reduced && !down) playhead = (playhead + step) % CYCLE_SECONDS;
    const chapter = chapterAt(playhead);
    if (form !== chapter.from) {
      form = chapter.from;
      if (!focusTime && textures.length > 1) {
        selected = (selected + 1) % textures.length;
        onIndex?.(selected);
      }
      announce();
    }
    const manual = !wingOnly && !reduced && bloomAge < 1.6;
    const from = manual ? manualStart : shapes[form];
    const to = shapes[wingOnly || reduced || manual ? form : chapter.to];
    const blend = reduced ? 0 : manual ? smoothStep(bloomAge / 1.6) : chapter.mix;
    const phase = reduced ? 0 : chapterAt(time).phase;
    const activity = motion[form] + (motion[chapter.to] - motion[form]) * chapter.mix;
    const breathing = reduced ? 1 : 1 + Math.sin(phase * 23) * 0.018;
    const burst = reduced || wingOnly ? 0 : Math.sin(Math.min(bloomAge / 1.6, 1) * Math.PI) ** 2;
    const beat = playhead % CHAPTER_SECONDS;
    focusTime = Math.max(0, focusTime - step);
    const automatic = reduced || manual || down ? 0 : smoothStep((beat - 2.8) / 2) * smoothStep((9 - beat) / 2);
    const focus = !print || intro ? 0 : Math.max(automatic, smoothStep(focusTime / 1.3));
    const low = getQuality?.() === 'low';
    exposure.update(time, frame, Math.max(charge, burst, draw, flight, (pose?.scatter ?? 0) * 2), steerX, steerY, low);
    const reveal = prologue ? smoothStep((age - 1.39)/.44) : 1;
    if (prologue && intro) {
      exposure.setReveal(smoothStep((age - 1.25) / 1.03));
      photos.group.visible = reveal > 0;
      photos.setReveal?.(reveal);
      filaments.setLayers(reveal > 0,reveal > 0);
      prologue.update(time, intro.age ?? -1, intro.x, intro.y, step, Math.max(intro.pulse,
        1 - smoothStep((time - intro.pointerAt) / 1.5), .75*smoothStep(age/.23)));
    }
    const orbit = reduced ? 0 : Math.sin(phase * 6) * (1 - flight);
    const zCamera = 15 + focus * 1.5 - charge * 1.5 - orbit * .38 + draw * .75 - flight * 9.7;
    camera.position.set(orbit * (portrait ? .3 : .94), orbit * .38, zCamera);
    camera.lookAt(0, 0, 0);
    print?.show(textures[selected], frame, focus, low);
    const contraction = (1 - .22 * focus) * (1 - charge * .86) * breathing * (1 + burst * .14) * (1 - draw * .16 - gather * .08);
    root.rotation.y = (portrait ? 0.12 : -0.18) + steerX * (portrait ? 0.18 : 0.28) + Math.sin(phase * 4) * .12;
    root.rotation.x = 0.06 - steerY * 0.12;
    root.rotation.z = (portrait ? -0.055 : 0.12) - steerX * 0.06 + Math.sin(phase * 5) * activity * .23 - flight * .26;
    if (touch) root.rotation.z += touch.motion.bank;
    if (pose?.bank) {
      root.rotation.y = THREE.MathUtils.lerp(root.rotation.y, -1.06, pose.bank);
      root.rotation.z = THREE.MathUtils.lerp(root.rotation.z, -.23, pose.bank) - .08 * pose.arc;
    }
    distance = zCamera;
    alignment = prologue ? smoothStep((age - 2.62)/.82) : 1 - .84 * flight;
    rise = .35 * flight;
    compose();
    contour?.pose?.(root, camera, viewportWidth, viewportHeight);
    const targetWeight = (manual ? form : chapter.to) === 0 ? 1 : 0;
    wingWeight = THREE.MathUtils.lerp(manual ? initialWeight : form === 0 ? 1 : 0, targetWeight, blend);
    const rootBeat = Math.sin(phase * 29) * .34;
    const rest = rootBeat - .12 + gather * Math.sin(time * 4.3) * .095;
    const stroke = .27 - .63 * Math.cos((lift - 1.28) * 12);
    const rootStroke = pose?.fold[COLS] ?? 0;
    const flap = reduced ? 0 : THREE.MathUtils.lerp(rest + draw * .82, stroke, flight) + rootStroke + (touch?.motion.beat ?? 0);

    foldAtFrame = study ? THREE.MathUtils.degToRad(study.fold) : wingWeight * flap;
    const bend = study ? THREE.MathUtils.degToRad(study.curl) : 0;
    const scaleSize = study ? study.scale / 100 : 1;
    for (let i = 0; i < COUNT; i++) {
      const k = i * STRIDE;
      const v = i < BODY ? Math.floor(i / COLS) / (ROWS - 1) : ((i - BODY) % STEPS) / (STEPS - 1);
      if (!wingOnly) {
        // Only the cycling composition interpolates between different shapes.
        const layeredBlend = smoothStep((blend - v * .16) / (1 - v * .16));
        for (let j = 0; j < STRIDE; j++) {
          const start = from[k + j];
          let delta = to[k + j] - start;
          if (j >= 3 && j <= 5) delta -= TAU * Math.round(delta / TAU);
          current[k + j] = start + delta * layeredBlend;
        }
      }
      const u = i < BODY ? (i % COLS) / (COLS - 1) * 2 - 1 : (Math.floor((i - BODY) / STEPS) - 3) / 3;
      const tissue = i < BODY ? 0.11 : 0.24 * v;
      let wave = reduced ? 0 : Math.sin(phase * 31 + v * 5 + u * 2.2) * tissue
        + Math.sin(phase * 11 + v * 7 - u * 2) * activity * (.35 + .65 * v);
      // Keep the abdomen together. Only the tips of the antennae sway
      // independently, otherwise the five body strands separate in flight.
      if (wingOnly && i >= BODY && !reduced) {
        wave = Math.sin(phase * 11 - v * 1.8) * .055 * v;
        if (Math.abs(u) === 1) wave += .1 * v * v * Math.sin(phase * 23 + u);
      }
      let x = current[k], y = current[k + 1], z = current[k + 2];
      x *= 1 + Math.sin(phase * 7) * activity * .14;
      if (i < BODY) { y += wave * Math.abs(u); z += wave * 1.45; }
      else { x += wave; z += wave * 0.8; }
      const release = reduced || wingOnly ? 0 : Math.sin(Math.PI * Math.max(0, Math.min(1, (bloomAge - v * .35) / 1.15))) ** 2;
      // The tip trails the root, then catches up as the stroke reverses.
      const lag = wingOnly && i < BODY && !reduced ? (.34 * Math.sin(phase * 29 - .52 * u * u) - rootBeat) * (1 - flight) : 0;
      const column = i < BODY ? i % COLS : COLS;
      const ripple = touch?.glow[i] ?? 0;
      const fold = foldAtFrame + lag + .14 * ripple + (pose ? pose.fold[column] - rootStroke : 0);
      // Integrate the tangent along a circular arc. This bends the wing
      // without stretching its span, with each scale tangent to its anchor.
      const halfBend = i < BODY ? .5 * bend * Math.abs(u) : 0;
      if (i < BODY) {
        if (halfBend) x *= Math.sin(halfBend) / halfBend;
        z += Math.abs(x) * Math.sin(fold + halfBend);
        x *= Math.cos(fold + halfBend);
      }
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
      dummy.rotation.set(current[k + 3] + wave * 0.22, current[k + 4] - Math.sign(u) * (fold + 2 * halfBend), current[k + 5] + swirl);
      const cellScale = (1 - .58 * focus) * (1 - charge * 0.49) * (1 + burst * 0.20) * (i < BODY ? scaleSize : 1);
      dummy.scale.set(current[k + 6] * cellScale, current[k + 7] * cellScale, 1);
      dummy.updateMatrix();
      photos.setMatrix(i, dummy.matrix);
      const light = lights[i] * (.72 + release * .18);
      const warmth = wingOnly ? (i >= BODY ? 1 : smoothStep((Math.abs(u) - .66) * 4))
        : smoothStep((Math.abs(u) + .12 * Math.sin(v * 15) - .54) * 3);
      tint.setRGB(light * (.24 + warmth * 1.26), light * (.8 - warmth * .23), light * (1.35 - warmth * 1.1));
      const ink = contour?.paint?.[i];
      if (ink && i < BODY) tint.setRGB(light * ink[0], light * ink[1], light * ink[2]);
      const glow = (pose?.glow[column] ?? 0) + ripple * 1.4;
      if (glow) {
        tint.r += 1.6 * glow;
        tint.g += .78 * glow;
        tint.b += .19 * glow;
      }
      photos.setColor(i, tint);
      const gain = wingOnly ? (i >= BODY ? .25 : .30 + .54 * Math.abs(u)) : (i >= BODY ? .20 : .40 + .78 * Math.abs(u));
      filaments.set(i, xx, yy, zz, gain + glow * (i >= BODY ? .21 : 1.85));
    }
    touch?.place(frame, viewportWidth, viewportHeight, immersive);
    photos.flush();
    contour?.project?.(root, camera, filaments.path.image.data!);
    const scatter = prologue ? 0 : pose?.scatter ?? gather;
    filaments.update(contour?.time ?? time, reveal * (.95 + burst * .45 + draw * .38) * (1 - focus * .74) * (1 - charge * .82), low, portrait, reveal * smoothStep((wingWeight - .64) / .36) * (1 - focus), scatter);
    if (study && grade) {
      const sparks = filaments.object;
      sparks.material.uniforms.intensity.value *= study.glow / 100;
      // update() restores the quality budget before each edit.
      sparks.geometry.setDrawRange(0, Math.round(sparks.geometry.drawRange.count * study.density / 100));
      if (study.palette === 1) grade.set(.58, .08, .58, .14, .38, .05, .46, .09, 1);
      else if (study.palette === 2) grade.set(.92, .06, .02, .46, .4, .78, .22, .28, .56);
      else if (study.palette === 3) grade.set(.69, .3, .98, .04, .16, .46, .18, .08, .07);
      else grade.identity();
    }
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
  let savedTrailVisibility = false;
  let inspecting = false;
  let activeLayer: InspectionLayer = 'combined';
  function buildStudy(sampleScene: Three.Scene, sampleCamera: Three.PerspectiveCamera) {
    const parameters = { ...DEFAULT_WING_STUDY };
    let contour: WingContour | undefined;
    const figure = createMemoryLife({ THREE, scene: sampleScene, camera: sampleCamera, textures, makePhotos,
      report: () => {}, getQuality: () => 'low', allowFocalPrint: false, lifeComposition: 'wing' }, parameters, () => contour);
    const input = emptySceneInput();
    input.reducedMotion = true;
    const model = sampleScene.getObjectByName('memory-life')!;
    return {
      figure, render(settings: WingStudy, next = contour) {
        contour = next;
        Object.assign(parameters, DEFAULT_WING_STUDY, settings);
        figure.resize(viewportWidth, viewportHeight);
        figure.refreshTextures();
        figure.update(0, 0, input);
        if (portrait && !wingOnly) model.position.y += .7;
        model.rotation.y += settings.yaw * Math.PI / 180;
      }
    };
  }
  function experiment(settings: WingStudy | null, contour?: WingContour) {
    if (!settings) {
      if (!lab) return;
      scene.remove(lab.group);
      lab.frame.figure.dispose();
      camera.copy(lab.previousCamera);
      root.visible = true;
      exposure.setVisible(true);
      lab = undefined;
      resize(viewportWidth, viewportHeight);
      return;
    }
    if (!lab) {
      const previousCamera = camera.clone();
      const sample = new THREE.Scene();
      const figure = buildStudy(sample, camera);
      const group = new THREE.Group();
      // Keep the scene ownership with the disposable study, but attach its output under one root.
      // Use the same render engine, textures and camera as the paused artwork.
      group.name = 'wing-experiment';
      group.add(...sample.children.slice());
      scene.add(group);
      root.visible = false;
      exposure.setVisible(false);
      lab = { group, frame: figure, previousCamera, settings };
    }
    lab.settings = settings;
    lab.frame.render(settings, contour);
    lab.frame.figure.inspectLayer?.(contour ? (contour.wireframe ? 'wireframe' : 'combined') : activeLayer);
  }
  return {
    experiment,
    inspectionData() {
      return lab?.frame.figure.inspectionData?.() ?? readWingEvidence(filaments, photos.group, ROWS, shapes[0], STRIDE, outline, foldAtFrame);
    },
    inspectLayer(layer, preserveAnatomy = false) {
      activeLayer = layer;
      lab?.frame.figure.inspectLayer?.(layer);
      const combined = layer === 'combined';
      if (!combined && !inspecting) savedTrailVisibility = trails.object.visible;
      if (combined && inspecting) trails.object.visible = savedTrailVisibility;
      else if (!combined) trails.object.visible = false;
      inspecting = !combined;
      photos.group.visible = combined || layer === 'photos';
      const material = layer === 'material';
      filaments.setLayers(combined || material || layer === 'filaments', combined || material || layer === 'membrane', layer === 'wireframe');
      if (!combined && !material && layer !== 'photos' && layer !== 'filaments' && layer !== 'membrane') {
        anatomy ??= createWingAnatomy(root, filaments, shapes[0], STRIDE, outline);
      }
      anatomy?.show(layer);
      if (combined && anatomy && !preserveAnatomy) { anatomy.dispose(); anatomy = undefined; }
    },
    update,
    resize,
    chapters: names,
    getChapter: () => form,
    setIntroPointer(x, y) {
      if (!intro || !Number.isFinite(x) || !Number.isFinite(y)) return;
      intro.x = THREE.MathUtils.clamp(x, -1, 1);
      intro.y = THREE.MathUtils.clamp(y, -1, 1);
      intro.pointerAt = time;
    },
    setImmersive(enabled) {
      immersive = enabled;
      resize(viewportWidth, viewportHeight);
    },
    setIndex(index) {
      selected = index;
      focusTime = 4;
    },
    seekChapter(index) { if (!wingOnly) transform(true, index); },
    action(name) {
      if (name === 'intro-idle') {
        reset();
        intro = { age: null, x: 0, y: 0, pointerAt: -4, pulse: 0 };
        if (wingOnly && !prologue) prologue = createLightwingPrologue(root,scene,filaments.path);
        announce();
        return;
      }
      if (intro) {
        if (name === 'intro-press') intro.pulse = 1;
        if (name === 'intro-release') intro.pulse = 0;
        if (name === 'intro-skip' || (name === 'intro-wake' && reduced)) finishIntro();
        else if (name === 'intro-wake' && intro.age === null) intro.age = 0;
        return;
      }
      if (name === 'primary' && actions) {
        if (!reduced) {
          report(actions.trigger());
        }
        return;
      }
      if (name === 'primary' || name === 'secondary') transform(true);
      if (name === 'reset') {
        reset();
        announce();
      }
    },
    refreshTextures() { photos.refreshTextures(); },
    dispose() {
      experiment(null);
      anatomy?.dispose();
      endPrologue();
      exposure.dispose();
      disposed = true;
      scene.remove(root);
      photos.dispose();
      filaments.dispose();
      print?.dispose();
      trails.dispose();
    }
  };
}
