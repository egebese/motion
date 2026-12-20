// Study 10 · what the instrument asks of the stride compiler and how it measures
// the answer. Nothing here decides feasibility: compileStride does. This module
// replays an answer on the forward marker positions that are drawn and reports
// the slide it finds there. No DOM.
import {compileStride, compilePace} from '../../runtime/stride.mjs';
import * as gait from './gait.mjs';

export const playback = [.8, 1.25]; // playback factors searched for a refused speed
export const loops = 3;             // repeats of the clip on the timeline
export const formats = {region: 'motion.stride.region/1', root: 'motion.stride.root/1'};
const fields = ['frames', 'duration', 'speed', 'tolerance', 'offset', 'rate', 'contacts'];
const now = () => globalThis.performance?.now() ?? Date.now();

// A contract document as typed or opened: the compiler's input, or one of this
// study's exports, whose `contract` is reopened. Messages are for the editor.
export function checked(data) {
  if (data && typeof data === 'object' && typeof data.format === 'string') {
    if (!Object.values(formats).includes(data.format) || !data.contract) throw new Error('Bu dosya bir Deney 10 sözleşmesi ya da dışa aktarımı değil.');
    data = data.contract;
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new TypeError('Sözleşme bir JSON nesnesi olmalı.');
  const extra = Object.keys(data).find(key => !fields.includes(key));
  if (extra) throw new RangeError(`Bilinmeyen alan: ${extra}. Beklenenler: ${fields.join(', ')}.`);
  const {frames, duration, speed, tolerance, offset, rate, contacts} = data;
  if (!Number.isSafeInteger(frames) || frames < 2 || frames > 600) throw new RangeError('frames: bir döngüdeki aralık sayısı, 2 ile 600 arasında tam sayı olmalı.');
  if (!(duration > 0) || !Number.isFinite(duration)) throw new RangeError('duration: döngü süresi, saniye cinsinden artı bir sayı olmalı.');
  if (!Array.isArray(speed) || speed.length !== 2 || !speed.every(Number.isFinite) || !(speed[0] < speed[1])) throw new RangeError('speed: [en az, en çok] m/s, en az < en çok olmalı.');
  for (const [key, value] of [['tolerance', tolerance], ['offset', offset], ['rate', rate]]) {
    if (!Number.isFinite(value) || value < 0) throw new RangeError(`${key}: sıfır ya da artı bir sayı olmalı.`);
  }
  if (!Array.isArray(contacts) || !contacts.length || contacts.length > 32) throw new RangeError('contacts: 1 ile 32 arasında temas içeren bir dizi olmalı.');
  const names = new Set();
  contacts.forEach((contact, k) => {
    const where = `contacts[${k}]`;
    if (!contact || typeof contact !== 'object') throw new TypeError(`${where}: nesne bekleniyor.`);
    const {name, start, x, to} = contact;
    const stray = Object.keys(contact).find(key => !['name', 'start', 'x', 'to'].includes(key));
    if (stray) throw new RangeError(`${where}: bilinmeyen alan ${stray}.`);
    if (typeof name !== 'string' || !name.trim() || names.has(name)) throw new RangeError(`${where}.name: boş olmayan, benzersiz bir ad olmalı.`);
    names.add(name);
    if (!Number.isInteger(start) || start < 0 || start >= frames) throw new RangeError(`${where}.start: 0 ile ${frames - 1} arasında tam sayı olmalı.`);
    if (!Array.isArray(x) || x.length < 2 || x.length > frames + 1 || !x.every(Number.isFinite)) throw new RangeError(`${where}.x: 2 ile ${frames + 1} arasında sayı içermeli (metre).`);
    if (to !== undefined && (!Array.isArray(to) || to.length !== x.length || !to.every(Number.isFinite))) throw new RangeError(`${where}.to: x ile aynı uzunlukta sayılar olmalı.`);
  });
  return {frames, duration, speed: [...speed], tolerance, offset, rate,
    contacts: contacts.map(({name, start, x, to}) => to ? {name, start, x: [...x], to: [...to]} : {name, start, x: [...x]})};
}

// One line per sample row keeps a contract readable and editable.
export function format(contract) {
  const row = values => `[${values.join(', ')}]`;
  const contacts = contract.contacts.map(({name, start, x, to}) =>
    `    {"name": ${JSON.stringify(name)}, "start": ${start},\n      "x": ${row(x)}${to ? `,\n      "to": ${row(to)}` : ''}}`);
  return `{\n  "frames": ${contract.frames},\n  "duration": ${contract.duration},\n  "speed": ${row(contract.speed)},\n` +
    `  "tolerance": ${contract.tolerance},\n  "offset": ${contract.offset},\n  "rate": ${contract.rate},\n  "contacts": [\n${contacts.join(',\n')}\n  ]\n}`;
}

// Compile a contract once. `cut` is the loop cut of the built-in gait that
// produced these samples, or null: only then is there a body to pose.
export function open(contract) {
  const started = now(), map = compileStride(contract), ms = now() - started;
  const cut = gait.cutOf(contract), {frames: N, duration: T} = contract;
  return {contract, map, ms, cut, clip: cut === null ? null : gait.poses(cut), N, T, dt: T / N, paces: new Map()};
}

// Forward marker samples at one rig blend, before any locomotion. With a body
// they are read from its FK, the positions that are drawn; `gap` is how far
// those lie from the contract's own affine blend (zero up to rounding).
export function tracks(exp, blend) {
  const {contract, clip, N} = exp, rig = clip && gait.rigOf(blend);
  let gap = 0;
  const rows = contract.contacts.map((contact, k) => {
    const to = contact.to ?? contact.x, marker = gait.markers[k];
    return Float64Array.from(contact.x, (x, j) => {
      const affine = x + blend * (to[j] - x);
      if (!clip) return affine;
      const p = gait.fk(clip[(contact.start + j) % N], rig).legs[marker.leg][marker.point][0];
      gap = Math.max(gap, Math.abs(p - affine));
      return p;
    });
  });
  return {rows, gap};
}

// Slide of every contact under a root: world position of each sample, the
// stationary anchor that suits it best (mid-range) and the half range left
// around it. `root` is the periodic correction r[0..N], or null for none.
export function measure(exp, rows, speed, root) {
  const {contract: {contacts}, N, dt} = exp;
  let half = 0, worst = 0;
  const list = contacts.map(({start}, k) => {
    let low = Infinity, high = -Infinity;
    const world = Float64Array.from(rows[k], (p, j) => {
      const f = start + j, at = p + speed * f * dt + (root ? root[f % N] : 0);
      low = Math.min(low, at); high = Math.max(high, at);
      return at;
    });
    const anchor = (low + high) / 2;
    let peak = 0;
    const dev = world.map((at, j) => { const d = at - anchor; if (Math.abs(d) > Math.abs(world[peak] - anchor)) peak = j; return d; });
    if (high - low > 2 * half) { half = (high - low) / 2; worst = k; }
    return {anchor, half: (high - low) / 2, dev, frame: start + peak};
  });
  return {contacts: list, half, worst};
}

// The same slide with `steps` poses drawn between neighbouring samples, joint
// angles and root blended linearly as in playback. The contract promises
// nothing there; this reports what the drawn motion does anyway.
export function between(exp, blend, speed, root, steps = 8) {
  const {contract: {contacts}, clip, N, dt} = exp, rig = gait.rigOf(blend);
  let half = 0;
  contacts.forEach(({start, x}, k) => {
    const marker = gait.markers[k];
    let low = Infinity, high = -Infinity;
    for (let j = 0; j < x.length - 1; j++) for (let s = 0; s <= steps; s++) {
      const f = start + j, t = s / steps, i = f % N;
      const p = gait.fk(gait.between(clip[i], clip[(i + 1) % N], t), rig).legs[marker.leg][marker.point][0];
      const at = p + speed * (f + t) * dt + (root ? root[i] + t * (root[i + 1] - root[i]) : 0);
      low = Math.min(low, at); high = Math.max(high, at);
    }
    half = Math.max(half, (high - low) / 2);
  });
  return half;
}

// How much of its two budgets a root uses: largest |r| and largest change per
// second on the clip clock, seam included.
export function spend(exp, root) {
  let offset = 0, rate = 0;
  for (let i = 0; i < exp.N; i++) {
    offset = Math.max(offset, Math.abs(root[i]));
    rate = Math.max(rate, Math.abs(root[i + 1] - root[i]) / exp.dt);
  }
  return {offset, rate};
}

const clamp = (value, [low, high]) => Math.min(high, Math.max(low, value));
// The closest admissible query: the same anatomy at another speed when one
// exists, else the closest anatomy that admits any speed. Null for an empty map.
export function nearest(map, blend, speed) {
  const range = map.range(blend);
  if (range) return {blend, speed: clamp(speed, range), anatomy: false};
  if (!map.vertices.length) return null;
  const blends = map.vertices.map(vertex => vertex.blend);
  const moved = clamp(blend, [Math.min(...blends), Math.max(...blends)]), span = map.range(moved);
  return span ? {blend: moved, speed: clamp(speed, span), anatomy: true} : null;
}

// Would another playback rate carry this speed on this rig? One compile per
// rig blend, kept with the experiment. Returns {playback, duration, range} with
// the admissible rate closest to 1×, or null if none in `playback` does.
export function paceOf(exp, blend, speed) {
  let pace = exp.paces.get(blend);
  if (!pace) {
    if (exp.paces.size > 64) exp.paces.clear();
    exp.paces.set(blend, pace = compilePace(exp.contract, {blend, playback}));
  }
  const fit = pace.at(speed);
  return fit ? {playback: fit.playback, duration: fit.duration, range: pace.range(speed)} : null;
}

// Everything the instrument shows for one query. `fit` is the compiler's
// answer or null; `best` its least-tolerance root at the same point, which a
// refused query draws instead, marked as refused. `before` and `after` are
// measured on `rows`, never taken from the solver.
export function ask(exp, blend, speed) {
  const {map, contract, clip} = exp;
  const fit = map.at(blend, speed), why = fit ? null : map.explain(blend, speed), best = map.best(blend, speed);
  const {rows, gap} = tracks(exp, blend), shown = fit ?? best;
  const before = measure(exp, rows, speed, null), after = shown ? measure(exp, rows, speed, shown.root) : null;
  const used = shown ? spend(exp, shown.root) : null;
  // An accepted answer has to survive its own replay on the drawn positions.
  const slack = 1e-9;
  const verified = Boolean(fit) && after.half <= contract.tolerance + slack && used.offset <= contract.offset + slack && used.rate <= contract.rate + slack;
  return {blend, speed, fit, why, best, shown, rows, gap, before, after, used, verified,
    range: map.range(blend), near: fit ? null : nearest(map, blend, speed),
    pace: fit || !why || why.reason !== 'cycle' ? null : paceOf(exp, blend, speed),
    fine: clip && shown ? {before: between(exp, blend, speed, null), after: between(exp, blend, speed, shown.root)} : null};
}

// Which budget a limiting cycle leans on, read from its steps: the seam pin
// with the full offset, a rate-limited stretch of root, or contacts alone.
export function kindOf(cut, contract) {
  const pinned = cut.steps.some(step => step.from < 0 || step.to < 0);
  if (cut.steps.some(step => (step.from < 0 || step.to < 0) && step.distance > 0 && Math.abs(step.distance - contract.offset) <= 1e-12)) return 'offset';
  if (cut.steps.some(step => step.distance > 0)) return pinned ? 'seamRate' : 'rate';
  return pinned ? 'seam' : 'contacts';
}

const plain = ({c, b, v, count, steps}) => ({c, b, v, count, steps});
// The compiled region as data: with its vertices' roots and anchors a runtime
// can interpolate any admitted query without the solver.
export function regionDocument(exp) {
  const {contract, map} = exp;
  return {format: formats.region, units: 'm, s; blend 0…1', rule: 'cut holds where c + b·blend + v·speed ≥ 0', contract,
    vertices: map.vertices.map(({blend, speed, root, anchors}) => ({blend, speed, root, anchors})), cuts: map.cuts.map(plain)};
}
// Playable root samples of an accepted query: forward[i] is the root's world
// travel at times[i]; a later loop adds advance per loop.
export function rootDocument(exp, answer) {
  const {contract, N, T, dt} = exp, {fit, blend, speed, before, after} = answer;
  const mm = value => Math.round(value * 1e6) / 1e3;
  return {format: formats.root, units: 'm, s; measured in mm', blend, speed, frames: N, duration: T, advance: speed * T,
    use: 'forward(t) = speed·t + root[i] + (f − i)·(root[i+1] − root[i]), f = (t mod duration)·frames/duration, i = floor(f)',
    times: fit.root.map((_, i) => i * dt), root: fit.root, forward: fit.root.map((r, i) => speed * i * dt + r),
    anchors: contract.contacts.map(({name}, k) => ({name, x: fit.anchors[k]})),
    measured: {tolerance: mm(contract.tolerance), before: mm(before.half), after: mm(after.half),
      contacts: contract.contacts.map(({name}, k) => ({name, before: mm(before.contacts[k].half), after: mm(after.contacts[k].half)}))},
    contract};
}

// A hand-sized contract with no body behind it: two markers that touch in
// turn with air between them, as in a run. It is drawn as markers only.
const marks = {frames: 12, duration: .6, speed: [1.6, 3.2], tolerance: .005, offset: .03, rate: .5, contacts: [
  {name: 'A', start: 0, x: [.21, .104, -.012, -.132, -.25], to: [.252, .125, -.014, -.158, -.3]},
  {name: 'B', start: 6, x: [.2, .084, -.026, -.142, -.264], to: [.24, .101, -.031, -.17, -.317]},
]};

// Presets: [id, contract, opening query].
export const examples = [
  ...gait.examples.map(({id, settings, query}) => ({id, contract: gait.contractOf(settings), query})),
  {id: 'marks', contract: marks, query: {blend: .5, speed: 2.5}},
];
