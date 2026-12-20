// The evidence stage: one rig, three takes, one floor.
//
// Everything drawn here is read from assets/evidence/hiker-report.glb at load.
// A frame is a pure function of the state object it is given, so frames can be
// rendered in any order. Nothing is simulated while the film plays.
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';

const W = 1920, H = 1080;
const PAPER = 0xe9e7e1, INK = 0x14171a, SLIDE = 0xd1320f;
const GUTTER = 6;          // px of ink between two bands
const MARK_OFFSET = 0.17;  // m: the drawn path sits this far to the camera side of the sole
const MARK_Y = 0.003;
const LAPS = 9;            // plants kept on the floor behind the walker

const smooth = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);

function floorTexture(renderer) {
  // One tile is one metre: a line every 100 mm, a heavier one every metre.
  const size = 1024, c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = '#efede8';
  g.fillRect(0, 0, size, size);
  g.fillStyle = 'rgba(20,23,26,.2)';
  for (let i = 1; i < 10; i++) {
    const p = Math.round(i * size / 10) - 2;
    g.fillRect(p, 0, 4, size);
    g.fillRect(0, p, size, 4);
  }
  g.fillStyle = 'rgba(20,23,26,.46)';
  g.fillRect(0, 0, 4, size); g.fillRect(size - 4, 0, 4, size);
  g.fillRect(0, 0, size, 4); g.fillRect(0, size - 4, size, 4);
  const map = new THREE.CanvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return map;
}

