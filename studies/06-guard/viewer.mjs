// Instrument for Study 06. It sets Study 05's contact-feedback controller beside
// the guarded one on the same plan, body and disturbance. Everything shown is
// read from run()'s result: the viewer adds no physics, only the limits needed
// to colour a value. The stage is Study 05's; slot A is `feedback`, B `guarded`.
import {fmt, signed, frameName} from '../03-repair/labels.mjs';
import {validated, format, download} from '../03-repair/library.mjs';
import {createStage, angles, colours} from '../05-forward/stage.mjs';

const $ = id => document.getElementById(id);
function text(id, value) {
  const node = $(id);
  if (node.textContent !== value) node.textContent = value;
}
const pressed = (id, on) => $(id).setAttribute('aria-pressed', on);
const stage = createStage($('viewport'), $('scene'), $('overlay'));
stage.show.side = true; // both simulated bodies are on screen unless one is singled out

const keys = ['feedback', 'guarded'], names = ['Study 05', 'Guarded'];
const letters = 'AB', readings = ['a', 'b'], none = [null, null], nothing = [], orders = [[1, 0], [0, 1]];
const railCap = 450, weakShare = .02;
const resultFormat = 'motion.guard/1';
// The unplanned force acts on samples `start` up to, not including, `stop`.
const usual = Object.freeze({kick: 0, substeps: 16, start: 45, stop: 51});

// Every measured quantity. `gate` rows are Study 05's tracking gates, `guard`
// rows the rail limits a true pass also has to meet, `info` rows decide nothing.
// `peak` reads the 2 s extreme, `now` the value at a 60 Hz sample.
const share = ({normal: [rear, front]}) => rear + front > 0 ? Math.min(rear, front) / (rear + front) : 0;
const gate = (key, name, unit, limit, digits, tip, rail = false) =>
  ({key, name, unit, limit, digits, tip, rail, gate: true, peak: run => run.metrics[key], now: (run, t) => run.frames[t][key]});
