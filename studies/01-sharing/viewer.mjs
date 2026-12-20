import * as THREE from 'three';
import {defaults, rigs, run} from './study.mjs';

const $ = id => document.getElementById(id);
const text = (id, value) => { $(id).textContent = value; };
const fmt = (n, digits = 2) => n.toFixed(digits);
function percent(n) {
  const p = n * 100;
  if (p === 0) return '0%';
  if (p < .01) return `${p < .0001 ? p.toExponential(1) : p.toPrecision(2)}%`;
  return `${fmt(p)}%`;
}
function displayCost(id, n) {
  text(id, percent(n));
  $(id).title = `${n} L`;
}
const frameName = t => String(t).padStart(3, '0');
const clamp = THREE.MathUtils.clamp;
const palette = ['#475281', '#00675e'];
const alert = '#cb3915';
const options = {...defaults};
const bodies = rigs.map(r => ({...r}));
let selected = 0, frame = 60, result, current, comparison;
let playing = false, clock = 0, lastTick = 0;
let joints = true;

// The two copies share an orthographic camera. Translate along camera-right, not
// world X, so orbiting never changes their relative scale or screen separation.
const viewport = $('viewport');
const overlay = $('overlay');
const ctx = overlay.getContext('2d');
const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 30);
const canvas = $('scene');
const context = canvas.getContext('webgl2', {alpha: true, antialias: true});
const renderer = context && new THREE.WebGLRenderer({canvas, context, alpha: true, antialias: true});
const up = new THREE.Vector3(0, 1, 0);
const v = new THREE.Vector3();
const point = new THREE.Vector3();
const origin = new THREE.Vector3();
const halfSpan = new THREE.Vector3();
let width, height, yaw = -0.42, pitch = 0.24, top, bottom, span;
const unitBox = new THREE.BoxGeometry();
const sphere = new THREE.SphereGeometry(1, 24, 16);
const shell = new THREE.LatheGeometry([
  [0, -.5], [.58, -.5], [.78, -.43], [.98, .15], [1, .32], [.90, .43], [.66, .5], [0, .5],
].map(p => new THREE.Vector2(...p)), 24);
const material = color => new THREE.MeshStandardMaterial({color, roughness: .48, metalness: .08});
const dark = material('#26333e'), porcelain = material('#ebefec'), platform = material('#b5c6ca');
const lip = material('#eef3f0');
function mesh(parent, shape, surface, x = 0, y = 0, z = 0, w = 1, h = 1, d = 1) {
  const item = new THREE.Mesh(shape, surface);
  item.scale.set(w, h, d);
  item.position.set(x, y, z);
  item.castShadow = true;
  item.receiveShadow = true;
  parent.add(item);
  return item;
}

// Only the lower links are solved. The small, rigid upper assembly follows the
// pelvis; the contact is the mathematical endpoint, not a shoe sole.
function mannequin(color) {
  const group = new THREE.Group();
  scene.add(group);
  const paint = material(color);
  const torso = new THREE.Group();
  group.add(torso);
  mesh(torso, sphere, dark, 0, .027, 0, .103, .082, .156);
  mesh(torso, shell, paint, 0, .065, 0, .116, .13, .166);
  mesh(torso, shell, dark, .01, .16, 0, .081, .17, .112);
  mesh(torso, shell, porcelain, .017, .302, 0, .124, .253, .189);
  mesh(torso, shell, paint, .018, .373, 0, .129, .126, .192);
  mesh(torso, sphere, dark, .031, .457, 0, .052, .087, .058);
  mesh(torso, sphere, porcelain, .04, .57, 0, .108, .134, .104);
  mesh(torso, sphere, dark, .078, .585, 0, .092, .062, .105);
  const legs = [-1, 1].map(side => {
    const z = side * .209;
    mesh(torso, sphere, dark, .02, .369, z, .066, .066, .061);
    mesh(torso, shell, paint, -.021, .246, z, .056, .212, .057).rotation.z = -.34;
    mesh(torso, sphere, dark, -.058, .135, z, .049, .048, .049);
    mesh(torso, shell, porcelain, .01, .057, z, .044, .185, .044).rotation.z = .73;
    mesh(torso, sphere, dark, .085, -.027, z, .048, .061, .04);
    return {
      thigh: mesh(group, shell, paint), shin: mesh(group, shell, porcelain),
      joint: mesh(group, sphere, dark), tip: mesh(group, sphere, paint),
    };
  });
  const blocks = [0, 1].map(() => [mesh(group, unitBox, platform), mesh(group, unitBox, lip)]);
  return {group, torso, legs, blocks};
}
const figures = [mannequin('#6878b0'), mannequin('#008d7c')];
const ground = new THREE.Group();
if (renderer) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  scene.add(new THREE.HemisphereLight(0xf7fbff, 0xbac0ca, 1.62));
  const key = new THREE.DirectionalLight(0xfff7ec, 2.05);
  key.position.set(3, 6, 4);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, {left: -3, right: 3, top: 3, bottom: -3, near: .1, far: 16});
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.normalBias = .003;
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xe2f4ff, 1.55);
  rim.position.set(-2, 3, -4);
  scene.add(rim);
  const grid = new THREE.GridHelper(16, 160, 0x839898, 0x839898);
  grid.position.y = -.081;
  grid.material.transparent = true;
  grid.material.opacity = .18;
  scene.add(ground);
  ground.add(grid);
  const floor = mesh(ground, new THREE.PlaneGeometry(16, 16), new THREE.ShadowMaterial({opacity: .12}), 0, -.082);
  floor.rotation.x = -Math.PI / 2;
  floor.castShadow = false;
} else {
  text('cameraTip', 'No WebGL 2 · Line view');
}

