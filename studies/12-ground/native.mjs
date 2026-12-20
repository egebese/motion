// Page wiring of the native character demo. It builds the Courier, has the
// library repair its walk once per speed, and then only plays clips back: one
// time value poses both figures of native-cast.mjs, one camera looks at both.
// Every figure on the page is read back from those two meshes.
import * as THREE from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {mm} from './format.mjs';
import {createFigure, authorWalk, KEYS, FPS} from './native-figure.mjs';
import {prepare, feet, HZ, LAPS, LOW} from './native-cast.mjs';

const $ = id => document.getElementById(id);
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const shell = $('console'), host = $('stage');
const viewNames = ['side', 'front', 'feet'];
// Layers: what both halves see, and what only one does.
const BOTH = 0, tones = ['#c64a00', '#008456'];
const run = {pace: 1, t: 0, playing: false, rate: 1, view: 'side', layout: 'split', marks: true, bones: false};
let world, paces, take = 0, last = performance.now(), stale = true;

function say(kind, words) {
  shell.dataset.state = kind;
  $('status').textContent = words;
}
function press(group, key, value) {
  for (const button of group.querySelectorAll(`button[data-${key}]`)) button.setAttribute('aria-pressed', String(button.dataset[key] === String(value)));
}
const text = (node, value) => {
  if (node.textContent !== value) node.textContent = value;
};
const signed = value => `${value < -.05 ? '−' : ''}${Math.abs(value).toFixed(1)}`;

/** Where in its planted window `plant` is at `t`, or null between plants: the lap it belongs to and the reading reached. */
function planted(plant, period, t) {
  const u = t / period, lap = Math.floor(u - plant.from), since = (u - lap - plant.from) * period;
  if (u - lap > plant.to + 1e-9) return null;
  return {lap, since, i: Math.min(plant.times.length - 1, Math.floor(since * HZ + 1e-6))};
}

// ── The picture ────────────────────────────────────────────────────────────

