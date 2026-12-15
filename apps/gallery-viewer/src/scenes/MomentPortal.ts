import { createExposure } from './Exposure'
import type * as Three from 'three'
import type { SceneContext, SceneInput, MemoryScene } from './types'
import { smoothStep } from './chapterTiming'
import { createEffectTrails } from './EffectTrails'

const corridors = [
  { name: '裂隙开启', lobes: 5, relief: .10, twist: .75, swell: .23, x: .43, y: .23, wave: 1.35, tint: '#dcebe5' },
  { name: '折纸长廊', lobes: 4, relief: -.20, twist: -.38, swell: .12, x: -.65, y: .52, wave: 1.7, tint: '#ffe7b9' },
  { name: '螺旋回廊', lobes: 3, relief: .24, twist: 4.3, swell: .33, x: .94, y: .50, wave: 2.5, tint: '#c9dbff' },
  { name: '花瓣拱门', lobes: 7, relief: .26, twist: -.95, swell: .29, x: .20, y: -.45, wave: 1.45, tint: '#ffceed' },
  { name: '波浪通道', lobes: 2, relief: .27, twist: 1.68, swell: .22, x: 1.1, y: .69, wave: 3.1, tint: '#bbf6eb' },
  { name: '光井抵达', lobes: 10, relief: .13, twist: -.23, swell: -.22, x: .13, y: .16, wave: 1.0, tint: '#fff0c8' }
];