function link(item, a, b, radius) {
  item.position.fromArray(a);
  v.fromArray(b).sub(item.position);
  item.position.addScaledVector(v, .5);
  item.scale.set(radius, v.length() - .035, radius);
  item.quaternion.setFromUnitVectors(up, v.normalize().negate());
}
function place(figure, pose) {
  const {torso, legs} = figure;
  torso.position.fromArray(pose.hip);
  for (let i = 0; i < 2; i++) {
    const leg = i ? pose.front : pose.rear;
    const {thigh, shin, joint, tip} = legs[i];
    link(thigh, leg.hip, leg.knee, .073);
    link(shin, leg.knee, leg.ankle, .058);
    joint.position.fromArray(leg.knee);
    joint.scale.setScalar(.057);
    tip.position.fromArray(leg.ankle);
    tip.position.y += .023;
    tip.scale.set(.04, .023, .04);
  }
}
function fit() {
  const {stride, rise} = options;
  top = 0;
  bottom = -.08;
  span = stride / 2 + .23;
  for (const poses of [current.nominal, comparison]) {
    for (const p of poses) {
      top = Math.max(top, p.hip[1] + .71);
      bottom = Math.min(bottom, p.rear.ankle[1], p.front.ankle[1]);
      span = Math.max(span, p.front.knee[0] - stride / 2 + .08, p.hip[0] - stride / 2 + .18);
    }
  }
  for (const {blocks} of figures) {
    for (let i = 0; i < 2; i++) {
      const [base, cap] = blocks[i];
      const w = stride / 2 + .22, h = i * rise + .08;
      const x = (stride + (2*i - 1)*w) / 2;
      base.position.set(x, h / 2 - .09, 0);
      base.scale.set(w - .006, h - .02, .60);
      cap.position.set(x, i * rise - .01, 0);
      cap.scale.set(w - .003, .02, .606);
    }
  }
}
function aim() {
  const sy = Math.sin(yaw), cy = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch);
  const depth = span * Math.abs(sy) + .31 * cy;
  const vertical = (top - bottom) * cp + (depth + .27) * sp;
  const scale = Math.min(height * .93 / vertical, width * .22 / (span * cy + .31 * Math.abs(sy)));
  camera.top = height / (2 * scale);
  camera.bottom = -camera.top;
  camera.right = width / (2 * scale);
  camera.left = -camera.right;
  camera.position.set(sy * cp, sp, cy * cp).multiplyScalar(7);
  camera.lookAt(0, 0, 0);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  halfSpan.set(cy, 0, -sy).multiplyScalar(camera.right / 2);
  origin.set(-options.stride / 2, -(top + bottom) / 2 + (depth - .27) * Math.tan(pitch) / 2, 0);
  figures[0].group.position.copy(origin).sub(halfSpan);
  figures[1].group.position.copy(origin).add(halfSpan);
  ground.position.y = origin.y;
}
function project(p, group) {
  point.fromArray(p).add(group.position).project(camera);
  return {x: (1 + point.x) * width / 2, y: (1 - point.y) * height / 2};
}
function stroke(a, b, color, weight) {
  ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
  ctx.strokeStyle = color; ctx.lineWidth = weight; ctx.stroke();
}
function ring({x, y}, r, color) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI);
  ctx.fillStyle = '#ffffffde'; ctx.fill();
  ctx.lineWidth = 1.8; ctx.strokeStyle = color; ctx.stroke();
}
function marks({group}, pose, color) {
  for (const leg of [pose.rear, pose.front]) {
    const hip = project(leg.hip, group), knee = project(leg.knee, group);
    const end = project(leg.ankle, group), goal = project(leg.target, group);
    if (!renderer) {
      stroke(hip, knee, color, 10); stroke(knee, end, color, 7);
      stroke(hip, project(pose.hip, group), color, 8);
      const [x, y, z] = leg.target;
      stroke(project([x - .12, y, z], group), project([x + .12, y, z], group), '#557073', 3);
    }
    if (joints) {
      stroke(hip, knee, '#ffffff95', 1); stroke(knee, end, '#ffffff95', 1);
      ring(hip, 3.5, color); ring(knee, 4, color);
    }
    const miss = leg.error > 1e-8;
    if (miss) {
      stroke(end, goal, '#fff', 5); ctx.setLineDash([4, 2]);
      stroke(end, goal, alert, 3); ctx.setLineDash([]);
      ring(end, 4, alert);
    }
    const ink = miss ? alert : '#183b3e';
    ring(goal, miss ? 8 : 6, ink);
    stroke({x: goal.x - 3, y: goal.y}, {x: goal.x + 3, y: goal.y}, ink, 1.7);
    stroke({x: goal.x, y: goal.y - 3}, {x: goal.x, y: goal.y + 3}, ink, 1.7);
  }
}
function drawScene() {
  if (!width || !height) return;
  const a = current.nominal[frame], b = comparison[frame];
  if (renderer) {
    place(figures[0], a); place(figures[1], b);
    renderer.render(scene, camera);
  }
  ctx.clearRect(0, 0, width, height);
  marks(figures[0], a, palette[0]); marks(figures[1], b, palette[1]);
}