function createWorld(canvas, halves, {cast}) {
  const renderer = new THREE.WebGLRenderer({canvas, antialias: true, stencil: true, powerPreference: 'high-performance'});
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.setScissorTest(true);

  const scene = new THREE.Scene(), paper = new THREE.Color('#ecdcc0');
  scene.background = paper;
  scene.fog = new THREE.Fog(paper, 18, 46);
  // A soft room to reflect in the visor, the buckles and the leather; the floor takes none of it.
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), .04).texture;
  scene.environmentIntensity = .3;
  pmrem.dispose();
  scene.add(new THREE.HemisphereLight('#fff7e8', '#b7a17f', 1.1));
  // The sun is the key and casts the one shadow, tight enough to show where a sole meets the floor. A low light
  // from behind and beyond the figure picks out its edges and hardly reaches the floor.
  const sun = new THREE.DirectionalLight('#fff0d4', 2.4), rim = new THREE.DirectionalLight('#dbe6ff', 1.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, {left: -1.8, right: 1.8, top: 1.8, bottom: -1.8, near: .5, far: 14});
  sun.shadow.bias = -.0004;
  sun.shadow.normalBias = .012;
  scene.add(sun, sun.target, rim, rim.target);

  // The floor never moves: a lane with a line every 10 cm, a heavier one every 50 cm and a numbered one every metre.
  const period = cast.period, reach = Math.ceil(LAPS * period * Math.max(...paces.map(pace => pace.speed))) + 3, behind = -3, LANE = 1.1;
  const flat = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0));
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(140, 140), new THREE.MeshStandardMaterial({color: '#e6d4b2', roughness: 1, envMapIntensity: 0}));
  ground.rotation.x = -Math.PI / 2;
  ground.position.z = reach / 2;
  const lane = new THREE.Mesh(new THREE.PlaneGeometry(reach - behind, LANE), new THREE.MeshStandardMaterial({color: '#f5ecd9', roughness: 1, envMapIntensity: 0}));
  lane.quaternion.setFromRotationMatrix(flat);
  lane.position.set(0, .0004, (reach + behind) / 2);
  ground.receiveShadow = lane.receiveShadow = true;
  const count = Math.round((reach - behind) * 10) + 1;
  const ticks = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({roughness: 1, envMapIntensity: 0}), count);
  const m = new THREE.Matrix4(), at = new THREE.Vector3(), size = new THREE.Vector3(), turn = new THREE.Quaternion(), tint = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const tenth = Math.round(behind * 10) + i, metre = tenth % 10 === 0, half = tenth % 5 === 0;
    ticks.setMatrixAt(i, m.compose(at.set(0, .0008, tenth / 10), turn, size.set(LANE, 1, metre ? .011 : half ? .006 : .004)));
    ticks.setColorAt(i, tint.set(metre ? '#343a3e' : half ? '#ad9a76' : '#d3c3a1'));
  }
  ticks.receiveShadow = true;
  scene.add(ground, lane, ticks);
  for (let metre = 0; metre <= reach - 1; metre++) {
    const board = document.createElement('canvas'), pen = board.getContext('2d');
    board.width = 192;
    board.height = 96;
    pen.fillStyle = '#343a3e';
    pen.font = '700 64px "DIN Alternate", Bahnschrift, "Roboto Condensed", "Helvetica Neue", Arial, sans-serif';
    pen.textBaseline = 'middle';
    pen.fillText(`${metre}`, 8, 52);
    pen.font = '700 34px "DIN Alternate", Bahnschrift, "Roboto Condensed", "Helvetica Neue", Arial, sans-serif';
    pen.fillText('m', 16 + 36 * `${metre}`.length, 62);
    const map = new THREE.CanvasTexture(board);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const label = new THREE.Mesh(new THREE.PlaneGeometry(.4, .2), new THREE.MeshBasicMaterial({map, transparent: true, depthWrite: false, toneMapped: false}));
    label.quaternion.setFromRotationMatrix(flat);
    label.position.set(-LANE / 2 - .16, .001, metre + .21);
    scene.add(label);
  }

  // The two figures stand on the same spot of the same floor; a half sees one of them.
  // In the overlay the untreated figure is a ghost drawn only where it shows past the repaired one: the stencil
  // keeps it off every pixel the repaired figure covers, and off its own pixels a second time.
  const mask = {stencilWrite: true, stencilRef: 1, stencilZPass: THREE.ReplaceStencilOp};
  const ghost = new THREE.MeshBasicMaterial({color: tones[0], transparent: true, opacity: .62, depthWrite: false, toneMapped: false, ...mask, stencilFunc: THREE.NotEqualStencilFunc});
  // Both figures wear the same materials, one per finish of the skin.
  const solid = cast.figures[0].mesh.material, helpers = [];
  for (const material of solid) Object.assign(material, mask);
  cast.figures.forEach(({top, root}, h) => {
    top.traverse(node => node.layers.set(h + 1));
    const helper = new THREE.SkeletonHelper(root);
    helper.layers.set(h + 1);
    helper.visible = false;
    helpers.push(helper);
    scene.add(top, helper);
  });

  // Floor marks, one set per figure: a ring where each pad landed, a dot for every reading since, the pad now,
  // and a bar from the landing to it.
  const most = (LAPS + 1) * paces[0].plants.reduce((sum, plant) => sum + plant.times.length, 0), flatCircle = (r, n) => new THREE.CircleGeometry(r, n).rotateX(-Math.PI / 2);
  const marks = cast.figures.map((_, h) => {
    // Drawn over the boots: a pad is under its own sole, and the marks would be hidden by it.
    const paint = color => new THREE.MeshBasicMaterial({color, toneMapped: false, depthTest: false, stencilWrite: true, stencilRef: 1, stencilZPass: THREE.ReplaceStencilOp});
    const dots = new THREE.InstancedMesh(flatCircle(.007, 12), paint(tones[h]), most);
    const rings = new THREE.InstancedMesh(new THREE.RingGeometry(.022, .029, 36).rotateX(-Math.PI / 2), paint('#1b4fd8'), (LAPS + 1) * 2);
    const now = feet.map(() => new THREE.Group().add(new THREE.Mesh(flatCircle(.013, 20), paint('#ffffff')), new THREE.Mesh(flatCircle(.0085, 20), paint(tones[h]))));
    const gaps = feet.map(() => new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), paint(tones[h])));
    const group = new THREE.Group().add(rings, dots, ...gaps, ...now);
    let order = 2;
    group.traverse(node => {
      node.layers.set(h + 1);
      node.frustumCulled = false;
      node.renderOrder = order++;
    });
    scene.add(group);
    return {group, dots, rings, now, gaps};
  });
  // When each reading and each landing happens in the take, in order, and where the plant camera stands for it.
  let stamps = [], landings = [], shown = -1;
  function lay(p) {
    const {plants, made} = paces[p], readings = [];
    landings = [];
    for (const plant of plants) for (let lap = -1; lap < LAPS; lap++) {
      const start = lap * period, shift = made.stride.z * lap;
      if (plant.times[0] + start >= take) continue;
      landings.push({t: plant.times[0] + start, points: plant.points[0], shift});
      plant.times.forEach((time, i) => time + start <= take && readings.push({t: time + start, points: plant.points[i], shift}));
    }
    readings.sort((a, b) => a.t - b.t);
    landings.sort((a, b) => a.t - b.t);
    stamps = readings.map(reading => reading.t);
    marks.forEach(({dots, rings}, h) => {
      readings.forEach(({points, shift}, i) => dots.setMatrixAt(i, m.makeTranslation(points[2 * h], .0016, points[2 * h + 1] + shift)));
      landings.forEach(({points, shift}, i) => rings.setMatrixAt(i, m.makeTranslation(points[2 * h], .0012, points[2 * h + 1] + shift)));
      dots.instanceMatrix.needsUpdate = rings.instanceMatrix.needsUpdate = true;
    });
    shown = p;
  }
  const upTo = (list, t, key = x => x) => {
    let low = 0, high = list.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (key(list[mid]) <= t) low = mid + 1;
      else high = mid;
    }
    return low;
  };

  // One camera for both halves. Side and front travel at the game's speed; feet stands still in the world through a plant.
  const camera = new THREE.PerspectiveCamera(22, 1, .4, 90), tan = Math.tan(11 * Math.PI / 180);
  const views = {
    side: {height: .72, away: [-1, .22, 0], tall: 2.05, wide: 1.9},
    front: {height: .74, away: [-.6, .3, .76], tall: 2.05, wide: 1.6},
    feet: {height: .16, away: [-1, .16, .12], tall: .5, wide: .86},
  };
  const target = new THREE.Vector3(), away = new THREE.Vector3();
  function aim(view, aspect, p, t) {
    const v = views[view];
    let z = paces[p].speed * t;
    if (view === 'feet') {
      // Where the untreated pad landed for the plant that opened last, eased from the one before.
      const i = Math.max(0, upTo(landings, t, landing => landing.t) - 1), here = landings[i], before = landings[Math.max(0, i - 1)];
      const f = Math.min(1, Math.max(0, (t - here.t) / .16)), ease = f * f * (3 - 2 * f), spot = landing => landing.points[1] + landing.shift;
      z = spot(before) + (spot(here) - spot(before)) * ease - .05;
    }
    target.set(0, v.height, z);
    const distance = Math.max(v.tall / 2 / tan, v.wide / 2 / (tan * aspect));
    camera.position.copy(target).addScaledVector(away.fromArray(v.away).normalize(), distance);
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    camera.lookAt(target);
    sun.target.position.set(0, 0, z);
    sun.position.set(-2.2, 5.2, z + 2.8);
    sun.target.updateMatrixWorld();
    rim.target.position.set(0, .8, z);
    rim.position.set(3, 1.5, z - 2.6);
    rim.target.updateMatrixWorld();
  }

  let rects = [], whole = null;
  function layout() {
    const frame = host.getBoundingClientRect(), w = Math.max(1, frame.width), h = Math.max(1, frame.height);
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    rects = halves.map(element => {
      const r = element.getBoundingClientRect();
      return {x: r.left - frame.left, y: frame.bottom - r.bottom, w: Math.max(1, r.width), h: Math.max(1, r.height)};
    });
    whole = {x: 0, y: 0, w, h};
    stale = true;
  }
  const watcher = new ResizeObserver(layout);
  for (const element of [host, ...halves]) watcher.observe(element);
  layout();

  const spot = new THREE.Vector3(), landed = new THREE.Vector3();
  /** Poses both figures for the run's instant and draws them. */
  function draw({pace, t, view, layout: mode, marks: marked, bones}) {
    if (pace !== shown) lay(pace);
    cast.pose(pace, t);
    const overlay = mode === 'overlay', {plants, made} = paces[pace];
    cast.figures[0].mesh.material = overlay ? ghost : solid;
    cast.figures[0].mesh.castShadow = !overlay;
    const dots = upTo(stamps, t), rings = upTo(landings, t, landing => landing.t);
    marks.forEach(({group, dots: d, rings: r, now, gaps}, h) => {
      group.visible = marked;
      d.count = dots;
      r.count = rings;
      now.forEach((marker, foot) => {
        const plant = plants[foot], open = planted(plant, period, t), gap = gaps[foot];
        marker.visible = gap.visible = !!open;
        if (!open) return;
        marker.position.copy(cast.pad(h, foot, spot)).setY(.002);
        landed.set(plant.points[0][2 * h], .002, plant.points[0][2 * h + 1] + made.stride.z * open.lap);
        gap.position.lerpVectors(landed, marker.position, .5);
        gap.rotation.y = Math.atan2(marker.position.x - landed.x, marker.position.z - landed.z);
        gap.scale.set(.008, 1, landed.distanceTo(marker.position));
      });
      helpers[h].visible = bones;
    });
    for (const [i, rect] of (overlay ? [whole] : rects).entries()) {
      camera.layers.set(BOTH);
      if (overlay || i === 0) camera.layers.enable(1);
      if (overlay || i === 1) camera.layers.enable(2);
      aim(view, rect.w / rect.h, pace, t);
      renderer.setViewport(rect.x, rect.y, rect.w, rect.h);
      renderer.setScissor(rect.x, rect.y, rect.w, rect.h);
      renderer.shadowMap.needsUpdate = true;
      renderer.render(scene, camera);
    }
  }
  return {draw};
}