// A flat ribbon along a floor path. Index order lets drawRange reveal it from its start.
function ribbon(points, width) {
  const n = points.length, position = new Float32Array(n * 6), index = [];
  const dir = new THREE.Vector2();
  for (let i = 0; i < n; i++) {
    const a = points[Math.max(0, i - 1)], b = points[Math.min(n - 1, i + 1)];
    dir.set(b.x - a.x, b.z - a.z);
    if (dir.lengthSq() < 1e-12) dir.set(0, 1); else dir.normalize();
    const nx = -dir.y * width / 2, nz = dir.x * width / 2, p = points[i];
    position.set([p.x + nx, MARK_Y, p.z + nz, p.x - nx, MARK_Y, p.z - nz], i * 6);
    if (i) index.push(2 * i - 2, 2 * i, 2 * i - 1, 2 * i - 1, 2 * i, 2 * i + 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setIndex(index);
  return geometry;
}

function bar(length, width) {
  const geometry = new THREE.PlaneGeometry(length, width);
  geometry.rotateX(-Math.PI / 2);
  return geometry;
}

export async function build({canvas, glb, measured}) {
  const renderer = new THREE.WebGLRenderer({canvas, antialias: true, alpha: false, preserveDrawingBuffer: true});
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(PAPER, 7, 26);  // each band is cleared to the same paper
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.42;
  renderer.setScissorTest(true);
  renderer.autoClear = false;
  // The far floor fades into this backdrop; both pass through the same tone mapping.
  const backdrop = new THREE.Mesh(
    new THREE.SphereGeometry(70, 24, 12),
    new THREE.MeshBasicMaterial({color: PAPER, side: THREE.BackSide, fog: false, depthWrite: false}),
  );
  backdrop.renderOrder = -1;
  scene.add(backdrop);

  // A warm key from the camera side, a cool rim from behind, shadows that touch the soles.
  const key = new THREE.DirectionalLight(0xfff1dc, 2.5);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, {left: -2.2, right: 2.2, top: 2.6, bottom: -1.2, near: 0.5, far: 14});
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  key.shadow.radius = 5;
  const rim = new THREE.DirectionalLight(0xcfe0ff, 1.1);
  scene.add(key, key.target, rim, rim.target, new THREE.HemisphereLight(0xffffff, 0xcbc6ba, 0.55));

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(120, 120),
    new THREE.MeshStandardMaterial({map: floorTexture(renderer), roughness: 0.96, metalness: 0}),
  );
  floor.material.map.repeat.set(120, 120);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const gltf = await new GLTFLoader().loadAsync(glb);
  if (gltf.animations.map(a => a.name).join() !== measured.takes.join()) throw Error('Unexpected takes in the evidence GLB');
  gltf.scene.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.frustumCulled = false;
  });

  const duration = measured.duration;
  const travel = new THREE.Vector3().fromArray(measured.travel);
  const windows = measured.windows;
  const SAMPLES = windows.map(w => Math.ceil((w.to - w.from) / w.of * Math.round(duration * 240) * 2));
  const slideMaterial = new THREE.MeshBasicMaterial({color: SLIDE, fog: false, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2});
  const inkMaterial = new THREE.MeshBasicMaterial({color: INK, fog: false, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3});

  const takes = gltf.animations.map((clip, index) => {
    const root = index ? clone(gltf.scene) : gltf.scene;
    const lane = new THREE.Group();   // carries whole strides; the clip carries the travel inside one
    const group = new THREE.Group();  // everything that belongs to this take
    lane.add(root);
    group.add(lane);
    scene.add(group);
    const mixer = new THREE.AnimationMixer(root), action = mixer.clipAction(clip);
    action.setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    const meshes = [];
    root.traverse(o => { if (o.isSkinnedMesh) meshes.push(o); });
    const seek = u => {
      action.paused = false;
      mixer.setTime(duration * u);
      root.updateMatrixWorld(true);
    };

    // Replay each observed contact exactly as benchmarks/field-score.mjs does:
    // the same vertex, the same samples, the same horizontal diameter.
    const feet = windows.map((w, f) => {
      const mesh = meshes[w.mesh], count = SAMPLES[f], path = [], running = new Float32Array(count + 1);
      let peak = 0;
      for (let i = 0; i <= count; i++) {
        seek((w.from + (w.to - w.from) * i / count) / w.of);
        const p = mesh.getVertexPosition(w.vertex, new THREE.Vector3()).applyMatrix4(mesh.matrixWorld);
        for (const q of path) peak = Math.max(peak, (p.x - q.x) ** 2 + (p.z - q.z) ** 2);
        path.push(p);
        running[i] = 1000 * Math.sqrt(peak);
      }
      const mm = running[count], shipped = measured.shipped[clip.name][w.side];
      if (!(Math.abs(mm - shipped) < 0.01)) throw Error(`${clip.name} ${w.side}: this page measures ${mm.toFixed(3)} mm, measured.json says ${shipped}`);

      // The path as walked, drawn beside the shoe, with a tick where the sole
      // landed and a tick where it is now.
      const side = w.side === 'left' ? 1 : -1;
      const shifted = path.map(p => new THREE.Vector3(p.x + side * MARK_OFFSET, 0, p.z));
      const marks = [];
      for (let lap = 0; lap < LAPS; lap++) {
        const set = new THREE.Group();
        const trail = new THREE.Mesh(ribbon(shifted, 0.016), slideMaterial);
        const start = new THREE.Mesh(bar(0.15, 0.007), inkMaterial);
        const now = new THREE.Mesh(bar(0.15, 0.007), inkMaterial);
        start.position.set(shifted[0].x - side * 0.03, MARK_Y + 0.001, shifted[0].z);
        for (const m of [trail, start, now]) { m.renderOrder = 2; m.frustumCulled = false; }
        set.add(trail, start, now);
        group.add(set);
        marks.push({set, trail, now});
      }
      return {w, count, path, shifted, running, mm, side, marks};
    });
    return {clip, group, lane, seek, feet};
  });

  const camera = new THREE.PerspectiveCamera(30, W / H, 0.1, 80);
  const target = new THREE.Vector3();

  // Where the camera's subject is along the walk. Following is constant speed.
  // Locked, the camera holds the floor still through each plant (frames 3-11
  // left, 15-23 right) and steps on in between, so that anything moving in
  // frame during a plant is the shoe.
  function along(phase, lock) {
    const p = phase * 24, k = Math.floor((p - 2.5) / 24), f = p - 24 * k;
    const held = f < 11.5 ? 7 / 24
      : f < 14.5 ? 7 / 24 + smooth((f - 11.5) / 3) / 2
      : f < 23.5 ? 19 / 24
      : 19 / 24 + smooth((f - 23.5) / 3) / 2;
    return travel.z * (phase + (k + held - phase) * lock);
  }

  function act(take, phase) {
    const lap = Math.floor(phase);
    take.lane.visible = true;
    take.lane.position.copy(travel).multiplyScalar(lap);
    take.seek(phase - lap);
  }

  // Draw the plants of one take that began in [from, to), as far as each has got.
  function mark(take, phase, from, to) {
    const lap = Math.floor(phase), u = phase - lap;
    for (const {w, count, marks, shifted, side} of take.feet) {
      const a = w.from / w.of, b = w.to / w.of;
      marks.forEach((m, back) => {
        const k = lap - back;                      // the plant made `back` strides ago
        const done = back ? 1 : (u - a) / (b - a);
        m.set.visible = done >= 0 && k + a >= from - 1e-6 && k + a < to - 1e-6;
        if (!m.set.visible) return;
        const i = Math.min(count, Math.max(0, Math.round(done * count)));
        m.set.position.copy(travel).multiplyScalar(k);
        m.trail.geometry.setDrawRange(0, i * 6);
        m.now.position.set(shifted[i].x - side * 0.03, MARK_Y + 0.001, shifted[i].z);
      });
    }
  }

  // What a gauge zeroed at phase `count` reads now: it follows the first plant
  // that begins after it was zeroed, then keeps that step's peak.
  function reading(take, f, phase, count) {
    const {w, running, mm} = take.feet[f];
    const a = w.from / w.of, b = w.to / w.of;
    const done = (phase - (Math.ceil(count - a - 1e-9) + a)) / (b - a);
    return done <= 0 ? 0 : done >= 1 ? mm : running[Math.round(done * take.feet[f].count)];
  }

  function render(state) {
    const z = along(state.phase, state.lock) + state.lead;
    target.set(state.side, state.lookY, z);
    const ce = Math.cos(state.el), se = Math.sin(state.el);
    camera.position.set(
      target.x + state.dist * ce * Math.cos(state.az),
      target.y + state.dist * se,
      target.z + state.dist * ce * Math.sin(state.az),
    );
    camera.lookAt(target);
    backdrop.position.copy(camera.position);
    key.target.position.set(0, 0, z);
    key.position.set(2.6, 5.2, z + 2.4);
    rim.target.position.set(0, 1, z);
    rim.position.set(-3, 2.2, z - 3.5);
    key.target.updateMatrixWorld();
    rim.target.updateMatrixWorld();

    renderer.setViewport(0, 0, W, H);
    renderer.setScissor(0, 0, W, H);
    renderer.setClearColor(INK, 1);
    renderer.clear();

    const total = state.bands[0] + state.bands[1] + state.bands[2];
    const live = state.bands.filter(b => b > 0.002).length;
    const tan = Math.tan(THREE.MathUtils.degToRad(state.fov) / 2);
    let top = 0;
    takes.forEach((take, i) => {
      const share = state.bands[i] / total;
      const y0 = Math.round(top * H), y1 = Math.round((top + share) * H);
      top += share;
      for (const other of takes) other.group.visible = false;
      if (share <= 0.002) return;
      const inset = live > 1 ? GUTTER / 2 : 0;
      const a = y0 + (y0 > 0 ? inset : 0), b = y1 - (y1 < H ? inset : 0);
      if (b - a < 2) return;
      take.group.visible = true;
      act(take, state.phase);
      mark(take, state.phase, state.since, Infinity);
      // Plants an earlier take left on this floor stay where they were made.
      const before = takes[state.ghost];
      if (before && before !== take) {
        before.group.visible = true;
        before.lane.visible = false;
        mark(before, state.phase, state.ghostSince, state.since);
      }
      // A band is a horizontal crop of the full frame, never a rescale of it.
      camera.aspect = W / (b - a);
      camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(tan * (b - a) / H));
      camera.updateProjectionMatrix();
      renderer.setViewport(0, H - b, W, b - a);
      renderer.setScissor(0, H - b, W, b - a);
      renderer.setClearColor(PAPER, 1);
      renderer.clear();
      renderer.render(scene, camera);
    });
    return takes.map(take => take.feet.map((_, f) => reading(take, f, state.phase, state.count)));
  }

  await renderer.compileAsync(scene, camera);
  return {
    render,
    takes: takes.map(t => t.clip.name),
    measured: takes.map(t => t.feet.map(f => f.mm)),
  };
}