// Cache the curves while playing; the only moving element is the time cursor.
const graph = $('graph'), plot = graph.getContext('2d');
const traces = document.createElement('canvas'), pen = traces.getContext('2d');
let chartWidth, chartHeight, left, right;
function curves() {
  if (!chartWidth) return;
  const {low, high, nominal} = current;
  const series = [low, high, nominal.map(p => p.height), comparison.map(p => p.height)];
  if (result.source) series.push(result.source);
  let min = Infinity, max = -Infinity;
  for (const line of series) for (const n of line) {
    if (Number.isFinite(n)) { min = Math.min(n, min); max = Math.max(n, max); }
  }
  min = Math.floor(min * 20) / 20; max = Math.ceil(max * 20) / 20;
  const x = t => left + (right - left) * t / (result.frames - 1);
  const y = h => 9 + (max - h) * (chartHeight - 30) / Math.max(.01, max - min);
  pen.clearRect(0, 0, chartWidth, chartHeight);
  pen.font = '11px ui-monospace, monospace'; pen.fillStyle = '#53666a';
  pen.strokeStyle = '#d4dedc'; pen.lineWidth = 1;
  for (const h of [min, max]) {
    pen.textAlign = 'left'; pen.fillText(fmt(h), 1, y(h) + 4);
    pen.beginPath(); pen.moveTo(left, y(h)); pen.lineTo(right, y(h)); pen.stroke();
  }
  for (let t = 0; t < result.frames; t += result.fps / 2) {
    pen.textAlign = 'center'; pen.fillText(`${fmt(t / result.fps, 1)}s`, x(t), chartHeight - 3);
    pen.beginPath(); pen.moveTo(x(t), 9); pen.lineTo(x(t), y(min)); pen.stroke();
  }
  for (let t = 0; t < result.frames - 1; t++) {
    const valid = low[t] <= high[t] && low[t+1] <= high[t+1];
    pen.fillStyle = valid ? '#c8ddd596' : '#e45a2d42';
    if (!valid) { pen.fillRect(x(t), 9, x(t+1) - x(t) + .4, y(min) - 9); continue; }
    pen.beginPath(); pen.moveTo(x(t), y(low[t])); pen.lineTo(x(t+1), y(low[t+1]));
    pen.lineTo(x(t+1), y(high[t+1])); pen.lineTo(x(t), y(high[t])); pen.fill();
  }
  function line(values, color, dash, weight) {
    pen.strokeStyle = color; pen.lineWidth = weight; pen.setLineDash(dash); pen.beginPath();
    let start = true;
    values.forEach((h, t) => {
      if (!Number.isFinite(h)) { start = true; return; }
      if (start) pen.moveTo(x(t), y(h)); else pen.lineTo(x(t), y(h));
      start = false;
    });
    pen.stroke(); pen.setLineDash([]);
  }
  line(low, '#90aaa3', [], 1); line(high, '#90aaa3', [], 1);
  line(series[3], palette[1], [], 2.6); line(series[2], palette[0], [6, 4], 1.7);
  if (result.source) line(result.source, '#17262c', [2, 3], 1.6);
}
function cursor() {
  if (!chartWidth) return;
  const x = left + (right - left) * frame / (result.frames - 1);
  plot.clearRect(0, 0, chartWidth, chartHeight);
  plot.drawImage(traces, 0, 0, chartWidth, chartHeight);
  plot.fillStyle = '#12282c'; plot.fillRect(x - .8, 4, 1.6, chartHeight - 22);
  plot.beginPath(); plot.moveTo(x - 5, 1); plot.lineTo(x + 5, 1); plot.lineTo(x, 9); plot.fill();
}
function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  width = viewport.clientWidth; height = viewport.clientHeight;
  chartWidth = graph.clientWidth; chartHeight = graph.clientHeight;
  const style = getComputedStyle(graph);
  left = parseFloat(style.getPropertyValue('--left'));
  right = chartWidth - parseFloat(style.getPropertyValue('--right'));
  for (const c of [ctx, plot, pen]) {
    c.canvas.width = Math.round((c === ctx ? width : chartWidth) * dpr);
    c.canvas.height = Math.round((c === ctx ? height : chartHeight) * dpr);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  renderer?.setDrawingBufferSize(width, height, dpr);
  if (width && height) aim();
  curves(); showFrame();
}

