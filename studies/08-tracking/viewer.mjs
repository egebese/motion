// Instrument for Study 08. It shows what became of a request that Study 06
// either refused before simulating or failed under an overload: the old plan
// decision, the method this study chose, and the measured physical outcome are
// three separate facts and are never merged into one verdict. Everything drawn
// is read from run()'s result; the viewer adds no physics, only the limits
// needed to colour a value. The stage is Study 05's: slot A is the frozen
// Study 06 trial on the same request, slot B this study's.
import {fmt, signed, frameName} from '../03-repair/labels.mjs';
import {validated, format, download} from '../03-repair/library.mjs';
import {limits} from '../02-load/statics.mjs';
import {railLimit} from '../05-forward/model.mjs';
import {createStage, angles, colours} from '../05-forward/stage.mjs';

const $ = id => document.getElementById(id);
function text(id, value) {
  const node = $(id);
  if (node.textContent !== value) node.textContent = value;
}
const pressed = (id, on) => $(id).setAttribute('aria-pressed', on);
const stage = createStage($('viewport'), $('scene'), $('overlay'));
// Two bodies share the stage wherever it is wide enough to keep both readable.
const roomy = () => !matchMedia('(max-width: 680px)').matches;
stage.show.side = roomy();

const keys = ['baseline', 'guarded'], names = ['Study 06', 'Study 08'];
const letters = 'AB', readings = ['a', 'b'], nothing = [];
const weakShare = .02, nearShare = .8, fullShare = .999;
const resultFormat = 'motion.tracking/1';
const methodNames = ['guard', 'projection', 'overload', 'refused'];
// The unplanned force acts on samples `start` up to, not including, `stop`.
const usual = Object.freeze({kick: 0, substeps: 16, start: 45, stop: 51});
const motors = ['hip', 'knee', 'ankle'], sides = ['rear', 'front'];
const capOf = strength => [limits.hip, limits.knee, limits.ankle].map(limit => limit * strength);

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
    tip: 'Longest unbroken time that one foot’s normal force stays below 2% of the total (or that both feet are unloaded)',
    peak: run => run.metrics.longestLossMs},
  {key: 'accel', name: 'Rail acceleration', short: 'accel', unit: 'm/s²', limit: 5, digits: 1, rail: true, guard: true, bare: true,
    tip: 'Magnitude of the rail acceleration measured at every physics step, single-step spikes included. The value now is the peak over the steps of the 60 Hz interval that ends at this sample',
    peak: run => run.metrics.railAccelMps2, now: (run, t) => run.surge[t]},
  {key: 'speed', name: 'Rail speed', short: 'speed', unit: 'm/s', limit: .75, digits: 3, rail: true, guard: true, bare: true,
    tip: 'Magnitude of the rail speed measured at every physics step', peak: run => run.metrics.railSpeedMps},
  {key: 'travel', name: 'Rail travel', short: 'travel', unit: 'mm', limit: 180, digits: 1, rail: true, guard: true,
    tip: 'Distance of the upper body from the middle of the rail', peak: run => 1000 * run.metrics.railTravelM,
    now: (run, t) => 1000 * Math.abs(run.frames[t].pose.carriage)},
  {key: 'use', name: 'Motor use', unit: '%', digits: 0, span: 100, full: 100 * fullShare, info: true,
    tip: 'Highest ratio of an applied torque or the rail force to its motor limit; clipped at the limit. The value now is at the 60 Hz sample, the 2 s peak covers every physics step',
    peak: run => 100 * run.metrics.peakUtilization, now: (run, t) => 100 * run.use[t]},
  {key: 'saturated', name: 'Saturated steps', unit: 'steps', digits: 0, info: true,
    tip: 'Number of physics steps in which at least one motor was clipped at its limit; they need not be consecutive', peak: run => run.metrics.saturatedSteps},
  {key: 'share', name: 'Weak-foot share', unit: '%', digits: 1, floor: 100 * weakShare, span: 50, info: true,
    tip: 'The weaker foot’s share of the total normal force. What counts as a failure is an unbroken loss below 2% for more than 10 ms',
    peak: run => 100 * run.metrics.minShare, now: (run, t) => 100 * share(run.frames[t])},
  {key: 'liftMm', name: 'Foot lift', unit: 'mm', digits: 1, info: true, tip: 'The smaller of the heel and toe gaps, on the worse foot',
    peak: run => run.metrics.liftMm, now: (run, t) => run.frames[t].liftMm},
  {key: 'estimate', name: 'Estimated force', unit: 'N', digits: 1, info: true,
    tip: 'Peak of the unexpected horizontal force that the controller estimates from the momentum balance, after it has measured the force. The experiment force is not given to the controller',
    peak: run => run.metrics.forceEstimateN},
  {key: 'over', name: 'Over the accel limit', unit: 'steps', digits: 0, rail: true, info: true,
    tip: 'Number of physics steps in which the rail acceleration exceeded its 5 m/s² limit; they need not be consecutive', peak: run => run.overSteps},
  {key: 'corrections', name: 'Rail interventions', unit: '×', digits: 0, rail: true, info: true,
    tip: 'Number of times the guarded controller intervened in the rail command', peak: run => run.metrics.corrections},
];
const tracked = measures.filter(m => m.gate), guards = measures.filter(m => m.guard);
const surge = guards[0];
// The six leg motors over time, one row each: the only chart that is not a curve.
const heat = {key: 'heat', name: 'Joint torques · joint by joint'};
// A force exactly as requested: 22.5 N is not shown as 23 N.
const force = n => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)} N`;
const windowOf = ({start, stop}, fps = 60) => `${fmt(start / fps)}–${fmt(stop / fps)} s`;
const ticksOf = ({start, stop}) => `sample ${start} to sample ${stop}`;
// Millimetres read as metres once a failed run has left the plan.
function amount(value, {unit, digits, bare}, plain = bare) {
  if (!Number.isFinite(value)) return '—';
  if (unit === '%') return `${fmt(value, digits)}%`;
  if (unit === 'mm' && value >= 1000) return `${fmt(value / 1000, 2)} m`;
  return plain ? fmt(value, digits) : `${fmt(value, digits)} ${unit}`;
}
const boundOf = m => m.limit !== undefined ? `≤ ${m.limit}${m.bare ? '' : ` ${m.unit}`}` : m.floor !== undefined ? `≥ ${m.floor}%` : 'info';

// Labels describe the request, never what this study makes of it: the plan and
// the simulation decide that on every run. The group names state how the frozen
// Study 06 answered the same request.
const weak = [{thigh: .41, shin: .425, kneeMax: 121}, {thigh: .475, shin: .49, kneeMax: 109}, {thigh: .535, shin: .555, kneeMax: 90}];
const groups = [
  {name: 'Overload · Study 06 failed', examples: [
    {key: 'slider120', name: 'Tall sliding body · default program · +120 N', program: {}, experiment: {kick: 120}},
    {key: 'rigid120', name: 'Short rigid body · full torque · +120 N', program: {objective: 'motion', strength: 1, rig: 0}, experiment: {kick: 120}},
  ]},
  {name: 'Plan refusal · Study 06 did not simulate', examples: [
    {key: 'partial', name: 'Partial plan · tall rigid body, full torque', program: {objective: 'motion', strength: 1, rig: 2}},
    {key: 'partialPush', name: 'Partial plan · 58 cm stride, +37 N push, 72 kg',
      program: {objective: 'motion', rig: 2, stride: .58, rise: .075, strength: 1, push: 37, mass: 72, bodies: weak}},
    {key: 'point', name: 'Point sole · short sliding body, 32 cm level stride',
      program: {objective: 'carriage', rig: 0, stride: .32, rise: 0, sole: 0, strength: 1}},
    {key: 'payload', name: 'Changing payload · push windows and an 8 kg payload',
      program: {objective: 'carriage', rig: 0, stride: .38, rise: .04, push: 0,
        bodies: [{thigh: .42, shin: .40, kneeMax: 118}, {thigh: .46, shin: .51, kneeMax: 100}, {thigh: .56, shin: .53, kneeMax: 85}],
        events: [{from: 28, to: 66, push: 80, payload: 8}, {from: 58, to: 92, push: -55}]}},
    {key: 'friction', name: 'Friction · slippery ground, μ 0.06', program: {mu: .06}},
    {key: 'unavailable', name: 'Baseline path · 24 cm rise', program: {rise: .24}},
  ]},
  {name: 'Force timing and direction', examples: [
    {key: 'early', name: 'Early · +45 N, 0.37–0.43 s', program: {}, experiment: {kick: 45, start: 22, stop: 26}},
    {key: 'late', name: 'Late · −22.5 N, 1.22–1.35 s', program: {}, experiment: {kick: -22.5, start: 73, stop: 81}},
    {key: 'long', name: 'Long · +20 N, 0.93–1.08 s', program: {}, experiment: {kick: 20, start: 56, stop: 65}},
    {key: 'reverse', name: 'Reverse direction · −120 N', program: {}, experiment: {kick: -120}},
    {key: 'partialKick', name: 'Force on a refused plan · partial plan, +30 N',
      program: {objective: 'motion', strength: 1, rig: 2}, experiment: {kick: 30}},
  ]},
  {name: 'Basic', examples: [
    {key: 'default', name: 'Default program · no force', program: {}},
  ]},
];
const examples = groups.flatMap(group => group.examples);
// Why a plan was, or still is, not simulated: [headline, sentence].
const reasons = {
  unavailable: ['No baseline path', 'The kinematic limits of the selected skeleton conflict; Study 03 cannot build a baseline path.'],
  friction: ['Insufficient friction', 'The planned push exceeds the friction limit; Study 03 refused the plan.'],
  noCandidate: ['No feasible height', 'Study 03 found no hip height that can be held within the allowed budget.'],
  rate: ['Speed limit', 'Study 03 found no hip path that stays within the speed limit.'],
  carriage: ['No rail path found', 'Study 03 found no verified rail path.'],
  partial: ['Partial plan', 'The Study 03 plan does not pass the inverse-dynamics check on every frame.'],
  unscored: ['Plan not checked', 'The accelerations of the Study 03 plan could not be checked.'],
  payloadChange: ['Changing payload', 'The carried payload changes during the motion.'],
  point: ['Point sole', 'The sole length is zero: the heel pad and the toe pad are at one point.'],
  ankle: ['No ankle band', 'No reachable ankle-torque band was found for the projection.'],
  support: ['Support not established', 'Even the coarsest approximation, which carries gravity alone, could not be distributed over the feet.'],
};
const reasonOf = key => reasons[key] ?? [key, 'There is no executable plan for this request.'];
// How this study ran the request: [name, lower-case tag, sentence].
const methods = {
  guard: ['Guarded', 'guarded', 'Study 06’s guarded controller, unchanged.'],
  projection: ['Projection', 'projection',
    'The motor command was built with a bounded internal shift and a relaxed inverse-dynamics estimate. The body, the motor limits and the physical checks are unchanged.'],
  overload: ['Overload posture', 'overload posture',
    'The plan asks the front knee and ankle for near-limit torque over a long interval: a proactive torso lean and load transfer. Selected before the real trial, with a force-free preview.'],
  refused: ['Not executed', 'refused', 'No simulation was run.'],
};

let program = {}, resolved = validated(program), experiment = {...usual};
let preset = examples[0].key; // key of the untouched example on screen, or ''
// `current` is the digest of the result on screen, or null: nothing is drawn
// from a result that failed, was refused by the shape check or went missing.
let current = null, frame = 60, inspected = 1, quantity = measures[0], full = false, lensed = true;
let playing = null, clock, lastTick, periodStart, draws;
let worker = null, solving = false, requested = false, revision = 0, sent = 0, impatient;
const patience = 6000;

const simulated = () => Boolean(current?.pair[0] || current?.pair[1]);
// The slot that is looked at: the chosen one, unless only the other was simulated.
const focus = () => current?.pair[inspected] ? inspected : current?.pair[0] ? 0 : 1;
const split = () => Boolean(stage.show.side && current?.pair[0] && current?.pair[1]);
// Letters of the drawn slots whose simulated body leaves the planned framing.
const leavers = () => [0, 1].filter(i => stage.leaves[i] && (split() || i === focus())).map(i => letters[i]);
const stampOf = t => `F${frameName(t)}`;
const tagOf = c => `${c.result.rig.name} · ${c.railed ? 'sliding body' : 'rigid body'}`;
function notice(message, bad = false) {
  text('notice', message); $('notice').classList.toggle('bad', bad);
}
function setState(state) {
  const c = current, b = c?.pair[1], {dataset} = document.body;
  dataset.state = state;
  dataset.reason = c?.reason ?? '';
  dataset.method = c?.method ?? '';
  dataset.previous = c?.previous ?? '';
  // This study's true-pass verdict and the frozen Study 06 outcome, for anything that reads the page.
  dataset.strict = b ? b.metrics.strictPass : '';
  dataset.baseline = !c ? '' : c.base.state === 'ran' ? c.pair[0].metrics.strictPass : c.base.state;
  document.body.classList.toggle('pending', state === 'pending');
  $('exportResult').disabled = !c || state === 'pending' || state === 'error';
}

// --- Result intake ---------------------------------------------------------
// `accel[k]` is the rail acceleration over physics step k. Sample t closes the
// 60 Hz interval of steps (t−1)·substeps … t·substeps−1, so `surge[t]` is the
// largest magnitude measured on the way to it.
function reject(why) {
  throw new Error(`Unexpected result format: ${why}.`);
}
function intake(trial, key, {railed, n, steps, substeps, caps}) {
  if (!trial || !Array.isArray(trial.frames) || trial.frames.length !== n || !trial.metrics) reject(key);
  const {frames, metrics, accel} = trial;
  if (typeof metrics.pass !== 'boolean' || typeof metrics.strictPass !== 'boolean') reject(`${key}.metrics`);
  if (railed && accel?.length !== steps) reject(`${key}.accel`);
  if (frames.some(row => row.torques?.length !== 6 || row.normal?.length !== 2)) reject(`${key}.frames`);
  const run = {frames, metrics, accel: railed ? accel : null, envelope: null,
    surge: new Float64Array(n), use: new Float64Array(n), peak: 0, worst: 0, overSteps: 0, firstOver: null};
  if (railed) for (let k = 0; k < steps; k++) {
    const a = Math.abs(accel[k]), t = Math.floor(k / substeps) + 1;
    if (a > run.surge[t]) run.surge[t] = a;
    if (a > run.peak) { run.peak = a; run.worst = t; }
    if (a > surge.limit) { run.overSteps++; run.firstOver ??= t; }
  }
  // The largest share of its limit that any motor delivers at each sample.
  frames.forEach(({torques, railN}, t) => {
    let most = railed ? Math.abs(railN) / railLimit : 0;
    for (let j = 0; j < 6; j++) most = Math.max(most, Math.abs(torques[j]) / caps[j % 3]);
    run.use[t] = most;
  });
  // Per sample: the tracking gates and the rail limits that are past their bound.
  run.failed = frames.map(row => tracked.filter(g => (railed || !g.rail) && row[g.key] > g.limit));
  run.out = frames.map((_, t) => railed ? guards.filter(g => g.now?.(run, t) > g.limit) : nothing);
  run.weak = frames.map(row => share(row) < weakShare);
  run.first = metrics.firstFailure == null ? null : Math.min(metrics.firstFailure, n - 1);
  run.firstFull = run.use.findIndex(value => value >= fullShare);
  run.marks = [];
  for (let t = 0; t < n; t++) if (run.failed[t].length || run.out[t].length || t === run.first) run.marks.push(t);
  // The 2 s rail extremes past their limit, as the study measured them.
  run.breaches = railed ? guards.filter(g => g.peak(run) > g.limit) : nothing;
  return run;
}
function digest(result, baseline) {
  if (!result || typeof result !== 'object') reject('no object');
  const {program: o, experiment: e, rig, reference, fps, method} = result;
  if (!o || typeof o !== 'object' || !e || typeof e !== 'object' || !rig) reject('program or experiment missing');
  if (reference != null && !Array.isArray(reference)) reject('reference');
  if (!methodNames.includes(method)) reject('method');
  if (result.reason != null && typeof result.reason !== 'string') reject('reason');
  if (result.previousReason != null && typeof result.previousReason !== 'string') reject('previousReason');
  // A request is either refused, with a reason and no trial, or executed.
  const reason = result.reason || null, previous = result.previousReason || null;
  if (Boolean(reason) !== (method === 'refused')) reject('method and reason conflict');
  if (!(fps > 0) || ![8, 16, 32].includes(e.substeps)) reject('fps or substeps');
  if (!Number.isInteger(e.start) || !Number.isInteger(e.stop) || !Number.isFinite(e.kick)) reject('force window');
  const railed = o.objective === 'carriage';
  // Study 06 on the same request: a refusal, a trial, or a failure of the comparison itself.
  const base = baseline?.error ? {state: 'error', error: baseline.error}
    : baseline?.reason ? {state: 'refused', reason: baseline.reason} : {state: 'ran'};
  const plan = reference ?? (base.state === 'ran' ? baseline?.reference : null) ?? null;
  const n = plan?.length ?? 0, shape = {railed, n, steps: (n - 1) * e.substeps, substeps: e.substeps, caps: capOf(o.strength)};
  const c = {result, reason, previous, method, railed, fps, n, steps: shape.steps, hz: fps * e.substeps, plan,
    caps: shape.caps, pair: [null, null], base, reach: plan ? Math.max(...plan.map(pose => pose.hip[1])) : 0};
  if (!reason) {
    if (n < 2) reject('reference');
    c.pair[1] = intake(result.guarded, 'guarded', shape);
  }
  if (base.state === 'ran') {
    try {
      if (n < 2 || baseline.reference?.length !== n) reject('Study 06 plan');
      c.pair[0] = intake(baseline.guarded, 'Study 06', shape);
    } catch (err) { c.base = {state: 'error', error: err.message}; }
  }
  // Two independent sources for one fact: what Study 06 decided about this plan.
  c.mismatch = c.base.state !== 'error' && (c.base.reason ?? null) !== previous;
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
$('fps').title = 'Number of distinct samples drawn per second; the recording is always 60 Hz';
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
  const c = current, pair = c?.pair ?? nothing;
  for (const {spec, tr, cells} of rows) {
    tr.hidden = Boolean(spec.rail && c && !c.railed);
    if (tr.hidden) continue;
    cells.forEach((cell, i) => {
      const run = pair[i], value = run ? read(spec, run) : NaN;
      cell.textContent = amount(value, spec);
      cell.className = !run ? 'none' : value > spec.limit ? 'bad' : value < spec.floor ? 'weak' : value >= spec.full ? 'full' : '';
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
// One row per motor kind, one cell per leg, and the rail motor on a row of its own.
function gauge(cell) {
  const value = document.createElement('span'), bar = document.createElement('i');
  cell.append(value, bar);
  return {value, bar};
}
const loadRows = motors.map(name => {
  const tr = $('loads').tBodies[0].insertRow(), th = document.createElement('th');
  th.scope = 'row'; th.textContent = name[0].toUpperCase() + name.slice(1); tr.append(th);
  return {gauges: [gauge(tr.insertCell()), gauge(tr.insertCell())], cap: tr.insertCell()};
});
const railRow = (() => {
  const tr = $('loads').tBodies[0].insertRow(), th = document.createElement('th'), cell = tr.insertCell();
  th.scope = 'row'; th.textContent = 'Rail motor'; th.title = 'Force of the motor that drives the upper body along the waist rail; sliding body only'; tr.prepend(th);
  cell.colSpan = 2;
  const cap = tr.insertCell();
  cap.textContent = `±${railLimit} N`;
  return {tr, gauge: gauge(cell)};
})();
function load({value, bar}, amountOf, limit, unit) {
  const known = Number.isFinite(amountOf), part = known ? Math.min(1, Math.abs(amountOf) / limit) : 0;
  value.textContent = known ? `${signed(amountOf, 0)} ${unit}` : '—';
  bar.style.setProperty('--f', part);
  bar.className = !known ? 'off' : part >= fullShare ? 'full' : part >= nearShare ? 'near' : '';
}
// The lower chart plots any sampled quantity but the acceleration, which has the
// upper chart to itself; rail quantities are offered only on the rail.
function offer() {
  const railed = current?.railed ?? true;
  const list = [...measures.filter(m => m.now && m !== surge && (railed || !m.rail)), heat];
  if (!list.includes(quantity)) quantity = list[0];
  if ($('quantity').length !== list.length) $('quantity').replaceChildren(...list.map(m => new Option(m.name, m.key)));
  $('quantity').value = quantity.key;
}
$('quantity').onchange = e => { quantity = e.target.value === heat.key ? heat : measures.find(m => m.key === e.target.value); plot(); };

// --- Frame ---------------------------------------------------------------------
const unsimulated = (c, i) => i ? ['Not simulated', reasonOf(c.reason)[0]]
  : c.base.state === 'refused' ? ['Not simulated', `Plan refusal · ${reasonOf(c.base.reason)[0]}`] : ['No comparison', c.base.error];
function showFrame() {
  const c = current, n = c?.n ?? 0, pair = c?.pair ?? nothing, main = focus();
  for (const id of ['prev', 'play', 'next', 'scrub']) $(id).disabled = n < 2;
  document.body.dataset.frame = n ? frame : '';
  text('frame', n ? frameName(frame) : '—'); text('last', n ? frameName(n - 1) : '—');
  text('seconds', n ? `${fmt(frame / c.fps)} s` : '');
  text('where', n ? `${c.result.rig.name} · ${stampOf(frame)}` : '');
  if (n) {
    $('scrub').max = n - 1; $('scrub').value = frame;
    $('prev').disabled = frame === 0; $('next').disabled = frame === n - 1;
  }
  readings.forEach((id, i) => {
    const run = pair[i];
    let [state, note] = run || !c ? ['', ''] : unsimulated(c, i), kind = 'unscored';
    if (run) {
      const row = run.frames[frame], lost = run.failed[frame], out = run.out[frame];
      const late = run.first !== null && frame >= run.first;
      kind = lost.length || out.length || late ? 'bad' : '';
      state = lost.length ? `Over threshold · ${lost.slice(0, 2).map(g => g.name).join(', ')}${lost.length > 2 ? ` +${lost.length - 2}` : ''}`
        : out.length ? `Over rail limit · ${out.map(g => `${g.short} ${amount(g.now(run, frame), g, false)}`).join(', ')}`
        : late ? `Within limits · failed at sample ${stampOf(run.first)}`
        : run.weak[frame] ? 'Within limits · weak contact' : 'Within limits';
      note = `Hip ${amount(row.hipMm, measures[0])} · Tilt ${fmt(row.pitchDeg, 1)}° · Motor ${fmt(100 * run.use[frame], 0)}%`;
    }
    text(id + 'State', state); $(id + 'State').className = `reading ${kind}`; text(id + 'Note', note);
    $(id + 'Reading').classList.toggle('off', Boolean(run) && !split() && i !== main);
  });
  if (n) $('scrub').setAttribute('aria-valuetext', `Sample ${frame}, ${fmt(frame / c.fps)} s. A: ${$('aState').textContent}. B: ${$('bState').textContent}.`);
  fill(nowRows, nowOf);
  const run = pair[main], row = run?.frames[frame];
  text('loadsOf', run ? `${letters[main]} · ${names[main]} · ${stampOf(frame)}` : '');
  loadRows.forEach(({gauges, cap}, j) => {
    const limit = c?.caps[j] ?? NaN;
    cap.textContent = Number.isFinite(limit) ? `±${fmt(limit, 0)} N·m` : '—';
    gauges.forEach((item, side) => load(item, row ? row.torques[3 * side + j] : NaN, limit, 'N·m'));
  });
  railRow.tr.hidden = Boolean(c && !c.railed);
  load(railRow.gauge, row && c.railed ? row.railN : NaN, railLimit, 'N');
  text('contact', row ? `${letters[main]} · normal rear ${fmt(row.normal[0], 0)} N · front ${fmt(row.normal[1], 0)} N${
    row.kickN ? ` · unexpected force ${force(row.kickN)}` : ''}` : '');
  $('contact').classList.toggle('bad', Boolean(row?.kickN));
  if (run) {
    const at = run.marks.indexOf(frame), lost = [...run.failed[frame], ...run.out[frame]];
    text('failAt', at < 0 ? `${run.marks.length} marked sample${run.marks.length === 1 ? '' : 's'}` : `${at + 1} / ${run.marks.length} · ${
      lost.map(g => g.name).join(', ') || 'exceeded on a substep'}`);
  }
  stage.seek(n ? frame : 0, main);
  drawLens();
  plot();
}

// --- Lens ----------------------------------------------------------------------
// A flat side view of the inspected trial at this sample: its real pose, the
// torque each motor applies as a share of its limit, the normal force under each
// foot and the forces that act on the upper body. Forces use the stage's scale.
const lens = $('lensCanvas'), l2 = lens.getContext('2d');
const ink = '#18292d', dim = '#53666a', red = '#aa3518', paper = '#fcfdfb';
const shove = '#ac4b16', nearInk = '#b97a10', fullInk = '#7b3fa0', quiet = '#9fb0ae';
const forceScale = .00055, kickHeight = .36, railHeight = .135, railReach = .18, torsoTop = .46;
let lw = 0, lh = 0;
const toneOf = part => part >= fullShare ? fullInk : part >= nearShare ? nearInk : ink;
// A point fixed to the pitched pelvis frame, and one fixed to a foot.
function carried(pose, x, y) {
  const a = pose.pitch ?? 0, c = Math.cos(a), s = Math.sin(a);
  return [pose.hip[0] + c * x - s * y, pose.hip[1] + s * x + c * y];
}
function shod(leg, x) {
  const a = leg.foot ?? 0;
  return [leg.ankle[0] + Math.cos(a) * x, leg.ankle[1] + Math.sin(a) * x];
}
function resizeLens() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  lw = lens.parentElement.clientWidth; lh = lens.parentElement.clientHeight;
  lens.width = Math.round(lw * dpr); lens.height = Math.round(lh * dpr);
  l2.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawLens();
}
function drawLens() {
  const c = current, slot = focus(), run = c?.pair[slot], row = run?.frames[frame];
  const plan = c?.plan?.[frame] ?? null;
  text('lensOf', row ? `${letters[slot]} · ${stampOf(frame)}` : plan ? 'Plan only' : '');
  text('lensNote', !c ? '' : row ? lensNote(c, row) : `Not simulated: there are no torque or contact measurements.${plan ? ' Only the Study 03 plan is drawn.' : ' There is no plan to show either.'}`);
  if (!lensed || !lw || !lh) return;
  l2.clearRect(0, 0, lw, lh);
  const pose = row?.pose ?? plan;
  if (!pose) return;
  const {stride, rise, sole} = c.result.program;
  // The planned motion fixes the framing; a body that leaves it is still kept in view.
  let left = -.14 - sole / 3, right = stride + .14 + 2 * sole / 3, bottom = Math.min(0, rise), top = c.reach + torsoTop + .04;
  const u = pose.carriage ?? 0;
  for (const [x, y] of [pose.hip, carried(pose, u, torsoTop), pose.rear.knee, pose.front.knee, pose.rear.ankle, pose.front.ankle]) {
    if (!Number.isFinite(x + y)) continue;
    left = Math.min(left, x - .08); right = Math.max(right, x + .08);
    bottom = Math.min(bottom, y - .03); top = Math.max(top, y + .04);
  }
  const side = lw < 300 ? 34 : 42, head = 10, foot = 46;
  const room = lh - head - foot, scale = Math.min((lw - 2 * side) / (right - left), room / (top - bottom));
  const x0 = (lw - scale * (right + left)) / 2, y0 = lh - foot - (room - scale * (top - bottom)) / 2 + bottom * scale;
  const at = ([x, y]) => [x0 + x * scale, y0 - y * scale];
  const line = (a, b, color, weight, dash) => {
    const [ax, ay] = at(a), [bx, by] = at(b);
    l2.beginPath(); l2.moveTo(ax, ay); l2.lineTo(bx, by);
    l2.setLineDash(dash ?? []); l2.strokeStyle = color; l2.lineWidth = weight; l2.stroke(); l2.setLineDash([]);
  };
  const write = (str, x, y, color, align = 'left') => {
    l2.textAlign = align; l2.lineWidth = 4; l2.strokeStyle = '#f6f9f8'; l2.strokeText(str, x, y);
    l2.fillStyle = color; l2.fillText(str, x, y);
  };
  const arrow = (from, to, color) => {
    const [ax, ay] = at(from), [bx, by] = at(to), len = Math.hypot(bx - ax, by - ay);
    if (!(len >= 1)) return;
    const tip = Math.min(8, len * .75);
    l2.save(); l2.translate(ax, ay); l2.rotate(Math.atan2(by - ay, bx - ax));
    l2.beginPath(); l2.moveTo(0, 0); l2.lineTo(len - tip / 2, 0);
    l2.strokeStyle = color; l2.lineWidth = 2.4; l2.stroke();
    l2.beginPath(); l2.moveTo(len - tip, -tip * .45); l2.lineTo(len, 0); l2.lineTo(len - tip, tip * .45);
    l2.fillStyle = color; l2.fill();
    l2.restore();
  };
  l2.lineCap = l2.lineJoin = 'round';
  l2.font = `600 ${lw < 300 ? 10 : 11}px ui-monospace, monospace`;
  l2.textBaseline = 'middle';
  // The two plates, each under its own foot.
  [[0, 0], [stride, rise]].forEach(([x, y]) => line([x - sole / 3 - .09, y], [x + 2 * sole / 3 + .09, y], '#8fa3a0', 3));
  const body = (p, color, weight, dash) => {
    const shift = p.carriage ?? 0;
    for (const leg of [p.rear, p.front]) {
      const faint = leg === p.rear && !dash;
      l2.globalAlpha = faint ? .55 : 1;
      line(leg.hip, leg.knee, color, weight, dash); line(leg.knee, leg.ankle, color, weight, dash);
      if (sole > .004) line(shod(leg, -sole / 3), shod(leg, 2 * sole / 3), color, weight, dash);
    }
    l2.globalAlpha = 1;
    line(carried(p, shift, c.railed ? railHeight : 0), carried(p, shift, torsoTop), color, weight + 1.5, dash);
    if (c.railed) {
      line(p.hip, carried(p, 0, railHeight), color, weight, dash);
      line(carried(p, -railReach, railHeight), carried(p, railReach, railHeight), color, dash ? weight : 2, dash);
    }
  };
  if (!row) { body(plan, colours.plan, 2.5); return; }
  if (plan) body(plan, colours.plan, 1.2, [4, 3]);
  body(pose, colours.trials[slot], 3.2);
  // Torque arcs: from the top of the ring, counter-clockwise for a positive
  // torque on the lower link, as long as the motor's share of its limit.
  const ring = (centre, radius, torque, limit, labelSide, lift = 0) => {
    const [cx, cy] = at(centre), part = Math.min(1, Math.abs(torque) / limit), color = toneOf(part);
    l2.beginPath(); l2.arc(cx, cy, radius, 0, 2 * Math.PI);
    l2.fillStyle = '#fcfdfbcc'; l2.fill(); l2.strokeStyle = '#18292d2b'; l2.lineWidth = 3; l2.stroke();
    if (part >= .01) {
      const turn = torque > 0, start = -Math.PI / 2, end = start + (turn ? -1 : 1) * part * 1.7 * Math.PI;
      l2.beginPath(); l2.arc(cx, cy, radius, start, end, turn);
      l2.strokeStyle = color; l2.lineWidth = 3; l2.stroke();
      const px = cx + radius * Math.cos(end), py = cy + radius * Math.sin(end), way = turn ? -1 : 1;
      l2.save(); l2.translate(px, py); l2.rotate(Math.atan2(way * Math.cos(end), -way * Math.sin(end)));
      l2.beginPath(); l2.moveTo(-3.5, -4.5); l2.lineTo(3.5, 0); l2.lineTo(-3.5, 4.5); l2.closePath();
      l2.fillStyle = color; l2.fill();
      l2.restore();
    }
    write(signed(torque, 0), cx + labelSide * (radius + 6), cy + lift, color, labelSide < 0 ? 'right' : 'left');
  };
  [pose.rear, pose.front].forEach((leg, i) => {
    const torques = row.torques, way = i ? 1 : -1;
    ring(leg.hip, i ? 16 : 9, torques[3 * i], c.caps[0], way);
    ring(leg.knee, 9, torques[3 * i + 1], c.caps[1], way);
    ring(leg.ankle, 8, torques[3 * i + 2], c.caps[2], way, -9);
  });
  // Contact normals, with the 2% rule of the contact gate.
  const total = row.normal[0] + row.normal[1];
  [pose.rear, pose.front].forEach((leg, i) => {
    const base = shod(leg, sole / 6), normal = row.normal[i], lost = !(total > 0) || normal < weakShare * total;
    arrow(base, [base[0], base[1] + normal * forceScale], lost ? red : ink);
    const [bx, by] = at(base);
    l2.beginPath(); l2.arc(bx, by, 3, 0, 2 * Math.PI);
    l2.fillStyle = paper; l2.fill(); l2.strokeStyle = lost ? red : ink; l2.lineWidth = 1.8; l2.stroke();
    write(lost ? `no contact · ${fmt(normal, 0)} N` : `${fmt(normal, 0)} N`, Math.min(lw - side, Math.max(side, bx)), at([0, i * rise])[1] + 13,
      lost ? red : ink, 'center');
  });
  if (row.kickN) {
    const from = carried(pose, u, kickHeight), to = [from[0] + row.kickN * forceScale, from[1]];
    arrow(from, to, shove);
    const [tx, ty] = at(to);
    write(force(row.kickN), tx + (row.kickN > 0 ? 6 : -6), ty - 9, shove, row.kickN > 0 ? 'left' : 'right');
  }
  if (c.railed) {
    const from = carried(pose, u, railHeight), part = Math.abs(row.railN) / railLimit;
    arrow(from, carried(pose, u + row.railN * forceScale, railHeight), toneOf(part));
    const [sx, sy] = at(carried(pose, u, railHeight));
    l2.beginPath(); l2.arc(sx, sy, 3.5, 0, 2 * Math.PI); l2.fillStyle = paper; l2.fill();
    l2.strokeStyle = colours.trials[slot]; l2.lineWidth = 2; l2.stroke();
    const [tx, ty] = at(carried(pose, u, torsoTop));
    write(`rail ${signed(row.railN, 0)}`, tx, ty - 9, toneOf(part), 'center');
  }
  // How the weight is split between the feet; the ticks are the 2% contact rule.
  const barLeft = side, barWidth = lw - 2 * side, barTop = lh - 12, part = total > 0 ? row.normal[0] / total : 0;
  l2.fillStyle = '#e2eae8'; l2.fillRect(barLeft, barTop, barWidth, 6);
  if (total > 0) {
    l2.fillStyle = colours.trials[slot];
    l2.globalAlpha = .55; l2.fillRect(barLeft, barTop, barWidth * part, 6);
    l2.globalAlpha = 1; l2.fillRect(barLeft + barWidth * part, barTop, barWidth * (1 - part), 6);
    l2.fillStyle = paper; l2.fillRect(barLeft + barWidth * part - 1, barTop - 2, 2, 10);
  }
  l2.fillStyle = red;
  for (const edge of [weakShare, 1 - weakShare]) l2.fillRect(barLeft + barWidth * edge - .5, barTop - 2, 1, 10);
  const lost = !(total > 0) || part < weakShare || part > 1 - weakShare;
  write(total > 0 ? `rear ${fmt(100 * part, 0)}%` : 'no contact', barLeft, barTop - 9, lost ? red : dim);
  if (total > 0) write(`front ${fmt(100 * (1 - part), 0)}%`, barLeft + barWidth, barTop - 9, lost ? red : dim, 'right');
}
// The same reading in words, for the caption under the lens.
function lensNote(c, row) {
  const loads = row.torques.map((torque, j) => [`${sides[Math.floor(j / 3)]} ${motors[j % 3]}`, Math.abs(torque) / c.caps[j % 3]]);
  if (c.railed) loads.push(['rail motor', Math.abs(row.railN) / railLimit]);
  const atLimit = loads.filter(([, part]) => part >= fullShare).map(([name]) => name);
  const [busiest, part] = loads.reduce((a, b) => b[1] > a[1] ? b : a);
  const total = row.normal[0] + row.normal[1], rear = total > 0 ? 100 * row.normal[0] / total : 0;
  return `${atLimit.length ? `At limit: ${atLimit.join(', ')}` : `Most loaded motor: ${busiest} ${fmt(100 * part, 0)}%`} · ${
    total > 0 ? `load rear ${fmt(rear, 0)}%, front ${fmt(100 - rear, 0)}%${share(row) < weakShare ? ' · one foot below 2%' : ''}` : 'both feet unloaded'}${
    row.kickN ? ` · unexpected force ${force(row.kickN)}` : ''}`;
}
$('lensToggle').onclick = () => {
  lensed = !lensed;
  frameLens();
};
function frameLens() {
  pressed('lensToggle', lensed);
  $('lens').hidden = !lensed;
  document.body.classList.toggle('lensed', lensed);
}

// --- Chart -----------------------------------------------------------------------
// On the rail the upper chart is the signed rail acceleration of every physics
// step against ±5 m/s²; the lower one is a sampled quantity with its bound, or
// the six leg motors as rows. Below them the inspected trial has a lane each for
// the tracking gates (red: a sampled gate is out, tick: first failure), contact
// (amber: a foot below 2%), motors (amber: past 80% of a limit, violet: at it)
// and, on the rail, the rail limits. The other trial keeps its tracking lane.
const graph = $('graph'), g2 = graph.getContext('2d');
const pad = {left: 64, right: 12};
const fine = '#a9d6c8', warm = '#d9a441', hot = '#cb3915';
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
// The simulated slots, the inspected one last so that it is drawn on top.
const drawn = c => [1 - focus(), focus()].filter(slot => c.pair[slot]);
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
  const {pair} = c, {limit} = surge, slots = drawn(c), main = focus();
  const peak = Math.max(...slots.map(slot => pair[slot].peak));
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
  g2.lineWidth = 1; g2.strokeStyle = quiet; rule(x0, mid, x1, mid);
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
  for (const slot of slots) {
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
    g2.lineWidth = slot === main ? 1.6 : 1.1;
    g2.globalAlpha = slot === main ? 1 : .75;
    g2.stroke();
  }
  g2.restore();
  const peaks = `peak ${[0, 1].filter(slot => pair[slot]).map(slot => `${letters[slot]} ${fmt(pair[slot].peak, 1)}`).join(' · ')}`;
  caption(x1 - x0 < 440 ? `Accel m/s² · ${peaks}` : `Rail acceleration · m/s² · every physics step, ${c.hz} Hz · ${peaks}`, x0 + 6, top + 7);
}
function tracks(c, x, x0, x1, top, base) {
  const q = quantity, {pair, n} = c, slots = drawn(c), main = focus();
  let peak = 0;
  for (const slot of slots) for (let t = 0; t < n; t++) {
    const value = q.now(pair[slot], t);
    if (value > peak && value < Infinity) peak = value;
  }
  const bound = q.limit ?? q.floor;
  // A failed run can be a hundred times past its gate: the axis stops at four
  // times the gate, says so, and the curve runs along the top edge.
  const max = q.limit ? Math.min(Math.max(peak, 1.25 * q.limit), 4 * q.limit) : q.span ?? Math.max(peak, 1);
  const y = value => base - (base - top) * Math.min(Math.max(value, 0), max) / max;
  g2.strokeStyle = quiet; g2.lineWidth = 1; rule(x0, base, x1, base);
  g2.textAlign = 'right'; g2.fillStyle = dim;
  g2.fillText(`${peak > max ? '> ' : ''}${fmt(max, max < 10 ? 1 : 0)} ${q.unit}`, x0 - 7, top + 2);
  g2.fillText('0', x0 - 7, base);
  if (bound < max) {
    g2.strokeStyle = g2.fillStyle = red;
    g2.setLineDash([5, 4]); g2.lineWidth = 1.3; rule(x0, y(bound), x1, y(bound));
    g2.setLineDash([]);
    if (y(bound) - top > 13 && base - y(bound) > 11) g2.fillText(`${bound} ${q.unit}`, x0 - 7, y(bound));
  }
  g2.save();
  g2.beginPath(); g2.rect(x0 - 2, top - 3, x1 - x0 + 4, base - top + 6); g2.clip();
  for (const slot of slots) {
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
    g2.lineWidth = slot === main ? 2.4 : 1.5;
    g2.globalAlpha = slot === main ? 1 : .8;
    g2.stroke();
  }
  g2.restore();
  for (const slot of slots) {
    const value = q.now(pair[slot], frame);
    if (!Number.isFinite(value)) continue;
    g2.beginPath(); g2.arc(x(frame), y(value), slot === main ? 4 : 3, 0, 2 * Math.PI);
    g2.fillStyle = paper; g2.fill(); g2.strokeStyle = colours.trials[slot]; g2.lineWidth = 2; g2.stroke();
  }
  caption(x1 - x0 < 440 ? q.name : `${q.name} · 60 Hz samples`, x0 + 6, top + 7);
}
// One row per motor of the inspected trial: the darker the cell, the larger the
// share of the motor's limit at that sample; amber past 80%, violet at the limit.
function heats(c, x, x0, x1, top, base) {
  const main = focus(), run = c.pair[main], {n} = c;
  const rows = [0, 1].flatMap(side => motors.map((name, j) => [`${sides[side]} ${name}`, t => Math.abs(run.frames[t].torques[3 * side + j]) / c.caps[j]]));
  if (c.railed) rows.push(['rail', t => Math.abs(run.frames[t].railN) / railLimit]);
  const tall = (base - top) / rows.length, half = (x1 - x0) / (n - 1) / 2;
  g2.font = '600 9px ui-monospace, monospace';
  rows.forEach(([name, shareAt], i) => {
    const y = top + i * tall;
    g2.textAlign = 'right'; g2.fillStyle = dim; g2.fillText(name, x0 - 7, y + tall / 2, x0 - 9);
    for (let t = 0; t < n; t++) {
      const part = Math.min(1, shareAt(t)), from = Math.max(x0, x(t) - half), to = Math.min(x1, x(t) + half);
      g2.fillStyle = part >= fullShare ? fullInk : part >= nearShare ? warm : `rgba(0, 103, 94, ${.08 + .8 * part})`;
      g2.fillRect(from, y + 1, to - from + .5, Math.max(2, tall - 2));
    }
  });
  g2.font = '600 11px ui-monospace, monospace';
}
function plot() {
  g2.clearRect(0, 0, gw, gh);
  const c = current, shown = simulated();
  text('plotName', !shown ? '' : `${c.railed ? 'Rail acceleration and ' : ''}${quantity === heat ? `joint torques · ${letters[focus()]}` : 'tracking'}`.replace(/^./, first => first.toUpperCase()));
  $('axis').hidden = !(shown && c.railed);
  $('windowKey').hidden = !(shown && c.result.experiment.kick);
  if (!shown || !gw) return;
  const {n, pair} = c, x0 = pad.left, x1 = gw - pad.right, main = focus(), other = 1 - main;
  const x = t => x0 + (x1 - x0) * t / (n - 1);
  const lanes = [[main, 'track'], [main, 'contact'], [main, 'torque']];
  if (c.railed) lanes.push([main, 'rail']);
  if (pair[other]) lanes.push([other, 'track']);
  const pitch = 11, top = 12, lanesTop = gh - 1 - pitch * lanes.length, base = lanesTop - 8;
  const cut = Math.round(top + (base - top) * .5);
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
  (quantity === heat ? heats : tracks)(c, x, x0, x1, c.railed ? cut + 9 : top, base);
  const half = (x1 - x0) / (n - 1) / 2;
  g2.font = '600 10px ui-monospace, monospace';
  lanes.forEach(([slot, kind], i) => {
    const run = pair[slot], lane = lanesTop + pitch * i, tall = slot === main ? 8 : 6, rail = kind === 'rail';
    g2.fillStyle = colours.trials[slot]; g2.textAlign = 'right';
    g2.fillText(`${letters[slot]} ${kind}`, x0 - 7, lane + tall / 2, x0 - 9);
    for (let t = rail ? 1 : 0; t < n; t++) {
      // A sample stands for itself; a rail verdict for the steps leading to it.
      const from = rail ? x(t - 1) : Math.max(x0, x(t) - half), to = rail ? x(t) : Math.min(x1, x(t) + half);
      g2.fillStyle = kind === 'track' ? run.failed[t].length ? hot : fine
        : kind === 'contact' ? run.weak[t] ? warm : fine
        : kind === 'torque' ? run.use[t] >= fullShare ? fullInk : run.use[t] >= nearShare ? warm : fine
        : run.out[t].length ? hot : fine;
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
// `kind` is true or false for a measured physical verdict, 'refused' for a
// plan decision and 'none' where nothing was measured.
function mark(id, kind, label) {
  const cell = $(id);
  cell.textContent = label; cell.dataset.pass = kind;
}
function step(id, state, title, detail) {
  const item = $(id);
  item.dataset.state = state;
  item.children[1].textContent = title; item.children[2].textContent = detail;
}
const failedAt = run => run.first === null ? '' : ` · ${stampOf(run.first)}`;
const breachesOf = run => run.breaches.map(g => `${g.short} ${amount(g.peak(run), g, false)}`).join(', ');
// One trial's outcome in words. `strictPass` is the study's verdict; the parts
// only say which of its two halves the measured extremes put out of bounds.
function outcome(run) {
  const m = run.metrics;
  if (m.strictPass) return current.railed ? 'tracking thresholds and rail limits met at every step' : 'tracking thresholds met at every step';
  const parts = [];
  if (!m.pass) parts.push(run.first === null ? 'a tracking threshold was exceeded' : `first tracking failure ${stampOf(run.first)} · ${fmt(run.first / current.fps)} s`);
  if (run.breaches.length) parts.push(`${m.pass ? 'the plan was tracked but ' : ''}a rail limit was exceeded: ${breachesOf(run)}`);
  return parts.join('; ') || 'the strict-pass criterion was not met';
}
// The headline over the three facts: what the old study did and what this one measured.
function summary(c) {
  const [a, b] = c.pair;
  const before = a ? (a.metrics.strictPass ? 'pass' : 'fail') : c.base.state === 'refused' || c.previous ? 'refused' : 'unknown';
  if (!b) return before === 'pass' || before === 'fail' ? 'Only Study 06 executed' : before === 'refused' ? 'Still refused' : 'Refused';
  const passed = b.metrics.strictPass;
  return before === 'refused' ? passed ? 'Refused plan tracked' : 'Plan processed, tracking failed'
    : before === 'fail' ? passed ? 'Study 06 failed, Study 08 passed' : 'Both failed'
    : before === 'pass' ? passed ? 'Both passed' : 'Only Study 06 passed'
    : passed ? 'Tracking passed' : 'Tracking failed';
}
function report() {
  const c = current, shown = simulated();
  $('proof').replaceChildren(); $('costs').replaceChildren();
  for (const id of ['path', 'verdicts']) $(id).hidden = !c;
  for (const id of ['gates', 'hops']) $(id).hidden = !shown;
  $('mismatch').hidden = !c?.mismatch;
  fill(peakRows, peakOf);
  if (!c) {
    text('verdict', document.body.dataset.state === 'pending' ? 'Running…' : 'No result');
    for (const id of ['tag', 'radius', 'units', 'explain', 'stamp', 'bMethod']) text(id, '');
    $('radius').className = '';
    return;
  }
  const {result, pair, fps, base} = c, {experiment: e} = result, [a, b] = pair, main = focus(), run = pair[main];
  const method = methods[c.method], was = c.previous && reasonOf(c.previous), still = c.reason && reasonOf(c.reason);
  // A refused request may have had no accepted curve at all: then the reference itself is new.
  const {proposal, preflight} = result, refitted = proposal?.attachment > 0;
  text('tag', tagOf(c));
  text('verdict', summary(c));
  text('bMethod', method[1]);
  // 1 · what the frozen plan gate said, 2 · what this study did with it, 3 · what physics measured.
  step('stepPlan', was ? 'was' : 'ok', was ? `Had refused · ${was[0]}` : 'Had accepted',
    was ? `${was[1]} Study 06 did not simulate this request.` : 'The plan passes Study 03’s inverse-dynamics check on every frame.');
  step('stepMethod', c.method, still ? `Still refused · ${still[0]}` : method[0], `${still ? `${still[1]} ` : ''}${method[2]}${
    refitted ? ' The reference curve was rebuilt within the program’s height budget; error is measured against this curve.' : ''}`);
  step('stepPhysics', !b ? 'none' : b.metrics.strictPass ? 'pass' : 'fail',
    !b ? 'Not measured' : b.metrics.strictPass ? 'Passed' : `Failed${failedAt(b)}`,
    !b ? 'No simulation was run, so there is no physical outcome: neither a pass nor a failure.' : `${outcome(b)[0].toUpperCase()}${outcome(b).slice(1)}.`);
  // The headline follows the inspected trial; a refusal is neither a pass nor a fall.
  text('radius', run ? run.metrics.strictPass ? 'Passed' : 'Failed' : still[0]);
  $('radius').className = !run ? 'refused' : run.metrics.strictPass ? '' : 'bad';
  text('units', run ? `${letters[main]} · ${names[main]}${main ? ` · ${method[1]}` : ''} · ${outcome(run)}` : 'Study 08 · plan refusal · not simulated');
  mark('baselinePlan', base.state === 'error' ? 'none' : base.state === 'refused' ? 'refused' : true,
    base.state === 'error' ? 'Unknown' : base.state === 'refused' ? `Refused · ${reasonOf(base.reason)[0]}` : 'Accepted');
  mark('guardedPlan', still ? 'refused' : true, still ? `Refused · ${still[0]}` : was ? 'Processed' : 'Accepted');
  pair.forEach((item, i) => {
    const key = keys[i];
    if (!item) {
      for (const part of ['Track', 'Rail']) mark(key + part, 'none', '—');
      return mark(key + 'Strict', 'none', i || base.state !== 'error' ? 'Not measured' : 'None');
    }
    const {pass, strictPass} = item.metrics;
    mark(key + 'Track', pass, pass ? 'Passed' : `Failed${failedAt(item)}`);
    mark(key + 'Rail', !item.breaches.length, item.breaches.length ? `Exceeded · ${item.breaches.map(g => g.short).join(', ')}` : 'Within limits');
    mark(key + 'Strict', strictPass, strictPass ? 'Passed' : 'Failed');
  });
  $('railVerdict').hidden = !c.railed;
  // The steps above tell this study's side; what is left is the comparison and the force.
  text('explain', `${a ? `A · Study 06, on the same request: ${outcome(a)}.` : base.state === 'refused' ? 'A · Study 06 did not simulate this request; it has no motion to compare.'
    : `The Study 06 comparison did not run: ${base.error}`} ${
    !shown ? '' : e.kick ? `Unexpected force ${force(e.kick)}, ${windowOf(e, fps)} (${ticksOf(e)}); the plan and the controller do not know it in advance.` : 'No unexpected force.'}`);
  if (c.mismatch) text('mismatch', `Mismatch: Study 08 reports the earlier decision as “${c.previous ? reasonOf(c.previous)[0] : 'accepted'}”, while the frozen Study 06 now says “${
    base.state === 'refused' ? reasonOf(base.reason)[0] : 'accepted'}”.`);
  // `proposal` describes the reference and the internal motor command of a projected plan.
  if (proposal && typeof proposal === 'object') {
    if (Number.isFinite(proposal.attachment)) cost('Reference curve', refitted ? 'new · within budget' : 'Study 03 curve',
      'If Study 03 has a curve for this request, that curve is used. Otherwise the hip height is rebuilt within the program’s own height budget; tracking error is measured against this drawn curve').id = 'curve';
    if (Number.isFinite(proposal.projected)) cost('Approximated frames', `${proposal.projected} / ${c.n}`,
      'Number of frames on which the motor command had no inverse-dynamics counterpart, so the nearest feasible request was used or, failing that, gravity balance alone. These approximations are not written into the physics; they only build the motor command').id = 'projected';
    if (Number.isFinite(proposal.peakMm)) cost('Internal horizontal shift · peak', `${fmt(proposal.peakMm, 1)} mm`,
      'Largest horizontal shift in the controller’s internal command. It is not a force applied to the root or a rewrite of the state; error is still measured against the original plan');
    if (Number.isFinite(proposal.width)) cost('Tracking tube', `${fmt(1000 * proposal.width, 1)} mm`, 'Horizontal width around the plan within which the internal command has to stay');
    if (Number.isFinite(proposal.lean)) cost('Lean ratio', `${fmt(proposal.lean, 3)} rad/m`, 'Torso lean per unit of horizontal shift in the internal command');
  }
  if (b && typeof preflight?.strictPass === 'boolean') cost('Force-free preview', `${preflight.strictPass ? 'passed' : 'failed'}${
    result.previews > 1 ? ` · ${result.previews} candidates` : ''}`,
    'The control is selected from previews of the same program run without the unexpected force, before the real trial is seen. If no candidate passes, the first candidate is executed and this reads “failed”. A passing preview does not mean that the real trial passes').id = 'preflight';
  if (shown) cost('Physics step', `${fmt(1000 / c.hz, 3)} ms · ${c.hz} Hz · ${c.steps} steps`,
    'Acceleration is measured at every physics step; poses, torques and the values now are at 60 Hz samples');
  if (result.engine) cost('Physics library', `MuJoCo ${result.engine}`);
  cost('Study 06 comparison', base.state === 'ran' ? 'simulated on the same request' : base.state === 'refused' ? 'plan refusal' : 'did not run',
    'Column A is the frozen Study 06 code run again in this browser with the same program and the same experiment settings');
  pair.forEach((item, i) => {
    if (!item) return;
    if (item.first !== null) jump(`${letters[i]} · first tracking failure`, item.first, i);
    if (item.firstOver !== null) jump(`${letters[i]} · first rail acceleration breach`, item.firstOver, i);
    if (item.firstFull >= 0) jump(`${letters[i]} · a motor first at its limit`, item.firstFull, i);
  });
  if (shown && e.kick) jump(`Unexpected force starts · ${force(e.kick)}`, Math.min(e.start, c.n - 1));
  $('hops').hidden = !run?.marks.length;
  if (!shown) {
    text('stamp', `Not simulated · ${still[0]}${c.plan ? ' · plan only' : ''}`);
    $('stamp').className = 'refused';
    return;
  }
  const word = item => item.metrics.strictPass ? 'passed' : 'failed';
  const out = stage.show.fit ? [] : leavers();
  const leaving = out.length ? ` · ${out.join(' and ')} ${out.length > 1 ? 'leave' : 'leaves'} the plan frame` : '';
  text('stamp', split() ? `A · ${names[0]} ${word(a)}  |  B · ${names[1]} ${word(b)} · no resets${leaving}`
    : `${letters[main]} · ${names[main]} ${word(run)} · no resets${leaving}`);
  $('stamp').className = (split() ? a.metrics.strictPass && b.metrics.strictPass : run.metrics.strictPass) ? '' : 'bad';
}
function hop(direction) {
  const {marks} = current.pair[focus()];
  visit(direction > 0 ? marks.find(t => t > frame) ?? marks[0] : marks.findLast(t => t < frame) ?? marks.at(-1));
}
$('failPrev').onclick = () => hop(-1);
$('failNext').onclick = () => hop(1);

// Puts the result on the stage and refreshes everything that names it.
function compose() {
  const c = current, shown = simulated(), both = Boolean(c?.pair[0] && c?.pair[1]), main = focus();
  document.body.classList.toggle('railed', shown && c.railed);
  document.body.classList.toggle('alone', Boolean(c) && !c.pair[0]);
  pressed('trialBaseline', shown && main === 0); pressed('trialGuarded', !shown || main === 1);
  $('trialBaseline').disabled = !c?.pair[0]; $('trialGuarded').disabled = Boolean(c) && !c.pair[1];
  for (const id of ['verdicts', 'gates', 'now']) $(id).dataset.slot = main;
  $('side').disabled = !both; $('overlap').disabled = !shown;
  pressed('side', split()); pressed('overlap', !split());
  $('keyA').hidden = $('legendA').hidden = !c?.pair[0];
  stage.set(c ? {options: c.result.program, railed: c.railed, plan: c.plan,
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
$('trialBaseline').onclick = () => inspect(0);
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
  $('solveTime').classList.add('busy'); text('solveTime', 'Running…');
  notice(current ? 'Previous result shown dimmed · running again…' : 'Loading MuJoCo · running the program…');
  if (!current) text('verdict', 'Running…');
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
  $('solveTime').classList.remove('busy'); text('solveTime', 'Could not run');
  compose();
  notice(message, true);
}
const lasted = ms => ms < 10000 ? `${fmt(ms, 0)} ms` : `${fmt(ms / 1000, 1)} s`;
function receive({data}) {
  solving = false; clearTimeout(impatient);
  if (data.id !== revision) return solve();
  if (data.error) return fail(data.error);
  let next;
  try { next = digest(data.result, data.baseline); }
  catch (err) { return fail(err.message); }
  current = next;
  frame = Math.min(frame, Math.max(0, current.n - 1));
  setState(current.reason ? 'refused' : 'ready');
  notice('');
  $('solveTime').classList.remove('busy');
  text('solveTime', `${current.reason ? 'Plan' : 'Study 08'} ${lasted(data.ms)}`);
  $('solveTime').title = `Time of run() in the background: the Study 03 plan, method selection and the MuJoCo trials; the first call includes loading the WASM. With the Study 06 comparison, ${lasted(data.total)}.`;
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
for (const group of groups) {
  const list = document.createElement('optgroup');
  list.label = group.name;
  list.append(...group.examples.map(example => new Option(example.name, example.key)));
  $('examples').append(list);
}
function sync() {
  const objective = program.objective ?? 'carriage', {kick, substeps, start, stop} = experiment, o = resolved, rig = o.bodies[o.rig];
  const timing = `${windowOf(experiment)}, ${ticksOf(experiment)}`;
  for (const button of $('solver').children) button.setAttribute('aria-pressed', button.value === objective);
  tabs.forEach((tab, i) => tab.setAttribute('aria-pressed', i === o.rig));
  $('examples').value = preset;
  $('kick').value = kick; $('kickValue').value = force(kick);
  $('kick').setAttribute('aria-valuetext', kick ? `${force(kick)}, ${kick > 0 ? 'forward' : 'backward'}, ${timing}` : 'No unexpected force');
  for (const button of $('kicks').children) button.setAttribute('aria-pressed', Number(button.value) === kick);
  $('start').value = start; $('stop').value = stop;
  text('kickWindow', windowOf(experiment));
  $('window').classList.toggle('idle', kick === 0);
  $('substeps').value = substeps;
  text('programNote', `${rig.name} skeleton · thigh ${fmt(rig.thigh, 3)} m · shin ${fmt(rig.shin, 3)} m · knee ≤ ${rig.kneeMax}° · mass ${o.mass} kg${
    o.payload ? ` + ${o.payload} kg payload` : ''} · stride ${fmt(o.stride)} m · rise ${fmt(1000 * o.rise, 0)} mm · sole ${fmt(1000 * o.sole, 0)} mm · friction μ ${o.mu} · torque multiplier ${fmt(o.strength)}× · planned push ${signed(o.push, 0)} N${
    o.events.length ? ` + ${o.events.length} event${o.events.length === 1 ? '' : 's'}` : ''}. The planned push is part of the plan; it is not the unexpected force.`);
}
// A control edits one field of the program as written; omitted fields stay omitted.
function edit(key, value) {
  const next = {...program, [key]: value};
  try { resolved = validated(next); }
  catch (err) { sync(); return notice(err.message, true); }
  program = next; preset = '';
  sync(); request();
}
function checked(next) {
  if (!next || typeof next !== 'object' || Array.isArray(next)) throw new TypeError('experiment: an object is expected.');
  const {kick, substeps, start, stop} = {...usual, ...next};
  if (!Number.isFinite(kick) || Math.abs(kick) > 300) throw new RangeError('kick: a number between −300 and 300 N is expected.');
  if (!Number.isInteger(start) || !Number.isInteger(stop) || start < 0 || stop > 120 || start >= stop) {
    throw new RangeError('Force window: start and end must be integer samples between 0 and 120; start less than end (end excluded).');
  }
  if (![8, 16, 32].includes(substeps)) throw new RangeError('substeps: must be 8, 16 or 32.');
  return {kick, substeps, start, stop};
}
function vary(next) {
  let conditions;
  try { conditions = checked({...experiment, ...next}); }
  catch (err) { sync(); return notice(err.message, true); }
  experiment = conditions; preset = '';
  sync(); request();
}
for (const button of $('solver').children) {
  button.onclick = () => { if ((program.objective ?? 'carriage') !== button.value) edit('objective', button.value); };
}
$('kick').oninput = e => vary({kick: e.target.valueAsNumber});
for (const button of $('kicks').children) {
  button.onclick = () => { if (experiment.kick !== Number(button.value)) vary({kick: Number(button.value)}); };
}
$('start').onchange = $('stop').onchange = () => vary({start: $('start').valueAsNumber, stop: $('stop').valueAsNumber});
$('substeps').onchange = e => vary({substeps: Number(e.target.value)});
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
// Accepts a program, a Study 03 trace or an exported Study 05, 06 or 08 result.
// Only the program, and a result's experiment, are read: nothing is replayed.
function parse(source) {
  let data;
  try { data = JSON.parse(source); }
  catch { throw new Error('The JSON could not be read. Check the quotes, commas and brackets.'); }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('The program must be a JSON object.');
  let next = data, settings = null;
  if (typeof data.format === 'string') {
    if (!data.program || typeof data.program !== 'object' || Array.isArray(data.program)) throw new Error('This file contains no program.');
    next = data.program;
    if ([resultFormat, 'motion.guard/1', 'motion.forward/1'].includes(data.format) && data.experiment) settings = checked(data.experiment);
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
// The experiment of an opened result file, applied with its program.
let opened = null;
$('data').oninput = () => { opened = null; text('invalid', ''); text('storage', ''); };
$('json').onclick = () => {
  pause();
  $('data').value = pretty(program); $('data').scrollTop = 0;
  opened = null; text('invalid', ''); text('storage', '');
  dialog.showModal();
};
$('closeEditor').onclick = () => dialog.close();
$('apply').onclick = () => {
  try {
    const parsed = parse($('data').value);
    apply(parsed.program, parsed.experiment ?? opened ?? experiment, '');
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
    text('invalid', '');
    text('storage', `${file.name} was read. It runs again when applied${
      opened ? `; experiment settings: ${force(opened.kick)}, ${opened.substeps} substeps, force window ${ticksOf(opened)}` : ''}.`);
  } catch (err) { text('storage', ''); text('invalid', err.message); }
};
$('download').onclick = () => {
  try {
    download('motion-tracking-program.json', pretty(parse($('data').value).program));
    text('storage', 'Program downloaded.');
  } catch (err) { text('invalid', err.message); }
};
// Only the result on screen, and only while it answers the current request.
$('exportResult').onclick = () => {
  if (!current || document.body.dataset.state === 'pending') return;
  download('motion-tracking-result.json', JSON.stringify({format: resultFormat,
    units: 'm, rad, N, N·m; errors in mm and degrees; accel in m/s² per physics step', basis: 'X-forward Y-up Z-right',
    ...current.result}, (_, value) => ArrayBuffer.isView(value) ? Array.from(value) : value));
  text('storage', 'The result on screen was downloaded.');
};
$('reset').onclick = () => {
  frame = 60; inspected = 1; quantity = measures[0]; full = false; lensed = true;
  $('speed').value = '1'; pressed('axis', false);
  for (const key of ['joints', 'forces', 'trails']) { stage.show[key] = true; pressed(key, true); }
  stage.show.side = roomy(); stage.show.fit = false; stage.view.zoom = 1; stage.orbit(...angles.quarter);
  const url = new URL(location.href);
  url.searchParams.delete('example');
  if (url.href !== location.href) history.replaceState(null, '', url);
  frameLens(); compose();
  apply(examples[0].program, {...usual, ...examples[0].experiment}, examples[0].key);
};

const observer = new ResizeObserver(entries => {
  for (const {target} of entries) {
    if (target === lens.parentElement) resizeLens();
    else if (target === graph) resizeGraph();
    else stage.resize();
  }
});
observer.observe($('viewport')); observer.observe(graph); observer.observe(lens.parentElement);
// `?example=<key>` opens one of the listed examples.
const wanted = new URLSearchParams(location.search).get('example');
const opening = examples.find(example => example.key === wanted) ?? examples[0];
frameLens();
if (wanted !== null && opening.key !== wanted) {
  sync(); setState('error'); compose(); notice(`Unknown example: ${wanted}`, true);
} else {
  compose();
  apply(opening.program, {...usual, ...opening.experiment}, opening.key);
}