// ── What the library did, said as it reports it ────────────────────────────

function describe({windows, estimate, spent}, figure, clip) {
  const fit = paces[1], [frame] = windows, share = Math.round(100 * (frame.to - frame.from));
  const aside = paces.filter(pace => pace.made.detection.method !== 'plant');
  if (aside.length) {
    $('rightTag').innerHTML = 'Autorepair <small>(see table)</small>';
    $('rightNote').textContent = `${aside.map(pace => pace.name).join(', ')}: not pinned by the library`;
  }
  $('fitNote').textContent = `${fit.name}, ${fit.speed.toFixed(2)} m/s, is the speed at which the untreated pad slides least, to the nearest 0.05 m/s.${estimate ? ` The library’s own estimate from the clip alone is ${estimate.toFixed(2)} m/s.` : ''}`;
  $('bakeNote').textContent = `Here the ${paces.length} repairs and that estimate took ${spent < 10 ? spent.toFixed(1) : Math.round(spent)} ms in all, when the page loaded.`;
  $('windowNote').textContent = `A pad counts as planted while the untouched clip holds it within ${LOW * 1000} mm of the floor: ${share}% of the cycle for each foot.`;
  const index = figure.mesh.geometry.getIndex(), corners = index ? index.count : figure.mesh.geometry.getAttribute('position').count;
  $('bodyNote').textContent = `${figure.mesh.skeleton.bones.length} bones and ${(corners / 3).toLocaleString('en-US')} triangles.`;
  $('clipNote').textContent = `${KEYS + 1} keys at ${FPS} a second on ${clip.tracks.length} tracks, ${clip.duration.toFixed(2)} s a cycle; the last key repeats the first.`;
  $('rows').innerHTML = paces.map(({name, speed, period, made, plants, apart}, i) => {
    const d = made.detection, worst = h => Math.max(...plants.map(plant => plant.mm[h]));
    const height = h => `${signed(Math.min(...plants.map(plant => plant.lift[h][0])))} to ${signed(Math.max(...plants.map(plant => plant.lift[h][1])))}`;
    return `<tr data-pace="${i}"><th scope="row">${name}</th><td>${speed.toFixed(2)} m/s · ${(speed * period).toFixed(2)} m a cycle</td><td><code>${d.refusal ? `${d.method}: ${d.refusal}` : d.method}</code></td>`
      + `<td class="raw">${mm(worst(0))}</td><td class="fixed">${mm(worst(1))}</td><td>${height(0)}</td><td>${height(1)}</td><td>${mm(apart)}</td></tr>`;
  }).join('');
}