function reading(id, pose) {
  const miss = pose.error > 1e-8;
  const amount = miss && pose.error < .00005 ? '<0.1' : fmt(pose.error * 1000, 1);
  text(id + 'Error', `${miss ? 'Error' : 'Contact'} · ${amount} mm`);
  $(id + 'Error').classList.toggle('bad', miss);
  text(id + 'Rate', pose.rateError > 1e-8 ? `Over rate limit +${fmt(pose.rateError, 3)} L/s` : '');
}
function showFrame() {
  reading('a', current.nominal[frame]); reading('b', comparison[frame]);
  text('frame', frameName(frame)); text('seconds', `${fmt(frame / result.fps)} s`);
  $('scrub').value = frame;
  $('prev').disabled = frame === 0; $('next').disabled = frame === result.frames - 1;
  drawScene(); cursor();
}
function tick(now) {
  clock += (now - lastTick) * result.fps * Number($('speed').value) / 1000;
  lastTick = now;
  if (clock > result.frames - 1) clock %= result.frames - 1;
  const t = Math.round(clock);
  if (t !== frame) { frame = t; showFrame(); }
  playing = requestAnimationFrame(tick);
}
function pause() {
  if (playing) cancelAnimationFrame(playing);
  playing = false;
  $('play').classList.remove('playing');
  $('play').setAttribute('aria-label', $('play').title = 'Play');
}
function seek(t) { pause(); frame = t; showFrame(); }
$('play').onclick = () => {
  if (playing) return pause();
  clock = frame; lastTick = performance.now();
  $('play').classList.add('playing');
  $('play').setAttribute('aria-label', $('play').title = 'Pause');
  playing = requestAnimationFrame(tick);
};
$('scrub').oninput = e => seek(e.target.valueAsNumber);
$('prev').onclick = () => seek(frame - 1);
$('next').onclick = () => seek(frame + 1);
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