export function createMomentPortal({ THREE, scene, camera, textures, report, onIndex, portalChapter = 0, hasNextPortalGroup, crossPortalGroup, getQuality }: SceneContext): MemoryScene {
  const root = new THREE.Group();
  root.name = 'moment-portal';
  scene.add(root);
  const exposure = createExposure(scene, 1, textures);
  scene.background = new THREE.Color('#091216');
  scene.fog = new THREE.Fog('#091216', 32, 85);
  camera.fov = 52;
  camera.near = 0.08;
  camera.far = 160;

  const slices = 34;
  const bands = 16;
  const depth = 34;
  const baseZ = 8.4;
  const photoNames = textures.map((_, index) => `第 ${index + 1} 幅影像`);
  let world = 0;
  let chapter = portalChapter;
  let corridor = corridors[chapter];
  let progress = 0;
  let automatic = false;
  let reduced = false;
  let arrival = 0;
  let aspect = 1024 / 700;
  let pointerX = 0;
  let pointerY = 0;
  let phase = 0;
  let lastStep = -1;
  let waitForRelease = false;
  let trailEnergy = 0;
  const aim = new THREE.Vector3();
  const point = new THREE.Vector3();
  const vertices = new Float32Array(slices * (bands + 1) * 2 * 3);
  const positions = new Float32Array(slices * bands * 18);
  const uvs = new Float32Array(slices * bands * 12);
  const colors = new Float32Array(slices * bands * 18);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const material = new THREE.MeshBasicMaterial({ toneMapped: false, map: textures[0], side: THREE.DoubleSide, vertexColors: true });
  const walls = new THREE.Mesh(geometry, material);
  walls.frustumCulled = false;
  root.add(walls);

  const destinationGeometry = new THREE.PlaneGeometry(1, 1);
  const destinationMaterial = new THREE.MeshBasicMaterial({ toneMapped: false, map: textures[1 % textures.length], fog: false });
  const destination = new THREE.Mesh(destinationGeometry, destinationMaterial);
  destination.position.z = -depth - 2;
  destination.scale.set(50, 34, 1);
  root.add(destination);

  const seamPositions = new Float32Array((slices + 12 * (bands - 1)) * 6);
  const seamGeometry = new THREE.BufferGeometry();
  seamGeometry.setAttribute('position', new THREE.BufferAttribute(seamPositions, 3).setUsage(THREE.DynamicDrawUsage));
  const seamMaterial = new THREE.LineBasicMaterial({ color: '#dcebe5', transparent: true, opacity: 0.28, depthWrite: false });
  const seams = new THREE.LineSegments(seamGeometry, seamMaterial);
  seams.frustumCulled = false;
  root.add(seams);

  const fragments = 76;
  const fragmentPositions = new Float32Array(fragments * 9);
  const fragmentUvs = new Float32Array(fragments * 6);
  const fragmentColors = new Float32Array(fragments * 9);
  const fragmentGeometry = new THREE.BufferGeometry();
  fragmentGeometry.setAttribute('position', new THREE.BufferAttribute(fragmentPositions, 3).setUsage(THREE.DynamicDrawUsage));
  fragmentGeometry.setAttribute('uv', new THREE.BufferAttribute(fragmentUvs, 2));
  fragmentGeometry.setAttribute('color', new THREE.BufferAttribute(fragmentColors, 3));
  const fragmentMaterial = new THREE.MeshBasicMaterial({ toneMapped: false, map: textures[0], side: THREE.DoubleSide, vertexColors: true });
  const debris = new THREE.Mesh(fragmentGeometry, fragmentMaterial);
  debris.frustumCulled = false;
  root.add(debris);
  const trails = createEffectTrails(root, '#bfffe8', getQuality);
  const glowGeometry = new THREE.PlaneGeometry(1, 1);
  const glowMaterial = new THREE.ShaderMaterial({
    uniforms: { energy: { value: 0 }, tint: { value: new THREE.Color(corridor.tint) } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec2 vUv; uniform float energy; uniform vec3 tint;
      void main(){
        float r=length(vUv-.5);
        float rim=exp(-pow((r-.23)*35.,2.));
        float halo=exp(-pow((r-.23)*13.,2.));
        gl_FragColor=vec4(tint*(rim*.25+halo*.09), (rim*.45+halo*.22)*energy);
      }`
  });
  const glow = new THREE.Mesh(glowGeometry, glowMaterial);
  glow.position.z = .2;
  root.add(glow);

  const random = (n: number) => {
    const x = Math.sin(n * 127.1 + 31.7) * 43758.5453;
    return x - Math.floor(x);
  };
  for (let i = 0; i < fragments; i++) {
    const u = random(i + 21) * 0.76;
    const v = random(i + 81) * 0.75;
    fragmentUvs.set([u, v, u + 0.21, v + 0.025, u + 0.1, v + 0.23], i * 6);
    const shade = 0.58 + random(i + 51) * 0.4;
    for (let j = 0; j < 9; j++) fragmentColors[i * 9 + j] = shade;
  }

  function radiusX() {
    return aspect < 0.85 ? 1.30 : 2.29;
  }

  function centerX(s: number) {
    return Math.sin(s * Math.PI * corridor.wave) * corridor.x;
  }

  function centerY(s: number) {
    return Math.sin(s * Math.PI * (corridor.wave + .45)) * corridor.y;
  }

  // Every strip belongs to one photograph; its center is pulled into space.
  function buildVertex(slice: number, band: number, side: number, out: Three.Vector3) {
    const a0 = (slice + side) / slices * Math.PI * 2;
    const s = Math.max(0, (band - 1) / (bands - 1));
    const opening = 1 - arrival * 0.88;
    const curl = progress * 0.6;
    const unfolding = smoothStep((progress - s * .12) / (1 - s * .12));
    const twist = s * corridor.twist * (1 + unfolding * .36) + Math.sin(s * 7.2 + phase * .65) * .045;
    const angle = a0 + (band > 1 ? twist : 0);
    const flutes = Math.cos(a0 * corridor.lobes);
    const jagged = 1 + flutes * corridor.relief * (1 + unfolding * .22) + Math.cos(a0 * 9) * .025;
    const breathing = 1 + Math.sin(phase * 0.65 + a0 * 3) * 0.016;
    if (band === 0) {
      const outerX = Math.max(10, aspect * 7.4);
      const outerY = 8.6;
      const reach = 1 / Math.max(Math.abs(Math.cos(a0)) / outerX, Math.abs(Math.sin(a0)) / outerY);
      out.set(Math.cos(a0) * reach, Math.sin(a0) * reach, 0.15 + curl * Math.sin(a0 * 3));
      return out;
    }
    const taper = 1 + Math.sin(s * Math.PI) * corridor.swell + Math.sin(s * Math.PI * 4) * corridor.relief * .32
      + Math.sin(s * Math.PI) * Math.sin(unfolding * Math.PI) * .16;
    const flare = 1 + curl * (1 - s) * 1.35 + smoothStep((progress - .78) / .22) * s * 1.9;
    const rx = radiusX() * taper * jagged * opening * flare * breathing;
    const ry = 2.41 * taper * jagged * opening * flare * breathing;
    const split = band > 1 ? (side ? -1 : 1) * (0.006 + curl * 0.012) : 0;
    const z = -s * depth - (band === 1 ? 0.7 : 0) + flutes * Math.sin(s * 9) * s * corridor.relief * 2.7;
    out.set(centerX(s) + Math.cos(angle + split) * rx, centerY(s) + Math.sin(angle + split) * ry, z);
    return out;
  }

  const vertexOffset = (slice: number, band: number, side: number) => ((slice * (bands + 1) + band) * 2 + side) * 3;
  function vertex(slice: number, band: number, side: number, out: Three.Vector3) {
    return out.fromArray(vertices, vertexOffset(slice, band, side));
  }

  function imageUv(x: number, y: number, band: number, slice: number, side: number, output: Float32Array, offset: number) {
    const img = textures[world % textures.length].image as { width?: number; height?: number } | undefined;
    const imageAspect = img && img.width && img.height ? img.width / img.height : 1.5;
    const visibleH = baseZ * Math.tan(camera.fov * Math.PI / 360);
    const coverX = Math.min(1, aspect / imageAspect);
    const coverY = Math.min(1, imageAspect / aspect);
    if (band < 2) {
      output[offset] = 0.5 + x / (visibleH * aspect * 2) * coverX;
      output[offset + 1] = 0.5 + y / (visibleH * 2) * coverY;
    } else {
      const s = (band - 1) / (bands - 1);
      const theta = (slice + side) / slices * Math.PI * 2;
      const fold = 0.19 + s * 0.28 + Math.sin(s * Math.PI * 2) * 0.055;
      output[offset] = 0.5 + Math.cos(theta) * fold;
      output[offset + 1] = 0.5 + Math.sin(theta) * fold;
    }
  }

  function rebuild() {
    for (let slice = 0; slice < slices; slice++) {
      for (let band = 0; band <= bands; band++) {
        for (let side = 0; side < 2; side++) buildVertex(slice, band, side, point).toArray(vertices, vertexOffset(slice, band, side));
      }
    }
    let p = 0;
    let uv = 0;
    for (let slice = 0; slice < slices; slice++) {
      for (let band = 0; band < bands; band++) {
        for (let k = 0; k < 6; k++) {
          const nextBand = k === 2 || k === 4 || k === 5;
          const side = k === 1 || k === 2 || k === 4 ? 1 : 0;
          const b = band + (nextBand ? 1 : 0);
          vertex(slice, b, side, point);
          positions[p] = point.x;
          positions[p + 1] = point.y;
          positions[p + 2] = point.z;
          imageUv(point.x, point.y, b, slice, side, uvs, uv);
          const s = Math.max(0, (b - 1) / (bands - 1));
          const foldShadow = .69 + .18 * Math.cos(slice / slices * Math.PI * 2 * corridor.lobes + s * 6.5 - progress * 5);
          const travelingLight = reduced ? 0 : Math.exp(-((s - progress * 1.4) ** 2) * 70) * Math.sin(progress * Math.PI) * .14;
          const shade = b <= 1 ? THREE.MathUtils.lerp(b === 0 ? .88 : .91, 1, arrival) : foldShadow + travelingLight;
          colors[p] = shade * THREE.MathUtils.lerp(.94, 1, arrival);
          colors[p + 1] = shade;
          colors[p + 2] = shade * THREE.MathUtils.lerp(.98, 1, arrival);
          p += 3;
          uv += 2;
        }
      }
    }
    geometry.attributes.position.needsUpdate = true;
    geometry.attributes.uv.needsUpdate = true;
    geometry.attributes.color.needsUpdate = true;

    let edge = 0;
    for (let slice = 0; slice < slices; slice++) {
      for (let side = 0; side < 2; side++) {
        vertex(slice, 1, side, point);
        seamPositions[edge++] = point.x;
        seamPositions[edge++] = point.y;
        seamPositions[edge++] = point.z + 0.012;
      }
    }
    for (let i = 0; i < 12; i++) {
      const slice = Math.floor(i * slices / 12);
      for (let band = 1; band < bands; band++) {
        for (let end = 0; end < 2; end++) {
          vertex(slice, band + end, 0, point);
          seamPositions[edge++] = point.x * 0.997;
          seamPositions[edge++] = point.y * 0.997;
          seamPositions[edge++] = point.z + 0.015;
        }
      }
    }
    seamGeometry.attributes.position.needsUpdate = true;

    for (let i = 0; i < fragments; i++) {
      const s = (i + 0.8) / fragments;
      const angle = i * 2.39996 + s * corridor.twist + Math.sin(phase * .8 + i) * .08;
      const radial = 1.13 + random(i + 6) * 0.35;
      const x = centerX(s) + Math.cos(angle) * radiusX() * radial * (1 + progress * 0.35);
      const y = centerY(s) + Math.sin(angle) * 2.41 * radial * (1 + progress * 0.35);
      const z = 1.2 - s * depth;
      const size = (.032 + random(i + 39) * .12) * (.45 + Math.sin(progress * Math.PI) * 1.8);
      const tilt = angle + Math.sin(i * 8.1) * 1.4;
      const c = Math.cos(tilt) * size;
      const sn = Math.sin(tilt) * size;
      const j = i * 9;
      fragmentPositions[j] = x - c;
      fragmentPositions[j + 1] = y - sn;
      fragmentPositions[j + 2] = z - size;
      fragmentPositions[j + 3] = x + c;
      fragmentPositions[j + 4] = y + sn;
      fragmentPositions[j + 5] = z + size * 0.6;
      fragmentPositions[j + 6] = x + sn * 0.8;
      fragmentPositions[j + 7] = y - c * 0.8;
      fragmentPositions[j + 8] = z + size * 2.3;
    }
    fragmentGeometry.attributes.position.needsUpdate = true;
    seamMaterial.color.set(corridor.tint);
    seamMaterial.opacity = .21 + Math.sin(progress * Math.PI) * .3;
    trailEnergy = reduced ? 0 : smoothStep(progress / .22) * (1 - smoothStep((progress - .68) / .22));
    glow.scale.set(radiusX() * 4.4 * (1 + progress * .5), 2.41 * 4.4 * (1 + progress * .5), 1);
    glowMaterial.uniforms.tint.value.set(corridor.tint);
    glowMaterial.uniforms.energy.value = (1 - arrival) * (1 - smoothStep(progress / .4)) * (.5 + trailEnergy * .5);
    trails.object.material.color.set(corridor.tint);
    for (let i = 0; i < trails.count; i++) {
      const s = ((i * .61803398875 + phase * .35) % 1) * .96;
      const a = i * 2.399963 + s * corridor.twist;
      const length = (.3 + progress * 1.8) * (aspect < .85 || getQuality?.() === 'low' ? .55 : 1);
      const k = i * 6, r = .72 + (i % 4) * .045;
      const x = centerX(s) + Math.cos(a) * radiusX() * r;
      const y = centerY(s) + Math.sin(a) * 2.41 * r;
      trails.positions[k] = x; trails.positions[k + 1] = y; trails.positions[k + 2] = -s * depth - length;
      trails.positions[k + 3] = x; trails.positions[k + 4] = y; trails.positions[k + 5] = -s * depth;
    }
    trails.commit(trailEnergy, reduced);
  }

  const destinationIndex = () => world === textures.length - 1 && hasNextPortalGroup?.() ? world : (world + 1) % textures.length;

  function arrive() {
    progress = 0;
    automatic = false;
    arrival = reduced ? 0 : 1;
    lastStep = -1;
    if (world === textures.length - 1 && hasNextPortalGroup?.()) {
      waitForRelease = true;
      crossPortalGroup?.();
      return;
    }
    chapter = (chapter + 1) % corridors.length;
    corridor = corridors[chapter];
    world = (world + 1) % textures.length;
    onIndex?.(world);
    material.map = textures[world];
    fragmentMaterial.map = textures[world];
    destinationMaterial.map = textures[destinationIndex()];
    fitDestination();
    report(`已进入${photoNames[world] || '下一幕'} · ${corridor.name}。继续按住，穿过下一刻。`);
  }

  function pose() {
    const travel = Math.pow(progress, 1.12);
    const z = baseZ - travel * (depth + baseZ - 3.7);
    const s = Math.max(0, -z / depth);
    const handoff = smoothStep((progress - .69) / .31);
    const steer = (1 - handoff) * (1 - arrival);
    camera.position.set(THREE.MathUtils.lerp(centerX(s), centerX(1), handoff) + pointerX * .39 * steer,
      THREE.MathUtils.lerp(centerY(s), centerY(1), handoff) + pointerY * .24 * steer, z);
    const ahead = Math.min(1, s + .24);
    aim.set(THREE.MathUtils.lerp(centerX(ahead) * (1 - arrival), centerX(1), handoff) + pointerX * .10 * steer,
      THREE.MathUtils.lerp(centerY(ahead) * (1 - arrival), centerY(1), handoff) + pointerY * .08 * steer,
      THREE.MathUtils.lerp(z - 8, -depth - 2, handoff));
    camera.lookAt(aim);
    camera.rotation.z += Math.sin(travel * Math.PI) * 0.075;
    fitDestination();
  }

  function fitDestination() {
    const img = textures[destinationIndex()].image as { width?: number; height?: number } | undefined;
    const imageAspect = img && img.width && img.height ? img.width / img.height : 1.5;
    const projection = (camera.position.z + depth + 2) / Math.max(2, camera.position.z + depth);
    const coverHeight = (camera.position.z + depth + 2) * Math.tan(camera.fov * Math.PI / 360) * 2;
    const width = radiusX() * 2.3 * projection;
    const tunnelHeight = Math.max(2.41 * 2.3 * projection, width / imageAspect);
    const fullHeight = coverHeight * Math.max(1, aspect / imageAspect);
    const height = THREE.MathUtils.lerp(tunnelHeight, fullHeight, smoothStep((progress - .72) / .28));
    destination.scale.set(height * imageAspect, height, 1);
    destination.position.x = centerX(1);
    destination.position.y = centerY(1);
  }

  function resize(width: number, height: number) {
    aspect = width / Math.max(1, height);
    camera.aspect = aspect;
    camera.fov = aspect < 0.85 ? 56 : 52;
    camera.updateProjectionMatrix();
    fitDestination();
    exposure.update(phase, aspect, reduced ? 0 : progress, pointerX, pointerY, getQuality?.() === 'low');
    rebuild();
    pose();
  }

  function update(t: number, dt: number, input: SceneInput) {
    const changedMotion = reduced !== Boolean(input.reducedMotion);
    reduced = Boolean(input.reducedMotion);
    const delta = Math.min(Math.max(dt, 0), 0.06);
    if (!input.down) waitForRelease = false;
    trails.commit(trailEnergy, reduced);
    if (delta === 0 && !changedMotion && !input.pressed) return;
    phase = reduced ? 0 : phase + delta;
    const smoothing = reduced ? 1 : 1 - Math.exp(-delta * 5);
    pointerX += ((reduced ? 0 : input.x || 0) - pointerX) * smoothing;
    pointerY += ((reduced ? 0 : input.y || 0) - pointerY) * smoothing;
    if (reduced) {
      const finish = input.pressed || automatic;
      progress = 0;
      arrival = 0;
      if (finish) arrive();
    } else {
      if (input.pressed) progress += 0.035;
      if (input.down && !waitForRelease) progress += delta * 0.25 + Math.max(0, input.dy || 0) * 0.24;
      if (automatic) progress += delta * (0.38 + progress * 0.33);
      arrival = Math.max(0, arrival - delta * .66);
    }
    if (progress >= 1) arrive();
    progress = Math.min(1, Math.max(0, progress));
    if (input.down && !automatic) {
      const step = Math.floor(progress * 3);
      if (step !== lastStep) {
        lastStep = step;
        if (step === 1) report('影像正在展开。继续按住，进入深处。');
        if (step === 2) report('下一幕就在前方。');
      }
    }
    exposure.update(phase, aspect, reduced ? 0 : progress, pointerX, pointerY, getQuality?.() === 'low');
    rebuild();
    pose();
  }

  function action(name: string) {
    if (name === 'primary') {
      if (reduced) arrive();
      else { automatic = true; report(`${corridor.name} · 正在穿过影像。`); }
    }
    if (name === 'reset') {
      world = 0;
      chapter = 0;
      corridor = corridors[chapter];
      phase = 0;
      onIndex?.(0);
      progress = 0;
      arrival = 0;
      automatic = false;
      pointerX = 0;
      pointerY = 0;
      lastStep = -1;
      material.map = textures[0];
      fragmentMaterial.map = textures[0];
      destinationMaterial.map = textures[destinationIndex()];
      fitDestination();
      report('回到起点。按住画面，穿过这一刻。');
    }
    exposure.update(phase, aspect, reduced ? 0 : progress, pointerX, pointerY, getQuality?.() === 'low');
    rebuild();
    pose();
  }

  resize(1024, 700);
  report(`${corridor.name} · 按住画面，穿过这一刻。`);
  return {
    update,
    resize,
    action,
    chapters: corridors.map(item => item.name),
    getChapter: () => chapter,
    seekChapter(index) {
      chapter = index;
      corridor = corridors[index];
      automatic = false;
      progress = arrival = phase = 0;
      lastStep = -1;
      fitDestination();
      rebuild();
      pose();
      report(`${corridor.name} · 按住画面，穿过这一刻。`);
    },
    refreshTextures() {
      material.map = textures[world]; fragmentMaterial.map = textures[world];
      destinationMaterial.map = textures[destinationIndex()];
      material.needsUpdate = fragmentMaterial.needsUpdate = destinationMaterial.needsUpdate = true;
      fitDestination(); rebuild();
    },
    setIndex(index) {
      world = Math.max(0, Math.min(textures.length - 1, Math.floor(index)));
      progress = 0; automatic = false; arrival = 0;
      this.refreshTextures(); pose();
    },
    dispose() {
      exposure.dispose();
      scene.remove(root);
      geometry.dispose();
      material.dispose();
      destinationGeometry.dispose();
      destinationMaterial.dispose();
      fragmentGeometry.dispose();
      fragmentMaterial.dispose();
      seamGeometry.dispose();
      seamMaterial.dispose();
      trails.dispose(); glowGeometry.dispose(); glowMaterial.dispose();
    }
  };
}
