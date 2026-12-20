// The picture of Gate Run: one causeway, one camera and two knights standing
// in the same spot of the same world, each drawn in its own half. Everything
// here is placed from the game state it is handed; it decides nothing. The
// only things that differ between the halves are the knight's clips and the
// marks its own soles leave on the floor.
import * as THREE from 'three';
import {HALF, raised, swung, signal} from './play-logic.mjs';

const WIDE = 5;            // metres across the deck
const LENS = 1;            // metres of floor across a plant camera
const AHEAD = .1;          // a plant camera centres this share of LENS behind the landing point, to keep the heel in view
const SIDES = ['#c64a00', '#008456'], PIN = '#1b4fd8';
const tint = {stone: '#cdbfa3', pale: '#ddd2ba', dark: '#9d917a', deep: '#7b7362', slate: '#59616d', iron: '#2a2d33', wood: '#8b6a45', bark: '#5e452c', ochre: '#e7a421', blue: '#1b4fd8', brass: '#b8893a'};
const lamp = {open: '#35c486', warn: '#ffb020', shut: '#ff3b1f'};
const face = '"DIN Alternate", Bahnschrift, "Roboto Condensed", "Helvetica Neue", Arial, sans-serif';
const views = {
  run: {az: .5, el: .42, fov: 28, dist: 17, lead: 2, high: .9},
  side: {az: Math.PI / 2, el: .14, fov: 22, dist: 16, lead: 1, high: 1.3},
};
export const viewNames = Object.keys(views);
const clamp = THREE.MathUtils.clamp;