function orbit(x, y) {
  yaw = clamp(x, -1.05, 1.05); pitch = clamp(y, .06, .65);
  aim(); drawScene();
}
let drag;
overlay.onpointerdown = e => {
  if (drag || e.button !== 0) return;
  overlay.setPointerCapture(e.pointerId);
  drag = {id: e.pointerId, x: e.clientX, y: e.clientY, yaw, pitch};
};
overlay.onpointermove = e => {
  if (e.pointerId === drag?.id) orbit(drag.yaw - (e.clientX - drag.x) * .008, drag.pitch + (e.clientY - drag.y) * .006);
};
overlay.onlostpointercapture = () => { drag = null; };
overlay.onkeydown = e => {
  const dx = (e.key === 'ArrowLeft') - (e.key === 'ArrowRight');
  const dy = (e.key === 'ArrowUp') - (e.key === 'ArrowDown');
  if (dx || dy) { e.preventDefault(); orbit(yaw + dx * .08, pitch + dy * .05); }
};
$('home').onclick = () => orbit(-.42, .24);
$('joints').onclick = () => {
  joints = !joints; $('joints').setAttribute('aria-pressed', joints); drawScene();
};

// A family result always refers to all three bodies, even while inspecting one.
function report() {
  const {radius, witness, feasible, cases} = result;
  const failures = cases.filter(c => !c.feasible);
  $('radius').classList.toggle('bad', !feasible);
  $('costs').hidden = $('units').hidden = !feasible;
  if (feasible) {
    const nominal = result.options.height;
    let edit = 0, locked = 0;
    for (const h of result.source) edit = Math.max(edit, Math.abs(h - nominal));
    for (const c of cases) {
      for (const pose of c.independent) locked = Math.max(locked, Math.abs(pose.height - nominal));
    }
    displayCost('radius', radius);
    displayCost('editCost', edit);
    displayCost('lockedCost', locked);
    text('explain', radius === 0
      ? 'No skeleton needs a correction of its own. The shared curve may still have to change.'
      : 'The smallest adaptation margin the skeletons need once the shared curve has been edited.');
  } else {
    text('radius', 'No solution');
    $('radius').removeAttribute('title');
    text('explain', `Unsolvable even on its own: ${failures.map(c => c.rig.name).join(', ')}. Adaptation cannot be used.`);
  }
  const proof = $('proof'); proof.replaceChildren();
  function jump(i, t, label, bound) {
    const button = document.createElement('button');
    button.textContent = label;
    const target = document.createElement('b');
    target.textContent = `${bound} · F${frameName(t)} ↗`;
    button.append(target); button.title = `${bodies[i].name} · Go to frame ${t}`;
    button.onclick = () => {
      pause(); selected = i; frame = t; inspect();
      if (matchMedia('(max-width: 880px)').matches) viewport.scrollIntoView({block: 'center'});
    };
    proof.append(button);
  }
  if (witness) {
    const summary = document.createElement('p');
    summary.textContent = `Bounds · ${feasible ? 'gap after the rate limit' : 'contradiction'} ${percent(witness.gap)}`;
    summary.title = String(witness.gap); proof.append(summary);
    for (const side of ['lower', 'upper']) {
      const {rig, frame: t, leg} = witness[side];
      const lower = side === 'lower';
      const value = cases[rig][lower ? 'low' : 'high'][t];
      jump(rig, t, `${lower ? 'Lower' : 'Upper'} · ${bodies[rig].name} · ${leg === 'rear' ? 'rear' : 'front'}`, fmt(value, 4));
    }
  } else if (!feasible) {
    cases.forEach((c, i) => {
      const t = c.high.findIndex(h => !Number.isFinite(h));
      if (t >= 0) jump(i, t, `${c.rig.name} · No horizontal reach`, 'First');
    });
  }
}
const terrain = [
  ['stride', 'Target spacing', .25, .85, .01, 'm'], ['rise', 'Step height', 0, .36, .01, 'm'],
  ['height', 'Nominal h', .68, .96, .01, 'L'], ['sourceRate', 'Source rate', 0, .24, .01, 'L/s'],
];
const anatomy = [
  ['thigh', 'Thigh', .30, .65, .01, 'm'], ['shin', 'Shin', .30, .65, .01, 'm'],
  ['kneeMax', 'Knee max', 60, 145, 1, '°'],
];
const fields = [];
function controls(parent, specs, source) {
  for (const [key, name, min, max, step, unit] of specs) {
    const label = document.createElement('label'); label.className = 'row';
    const title = document.createElement('span'); title.textContent = name;
    const input = document.createElement('input');
    Object.assign(input, {type: 'range', id: key, min, max, step});
    input.setAttribute('aria-label', name);
    const out = document.createElement('output'); out.htmlFor.add(key);
    input.oninput = () => { source()[key] = input.valueAsNumber; solve(); };
    label.append(title, input, out); $(parent).append(label);
    fields.push(() => {
      const n = source()[key]; input.value = n;
      out.value = `${fmt(n, step === 1 ? 0 : 2)} ${unit}`;
      input.setAttribute('aria-valuetext', out.value);
    });
  }
}
controls('terrain', terrain, () => options);
controls('bodyControls', anatomy, () => bodies[selected]);
const tabs = bodies.map(({name}, i) => {
  const tab = document.createElement('button'); tab.textContent = name;
  tab.onclick = () => { selected = i; inspect(); };
  $('rigs').append(tab); return tab;
});
let preferredMode = 'adapted';
function inspect() {
  current = result.cases[selected];
  const {rig} = current;
  tabs.forEach((tab, i) => tab.setAttribute('aria-pressed', i === selected));
  for (const field of fields) field();
  $('reference').value = options.reference;
  text('bodyName', `${rig.name} skeleton`); text('length', `L = ${fmt(rig.thigh + rig.shin)} m`);
  text('fixed', `At least ${rig.kneeMin}° of knee flexion · Rate limit ${fmt(rig.rate)} L/s`);
  for (const opt of $('mode').options) opt.disabled = !current[opt.value];
  $('mode').value = current[preferredMode] ? preferredMode : 'greedy';
  comparison = current[$('mode').value];
  $('sourceKey').hidden = !result.source;
  fit();
  if (width && height) aim();
  curves(); showFrame();
}
function solve() {
  result = run(options, bodies);
  $('scrub').max = result.frames - 1; text('last', frameName(result.frames - 1));
  report(); inspect();
}
$('mode').onchange = e => { preferredMode = e.target.value; inspect(); };
$('reference').onchange = e => { options.reference = e.target.value; solve(); };
$('reset').onclick = () => {
  pause(); Object.assign(options, defaults);
  rigs.forEach((rig, i) => Object.assign(bodies[i], rig));
  selected = 0; frame = 60; preferredMode = 'adapted'; $('speed').value = '1';
  yaw = -.42; pitch = .24; joints = true; $('joints').setAttribute('aria-pressed', true);
  solve();
};