function build() {
  $('paces').innerHTML = paces.map((pace, i) => `<button type="button" data-pace="${i}" aria-pressed="false"><kbd>${i + 1}</kbd><b>${pace.name}</b><small>${pace.speed.toFixed(2)} m/s</small></button>`).join('');
  const period = paces[0].period;
  paces[0].plants.forEach((plant, foot) => {
    let bars = '';
    for (let lap = -1; lap < LAPS; lap++) {
      const from = Math.max(0, (lap + plant.from) / LAPS), to = Math.min(1, (lap + plant.to) / LAPS);
      if (to > from) bars += `<i style="left:${(100 * from).toFixed(3)}%;width:${(100 * (to - from)).toFixed(3)}%"></i>`;
    }
    $(`lane${foot}`).innerHTML = bars;
  });
  take = LAPS * period;
  $('seek').max = String(LAPS * KEYS);
  for (const id of ['seek', 'play', 'back', 'next']) $(id).disabled = false;
}

// ── Transport ──────────────────────────────────────────────────────────────

function play(on) {
  run.playing = on;
  if (on && run.t >= take) run.t = 0;
  last = performance.now();
  stale = true;
}
function seek(t) {
  run.t = Math.min(take, Math.max(0, t));
  stale = true;
}
function step(keys) {
  play(false);
  seek((Math.round(run.t * FPS) + keys) / FPS);
}
function choose(key, value) {
  run[key] = value;
  stale = true;
  if (key === 'pace') press($('paces'), 'pace', value);
  else if (key === 'view') press($('views'), 'view', value);
  else if (key === 'rate') press($('rate'), 'rate', value);
  else if (key === 'layout') {
    press($('layouts'), 'layout', value);
    shell.dataset.layout = value;
  }
  if (key === 'pace') for (const row of $('rows').children) row.toggleAttribute('data-on', row.dataset.pace === String(value));
}