const measures = [
  gate('hipMm', 'Hip position', 'mm', 30, 1, 'Distance of the simulated hip from the planned hip'),
  gate('driftMm', 'Ankle drift', 'mm', 10, 1, 'Horizontal distance of the ankle from its foot target; worse foot'),
  gate('pitchDeg', 'Torso tilt', '°', 5, 2, 'Deviation of the torso from vertical; unsigned'),
  gate('jointDeg', 'Joint angle', '°', 10, 2, 'Largest deviation from the planned angle over the six joints'),
  gate('angleExcessDeg', 'Range excess', '°', 1, 2, 'Largest excess beyond the knee and ankle angle limits'),
  gate('railMm', 'Rail tracking error', 'mm', 10, 1, 'Deviation from the planned travel on the waist rail; sliding body only', true),
  gate('penetrationMm', 'Pad penetration', 'mm', 3, 2, 'Depth to which a heel or toe pad sinks into the platform'),
  {key: 'lossMs', name: 'Contact loss', unit: 'ms', limit: 10, digits: 1,
    tip: 'Longest unbroken time for which one foot’s normal force stays below 2% of the total (or both feet are unloaded)',
    peak: run => run.metrics.longestLossMs},
  {key: 'accel', name: 'Rail acceleration', short: 'accel', unit: 'm/s²', limit: 5, digits: 1, rail: true, guard: true, bare: true,
    tip: 'Magnitude of the rail acceleration measured at every physics step, one-step spikes included. The instantaneous value is the peak over the steps of the 60 Hz interval that leads to this sample',
    peak: run => run.metrics.railAccelMps2, now: (run, t) => run.surge[t]},
  {key: 'speed', name: 'Rail speed', short: 'speed', unit: 'm/s', limit: .75, digits: 3, rail: true, guard: true, bare: true,
    tip: 'Magnitude of the rail speed measured at every physics step', peak: run => run.metrics.railSpeedMps},
  {key: 'travel', name: 'Rail travel', short: 'travel', unit: 'mm', limit: 180, digits: 1, rail: true, guard: true,
    tip: 'Distance of the upper body from the middle of the rail', peak: run => 1000 * run.metrics.railTravelM,
    now: (run, t) => 1000 * Math.abs(run.frames[t].pose.carriage)},
  {key: 'over', name: 'Accel over limit', unit: 'steps', digits: 0, rail: true, info: true,
    tip: 'Number of physics steps on which the rail acceleration exceeded the 5 m/s² limit; they need not be consecutive', peak: run => run.overSteps},
  {key: 'corrections', name: 'Rail interventions', unit: '×', digits: 0, rail: true, info: true,
    tip: 'Number of times the guarded controller intervened in the rail command; the Study 05 controller has no such guard',
    peak: run => run.metrics.corrections},
  {key: 'share', name: 'Weak-foot share', unit: '%', digits: 1, floor: 100 * weakShare, span: 50, info: true,
    tip: 'Share of the weaker foot in the total normal force. What counts as a failure is an unbroken loss below 2% that lasts more than 10 ms',
    peak: run => 100 * run.metrics.minShare, now: (run, t) => 100 * share(run.frames[t])},
  {key: 'liftMm', name: 'Foot lift', unit: 'mm', digits: 1, info: true, tip: 'Smaller of the heel and toe clearances, on the worse foot',
    peak: run => run.metrics.liftMm, now: (run, t) => run.frames[t].liftMm},
  {key: 'use', name: 'Motor use', unit: '%', digits: 0, info: true,
    tip: 'Highest ratio of an applied torque or rail force to its limit; clipped at the limit', peak: run => 100 * run.metrics.peakUtilization},
];
const tracked = measures.filter(m => m.gate), guards = measures.filter(m => m.guard);
const surge = guards[0];
// A force exactly as requested: 22.5 N is not shown as 23 N.
const force = n => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)} N`;
const windowOf = ({start, stop}, fps = 60) => `${fmt(start / fps)}–${fmt(stop / fps)} s`;
const ticksOf = ({start, stop}) => `from sample ${start} up to sample ${stop}`;
// Millimetres read as metres once a failed run has left the plan.
function amount(value, {unit, digits, bare}, plain = bare) {
  if (!Number.isFinite(value)) return '—';
  if (unit === '%') return `${fmt(value, digits)}%`;
  if (unit === 'mm' && value >= 1000) return `${fmt(value / 1000, 2)} m`;
  return plain ? fmt(value, digits) : `${fmt(value, digits)} ${unit === 'steps' && value === 1 ? 'step' : unit}`;
}
const boundOf = m => m.limit !== undefined ? `≤ ${m.limit}${m.bare ? '' : ` ${m.unit}`}` : m.floor !== undefined ? `≥ ${m.floor}%` : 'info';

// Labels describe the request, never the outcome: the simulation decides that.
const weak = {bodies: [{thigh: .41, shin: .425, kneeMax: 121}, {thigh: .475, shin: .49, kneeMax: 109}, {thigh: .535, shin: .555, kneeMax: 90}],
  rig: 2, stride: .58, rise: .075, strength: 1, objective: 'carriage'};
const examples = [
  {key: 'default', name: 'Default · sliding body, no kick', program: {}},
  {key: 'steady', name: 'Hard case 1 · steady +37 N push, 72 kg · +30 N force',
    program: {...weak, push: 37, mass: 72}, experiment: {kick: 30}},
  {key: 'windows', name: 'Hard case 2 · push windows, 79 kg + 3 kg payload · +30 N force',
    program: {...weak, push: -28, mass: 79, payload: 3, offset: .12, events: [{from: 16, to: 63, push: 30}, {from: 51, to: 83, push: -17}]},
    experiment: {kick: 30}},
  {key: 'timing', name: 'Late kick · steady +46 N push, 70 kg · +22.5 N force, 1.22–1.35 s',
    program: {objective: 'carriage', rig: 2, bodies: [{thigh: .40, shin: .455, kneeMax: 115}, {thigh: .505, shin: .47, kneeMax: 104}, {thigh: .555, shin: .515, kneeMax: 88}],
      stride: .57, rise: .081, strength: 1, push: 46, mass: 70},
    experiment: {start: 73, stop: 81, kick: 22.5, substeps: 16}},
];
// Why no simulation was run: [headline, sentence].
const reasons = {
  unavailable: ['No starting path', 'The kinematic limits of the selected skeleton conflict; Study 03 cannot build a starting path.'],
  friction: ['Insufficient friction', 'The planned push exceeds the friction limit; Study 03 refused the plan.'],
  noCandidate: ['No feasible height', 'Study 03 found no hip height that can be held within the allowed margin.'],
  rate: ['Rate limit', 'Study 03 found no hip path that stays within the rate limit.'],
  carriage: ['No rail path found', 'Study 03 found no verified rail path.'],
  partial: ['Partial plan', 'The Study 03 plan does not pass the inverse-dynamics test on every frame. A partial plan is not simulated forward.'],
  unscored: ['Plan not tested', 'The accelerations of the Study 03 plan could not be tested. A plan that was not accepted is not simulated.'],
  payloadChange: ['Changing payload', 'The carried payload changes during the motion. This model simulates a constant payload only.'],
  point: ['Point sole', 'The sole length is zero. A point contact without heel and toe pads is not simulated.'],
};
const reasonOf = key => reasons[key] ?? [key, 'There is no accepted plan for this program.'];

let program = {}, resolved = validated(program), experiment = {...usual};
let preset = examples[0].key; // key of the untouched example on screen, or ''
// `current` is the digest of the result on screen, or null: nothing is drawn
// from a result that failed, was refused by the shape check or went missing.
let current = null, frame = 60, inspected = 1, quantity = measures[0], full = false;
let playing = null, clock, lastTick, periodStart, draws;
let worker = null, solving = false, requested = false, revision = 0, sent = 0, impatient;
const patience = 4000;

const simulated = () => Boolean(current && !current.reason);
// Letters of the drawn slots whose simulated body leaves the planned framing.
const leavers = () => [0, 1].filter(i => stage.leaves[i] && (stage.show.side || i === inspected)).map(i => letters[i]);
const stampOf = t => `F${frameName(t)}`;
const tagOf = c => `${c.result.rig.name} · ${c.railed ? 'sliding body' : 'rigid body'}`;
function notice(message, bad = false) {
  text('notice', message); $('notice').classList.toggle('bad', bad);
}
function setState(state) {
  document.body.dataset.state = state;
  document.body.dataset.reason = current?.reason ?? '';
  document.body.classList.toggle('pending', state === 'pending');
  $('exportResult').disabled = !current || state === 'pending' || state === 'error';
}

// --- Result intake ---------------------------------------------------------
// `accel[k]` is the rail acceleration over physics step k. Sample t closes the
// 60 Hz interval of steps (t−1)·substeps … t·substeps−1, so `surge[t]` is the
// largest magnitude measured on the way to it.
function digest(result) {
  const reject = why => { throw new Error(`Unexpected result format: ${why}.`); };
  if (!result || typeof result !== 'object') reject('no object');
  const {program: o, experiment: e, rig, reference, reason, fps} = result;
  if (!o || typeof o !== 'object' || !e || typeof e !== 'object' || !rig) reject('program or experiment missing');
  if (reference !== null && !Array.isArray(reference)) reject('reference');
  if (reason !== null && typeof reason !== 'string') reject('reason');
  if (!(fps > 0) || ![8, 16, 32].includes(e.substeps)) reject('fps or substeps');
  if (!Number.isInteger(e.start) || !Number.isInteger(e.stop) || !Number.isFinite(e.kick)) reject('force window');
  const railed = o.objective === 'carriage', n = reference?.length ?? 0, steps = (n - 1) * e.substeps;
  const c = {result, reason, railed, fps, n, steps, hz: fps * e.substeps, pair: none};
  if (reason !== null) return c;
  if (n < 2) reject('reference');
  c.pair = keys.map(key => {
    const trial = result[key];
    if (!trial || !Array.isArray(trial.frames) || trial.frames.length !== n || !trial.metrics) reject(key);
    const {frames, metrics, accel} = trial;
    if (typeof metrics.pass !== 'boolean' || typeof metrics.strictPass !== 'boolean') reject(`${key}.metrics`);
    if (railed && accel?.length !== steps) reject(`${key}.accel`);
    const run = {frames, metrics, accel: railed ? accel : null, envelope: null,
      surge: new Float64Array(n), peak: 0, worst: 0, overSteps: 0, firstOver: null};
    if (railed) for (let k = 0; k < steps; k++) {
      const a = Math.abs(accel[k]), t = Math.floor(k / e.substeps) + 1;
      if (a > run.surge[t]) run.surge[t] = a;
      if (a > run.peak) { run.peak = a; run.worst = t; }
      if (a > surge.limit) { run.overSteps++; run.firstOver ??= t; }
    }
    // Per sample: the tracking gates and the rail limits that are past their bound.
    run.failed = frames.map(row => tracked.filter(g => (railed || !g.rail) && row[g.key] > g.limit));
    run.out = frames.map((_, t) => railed ? guards.filter(g => g.now?.(run, t) > g.limit) : nothing);
    run.weak = frames.map(row => share(row) < weakShare);
    run.first = metrics.firstFailure == null ? null : Math.min(metrics.firstFailure, n - 1);
    run.marks = [];
    for (let t = 0; t < n; t++) if (run.failed[t].length || run.out[t].length || t === run.first) run.marks.push(t);
    // The 2 s rail extremes past their limit, as the study measured them.
    run.breaches = railed ? guards.filter(g => g.peak(run) > g.limit) : nothing;
    return run;
  });
  return c;
}

// --- Playback ----------------------------------------------------------------
function pause() {
  if (playing !== null) cancelAnimationFrame(playing);
  playing = null;
  $('play').classList.remove('playing');
  $('play').setAttribute('aria-label', $('play').title = 'Play');
  text('fps', '');
}
function seek(t) {
  if (!current?.n) return;
  pause(); frame = Math.min(current.n - 1, Math.max(0, t)); showFrame();
}
function tick(now) {
  clock += (now - lastTick) * current.fps * Number($('speed').value) / 1000;
  lastTick = now;
  if (clock > current.n - 1) clock %= current.n - 1;
  const t = Math.round(clock);
  if (t !== frame) { frame = t; showFrame(); draws++; }
  if (now - periodStart >= 500) {
    text('fps', `${fmt(1000 * draws / (now - periodStart), 0)} fps`);
    periodStart = now; draws = 0;
  }
  playing = requestAnimationFrame(tick);
}
$('fps').title = 'Distinct samples drawn per second; the record is always 60 Hz';
$('play').onclick = () => {
  if (!current || current.n < 2) return;
  if (playing !== null) return pause();
  clock = frame; draws = 0; lastTick = periodStart = performance.now();
  $('play').classList.add('playing');
  $('play').setAttribute('aria-label', $('play').title = 'Pause');
  playing = requestAnimationFrame(tick);
};
$('prev').onclick = () => seek(frame - 1);
$('next').onclick = () => seek(frame + 1);
$('scrub').onpointerdown = pause;
$('scrub').oninput = e => seek(e.target.valueAsNumber);
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

// --- Tables --------------------------------------------------------------------
function table(id, specs) {
  const body = $(id).tBodies[0];
  return specs.map(spec => {
    const tr = body.insertRow();
    tr.className = spec.info ? 'info' : spec.guard ? 'guard' : '';
    const th = document.createElement('th');
    th.scope = 'row'; th.textContent = spec.bare ? `${spec.name} · ${spec.unit}` : spec.name; th.title = spec.tip; tr.append(th);
    const cells = [tr.insertCell(), tr.insertCell()];
    tr.insertCell().textContent = boundOf(spec);
    return {spec, tr, cells};
  });
}
// `read(spec, run)` gives the value of one row for one trial.
function fill(rows, read) {
  const c = current, pair = c?.pair ?? none;
  for (const {spec, tr, cells} of rows) {
    tr.hidden = Boolean(spec.rail && c && !c.railed);
    if (tr.hidden) continue;
    pair.forEach((run, i) => {
      const value = run ? read(spec, run) : NaN;
      cells[i].textContent = amount(value, spec);
      cells[i].className = !run ? 'none' : value > spec.limit ? 'bad' : value < spec.floor ? 'weak' : '';
    });
  }
}
const peakRows = table('gates', measures), nowRows = table('now', measures.filter(m => m.now));
const peakOf = (spec, run) => spec.peak(run), nowOf = (spec, run) => spec.now(run, frame);
for (const m of measures) {
  if (m.limit === undefined) continue;
  const dt = document.createElement('dt'), dd = document.createElement('dd');
  dt.textContent = `${m.name} ≤ ${m.limit} ${m.unit}`; dd.textContent = `${m.tip}.`;
  $('thresholds').append(dt, dd);
}
// The lower chart plots any sampled quantity but the acceleration, which has the
// upper chart to itself; rail quantities are offered only on the rail.
function offer() {
  const railed = current?.railed ?? true;
  const list = measures.filter(m => m.now && m !== surge && (railed || !m.rail));
  if (!list.includes(quantity)) quantity = list[0];
  if ($('quantity').length !== list.length) $('quantity').replaceChildren(...list.map(m => new Option(m.name, m.key)));
  $('quantity').value = quantity.key;
}
$('quantity').onchange = e => { quantity = measures.find(m => m.key === e.target.value); plot(); };

// --- Frame ---------------------------------------------------------------------
function showFrame() {
  const c = current, n = c?.n ?? 0, pair = c?.pair ?? none;
  for (const id of ['prev', 'play', 'next', 'scrub']) $(id).disabled = n < 2;
  document.body.dataset.frame = n ? frame : '';
  text('frame', n ? frameName(frame) : '—'); text('last', n ? frameName(n - 1) : '—');
  text('seconds', n ? `${fmt(frame / c.fps)} s` : '');
  text('where', n ? `${c.result.rig.name} · ${stampOf(frame)}` : '');
  if (n) {
    $('scrub').max = n - 1; $('scrub').value = frame;
    $('prev').disabled = frame === 0; $('next').disabled = frame === n - 1;
  }
  pair.forEach((run, i) => {
    const id = readings[i];
    let state = c?.reason ? 'Not simulated' : '', kind = 'unscored', note = c?.reason ? reasonOf(c.reason)[0] : '';
    if (run) {
      const row = run.frames[frame], lost = run.failed[frame], out = run.out[frame];
      const late = run.first !== null && frame >= run.first;
      kind = lost.length || out.length || late ? 'bad' : '';
      state = lost.length ? `Past threshold · ${lost.slice(0, 2).map(g => g.name).join(', ')}${lost.length > 2 ? ` +${lost.length - 2}` : ''}`
        : out.length ? `Past rail limit · ${out.map(g => `${g.short} ${amount(g.now(run, frame), g, false)}`).join(', ')}`
        : late ? `Within limits · failed at ${stampOf(run.first)}`
        : run.weak[frame] ? 'Within limits · weak contact' : 'Within limits';
      note = `Hip ${amount(row.hipMm, measures[0])} · Tilt ${fmt(row.pitchDeg, 1)}°${
        c.railed ? ` · Rail accel ${fmt(run.surge[frame], 1)} m/s²` : ''}`;
    }
    text(id + 'State', state); $(id + 'State').className = `reading ${kind}`; text(id + 'Note', note);
    $(id + 'Reading').classList.toggle('off', Boolean(run) && !stage.show.side && i !== inspected);
  });
  if (n) $('scrub').setAttribute('aria-valuetext', `Sample ${frame}, ${fmt(frame / c.fps)} s. A: ${$('aState').textContent}. B: ${$('bState').textContent}.`);
  fill(nowRows, nowOf);
  const run = pair[inspected], row = run?.frames[frame];
  text('contact', row ? `${letters[inspected]} · normal rear ${fmt(row.normal[0], 0)} N · front ${fmt(row.normal[1], 0)} N${
    c.railed ? ` · rail force ${signed(row.railN, 0)} / ±${railCap} N` : ''}${
    row.kickN ? ` · unexpected force ${force(row.kickN)}` : ''}` : '');
  $('contact').classList.toggle('bad', Boolean(row?.kickN));
  if (run) {
    const at = run.marks.indexOf(frame), lost = [...run.failed[frame], ...run.out[frame]];
    text('failAt', at < 0 ? `${run.marks.length} marked sample${run.marks.length === 1 ? '' : 's'}` : `${at + 1} / ${run.marks.length} · ${
      lost.map(g => g.name).join(', ') || 'exceeded on a substep'}`);
  }
  stage.seek(n ? frame : 0, inspected);
  plot();
}

// --- Chart -----------------------------------------------------------------------
// On the rail the upper chart is the signed rail acceleration of every physics
// step against ±5 m/s²; the lower one is a sampled quantity with its bound.
// Below them one lane per trial for the tracking gates (red: a sampled gate is
// out, amber: a foot below 2%, tick: first failure) and one for the rail limits.
const graph = $('graph'), g2 = graph.getContext('2d');
const pad = {left: 64, right: 12};
const ink = '#18292d', dim = '#53666a', red = '#aa3518';
let gw = 0, gh = 0;
function resizeGraph() {
  const dpr = Math.min(2, window.devicePixelRatio || 1), css = getComputedStyle(graph.parentElement);
  pad.left = parseFloat(css.getPropertyValue('--left')) || pad.left;
  pad.right = parseFloat(css.getPropertyValue('--right')) || pad.right;
  gw = graph.clientWidth; gh = graph.clientHeight;
  graph.width = Math.round(gw * dpr); graph.height = Math.round(gh * dpr);
  g2.setTransform(dpr, 0, 0, dpr, 0, 0);
  plot();
}
function rule(xa, ya, xb, yb) {
  g2.beginPath(); g2.moveTo(xa, ya); g2.lineTo(xb, yb); g2.stroke();
}
function caption(str, x, y) {
  g2.textAlign = 'left';
  g2.lineWidth = 4; g2.strokeStyle = '#fcfdfbd9'; g2.strokeText(str, x, y);
  g2.fillStyle = dim; g2.fillText(str, x, y);
}
// The least and greatest acceleration of the physics steps under each pixel
// column, so a one-step spike survives any chart width. Cached per width.
function envelopeOf(run, columns) {
  if (run.envelope?.lo.length === columns) return run.envelope;
  const lo = new Float32Array(columns).fill(Infinity), hi = new Float32Array(columns).fill(-Infinity);
  const {accel} = run, scale = columns / accel.length;
  for (let k = 0; k < accel.length; k++) {
    const i = Math.min(columns - 1, Math.floor((k + .5) * scale)), a = accel[k];
    if (a < lo[i]) lo[i] = a;
    if (a > hi[i]) hi[i] = a;
  }
  return run.envelope = {lo, hi};
}
function surges(c, x, x0, x1, top, bottom) {
  const {pair} = c, {limit} = surge, peak = Math.max(pair[0].peak, pair[1].peak);
  // Unless the full scale is asked for the axis stops at four times the limit
  // and says so; taller spikes run along its edge and keep their true width.
  const clipped = !full && peak > 4 * limit;
  const max = clipped ? 4 * limit : Math.max(1.05 * peak, 1.5 * limit);
  const mid = (top + bottom) / 2, half = (bottom - top) / 2;
  const y = a => mid - half * Math.max(-1, Math.min(1, a / max));
  g2.fillStyle = '#cb391512';
  g2.fillRect(x0, top, x1 - x0, y(limit) - top); g2.fillRect(x0, y(-limit), x1 - x0, bottom - y(-limit));
  // The 60 Hz interval whose steps the current sample summarises.
  if (frame) { g2.fillStyle = '#18292d16'; g2.fillRect(x(frame - 1), top, x(frame) - x(frame - 1), bottom - top); }
  g2.lineWidth = 1; g2.strokeStyle = '#9fb0ae'; rule(x0, mid, x1, mid);
  g2.strokeStyle = red; g2.lineWidth = 1.3; g2.setLineDash([5, 4]);
  rule(x0, y(limit), x1, y(limit)); rule(x0, y(-limit), x1, y(-limit));
  g2.setLineDash([]);
  g2.textAlign = 'right';
  const gap = y(-limit) - y(limit);
  if (gap >= 12 && y(limit) - top >= 13) {
    g2.fillStyle = red; g2.fillText(`+${limit}`, x0 - 7, y(limit)); g2.fillText(`−${limit}`, x0 - 7, y(-limit));
  }
  g2.fillStyle = dim;
  if (gap >= 26) g2.fillText('0', x0 - 7, mid);
  const edge = fmt(max, max < 10 ? 1 : 0);
  g2.fillText(`${clipped ? '> ' : ''}+${edge}`, x0 - 7, top + 2); g2.fillText(`${clipped ? '< ' : ''}−${edge}`, x0 - 7, bottom - 2);
  const columns = Math.max(1, Math.round(x1 - x0)), step = (x1 - x0) / columns;
  g2.save();
  g2.beginPath(); g2.rect(x0, top - 1, x1 - x0, bottom - top + 2); g2.clip();
  for (const slot of orders[inspected]) {
    const {lo, hi} = envelopeOf(pair[slot], columns);
    g2.beginPath();
    let open = false;
    for (let i = 0; i < columns; i++) {
      if (!(lo[i] <= hi[i])) continue; // no physics step under this column
      const px = x0 + (i + .5) * step;
      if (open) g2.lineTo(px, y(lo[i])); else g2.moveTo(px, y(lo[i]));
      g2.lineTo(px, y(hi[i]));
      open = true;
    }
    g2.strokeStyle = colours.trials[slot];
    g2.lineWidth = slot === inspected ? 1.6 : 1.1;
    g2.globalAlpha = slot === inspected ? 1 : .75;
    g2.stroke();
  }
  g2.restore();
  const peaks = `peak A ${fmt(pair[0].peak, 1)} · B ${fmt(pair[1].peak, 1)}`;
  caption(x1 - x0 < 440 ? `Accel m/s² · ${peaks}` : `Rail acceleration · m/s² · every physics step, ${c.hz} Hz · ${peaks}`, x0 + 6, top + 7);
}
function tracks(c, x, x0, x1, top, base) {
  const q = quantity, {pair, n} = c;
  let peak = 0;
  for (const run of pair) for (let t = 0; t < n; t++) {
    const value = q.now(run, t);
    if (value > peak && value < Infinity) peak = value;
  }
  const bound = q.limit ?? q.floor;
  // A failed run can be a hundred times past its gate: the axis stops at four
  // times the gate, says so, and the curve runs along the top edge.
  const max = q.limit ? Math.min(Math.max(peak, 1.25 * q.limit), 4 * q.limit) : q.span ?? Math.max(peak, 1);
  const y = value => base - (base - top) * Math.min(Math.max(value, 0), max) / max;
  g2.strokeStyle = '#9fb0ae'; g2.lineWidth = 1; rule(x0, base, x1, base);
  g2.textAlign = 'right'; g2.fillStyle = dim;
  g2.fillText(`${peak > max ? '> ' : ''}${fmt(max, max < 10 ? 1 : 0)} ${q.unit}`, x0 - 7, top + 2);
  g2.fillText('0', x0 - 7, base);
  if (bound < max) {
    g2.strokeStyle = g2.fillStyle = red;
    g2.setLineDash([5, 4]); g2.lineWidth = 1.3; rule(x0, y(bound), x1, y(bound));
    g2.setLineDash([]);
    if (y(bound) - top > 13 && base - y(bound) > 11) g2.fillText(`${bound} ${q.unit}`, x0 - 7, y(bound));
  }
  // The inspected trial is drawn last and heaviest.
  g2.save();
  g2.beginPath(); g2.rect(x0 - 2, top - 3, x1 - x0 + 4, base - top + 6); g2.clip();
  for (const slot of orders[inspected]) {
    const run = pair[slot];
    g2.beginPath();
    let open = false;
    for (let t = 0; t < n; t++) {
      const value = q.now(run, t);
      if (!Number.isFinite(value)) { open = false; continue; }
      if (open) g2.lineTo(x(t), y(value)); else g2.moveTo(x(t), y(value));
      open = true;
    }
    g2.strokeStyle = colours.trials[slot];
    g2.lineWidth = slot === inspected ? 2.4 : 1.5;
    g2.globalAlpha = slot === inspected ? 1 : .8;
    g2.stroke();
  }
  g2.restore();
  pair.forEach((run, slot) => {
    const value = q.now(run, frame);
    if (!Number.isFinite(value)) return;
    g2.beginPath(); g2.arc(x(frame), y(value), slot === inspected ? 4 : 3, 0, 2 * Math.PI);
    g2.fillStyle = '#fcfdfb'; g2.fill(); g2.strokeStyle = colours.trials[slot]; g2.lineWidth = 2; g2.stroke();
  });
  caption(x1 - x0 < 440 ? q.name : `${q.name} · 60 Hz samples`, x0 + 6, top + 7);
}
function plot() {
  g2.clearRect(0, 0, gw, gh);
  const c = current, shown = simulated();
  text('plotName', !shown ? '' : c.railed ? 'Rail acceleration and tracking' : 'Tracking');
  $('axis').hidden = !(shown && c.railed);
  $('windowKey').hidden = !(shown && c.result.experiment.kick);
  if (!shown || !gw) return;
  const {n, pair} = c, x0 = pad.left, x1 = gw - pad.right;
  const x = t => x0 + (x1 - x0) * t / (n - 1);
  const lanes = c.railed ? ['track', 'rail', 'track', 'rail'] : ['track', 'track'], each = lanes.length / 2;
  const top = 12, lanesTop = gh - 1 - 9 * lanes.length, base = lanesTop - 9;
  const cut = Math.round(top + (base - top) * .56);
  g2.lineCap = g2.lineJoin = 'round';
  g2.font = '600 11px ui-monospace, monospace';
  g2.textBaseline = 'middle';
  // Force window, only when a force acts in it: samples start … stop, stop excluded.
  const {kick, start, stop} = c.result.experiment;
  if (kick) {
    g2.fillStyle = '#ac4b1630';
    g2.fillRect(x(start), top - 6, x(Math.min(stop, n - 1)) - x(start), gh - top + 6);
  }
  g2.strokeStyle = '#d5dfde'; g2.lineWidth = 1;
  for (let t = 0; t < n; t += c.fps / 2) rule(x(t), top, x(t), base);
  if (c.railed) surges(c, x, x0, x1, top, cut - 9);
  tracks(c, x, x0, x1, c.railed ? cut + 9 : top, base);
  const half = (x1 - x0) / (n - 1) / 2;
  g2.font = '600 10px ui-monospace, monospace';
  lanes.forEach((kind, i) => {
    const slot = Math.floor(i / each), run = pair[slot], lane = lanesTop + 9 * i, tall = slot === inspected ? 7 : 5;
    g2.fillStyle = colours.trials[slot]; g2.textAlign = 'right';
    g2.fillText(`${letters[slot]} ${kind}`, x0 - 7, lane + 3.5);
    for (let t = kind === 'track' ? 0 : 1; t < n; t++) {
      // A sample stands for itself; a rail verdict for the steps leading to it.
      const from = kind === 'track' ? Math.max(x0, x(t) - half) : x(t - 1), to = kind === 'track' ? Math.min(x1, x(t) + half) : x(t);
      g2.fillStyle = kind === 'track' ? run.failed[t].length ? '#cb3915' : run.weak[t] ? '#d9a441' : '#a9d6c8'
        : run.out[t].length ? '#cb3915' : '#a9d6c8';
      g2.fillRect(from, lane, to - from + .5, tall);
    }
    if (kind === 'track' && run.first !== null) { g2.fillStyle = ink; g2.fillRect(x(run.first) - 1, lane - 1, 2, tall + 2); }
  });
  g2.strokeStyle = ink; g2.lineWidth = 1; rule(x(frame), top - 5, x(frame), gh - 1);
}
$('axis').onclick = () => { full = !full; pressed('axis', full); plot(); };

// --- Result --------------------------------------------------------------------
function cost(label, value, tip) {
  const dt = document.createElement('dt'), dd = document.createElement('dd');
  dt.textContent = label; dd.textContent = value;
  if (tip) dt.title = tip;
  $('costs').append(dt, dd);
  return dd;
}
function visit(t) {
  seek(t);
  if (matchMedia('(max-width: 880px)').matches) $('viewport').scrollIntoView({block: 'center'});
}
function jump(label, t, slot) {
  const button = document.createElement('button'), at = document.createElement('b');
  at.textContent = `${stampOf(t)} ↗`; button.append(label, at);
  button.onclick = () => { if (slot !== undefined && slot !== inspected) { inspected = slot; compose(); } visit(t); };
  $('proof').append(button);
}
function mark(id, pass, label) {
  const cell = $(id);
  cell.textContent = label; cell.dataset.pass = pass;
}
const failedAt = run => run.first === null ? '' : ` · ${stampOf(run.first)}`;
const breachesOf = run => run.breaches.map(g => `${g.short} ${amount(g.peak(run), g, false)}`).join(', ');
// One trial's outcome in words. `strictPass` is the study's verdict; the parts
// only say which of its two halves the measured extremes put out of bounds.
function outcome(run) {
  const m = run.metrics;
  if (m.strictPass) return current.railed ? 'tracking thresholds and rail limits held at every step' : 'tracking thresholds held at every step';
  const parts = [];
  if (!m.pass) parts.push(run.first === null ? 'tracking threshold exceeded' : `first tracking failure ${stampOf(run.first)} · ${fmt(run.first / current.fps)} s`);
  if (run.breaches.length) parts.push(`${m.pass ? 'plan tracked, but ' : ''}rail limit exceeded: ${breachesOf(run)}`);
  return parts.join('; ') || 'strict-pass criterion not met';
}
function report() {
  const c = current, shown = simulated();
  $('proof').replaceChildren(); $('costs').replaceChildren();
  for (const id of ['verdicts', 'gates', 'hops']) $(id).hidden = !shown;
  $('radius').className = c && !shown ? 'bad' : '';
  fill(peakRows, peakOf);
  if (!shown) {
    text('verdict', c ? 'Not simulated' : document.body.dataset.state === 'pending' ? 'Simulating…' : 'No result');
    text('tag', c ? tagOf(c) : '');
    text('radius', c ? reasonOf(c.reason)[0] : ''); text('units', '');
    text('explain', !c ? '' : `${reasonOf(c.reason)[1]} ${c.result.reference
      ? 'The pose shown is only the Study 03 plan; it is not a forward-physics result.' : 'There is no plan to show either.'}`);
    text('stamp', c ? `Not simulated · ${reasonOf(c.reason)[0]}${c.result.reference ? ' · plan only' : ''}` : '');
    $('stamp').classList.toggle('bad', Boolean(c));
    return;
  }
  const {result, pair, fps} = c, {experiment: e} = result, [a, b] = pair;
  const run = pair[inspected], m = run.metrics, strict = pair.map(item => item.metrics.strictPass);
  text('tag', tagOf(c));
  text('verdict', strict[0] && strict[1] ? 'Both passed' : strict[1] ? 'Only Guarded passed' : strict[0] ? 'Only Study 05 passed' : 'Both failed');
  text('radius', m.strictPass ? 'Passed' : 'Failed'); $('radius').classList.toggle('bad', !m.strictPass);
  text('units', `${letters[inspected]} · ${names[inspected]} · ${outcome(run)}`);
  pair.forEach((item, i) => {
    const key = keys[i], {pass, strictPass} = item.metrics;
    mark(key + 'Track', pass, pass ? 'Passed' : `Failed${failedAt(item)}`);
    mark(key + 'Rail', !item.breaches.length, item.breaches.length ? `Over · ${item.breaches.map(g => g.short).join(', ')}` : 'Within');
    mark(key + 'Strict', strictPass, strictPass ? 'Passed' : 'Failed');
  });
  $('railVerdict').hidden = !c.railed;
  text('explain', `A · ${names[0]}: ${outcome(a)}. B · ${names[1]}: ${outcome(b)}. ${
    e.kick ? `Unexpected force ${force(e.kick)}, ${windowOf(e, fps)} (${ticksOf(e)}); the plan does not include it.` : 'No unexpected force.'}`);
  // `preflight` holds the metrics of the unkicked dry run that admits the reserve.
  cost('Posture margin · B', result.preflight?.strictPass === true ? 'active' : 'rejected in the dry run',
    'Internal command offset of the guarded controller: at most 4 mm of hip, at most 0.8° of backward torso lean (less when the stance span is under half the leg length) and 4 mm of rail on the sliding body. It is enabled if it passes every limit in a dry run without the force. Error is still measured against the original plan').id = 'reserve';
  cost('Physics step', `${fmt(1000 / c.hz, 3)} ms · ${c.hz} Hz · ${c.steps} steps`,
    'Acceleration is measured at every physics step; poses and instantaneous values are at the 60 Hz samples');
  if (result.engine) cost('Physics library', `MuJoCo ${result.engine}`);
  pair.forEach((item, i) => {
    if (item.first !== null) jump(`${letters[i]} · first tracking failure`, item.first, i);
    if (item.firstOver !== null) jump(`${letters[i]} · first rail acceleration over the limit`, item.firstOver, i);
    if (item.peak > 0) jump(`${letters[i]} · largest rail acceleration · ${fmt(item.peak, 1)} m/s²`, item.worst, i);
  });
  if (e.kick) jump(`Unexpected force starts · ${force(e.kick)}`, Math.min(e.start, c.n - 1));
  $('hops').hidden = !run.marks.length;
  const word = item => item.metrics.strictPass ? 'passed' : 'failed';
  const out = stage.show.fit ? [] : leavers();
  const leaving = out.length ? ` · ${out.join(' and ')} ${out.length === 1 ? 'leaves' : 'leave'} the plan framing` : '';
  text('stamp', stage.show.side ? `A · ${names[0]} ${word(a)}  |  B · ${names[1]} ${word(b)} · no resets${leaving}`
    : `${letters[inspected]} · ${names[inspected]} ${word(run)} · no resets${leaving}`);
  $('stamp').classList.toggle('bad', stage.show.side ? !(strict[0] && strict[1]) : !m.strictPass);
}
function hop(direction) {
  const {marks} = current.pair[inspected];
  visit(direction > 0 ? marks.find(t => t > frame) ?? marks[0] : marks.findLast(t => t < frame) ?? marks.at(-1));
}
$('failPrev').onclick = () => hop(-1);
$('failNext').onclick = () => hop(1);

// Puts the result on the stage and refreshes everything that names it.
function compose() {
  const c = current, shown = simulated();
  document.body.classList.toggle('railed', shown && c.railed);
  // The study's two true-pass verdicts, A then B, for anything that reads the page.
  document.body.dataset.strict = shown ? c.pair.map(run => run.metrics.strictPass).join() : '';
  pressed('trialFeedback', inspected === 0); pressed('trialGuarded', inspected === 1);
  for (const id of ['verdicts', 'gates', 'now']) $(id).dataset.slot = inspected;
  $('side').disabled = $('overlap').disabled = !shown;
  pressed('side', stage.show.side); pressed('overlap', !stage.show.side);
  stage.set(c ? {options: c.result.program, railed: c.railed, plan: c.result.reference,
    trials: c.pair.map(run => run?.frames ?? null)} : null);
  const leaving = leavers().length > 0;
  if (!leaving && stage.show.fit) { stage.show.fit = false; stage.reframe(); }
  $('fit').disabled = !leaving; pressed('fit', stage.show.fit);
  $('fit').classList.toggle('wanted', leaving && !stage.show.fit);
  offer(); report(); showFrame();
}
function inspect(slot) {
  inspected = slot; compose();
}
$('trialFeedback').onclick = () => inspect(0);
$('trialGuarded').onclick = () => inspect(1);

// --- Requests --------------------------------------------------------------------
// The newest program and experiment always win. One simulation runs at a time; a
// change made meanwhile is sent when it returns, and its answer is dropped. A
// run still going after `patience` ms is abandoned with its worker.
function spawn() {
  worker = new Worker(new URL('./worker.mjs', import.meta.url), {type: 'module'});
  worker.onmessage = receive;
  worker.onerror = event => {
    event.preventDefault?.();
    const again = requested;
    drop();
    if (again) solve();
    else fail(`The compute worker stopped${event.message ? `: ${event.message}` : ''}. Change a setting to try again.`);
  };
  worker.onmessageerror = () => { drop(); fail('The result could not be read from the worker thread.'); };
}
function drop() {
  worker?.terminate(); worker = null; solving = false; clearTimeout(impatient);
}
function solve() {
  if (!requested || solving) return;
  requested = false;
  try { if (!worker) spawn(); }
  catch (err) { return fail(`The computation could not be started: ${err.message}`); }
  solving = true; sent = performance.now();
  worker.postMessage({id: revision, program, experiment});
}
function supersede() {
  if (!solving || !requested) return;
  drop(); solve();
}
function request() {
  pause(); revision++; requested = true;
  setState('pending');
  $('solveTime').classList.add('busy'); text('solveTime', 'Simulating…');
  notice(current ? 'Previous result shown dimmed · simulating again…' : 'Loading MuJoCo · simulating the program…');
  if (!current) text('verdict', 'Simulating…');
  if (solving) {
    clearTimeout(impatient);
    impatient = setTimeout(supersede, Math.max(0, patience - (performance.now() - sent)));
  }
  solve();
}
// A failed request leaves nothing of the previous result on screen.
function fail(message) {
  current = null;
  setState('error');
  $('solveTime').classList.remove('busy'); text('solveTime', 'Simulation failed');
  compose();
  notice(message, true);
}
function receive({data}) {
  solving = false; clearTimeout(impatient);
  if (data.id !== revision) return solve();
  if (data.error) return fail(data.error);
  let next;
  try { next = digest(data.result); }
  catch (err) { return fail(err.message); }
  current = next;
  frame = Math.min(frame, Math.max(0, current.n - 1));
  setState(current.reason ? 'refused' : 'ready');
  notice('');
  $('solveTime').classList.remove('busy');
  text('solveTime', current.reason ? `Plan ${fmt(data.ms, 0)} ms` : `Simulation ${data.ms < 10000 ? `${fmt(data.ms, 0)} ms` : `${fmt(data.ms / 1000, 1)} s`}`);
  $('solveTime').title = 'Time of run() in the background: the Study 03 plan and the two MuJoCo trials. The first call includes loading the WASM.';
  compose();
}

// --- Controls ------------------------------------------------------------------
const tabs = resolved.bodies.map(({name}, i) => {
  const tab = document.createElement('button');
  tab.id = `rig${i}`; tab.textContent = name;
  tab.onclick = () => { if (resolved.rig !== i) edit('rig', i); };
  $('rigs').append(tab);
  return tab;
});
for (const example of examples) $('examples').add(new Option(example.name, example.key));
function sync() {
  const objective = program.objective ?? 'carriage', {kick, substeps} = experiment, o = resolved, rig = o.bodies[o.rig];
  const timing = `${windowOf(experiment)}, ${ticksOf(experiment)}`;
  for (const button of $('solver').children) button.setAttribute('aria-pressed', button.value === objective);
  tabs.forEach((tab, i) => tab.setAttribute('aria-pressed', i === o.rig));
  $('examples').value = preset;
  $('kick').value = kick; $('kickValue').value = force(kick);
  $('kick').setAttribute('aria-valuetext', kick ? `${force(kick)}, ${kick > 0 ? 'forward' : 'backward'}, ${timing}` : 'No unexpected force');
  // The window is named only while a force acts in it.
  text('kickWindow', kick ? windowOf(experiment) : '');
  $('kickWindow').title = `The unexpected force is applied over ${timing}. Change the window in the Program dialog.`;
  $('kickZero').disabled = kick === 0;
  for (const button of $('substeps').children) button.setAttribute('aria-pressed', Number(button.value) === substeps);
  text('programNote', `${rig.name} skeleton · thigh ${fmt(rig.thigh, 3)} m · shin ${fmt(rig.shin, 3)} m · knee ≤ ${rig.kneeMax}° · mass ${o.mass} kg${
    o.payload ? ` + ${o.payload} kg payload` : ''} · stride ${fmt(o.stride)} m · rise ${fmt(1000 * o.rise, 0)} mm · torque multiplier ${fmt(o.strength)}× · planned push ${signed(o.push, 0)} N${
    o.events.length ? ` + ${o.events.length} event${o.events.length === 1 ? '' : 's'}` : ''}. The planned push is included in the plan; it is not the unexpected force.`);
}
// A control edits one field of the program as written; omitted fields stay omitted.
function edit(key, value) {
  const next = {...program, [key]: value};
  try { resolved = validated(next); }
  catch (err) { sync(); return notice(err.message, true); }
  program = next; preset = '';
  sync(); request();
}
function vary(next) {
  experiment = {...experiment, ...next}; preset = '';
  sync(); request();
}
for (const button of $('solver').children) {
  button.onclick = () => { if ((program.objective ?? 'carriage') !== button.value) edit('objective', button.value); };
}
$('kick').oninput = e => vary({kick: e.target.valueAsNumber});
$('kickZero').onclick = () => vary({kick: 0});
for (const button of $('substeps').children) {
  button.onclick = () => { if (experiment.substeps !== Number(button.value)) vary({substeps: Number(button.value)}); };
}
for (const key of ['joints', 'forces', 'trails']) {
  $(key).onclick = () => { stage.show[key] = !stage.show[key]; pressed(key, stage.show[key]); showFrame(); };
}
function layout(side) {
  stage.show.side = side; compose();
}
$('side').onclick = () => layout(true); $('overlap').onclick = () => layout(false);
stage.onview = () => {
  const {yaw, pitch} = stage.view;
  $('camera').value = Object.keys(angles).find(key => angles[key][0] === yaw && angles[key][1] === pitch) ?? 'free';
};
$('camera').onchange = e => stage.orbit(...angles[e.target.value]);
$('home').onclick = () => { stage.show.fit = false; stage.view.zoom = 1; stage.orbit(...angles.quarter); compose(); };
$('fit').onclick = () => { stage.show.fit = !stage.show.fit; stage.view.zoom = 1; stage.reframe(); compose(); };
if (!stage.webgl) text('cameraTip', 'No WebGL 2 · Line view');

// --- Program documents -------------------------------------------------------------
const pretty = record => Object.keys(record).length ? format(record) : '{}';
function checked(next) {
  if (!next || typeof next !== 'object' || Array.isArray(next)) throw new TypeError('experiment: an object is expected.');
  const {kick, substeps, start, stop} = {...usual, ...next};
  if (!Number.isFinite(kick) || Math.abs(kick) > 300) throw new RangeError('kick: a number between −300 and 300 N is expected.');
  if (!Number.isInteger(start) || !Number.isInteger(stop) || start < 0 || stop > 120 || start >= stop) {
    throw new RangeError('Force window: start and end must be whole samples between 0 and 120, with the start before the end (end excluded).');
  }
  if (![8, 16, 32].includes(substeps)) throw new RangeError('substeps: must be 8, 16 or 32.');
  return {kick, substeps, start, stop};
}
// Accepts a program, a Study 03 trace or an exported Study 05 or 06 result. Only
// the program, and a result's experiment, are read: nothing is replayed.
function parse(source) {
  let data;
  try { data = JSON.parse(source); }
  catch { throw new Error('Could not read the JSON. Check the quotes, commas and brackets.'); }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('The program must be a JSON object.');
  let next = data, settings = null;
  if (typeof data.format === 'string') {
    if (!data.program || typeof data.program !== 'object' || Array.isArray(data.program)) throw new Error('This file contains no program.');
    next = data.program;
    if ((data.format === resultFormat || data.format === 'motion.forward/1') && data.experiment) settings = checked(data.experiment);
  }
  validated(next);
  return {program: next, experiment: settings};
}
function apply(next, settings, key) {
  const options = validated(next), conditions = checked(settings);
  resolved = options; program = next; experiment = conditions; preset = key;
  sync(); request();
}
$('examples').onchange = e => {
  const example = examples.find(item => item.key === e.target.value);
  apply(example.program, {...usual, ...example.experiment}, example.key);
};
const dialog = $('editor');
// The experiment of an opened result file, applied with its program. The force
// window is edited here, in its own two fields; a pasted result brings its own.
let opened = null;
function timed({start, stop}) {
  $('start').value = start; $('stop').value = stop;
}
$('data').oninput = () => { opened = null; text('invalid', ''); text('storage', ''); };
$('json').onclick = () => {
  pause();
  $('data').value = pretty(program); $('data').scrollTop = 0;
  timed(experiment);
  opened = null; text('invalid', ''); text('storage', '');
  dialog.showModal();
};
$('closeEditor').onclick = () => dialog.close();
$('apply').onclick = () => {
  try {
    const parsed = parse($('data').value);
    apply(parsed.program, parsed.experiment
      ?? {...(opened ?? experiment), start: $('start').valueAsNumber, stop: $('stop').valueAsNumber}, '');
    dialog.close();
  } catch (err) { text('invalid', err.message); }
};
$('import').onclick = () => $('file').click();
$('file').onchange = async () => {
  const [file] = $('file').files;
  $('file').value = '';
  if (!file) return;
  try {
    if (file.size > 32 * 1024 * 1024) throw new Error('The file exceeds the 32 MB limit.');
    const parsed = parse(await file.text());
    $('data').value = pretty(parsed.program); $('data').scrollTop = 0;
    opened = parsed.experiment;
    if (opened) timed(opened);
    text('invalid', '');
    text('storage', `Read ${file.name}. Applying it simulates again${
      opened ? `; experiment settings: ${force(opened.kick)}, ${opened.substeps} substeps, force window ${ticksOf(opened)}` : ''}.`);
  } catch (err) { text('storage', ''); text('invalid', err.message); }
};
$('download').onclick = () => {
  try {
    download('motion-guard-program.json', pretty(parse($('data').value).program));
    text('storage', 'Program downloaded.');
  } catch (err) { text('invalid', err.message); }
};
// Only the result on screen, and only while it answers the current request.
$('exportResult').onclick = () => {
  if (!current || document.body.dataset.state === 'pending') return;
  download('motion-guard-result.json', JSON.stringify({format: resultFormat,
    units: 'm, rad, N, N·m; errors in mm and degrees; accel in m/s² per physics step', basis: 'X-forward Y-up Z-right',
    ...current.result}, (_, value) => ArrayBuffer.isView(value) ? Array.from(value) : value));
  text('storage', 'The result on screen was downloaded.');
};
$('reset').onclick = () => {
  frame = 60; inspected = 1; quantity = measures[0]; full = false;
  $('speed').value = '1'; pressed('axis', false);
  for (const key of ['joints', 'forces', 'trails']) { stage.show[key] = true; pressed(key, true); }
  stage.show.side = true; stage.show.fit = false; stage.view.zoom = 1; stage.orbit(...angles.quarter);
  const url = new URL(location.href);
  url.searchParams.delete('example');
  if (url.href !== location.href) history.replaceState(null, '', url);
  compose();
  apply({}, usual, examples[0].key);
};

const observer = new ResizeObserver(() => { stage.resize(); resizeGraph(); });
observer.observe($('viewport')); observer.observe(graph);
// `?example=<key>` opens one of the listed examples.
const wanted = new URLSearchParams(location.search).get('example');
const opening = examples.find(example => example.key === wanted) ?? examples[0];
compose();
if (wanted !== null && opening.key !== wanted) {
  sync(); setState('error'); notice(`Unknown example: ${wanted}`, true);
} else apply(opening.program, {...usual, ...opening.experiment}, opening.key);