// JSON exposes only the editable scalars. Validate the entire document before
// applying any value; names, rates and code never enter through this path.
function settings() {
  return {options, bodies: bodies.map(({thigh, shin, kneeMax}) => ({thigh, shin, kneeMax}))};
}
function validate(obj, specs, extra = 0) {
  if (!obj || typeof obj !== 'object' || Object.keys(obj).length !== specs.length + extra) return false;
  return specs.every(([key, , min, max, step]) => {
    const n = obj[key];
    return Number.isFinite(n) && n >= min && n <= max && Math.abs(n / step - Math.round(n / step)) < 1e-8;
  });
}
function parse() {
  let data;
  try { data = JSON.parse($('data').value); }
  catch (err) { if (!(err instanceof SyntaxError)) throw err; }
  if (!data || Object.keys(data).length !== 2 || !validate(data.options, terrain, 1) ||
      !['rear', 'chord'].includes(data.options.reference) || !Array.isArray(data.bodies) ||
      data.bodies.length !== bodies.length || !data.bodies.every(b => validate(b, anatomy))) {
    text('invalid', 'Invalid settings. Check the fields and the slider limits. Metre values take two decimals; angles must be whole numbers.');
    return null;
  }
  text('invalid', ''); return data;
}
$('json').onclick = () => {
  pause(); $('data').value = JSON.stringify(settings(), null, 2); text('invalid', ''); $('editor').showModal();
};
$('apply').onclick = () => {
  const data = parse(); if (!data) return;
  Object.assign(options, data.options);
  data.bodies.forEach((b, i) => Object.assign(bodies[i], b));
  $('editor').close(); solve();
};
$('download').onclick = () => {
  const data = parse(); if (!data) return;
  const a = document.createElement('a'); a.download = 'study-01.json';
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], {type: 'application/json'}));
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
solve();
const observer = new ResizeObserver(resize);
observer.observe(viewport); observer.observe(graph);