function hud() {
  const pace = paces[run.pace], {period, plants} = pace;
  text($('clock'), run.t.toFixed(2));
  text($('mode'), run.playing ? run.rate === 1 ? 'Playing' : `Playing ${run.rate === .5 ? '½' : '¼'}×` : 'Paused');
  shell.dataset.going = String(run.playing);
  text($('where'), `Key ${(run.t * FPS).toFixed(1)} of ${LAPS * KEYS} · ${(pace.speed * run.t).toFixed(2)} m`);
  $('seek').value = String(run.t * FPS);
  $('seek').setAttribute('aria-valuetext', `${run.t.toFixed(2)} seconds`);
  $('play').firstChild.textContent = run.playing ? 'Pause ' : 'Play ';
  // The reading shown is the plant that opened last; both halves show the same plant at the same instant.
  let shown = null;
  plants.forEach((plant, foot) => {
    const now = planted(plant, period, run.t);
    if (now && (!shown || now.since < shown.now.since)) shown = {plant, foot, now};
  });
  if (!shown) return;
  for (const h of [0, 1]) {
    text($(`mm${h}`), mm(shown.plant.running[h][shown.now.i]));
    text($(`unit${h}`), `${feet[shown.foot].toLowerCase()} pad, so far`);
    text($(`sum${h}`), `${mm(shown.plant.mm[h])} mm by the end of each plant`);
  }
}