function random(seed) {
  return () => {
    seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

function paint(w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d'), w, h);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 16;
  return texture;
}

// Lines across the path every 10 cm, heavier at the half metre: the floor is a ruler along the way the knight walks.
function ticks(c, w, h, metres, ink, strong = 1) {
  const m = h / metres;
  for (let at = 0; at < metres * 10; at++) {
    const half = at % 5 === 0, whole = at % 10 === 0;
    c.fillStyle = `rgba(${ink},${(whole ? .5 : half ? .32 : .15) * strong})`;
    const thick = (whole ? .014 : half ? .009 : .006) * m;
    for (const wrap of [0, h]) c.fillRect(0, at / 10 * m - thick / 2 + (at ? 0 : wrap), w, thick);
  }
}

// Two metres of flagstones over the whole width of the deck.
function flagstones() {
  return paint(2048, 1024, (c, w, h) => {
    const rnd = random(11), m = h / 2, across = w / WIDE;
    c.fillStyle = '#cbbda1';
    c.fillRect(0, 0, w, h);
    for (let row = 0; row < 2; row++) {
      const cuts = row ? [0, .9, 2.2, 3.4, 4.3, WIDE] : [0, 1.3, 2.5, 3.7, WIDE];
      for (let i = 0; i + 1 < cuts.length; i++) {
        const v = Math.round((rnd() - .5) * 16);
        c.fillStyle = `rgb(${203 + v},${189 + v},${161 + v})`;
        c.fillRect(cuts[i] * across, row * m, (cuts[i + 1] - cuts[i]) * across, m);
        c.fillStyle = 'rgba(70,60,44,.5)';
        c.fillRect(cuts[i] * across - 2, row * m, 4, m);
      }
    }
    for (let i = 0; i < 26000; i++) {
      c.fillStyle = rnd() < .5 ? 'rgba(84,72,52,.07)' : 'rgba(255,250,236,.09)';
      c.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2.4, 1 + rnd() * 2.4);
    }
    ticks(c, w, h, 2, '58,48,34');
    // Worn edges, and a darker band where the curbs stand.
    for (const x of [0, w - .16 * across]) {
      c.fillStyle = 'rgba(70,60,44,.3)';
      c.fillRect(x, 0, .16 * across, h);
    }
  });
}

function carpet() {
  return paint(512, 512, (c, w, h) => {
    c.fillStyle = '#243f8f';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#e7a421';
    c.fillRect(0, 0, .07 * w, h);
    c.fillRect(.93 * w, 0, .07 * w, h);
    c.fillStyle = '#1a2f6e';
    c.fillRect(.1 * w, 0, .012 * w, h);
    c.fillRect(.888 * w, 0, .012 * w, h);
    ticks(c, w, h, 1, '255,244,214', 1.25);
  });
}

function planks() {
  return paint(1024, 512, (c, w, h) => {
    const rnd = random(5);
    for (let board = 0; board < 5; board++) {
      const v = Math.round((rnd() - .5) * 22);
      c.fillStyle = `rgb(${141 + v},${108 + v},${70 + v})`;
      c.fillRect(0, board * h / 5, w, h / 5);
      for (let i = 0; i < 40; i++) {
        c.fillStyle = `rgba(60,40,20,${.05 + rnd() * .08})`;
        c.fillRect(rnd() * w, board * h / 5 + rnd() * h / 5, 40 + rnd() * 260, 1.5);
      }
      c.fillStyle = 'rgba(40,26,12,.8)';
      c.fillRect(0, board * h / 5 - 2, w, 4);
    }
    ticks(c, w, h, 1, '255,240,210', 1.1);
  });
}

function label(text, {w = 256, h = 128, ink = 'rgba(58,48,34,.78)', size = .62, plate = null} = {}) {
  const texture = paint(w, h, c => {
    c.clearRect(0, 0, w, h);
    if (plate) {
      c.fillStyle = plate;
      c.fillRect(0, 0, w, h);
    }
    c.fillStyle = ink;
    c.font = `700 ${Math.round(h * size)}px ${face}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(text, w / 2, h * .54);
  });
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

function sky() {
  const texture = paint(4, 256, (c, w, h) => {
    const fill = c.createLinearGradient(0, 0, 0, h);
    fill.addColorStop(0, '#7ea3c8');
    fill.addColorStop(.48, '#bfd0d6');
    fill.addColorStop(.78, '#f1dfbd');
    fill.addColorStop(1, '#f3d7a8');
    c.fillStyle = fill;
    c.fillRect(0, 0, w, h);
  });
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

/**
 * @param host the element the canvas fills
 * @param frames `{halves: [el, el], lenses: [el, el]}`: where each half and its plant camera are drawn
 * @param track the course of play-logic.mjs
 */
export function createWorld(host, canvas, frames, track) {
  const renderer = new THREE.WebGLRenderer({canvas, antialias: true, powerPreference: 'high-performance'});
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.setScissorTest(true);

  const scene = new THREE.Scene(), haze = '#ecdcc0';
  scene.background = sky();
  scene.fog = new THREE.Fog(haze, 30, 120);
  const sun = new THREE.DirectionalLight('#ffe6c2', 3.3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -.0004;
  sun.shadow.normalBias = .03;
  Object.assign(sun.shadow.camera, {left: -11, right: 11, bottom: -11, top: 11, near: 1, far: 60});
  sun.shadow.camera.updateProjectionMatrix();
  const dome = new THREE.HemisphereLight('#d9e6ff', '#b89c74', 1.15);
  // A light only reaches what a camera draws if it shares a layer with that camera.
  sun.layers.enableAll();
  dome.layers.enableAll();
  scene.add(sun, sun.target, dome);

  // ── The causeway ─────────────────────────────────────────────────────────

  const unit = new THREE.BoxGeometry(1, 1, 1);
  const palette = () => {
    const tones = new Map();
    return Object.assign(color => tones.get(color) ?? tones.set(color, new THREE.MeshLambertMaterial({color, flatShading: true})).get(color), {tones});
  };
  /** Blocks of one colour are drawn in one call. `build` puts what was collected under `parent`. */
  const batch = (parent, paint) => {
    const lists = new Map();
    return {
      block: (color, w, h, d, x, y, z) => (lists.get(color) ?? lists.set(color, []).get(color)).push([w, h, d, x, y, z]),
      build() {
        const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
        for (const [color, list] of lists) {
          const mesh = new THREE.InstancedMesh(unit, paint(color), list.length);
          list.forEach(([w, h, d, x, y, z], i) => mesh.setMatrixAt(i, m.compose(p.set(x, y, z), q, s.set(w, h, d))));
          mesh.castShadow = mesh.receiveShadow = true;
          parent.add(mesh);
        }
      },
    };
  };
  const tone = palette(), set = batch(scene, tone), {block} = set;
  /** A flat sheet on the floor, `lift` above it; also drawn in the plant cameras when `under`. */
  const sheet = (material, w, d, x, z, lift, under = false) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), material);
    mesh.position.set(x, lift, z);
    mesh.receiveShadow = true;
    if (under) mesh.layers.enable(5);
    scene.add(mesh);
    return mesh;
  };

  const from = -8, to = Math.ceil((track.length + 16) / 2) * 2, long = to - from, mid = (from + to) / 2;
  const stones = flagstones();
  stones.repeat.set(1, long / 2);
  sheet(new THREE.MeshLambertMaterial({map: stones}), WIDE, long, 0, mid, 0, true);
  block(tint.dark, WIDE + .9, 40, long, .15, -20.02, mid);
  block(tint.deep, WIDE + 1.3, .5, long, .15, -2.4, mid);
  block(tint.dark, .3, .2, long, -WIDE / 2 - .15, .1, mid);
  // The far wall, its merlons and towers. The near side is left open to the camera.
  block(tint.dark, .6, 1.7, long, WIDE / 2 + .3, .85, mid);
  for (let z = from + .6; z < to; z += 1.3) block(tint.pale, .6, .5, .7, WIDE / 2 + .3, 1.95, z);
  for (let z = from + 5; z < to; z += 13) {
    block(tint.dark, 2.6, 30, 2.6, WIDE / 2 + 1.5, -6, z);
    block(tint.pale, 3, .6, 3, WIDE / 2 + 1.5, 9.3, z);
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) block(tint.pale, .7, .7, .7, WIDE / 2 + 1.5 + dx * 1.15, 9.95, z + dz * 1.15);
    block(tint.deep, .08, 1.5, .5, WIDE / 2 + .18, 6.2, z);
    block(tint.dark, 1.4, 40, 2.2, -WIDE / 2 - .9, -20.6, z);
  }
  for (let z = from + 11.5, i = 0; z < to; z += 13, i++) {
    block(tint.iron, .07, 2.6, .07, WIDE / 2 - .06, 2.5, z - .62);
    block(i % 2 ? tint.blue : tint.ochre, .05, 1.9, 1.1, WIDE / 2 - .05, 2.6, z);
    block(tint.pale, .06, .32, .32, WIDE / 2 - .09, 2.9, z);
  }
  // Far hills, mostly lost in the haze.
  const hill = new THREE.ConeGeometry(1, 1, 5);
  for (const [x, z, r, h] of [[60, -10, 26, 30], [84, 22, 34, 44], [58, 52, 22, 26], [92, 70, 30, 38], [50, 86, 20, 22]]) {
    const mesh = new THREE.Mesh(hill, tone('#8a96a8'));
    mesh.scale.set(r, h, r);
    mesh.position.set(x, h / 2 - 22, z);
    scene.add(mesh);
  }
  // Distance plates on the stones, read from behind the knight.
  for (let metres = 5; metres < track.length; metres += 5) {
    const plate = sheet(new THREE.MeshBasicMaterial({map: label(`${metres} m`), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2}), .9, .45, -1.85, metres + .32, .004);
    plate.rotation.y = Math.PI;
  }
  // Start plate and finish line.
  const line = (z, color) => sheet(new THREE.MeshBasicMaterial({color, transparent: true, opacity: .8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2}), WIDE - .4, .12, 0, z, .004);
  line(0, tint.iron);
  for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) if ((i + j) % 2) {
    sheet(new THREE.MeshBasicMaterial({color: tint.iron, transparent: true, opacity: .82, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2}), .3, .3, -2.25 + i * .3, track.length + j * .3 - .15, .004);
  }
  // The keep at the end of the causeway.
  const keep = track.length + 7;
  block(tint.stone, 16, 34, 3, 0, -5, keep + 1.5);
  block(tint.pale, 16.6, .7, 3.6, 0, 12.3, keep + 1.5);
  for (let x = -7.6; x <= 7.7; x += 1.9) block(tint.pale, .9, .8, .9, x, 13, keep + .3);
  block('#2b2118', 3.2, 4.6, .3, 0, 2.3, keep - .05);
  block(tint.ochre, 3.6, .3, .4, 0, 4.75, keep - .1);
  for (const x of [-3.4, 3.4]) {
    block(tint.blue, 1.2, 4.4, .06, x, 6.4, keep - .06);
    block(tint.ochre, 1.2, .5, .08, x, 4.4, keep - .07);
  }
  // The line is marked by two pennants on the far side only: nothing stands between the camera and the knight there.
  for (const z of [track.length - .6, track.length + .6]) {
    block(tint.iron, .08, 3.4, .08, WIDE / 2 - .1, 1.7, z);
    block(tint.ochre, .05, .7, 1, WIDE / 2 - .12, 3, z + .5 * Math.sign(z - track.length));
  }

  // ── Gates, blades and quiet stretches ────────────────────────────────────

  const glow = () => new THREE.MeshBasicMaterial({color: lamp.open, toneMapped: false});
  const band = () => new THREE.MeshBasicMaterial({color: lamp.open, transparent: true, opacity: .3, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3});
  const movers = track.obstacles.map(o => {
    if (o.kind === 'hush') {
      const length = o.end - o.z, middle = (o.z + o.end) / 2, cloth = o.surface === 'carpet';
      const map = cloth ? carpet() : planks();
      map.repeat.set(1, length);
      sheet(new THREE.MeshLambertMaterial({map}), cloth ? 2.6 : WIDE - .34, length, 0, middle, .006, true);
      const bells = [];
      for (let z = o.z + .25; z < o.end; z += cloth ? 1.5 : 1.75) for (const x of cloth ? [-1.45, 1.45] : [-2.2, 2.2]) {
        block(cloth ? tint.brass : tint.bark, .09, cloth ? .95 : 1.5, .09, x, cloth ? .475 : .75, z);
        if (cloth) block(tint.ochre, .16, .1, .16, x, 1, z);
        else {
          block(tint.bark, .5, .07, .07, x - Math.sign(x) * .2, 1.46, z);
          const bell = new THREE.Mesh(new THREE.ConeGeometry(.13, .22, 6), tone(tint.brass));
          bell.geometry.translate(0, -.16, 0);
          bell.position.set(x - Math.sign(x) * .4, 1.44, z);
          bell.castShadow = true;
          scene.add(bell);
          bells.push(bell);
        }
      }
      // The rule of the stretch, on a board the knight walks towards.
      block(tint.bark, .1, 2.1, .1, 2.05, 1.05, o.z - .2);
      const board = new THREE.Mesh(new THREE.PlaneGeometry(1.5, .62), new THREE.MeshBasicMaterial({map: label(cloth ? 'WALK' : 'CREEP', {plate: cloth ? '#243f8f' : '#5e452c', ink: '#fff4d6', size: .56}), toneMapped: false}));
      board.position.set(1.6, 2.05, o.z - .27);
      board.rotation.y = Math.PI;
      scene.add(board);
      return {o, bells};
    }
    // A gate is a thing of its own, with its own paint: once the knight is through, it fades out of the
    // camera's way. On the camera's side it stands on a slim iron mast; a blade's climbs past the deck from below.
    const blade = o.kind === 'blade', reach = blade ? 3.25 : 2.25, top = blade ? 5.6 : 4.3;
    const frame = new THREE.Group(), moving = new THREE.Group(), paint = palette(), fixed = batch(frame, paint), hung = batch(moving, paint);
    frame.position.z = moving.position.z = o.z;
    scene.add(frame, moving);
    fixed.block(tint.stone, .7, top, .9, reach, top / 2, 0);
    fixed.block(tint.slate, .14, top + (blade ? 24 : 0), .14, -reach - (blade ? 0 : .2), (top - (blade ? 24 : 0)) / 2, 0);
    const lamps = glow(), floor = band();
    sheet(floor, WIDE - .5, 2 * HALF, 0, o.z, .008);
    for (const x of [-1.5, 1.5]) {
      const light = new THREE.Mesh(unit, lamps);
      light.scale.set(.3, .3, .1);
      light.position.set(x, top + (blade ? -.1 : .55), blade ? -.3 : -.6);
      frame.add(light);
    }
    if (blade) {
      fixed.block(tint.bark, 2 * reach + .7, .45, .5, 0, top - .1, 0);
      moving.position.y = top - .35;
      hung.block(tint.iron, .1, 3.1, .1, 0, -1.55, 0);
      hung.block(tint.iron, .5, .22, .16, 0, -3.02, 0);
      const edge = new THREE.Mesh(new THREE.CylinderGeometry(.8, .8, .07, 14, 1, false, Math.PI / 2, Math.PI).rotateX(-Math.PI / 2), paint('#aeb6c0'));
      edge.position.y = -3.05;
      edge.castShadow = true;
      moving.add(edge);
    } else {
      fixed.block(tint.stone, 2 * reach + .7, 2.7, 1.1, 0, top + 1.35, 0);
      for (let x = -reach; x <= reach + .01; x += .9) fixed.block(tint.pale, .5, .45, 1.1, x, top + 2.92, 0);
      // The bars run a hand below the lowest rail, as teeth.
      for (let x = -1.8; x <= 1.81; x += .45) hung.block(tint.iron, .09, 3.8, .09, x, 1.7, 0);
      for (const y of [.35, 1.4, 2.45, 3.5]) hung.block(tint.iron, 3.75, .09, .07, 0, y, 0);
    }
    fixed.build();
    hung.build();
    return {o, frame, moving, lamps, floor, paints: [...paint.tones.values(), lamps], shown: 1};
  });
  set.build();

  // ── Knights and their marks ──────────────────────────────────────────────

  const flat = extra => new THREE.MeshBasicMaterial({transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, ...extra});
  const ring = new THREE.RingGeometry(.052, .068, 40).rotateX(-Math.PI / 2), dot = new THREE.SphereGeometry(.024, 12, 8);
  const streak = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const halves = [0, 1].map(h => {
    const own = mesh => {
      mesh.layers.set(1 + h);
      mesh.layers.enable(3 + h);
      mesh.visible = false;
      scene.add(mesh);
      return mesh;
    };
    return {
      h, knight: null, lens: {z: 0, foot: -1, land: 0, now: 0, locked: false, since: 0, trace: null},
      // One pin ring and one sole point per foot; a pool of streaks for the plants behind.
      rings: [0, 1].map(() => own(Object.assign(new THREE.Mesh(ring, flat({color: PIN, opacity: .95})), {renderOrder: 4}))),
      dots: [0, 1].map(() => own(Object.assign(new THREE.Mesh(dot, new THREE.MeshBasicMaterial({color: SIDES[h], toneMapped: false, depthTest: false, transparent: true})), {renderOrder: 7}))),
      streaks: Array.from({length: 28}, () => own(Object.assign(new THREE.Mesh(streak, flat({color: SIDES[h], opacity: .92})), {renderOrder: 3}))),
      used: 0, open: new Map(),
    };
  });

  const camera = new THREE.PerspectiveCamera(30, 1, .1, 400), lens = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 40);
  const rects = {halves: [], lenses: []};
  let view = 'run', lead = views.run.lead, insets = true, cast = null, stale = () => {};

  function layout() {
    const frame = host.getBoundingClientRect(), w = Math.max(1, frame.width), h = Math.max(1, frame.height);
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    const box = element => {
      const r = element.getBoundingClientRect();
      return r.width > 1 && r.height > 1 ? {x: r.left - frame.left, y: frame.bottom - r.bottom, w: r.width, h: r.height} : null;
    };
    rects.halves = frames.halves.map(box);
    rects.lenses = frames.lenses.map(box);
    stale();
  }
  const watcher = new ResizeObserver(layout);
  for (const element of [host, ...frames.halves, ...frames.lenses]) watcher.observe(element);
  layout();

  function draw(s, dt) {
    const t = s.tick / 120, v = views[view], x = 0, z = s.z;
    lead += (v.lead + .55 * s.v - lead) * (dt > 0 ? 1 - Math.exp(-dt * 2.2) : 1);
    for (const gate of movers) {
      const {o, frame, moving, lamps, floor, bells} = gate;
      if (bells) {
        const loud = s.status === 'heard' && track.obstacles[s.cause] === o;
        bells.forEach((bell, i) => { bell.rotation.x = loud ? .5 * Math.sin(t * 31 + i * 1.7) : .04 * Math.sin(t * 2 + i); });
        continue;
      }
      // Behind the knight a gate would stand between it and the chase camera.
      const shown = view === 'run' ? clamp((o.z - z + 2.6) / 1.4, 0, 1) : 1;
      if (shown !== gate.shown) {
        gate.shown = shown;
        frame.visible = moving.visible = shown > 0;
        for (const paint of gate.paints) {
          if (paint.transparent !== shown < 1) paint.needsUpdate = true;
          paint.transparent = shown < 1;
          paint.opacity = shown;
        }
        for (const group of [frame, moving]) for (const mesh of group.children) mesh.castShadow = shown > .5 && !mesh.material.isMeshBasicMaterial;
      }
      if (o.kind === 'gate') moving.position.y = 3.3 * raised(o, t);
      else moving.rotation.z = swung(o, t);
      const state = signal(o, t);
      lamps.color.set(lamp[state]);
      floor.color.set(lamp[state]);
      floor.opacity = state === 'shut' ? .62 : state === 'warn' ? .5 : .26;
    }
    for (let h = 0; h < 2; h++) {
      const half = rects.halves[h];
      if (!half) continue;
      const aspect = half.w / half.h, dist = v.dist * clamp(1.02 / aspect, .66, 1.5), flatly = Math.cos(v.el) * dist;
      // A wide half is short, with its plant camera in the knight's way: the knight is moved left of it and a little down.
      const wide = clamp((aspect - 1) / .6, 0, 1), chase = view === 'run';
      const fx = x + (chase ? .35 - 1.7 * wide : 0), fy = v.high + (chase ? .6 * wide : 0), fz = z + lead * (chase ? 1 : .6) + (chase ? 0 : 1.6 * wide);
      camera.fov = v.fov;
      camera.aspect = aspect;
      camera.position.set(fx - Math.sin(v.az) * flatly, fy + Math.sin(v.el) * dist, fz - Math.cos(v.az) * flatly);
      camera.lookAt(fx, fy, fz);
      camera.updateProjectionMatrix();
      if (!h) {
        sun.target.position.set(0, 0, z + 3);
        sun.position.set(-7, 15, z - 4);
        sun.target.updateMatrixWorld();
      }
      camera.layers.set(0);
      camera.layers.enable(1 + h);
      renderer.setViewport(half.x, half.y, half.w, half.h);
      renderer.setScissor(half.x, half.y, half.w, half.h);
      renderer.shadowMap.needsUpdate = true;
      renderer.render(scene, camera);
      const glass = insets && rects.lenses[h], aim = halves[h].lens;
      if (!glass || !cast) continue;
      // The plant camera: level with the floor, square to the path, and still in the world while a sole is planted.
      const tall = LENS * glass.h / glass.w;
      Object.assign(lens, {left: -LENS / 2, right: LENS / 2, top: tall / 2, bottom: -tall / 2});
      lens.updateProjectionMatrix();
      lens.position.set(-8, .06 + tall * .22 + 8 * Math.tan(.2), aim.z);
      lens.lookAt(0, .06 + tall * .22, aim.z);
      lens.layers.set(5);
      lens.layers.enable(3 + h);
      for (const [foot, leg] of cast.figures[h].legs.entries()) leg.layers[aim.locked && foot !== aim.foot ? 'disable' : 'enable'](3 + h);
      renderer.setViewport(glass.x, glass.y, glass.w, glass.h);
      renderer.setScissor(glass.x, glass.y, glass.w, glass.h);
      renderer.render(scene, lens);
    }
  }

  function wipe() {
    for (const half of halves) {
      for (const mesh of [...half.rings, ...half.streaks]) mesh.visible = false;
      half.used = 0;
      half.open.clear();
      Object.assign(half.lens, {foot: -1, locked: false, since: 0, trace: null});
    }
  }
  // A streak runs from where the sole point was when its window opened to where it is now.
  function stretch(mesh, x0, z0, x1, z1) {
    const length = Math.hypot(x1 - x0, z1 - z0);
    mesh.position.set((x0 + x1) / 2, .011, (z0 + z1) / 2);
    mesh.rotation.y = Math.atan2(x1 - x0, z1 - z0);
    mesh.scale.set(.045, 1, Math.max(.045, length + .045));
    mesh.visible = true;
  }

  return {
    set onstale(listener) { stale = listener; },
    layout,
    /** Puts the two knights of play-cast.mjs on the causeway, the untreated one in the first half. */
    cast(next) {
      cast = next;
      cast.figures.forEach((figure, h) => {
        figure.root.traverse(node => {
          node.layers.set(1 + h);
          if (node.isMesh) node.castShadow = node.receiveShadow = true;
          if (node.isSkinnedMesh) node.frustumCulled = false;
          // The causeway has its own light; a lamp from the file would light one half only.
          if (node.isLight) node.visible = false;
        });
        scene.add(figure.top);
      });
    },
    setView(name) { view = name; },
    setInsets(on) { insets = on; },
    wipe,
    /** A scoring window opened: pin a ring where each half's sole point is, and lock that half's plant camera on it. */
    opened(trace) {
      for (const half of halves) {
        const [x, z] = trace.points[0].slice(2 * half.h), mark = half.streaks[half.used++ % half.streaks.length];
        half.rings[trace.foot].position.set(x, .012, z);
        half.rings[trace.foot].visible = true;
        half.open.set(trace, mark);
        stretch(mark, x, z, x, z);
        // Standing still plants both feet at once; the camera stays on the first.
        if (!half.lens.trace) Object.assign(half.lens, {foot: trace.foot, land: z, now: z, z: z - AHEAD * LENS, locked: true, since: 0, trace});
      }
    },
    /** A window closed or was cut short: the ring goes, the streak of a finished plant stays on the floor. */
    closed(trace, kept = true) {
      for (const half of halves) {
        const mark = half.open.get(trace);
        half.open.delete(trace);
        half.rings[trace.foot].visible = false;
        if (mark && !kept) mark.visible = false;
        if (half.lens.trace === trace) Object.assign(half.lens, {trace: null, since: 0});
      }
    },
    /**
     * Draws both halves at game state `s`. `dt` is real seconds since the last frame and only eases the cameras.
     * Returns, per half, what its plant camera shows: `{locked, foot, land, now, z}` in metres along the path.
     */
    frame(s, dt = 0) {
      const out = [];
      if (cast) cast.pose(s);
      for (const half of cast ? halves : []) {
        const aim = half.lens;
        const pace = s.w[s.target] === 1 ? s.target : s.w.indexOf(Math.max(...s.w));
        half.dots.forEach((mesh, foot) => {
          cast.point(half.h, pace, foot, mesh.position);
          mesh.visible = true;
        });
        for (const [trace, mark] of half.open) {
          const [x0, z0] = trace.points[0].slice(2 * half.h), [x1, z1] = trace.points.at(-1).slice(2 * half.h);
          stretch(mark, x0, z0, x1, z1);
        }
        // With no plant to hold, the plant camera lets go after a moment and rides along under the knight.
        if (aim.locked && !aim.trace && (aim.since += dt) > .22) aim.locked = false;
        if (!aim.locked) {
          aim.foot = -1;
          aim.z += (s.z - aim.z) * (dt > 0 ? 1 - Math.exp(-dt * 9) : 1);
        }
        // The reading against the pin is the last sample of the window, and stays once the window has closed.
        if (aim.trace) aim.now = aim.trace.points.at(-1)[2 * half.h + 1];
        out.push({locked: aim.locked, live: !!aim.trace, foot: aim.foot, land: aim.land, now: aim.now, z: aim.z});
      }
      draw(s, dt);
      return out;
    },
    /** Metres of floor across a plant camera, and where along it the landing point sits, 0 to 1. */
    lens: LENS,
    landing: .5 + AHEAD,
  };
}
