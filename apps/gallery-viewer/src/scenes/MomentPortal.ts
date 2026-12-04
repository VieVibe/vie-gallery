import type * as Three from 'three'
import type { SceneContext, SceneInput, MemoryScene } from './types'

export function createMomentPortal({ THREE, scene, camera, textures, report, onIndex }: SceneContext): MemoryScene {
  const root = new THREE.Group();
  root.name = 'moment-portal';
  scene.add(root);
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
  let progress = 0;
  let automatic = false;
  let reduced = false;
  let arrival = 0;
  let aspect = 1024 / 700;
  let pointerX = 0;
  let pointerY = 0;
  let phase = 0;
  let lastStep = -1;
  const aim = new THREE.Vector3();
  const point = new THREE.Vector3();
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
    return Math.sin(s * Math.PI * 1.35) * 0.43;
  }

  function centerY(s: number) {
    return Math.sin(s * Math.PI * 1.8) * 0.23;
  }

  // Every strip belongs to one photograph; its center is pulled into space.
  function vertex(slice: number, band: number, side: number, out: Three.Vector3) {
    const a0 = (slice + side) / slices * Math.PI * 2;
    const s = Math.max(0, (band - 1) / (bands - 1));
    const opening = 1 - arrival * 0.88;
    const curl = progress * 0.6;
    const twist = s * (0.75 + world * 0.07) + Math.sin(s * 7.2 + phase * 0.24) * 0.045;
    const angle = a0 + (band > 1 ? twist : 0);
    const jagged = 1 + Math.sin(a0 * 5 + world) * 0.075 + Math.cos(a0 * 9) * 0.035;
    const breathing = 1 + Math.sin(phase * 0.65 + a0 * 3) * 0.016;
    if (band === 0) {
      const outerX = Math.max(10, aspect * 7.4);
      const outerY = 8.6;
      const reach = 1 / Math.max(Math.abs(Math.cos(a0)) / outerX, Math.abs(Math.sin(a0)) / outerY);
      out.set(Math.cos(a0) * reach, Math.sin(a0) * reach, 0.15 + curl * Math.sin(a0 * 3));
      return out;
    }
    const taper = 1 + Math.sin(s * Math.PI) * 0.23;
    const flare = 1 + curl * (1 - s) * 1.35;
    const rx = radiusX() * taper * jagged * opening * flare * breathing;
    const ry = 2.41 * taper * jagged * opening * flare * breathing;
    const split = band > 1 ? (side ? -1 : 1) * (0.006 + curl * 0.012) : 0;
    const z = -s * depth - (band === 1 ? 0.7 : 0) + Math.sin(a0 * 4 + s * 9) * s * 0.3;
    out.set(centerX(s) + Math.cos(angle + split) * rx, centerY(s) + Math.sin(angle + split) * ry, z);
    return out;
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
          const foldShadow = 0.69 + 0.22 * Math.cos(slice * 0.69 + s * 6.5);
          const shade = b === 0 ? 0.88 : (b === 1 ? 0.91 : foldShadow);
          colors[p] = shade * 0.94;
          colors[p + 1] = shade;
          colors[p + 2] = shade * 0.98;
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
      const angle = i * 2.39996 + s * 0.8 + Math.sin(phase * 0.18 + i) * 0.045;
      const radial = 1.13 + random(i + 6) * 0.35;
      const x = centerX(s) + Math.cos(angle) * radiusX() * radial * (1 + progress * 0.35);
      const y = centerY(s) + Math.sin(angle) * 2.41 * radial * (1 + progress * 0.35);
      const z = 1.2 - s * depth;
      const size = 0.14 + random(i + 39) * 0.38;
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
    seamMaterial.opacity = 0.24 + progress * 0.12;
  }

  function arrive() {
    world = (world + 1) % textures.length;
    onIndex?.(world);
    progress = 0;
    automatic = false;
    arrival = reduced ? 0 : 1;
    material.map = textures[world];
    fragmentMaterial.map = textures[world];
    destinationMaterial.map = textures[(world + 1) % textures.length];
    fitDestination();
    lastStep = -1;
    report(`已进入${photoNames[world] || '下一幕'}。继续按住，穿过下一刻。`);
  }

  function pose() {
    const travel = Math.pow(progress, 1.12);
    const z = baseZ - travel * (depth + baseZ - 3.7);
    const s = Math.max(0, -z / depth);
    camera.position.set(centerX(s) + pointerX * (0.39 - progress * 0.18), centerY(s) + pointerY * 0.24, z);
    aim.set(centerX(Math.min(1, s + 0.24)) + pointerX * 0.1, centerY(Math.min(1, s + 0.24)) + pointerY * 0.08, z - 8);
    camera.lookAt(aim);
    camera.rotation.z += Math.sin(travel * Math.PI) * 0.075;
    fitDestination();
  }

  function fitDestination() {
    const img = textures[(world + 1) % textures.length].image as { width?: number; height?: number } | undefined;
    const imageAspect = img && img.width && img.height ? img.width / img.height : 1.5;
    const projection = (camera.position.z + depth + 2) / Math.max(2, camera.position.z + depth);
    const width = radiusX() * 2.3 * projection;
    const height = Math.max(2.41 * 2.3 * projection, width / imageAspect);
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
    rebuild();
    pose();
  }

  function update(t: number, dt: number, input: SceneInput) {
    reduced = Boolean(input.reducedMotion);
    const delta = Math.min(Math.max(dt, 0), 0.06);
    phase = reduced ? 0 : t;
    const smoothing = reduced || delta === 0 ? 1 : 1 - Math.exp(-delta * 5);
    pointerX += ((input.x || 0) - pointerX) * smoothing;
    pointerY += ((input.y || 0) - pointerY) * smoothing;
    if (reduced) {
      if (input.pressed) progress += 0.34;
      if (input.down && input.dy > 0.16) progress += 0.34;
      arrival = 0;
      if (automatic) arrive();
    } else {
      if (input.pressed) progress += 0.035;
      if (input.down) progress += delta * 0.25 + Math.max(0, input.dy || 0) * 0.24;
      if (automatic) progress += delta * (0.38 + progress * 0.33);
      arrival = Math.max(0, arrival - delta * 1.25);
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
    rebuild();
    pose();
  }

  function action(name: string) {
    if (name === 'primary') {
      if (reduced) arrive();
      else automatic = true;
      report(reduced ? `已进入${photoNames[world] || '下一幕'}。` : '正在穿过影像。');
    }
    if (name === 'reset') {
      world = 0;
      onIndex?.(0);
      progress = 0;
      arrival = 0;
      automatic = false;
      pointerX = 0;
      pointerY = 0;
      lastStep = -1;
      material.map = textures[0];
      fragmentMaterial.map = textures[0];
      destinationMaterial.map = textures[1 % textures.length];
      fitDestination();
      report('回到起点。按住画面，穿过这一刻。');
    }
    rebuild();
    pose();
  }

  resize(1024, 700);
  return {
    update,
    resize,
    action,
    refreshTextures() {
      material.map = textures[world]; fragmentMaterial.map = textures[world];
      destinationMaterial.map = textures[(world + 1) % textures.length];
      material.needsUpdate = fragmentMaterial.needsUpdate = destinationMaterial.needsUpdate = true;
      fitDestination(); rebuild();
    },
    setIndex(index) {
      world = Math.max(0, Math.min(textures.length - 1, Math.floor(index)));
      progress = 0; automatic = false; arrival = 0;
      this.refreshTextures(); pose();
    },
    dispose() {
      scene.remove(root);
      geometry.dispose();
      material.dispose();
      destinationGeometry.dispose();
      destinationMaterial.dispose();
      fragmentGeometry.dispose();
      fragmentMaterial.dispose();
      seamGeometry.dispose();
      seamMaterial.dispose();
    }
  };
}