function frame(now) {
  const dt = Math.min((now - last) / 1000, .1);
  last = now;
  requestAnimationFrame(frame);
  if (!world || document.hidden) return;
  if (run.playing) {
    run.t = (run.t + dt * run.rate) % take;
    stale = true;
  }
  if (!stale) return;
  stale = false;
  world.draw(run);
  hud();
}

function wire() {
  $('paces').addEventListener('click', event => {
    const button = event.target.closest('button[data-pace]');
    if (button) choose('pace', Number(button.dataset.pace));
  });
  $('play').addEventListener('click', () => play(!run.playing));
  $('back').addEventListener('click', () => step(-1));
  $('next').addEventListener('click', () => step(1));
  $('seek').addEventListener('input', event => {
    play(false);
    seek(Number(event.target.value) / FPS);
  });
  for (const [id, key, cast] of [['rate', 'rate', Number], ['views', 'view', String], ['layouts', 'layout', String]]) {
    $(id).addEventListener('click', event => {
      const button = event.target.closest(`button[data-${key}]`);
      if (button) choose(key, cast(button.dataset[key]));
    });
  }
  $('marks').addEventListener('change', event => {
    shell.dataset.marks = String(event.target.checked);
    choose('marks', event.target.checked);
  });
  $('bones').addEventListener('change', event => choose('bones', event.target.checked));
  document.addEventListener('keydown', event => {
    if (!world || event.metaKey || event.ctrlKey || event.altKey) return;
    const on = event.target, own = on instanceof HTMLButtonElement || on instanceof HTMLAnchorElement || on instanceof HTMLInputElement && on.type === 'checkbox' || on.tagName === 'SUMMARY';
    const key = event.key.toLowerCase();
    if (key === ' ') {
      // A focused button, link or box keeps Space for itself.
      if (own) return;
      play(!run.playing);
    } else if (key === 'arrowleft' || key === 'arrowright') step(key === 'arrowleft' ? -1 : 1);
    else if (key === 'home') seek(0);
    else if (key === 'v') choose('view', viewNames[(viewNames.indexOf(run.view) + 1) % viewNames.length]);
    else if (key === 'o') choose('layout', run.layout === 'split' ? 'overlay' : 'split');
    else if (key >= '1' && key <= String(paces.length)) choose('pace', Number(key) - 1);
    else return;
    event.preventDefault();
  });
}

async function load() {
  const figure = createFigure(), clip = authorWalk(figure);
  say('loading', 'Repairing the walk with Motion Ground…');
  await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));
  const baked = await prepare(figure, clip);
  ({paces} = baked);
  build();
  describe(baked, figure, clip);
  world = createWorld($('scene'), [$('left'), $('right')], baked);
  wire();
  choose('pace', run.pace);
  // With reduced motion the page opens on a still: mid-take, with a plant under way.
  if (still) seek(2.35);
  else play(true);
  say('ready', '');
  requestAnimationFrame(frame);
}

load().catch(error => {
  console.error(error);
  say('error', error instanceof Error ? error.message : String(error));
});
