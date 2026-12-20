// Instrument for Study 05. Everything shown is read from run()'s result: the
// viewer adds no physics, only the gate thresholds needed to colour a value.
import {fmt, signed, frameName} from '../03-repair/labels.mjs';
import {validated, format, download} from '../03-repair/library.mjs';
import {createStage, angles, colours} from './stage.mjs';

const $ = id => document.getElementById(id);
function text(id, value) {
  const node = $(id);
  if (node.textContent !== value) node.textContent = value;
}
const pressed = (id, on) => $(id).setAttribute('aria-pressed', on);
const stage = createStage($('viewport'), $('scene'), $('overlay'));

// Result keys of the three trials. Slot A is always `baseline`; slot B shows
// `feedback`, or `direct` on request when the two differ. `direct` is the
// nominal PD + inverse-dynamics feedforward; `feedback` adds contact-load
// feedback from the previous foot reactions and, on the rail, an optional bias.
const kinds = {
  baseline: {name: 'PD only', brief: 'PD only', short: 'PD'},
  feedback: {name: 'PD + feedforward + contact feedback', brief: 'Contact feedback', short: 'FB'},
  direct: {name: 'PD + feedforward', brief: 'Feedforward', short: 'FF'},
};
const letters = 'AB', readings = ['a', 'b'];
const kickSpan = [45, 51];                 // samples: from 45 up to, not including, 51
const caps = [140, 115, 90, 140, 115, 90]; // N·m before the strength multiplier
const railCap = 450, lossLimit = 10, weakShare = .02;
const resultFormat = 'motion.forward/1';
const usual = Object.freeze({kick: 0, substeps: 16});

// The pass gates, as study.mjs applies them on every physics substep.
const gates = [
  {key: 'hipMm', name: 'Hip position', unit: 'mm', limit: 30, digits: 1, tip: 'Distance of the simulated hip from the planned hip'},
  {key: 'driftMm', name: 'Ankle drift', unit: 'mm', limit: 10, digits: 1, tip: 'Horizontal distance of the ankle from its foot target; worse foot'},
  {key: 'pitchDeg', name: 'Torso tilt', unit: '°', limit: 5, digits: 2, tip: 'Deviation of the torso from vertical; unsigned'},
  {key: 'jointDeg', name: 'Joint angle', unit: '°', limit: 10, digits: 2, tip: 'Largest deviation from the planned angle over the six joints'},
  {key: 'angleExcessDeg', name: 'Range excess', unit: '°', limit: 1, digits: 2, tip: 'Largest excess beyond the knee and ankle angle limits'},
  {key: 'railMm', name: 'Rail position', unit: 'mm', limit: 10, digits: 1, rail: true, tip: 'Deviation from the planned travel on the waist rail; sliding body only'},
  {key: 'penetrationMm', name: 'Pad penetration', unit: 'mm', limit: 3, digits: 2, tip: 'Depth to which a heel or toe pad sinks into the platform'},
];
const lossTip = 'Longest unbroken time for which one foot’s normal force stays below 2% of the total (or both feet are unloaded)';
const share = ({normal: [rear, front]}) => rear + front > 0 ? Math.min(rear, front) / (rear + front) : 0;
function use(row) {
  let peak = current.railed ? Math.abs(row.railN) / railCap : 0;
  row.torques.forEach((torque, i) => { peak = Math.max(peak, Math.abs(torque) / current.limits[i]); });
  return peak;
}
// Millimetres read as metres once a failed run has left the plan.
function amount(value, {unit, digits}) {
  if (!Number.isFinite(value)) return '—';
  return unit === 'mm' && value >= 1000 ? `${fmt(value / 1000, 2)} m` : `${fmt(value, digits)} ${unit}`;
}
const percent = (value, digits = 0) => Number.isFinite(value) ? `${fmt(100 * value, digits)}%` : '—';
const lift = {unit: 'mm', digits: 1};
const peakSpecs = [
  ...gates.map(g => ({...g, value: m => m[g.key], show: v => amount(v, g), bad: v => v > g.limit, bound: () => `≤ ${g.limit} ${g.unit}`})),
  {name: 'Contact loss', tip: lossTip, value: m => m.longestLossMs, show: v => amount(v, {unit: 'ms', digits: 1}), bad: v => v > lossLimit, bound: () => `≤ ${lossLimit} ms`},
  {info: true, name: 'Min contact share', tip: 'Lowest share of the weaker foot in the total normal force', value: m => m.minShare, show: v => percent(v, 1), bound: () => 'info'},
  {info: true, name: 'Foot lift', tip: 'Smaller of the heel and toe clearances, on the worse foot', value: m => m.liftMm, show: v => amount(v, lift), bound: () => 'info'},
  {info: true, name: 'Motor use', tip: 'Highest ratio of an applied torque or rail force to its limit', value: m => m.peakUtilization, show: v => percent(v), bound: () => 'clipped'},
  {info: true, name: 'Saturated steps', tip: 'Physics steps on which at least one motor sits at its limit', value: m => m.saturatedSteps, show: String, bound: m => `/ ${m.steps}`},
  {info: true, name: 'No-contact steps', tip: 'Physics steps on which one foot’s share is below 2%; they need not be consecutive', value: m => m.lostSteps, show: String, bound: m => `/ ${m.steps}`},
];
const nowSpecs = [
  ...gates.map(g => ({...g, value: row => row[g.key], show: v => amount(v, g), bad: v => v > g.limit, bound: () => `≤ ${g.limit} ${g.unit}`})),
  {name: 'Weak-foot share', tip: 'Instantaneous share. What counts as a failure is an unbroken loss below 2% that lasts more than 10 ms', value: share, show: v => percent(v, 1), weak: v => v < weakShare, bound: () => '≥ 2%'},
  {info: true, name: 'Foot lift', tip: 'Smaller of the heel and toe clearances, on the worse foot', value: row => row.liftMm, show: v => amount(v, lift), bound: () => 'info'},
  {info: true, name: 'Motor use', tip: 'Highest ratio of an applied torque or rail force to its limit', value: use, show: v => percent(v), bound: () => 'clipped'},
];
// What the chart can plot: every gate, then the informative quantities.
const quantities = [
  ...gates.map(g => ({...g, at: row => row[g.key]})),
  {key: 'share', name: 'Weak-foot contact share', unit: '%', digits: 1, floor: 100 * weakShare, span: 50, at: row => 100 * share(row)},
  {key: 'liftMm', name: 'Foot lift', unit: 'mm', digits: 1, least: 1, at: row => row.liftMm},
  {key: 'use', name: 'Motor use', unit: '%', digits: 0, limit: 100, soft: true, at: row => 100 * use(row)},
];
// Labels describe the request, never the outcome: the simulation decides that.
const examples = [
  {key: 'default', name: 'Default · sliding body', program: {}},
  {key: 'kick', name: 'Default · +120 N unexpected force', program: {}, experiment: {kick: 120}},
  {key: 'kickBack', name: 'Default · −120 N unexpected force', program: {}, experiment: {kick: -120}},
  {key: 'fine', name: 'Default · 32 substeps', program: {}, experiment: {substeps: 32}},
  {key: 'rigid', name: 'Rigid body · Short skeleton, torque multiplier 1', program: {objective: 'motion', rig: 0, strength: 1}},
  {key: 'rigidDefault', name: 'Rigid body · default program', program: {objective: 'motion'}},
  {key: 'slip', name: 'Sliding body · slippery ground, μ 0.06', program: {objective: 'carriage', mu: .06}},
  {key: 'point', name: 'Point sole · Short skeleton, flat ground, sole length 0', program: {objective: 'carriage', strength: 1, rig: 0, stride: .32, rise: 0, sole: 0}},
  {key: 'carry', name: 'Payload pickup · 12 kg after frame 40', program: {offset: .24, events: [{from: 40, to: 120, payload: 12}]}},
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
const reasonOf = key => reasons[key] ?? [key, 'Study 03 returned no accepted plan for this program.'];

let program = {}, resolved = validated(program), experiment = {...usual};
let title = examples[0].name, dirty = false;
// `current` is the digest of the result on screen, or null: nothing is drawn
// from a result that failed, was refused by the shape check or went missing.
let current = null, frame = 60, inspected = 1, variant = 'feedback', quantity = quantities[0];
let playing = null, clock, lastTick, periodStart, draws;
let worker = null, solving = false, requested = false, revision = 0, sent = 0, impatient;
const patience = 4000;

const active = () => current?.distinct && variant === 'direct' ? 'direct' : 'feedback';
const slotKeys = () => ['baseline', active()];
// Letters of the drawn slots whose simulated body leaves the planned framing.
const leavers = () => [0, 1].filter(i => stage.leaves[i] && (stage.show.side || i === inspected)).map(i => letters[i]);
const stampOf = t => `F${frameName(t)}`;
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
// Two trials are worth comparing only if their recorded traces differ.
const differs = (a, b) => a.frames.some((row, t) => {
  const other = b.frames[t];
  return row.pose.hip[0] !== other.pose.hip[0] || row.pose.hip[1] !== other.pose.hip[1] || row.railN !== other.railN
    || row.torques.some((torque, i) => torque !== other.torques[i]);
});
function digest(result) {
  const reject = why => { throw new Error(`Unexpected result format: ${why}.`); };
  if (!result || typeof result !== 'object') reject('no object');
  const {program: o, experiment: e, rig, reference, reason, fps} = result;
  if (!o || typeof o !== 'object' || !e || typeof e !== 'object' || !rig) reject('program or experiment missing');
  if (reference !== null && !Array.isArray(reference)) reject('reference');
  if (reason !== null && typeof reason !== 'string') reject('reason');
  if (!(fps > 0)) reject('fps');
  const railed = o.objective === 'carriage';
  const digestOf = {result, reason, railed, fps, limits: caps.map(cap => cap * o.strength), runs: {}, n: reference?.length ?? 0};
  for (const key of Object.keys(kinds)) {
    const trial = reason === null ? result[key] ?? null : null;
    digestOf.runs[key] = null;
    if (!trial) { if (reason === null && key !== 'direct') reject(`${key} missing`); continue; }
    const {frames, metrics: m} = trial;
    if (!Array.isArray(frames) || !frames.length || !m) reject(key);
    if (reference && frames.length !== reference.length || key !== 'baseline' && frames.length !== digestOf.n) reject(`${key} length`);
    digestOf.n = frames.length;
    const failed = frames.map(row => gates.filter(g => (railed || !g.rail) && row[g.key] > g.limit));
    const first = m.firstFailure ?? null, marks = new Set();
    failed.forEach((list, t) => { if (list.length) marks.add(t); });
    if (first !== null) marks.add(Math.min(first, frames.length - 1));
    let ratio = m.longestLossMs / lossLimit;
    for (const g of gates) if (railed || !g.rail) ratio = Math.max(ratio, m[g.key] / g.limit);
    digestOf.runs[key] = {frames, metrics: m, failed, weak: frames.map(row => share(row) < weakShare),
      first: first === null ? null : Math.min(first, frames.length - 1), marks: [...marks].sort((a, b) => a - b), ratio};
  }
  // study.mjs may return one trial object under both keys, or identical traces.
  digestOf.distinct = Boolean(digestOf.runs.direct && result.direct !== result.feedback && differs(result.direct, result.feedback));
  return digestOf;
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
    tr.classList.toggle('info', Boolean(spec.info));
    const th = document.createElement('th');
    th.scope = 'row'; th.textContent = spec.name; th.title = spec.tip; tr.append(th);
    return {spec, tr, cells: [tr.insertCell(), tr.insertCell(), tr.insertCell()]};
  });
}
// `sources` holds, for slots A and B, the metrics or the sampled row; or null.
function fill(rows, sources) {
  for (const {spec, tr, cells} of rows) {
    tr.hidden = Boolean(spec.rail && current && !current.railed);
    sources.forEach((source, i) => {
      const value = source ? spec.value(source) : null;
      cells[i].textContent = source ? spec.show(value) : '—';
      cells[i].className = !source ? 'none' : spec.bad?.(value) ? 'bad' : spec.weak?.(value) ? 'weak' : '';
    });
    const known = sources.find(Boolean);
    cells[2].textContent = known ? spec.bound(known) : '—';
  }
}
const peakRows = table('gates', peakSpecs), nowRows = table('now', nowSpecs);
const torqueCells = ['Hip', 'Knee', 'Ankle'].map(name => {
  const tr = $('loads').tBodies[0].insertRow();
  const th = document.createElement('th'); th.scope = 'row'; th.textContent = name; tr.append(th);
  const sides = [0, 1].map(() => {
    const value = document.createElement('span'), bar = document.createElement('i');
    tr.insertCell().append(value, bar);
    return {value, bar};
  });
  return {sides, limit: tr.insertCell()};
});
const railCells = (() => {
  const tr = $('loads').tBodies[0].insertRow();
  const th = document.createElement('th'); th.scope = 'row'; th.textContent = 'Rail · N'; tr.append(th);
  const value = document.createElement('span'), bar = document.createElement('i');
  const cell = tr.insertCell(); cell.colSpan = 2; cell.append(value, bar);
  return {tr, value, bar, limit: tr.insertCell()};
})();
function gauge({value, bar}, effort, cap) {
  bar.classList.toggle('off', effort === null);
  value.textContent = effort === null ? '—' : signed(effort);
  if (effort === null) return;
  bar.style.setProperty('--f', Math.min(1, Math.abs(effort) / cap));
  // A clipped actuator sits on its cap.
  bar.classList.toggle('over', Math.abs(effort) >= cap * (1 - 1e-9));
}
for (const g of [...gates, {name: 'Contact loss', limit: lossLimit, unit: 'ms', tip: lossTip}]) {
  const dt = document.createElement('dt'), dd = document.createElement('dd');
  dt.textContent = `${g.name} ≤ ${g.limit} ${g.unit}`; dd.textContent = `${g.tip}.`;
  $('thresholds').append(dt, dd);
}
for (const q of quantities) $('quantity').add(new Option(q.name, q.key));
$('quantity').onchange = e => { quantity = quantities.find(q => q.key === e.target.value); plot(); };

// --- Frame ---------------------------------------------------------------------
function showFrame() {
  const c = current, n = c?.n ?? 0;
  for (const id of ['prev', 'play', 'next', 'scrub']) $(id).disabled = n < 2;
  document.body.dataset.frame = n ? frame : '';
  if (!n) {
    text('frame', '—'); text('last', '—'); text('seconds', ''); text('where', '');
    fill(nowRows, [null, null]); text('delta', ''); text('contact', ''); text('loadsOf', '');
    torqueCells.forEach(({sides, limit}) => { sides.forEach(side => gauge(side, null)); limit.textContent = '—'; });
    railCells.tr.hidden = true;
    for (const id of readings) {
      text(id + 'State', c?.reason ? 'Not simulated' : ''); $(id + 'State').className = 'reading unscored';
      text(id + 'Note', c?.reason ? reasonOf(c.reason)[0] : '');
    }
    stage.seek(0, inspected); plot();
    return;
  }
  const keys = slotKeys(), runs = keys.map(key => c.runs[key]), rows = runs.map(run => run?.frames[frame] ?? null);
  text('frame', frameName(frame)); text('last', frameName(n - 1)); text('seconds', `${fmt(frame / c.fps)} s`);
  text('where', `${c.result.rig.name} · ${stampOf(frame)}`);
  $('scrub').max = n - 1; $('scrub').value = frame;
  $('prev').disabled = frame === 0; $('next').disabled = frame === n - 1;
  runs.forEach((run, i) => {
    const id = readings[i], row = rows[i];
    let state = 'Not simulated', kind = 'unscored', note = c.reason ? reasonOf(c.reason)[0] : '';
    if (run) {
      const out = run.failed[frame];
      kind = out.length || run.first !== null && frame >= run.first ? 'bad' : '';
      state = out.length ? `Past threshold · ${out.slice(0, 2).map(g => g.name).join(', ')}${out.length > 2 ? ` +${out.length - 2}` : ''}`
        : kind ? `Within thresholds · failed at ${stampOf(run.first)}`
        : run.weak[frame] ? 'Within thresholds · weak contact' : 'Within thresholds';
      note = `Hip ${amount(row.hipMm, gates[0])} · Tilt ${fmt(row.pitchDeg, 1)}°${c.railed ? ` · Rail ${amount(row.railMm, gates[5])}` : ''}`;
    }
    text(id + 'State', state); $(id + 'State').className = `reading ${kind}`; text(id + 'Note', note);
    $(id + 'Reading').classList.toggle('off', Boolean(run) && !stage.show.side && i !== inspected);
  });
  $('scrub').setAttribute('aria-valuetext', `Sample ${frame}, ${fmt(frame / c.fps)} s. A: ${$('aState').textContent}. B: ${$('bState').textContent}.`);
  fill(nowRows, rows);
  const run = runs[inspected], row = rows[inspected], plan = c.result.reference?.[frame];
  const letter = letters[inspected];
  // Signed components of what the gates report as magnitudes.
  text('delta', row && plan ? `${letter} − plan · hip Δx ${signed(1000 * (row.pose.hip[0] - plan.hip[0]))} mm · Δy ${signed(1000 * (row.pose.hip[1] - plan.hip[1]))} mm · tilt ${signed((row.pose.pitch - (plan.pitch ?? 0)) * 180 / Math.PI, 2)}°${
    c.railed ? ` · rail ${signed(1000 * (row.pose.carriage - (plan.carriage ?? 0)))} mm` : ''}` : '');
  text('loadsOf', row ? `${letter} · ${kinds[keys[inspected]].brief}` : '');
  torqueCells.forEach(({sides, limit}, joint) => {
    limit.textContent = `±${fmt(c.limits[joint], 1)}`;
    sides.forEach((side, i) => gauge(side, row ? row.torques[3 * i + joint] : null, c.limits[joint]));
  });
  railCells.tr.hidden = !c.railed;
  gauge(railCells, row && c.railed ? row.railN : null, railCap); railCells.limit.textContent = `±${railCap}`;
  text('contact', row ? `Normal · rear ${fmt(row.normal[0], 0)} N · front ${fmt(row.normal[1], 0)} N${
    row.kickN ? ` · unexpected force ${signed(row.kickN, 0)} N` : ''}` : '');
  $('contact').classList.toggle('bad', Boolean(row?.kickN));
  const at = run ? run.marks.indexOf(frame) : -1;
  if (run) text('failAt', at < 0 ? `${run.marks.length} marked sample${run.marks.length === 1 ? '' : 's'}` : `${at + 1} / ${run.marks.length} · ${
    run.failed[frame].map(g => g.name).join(', ') || 'exceeded on a substep'}`);
  stage.seek(frame, inspected);
  plot();
}

// --- Chart -----------------------------------------------------------------------
// One quantity for the compared trials, on the 60 Hz samples, with its gate and
// the force window. Below it one lane per slot: red where a sampled row is past
// a gate, amber where a foot is below 2%, and a tick at the first failure.
const graph = $('graph'), g2 = graph.getContext('2d');
const pad = {left: 64, right: 12};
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
function plot() {
  g2.clearRect(0, 0, gw, gh);
  const c = current, q = quantity;
  text('plotName', q.name);
  $('limitKey').hidden = q.limit === undefined && q.floor === undefined;
  text('limitKey', q.soft ? 'Limit' : q.floor === undefined ? 'Threshold' : 'Loss threshold');
  const keys = slotKeys(), other = c?.distinct ? keys[1] === 'feedback' ? 'direct' : 'feedback' : null;
  $('plotOther').hidden = !other;
  if (other) text('plotOther', kinds[other].brief);
  if (!c || c.n < 2 || c.reason || !gw) return;
  const {n} = c, x0 = pad.left, x1 = gw - pad.right, top = 10, base = gh - 32;
  const x = t => x0 + (x1 - x0) * t / (n - 1);
  const series = keys.map((key, i) => ({run: c.runs[key], color: colours.trials[i], slot: i}));
  if (other) series.push({run: c.runs[other], color: colours.trials[1], slot: -1});
  let peak = 0;
  for (const s of series) {
    s.values = s.run.frames.map(q.at);
    for (const value of s.values) if (Number.isFinite(value) && value > peak) peak = value;
  }
  const bound = q.limit ?? q.floor;
  // A failed run can be a hundred times past its gate: the axis stops at four
  // times the gate, says so, and the curve runs along the top edge.
  const max = q.limit ? Math.min(Math.max(peak, 1.25 * q.limit), 4 * q.limit) : q.span ?? Math.max(peak, q.least);
  const y = value => base - (base - top) * Math.min(Math.max(value, 0), max) / max;
  g2.lineCap = g2.lineJoin = 'round';
  g2.font = '600 11px ui-monospace, monospace';
  g2.textBaseline = 'middle';
  // Force window: filled when a force is applied in it.
  const kick = c.result.experiment.kick;
  g2.fillStyle = kick ? '#ac4b1630' : '#ac4b1612';
  g2.fillRect(x(kickSpan[0]), top - 6, x(Math.min(kickSpan[1], n - 1)) - x(kickSpan[0]), gh - top + 6);
  g2.strokeStyle = '#d5dfde'; g2.lineWidth = 1;
  for (let t = 0; t < n; t += c.fps / 2) {
    g2.beginPath(); g2.moveTo(x(t), top); g2.lineTo(x(t), base); g2.stroke();
  }
  g2.strokeStyle = '#9fb0ae';
  g2.beginPath(); g2.moveTo(x0, base); g2.lineTo(x1, base); g2.stroke();
  g2.textAlign = 'right'; g2.fillStyle = '#53666a';
  g2.fillText(`${peak > max ? '> ' : ''}${fmt(max, max < 10 ? 1 : 0)} ${q.unit}`, x0 - 7, top);
  g2.fillText('0', x0 - 7, base);
  if (bound !== undefined && bound < max) {
    g2.strokeStyle = g2.fillStyle = q.soft ? '#53666a' : '#aa3518';
    g2.setLineDash([5, 4]); g2.lineWidth = 1.3;
    g2.beginPath(); g2.moveTo(x0, y(bound)); g2.lineTo(x1, y(bound)); g2.stroke();
    g2.setLineDash([]);
    if (y(bound) - top > 11 && base - y(bound) > 11) g2.fillText(`${bound} ${q.unit}`, x0 - 7, y(bound));
  }
  // The inspected slot is drawn last and heaviest; the other variant is dotted.
  const order = series.toSorted((a, b) => (a.slot === inspected) - (b.slot === inspected) || a.slot - b.slot);
  g2.save();
  g2.beginPath(); g2.rect(x0 - 2, top - 3, x1 - x0 + 4, base - top + 6); g2.clip();
  for (const s of order) {
    g2.beginPath();
    let open = false;
    s.values.forEach((value, t) => {
      if (!Number.isFinite(value)) { open = false; return; }
      if (open) g2.lineTo(x(t), y(value)); else g2.moveTo(x(t), y(value));
      open = true;
    });
    g2.strokeStyle = s.color;
    g2.lineWidth = s.slot === inspected ? 2.4 : 1.5;
    g2.globalAlpha = s.slot === inspected ? 1 : .8;
    g2.setLineDash(s.slot < 0 ? [2, 4] : []);
    g2.stroke();
  }
  g2.restore();
  const half = (x1 - x0) / (n - 1) / 2;
  series.slice(0, 2).forEach(({run, color, slot}) => {
    const lane = base + 9 + slot * 11;
    g2.fillStyle = color; g2.textAlign = 'right';
    g2.fillText(letters[slot], x0 - 7, lane + 4);
    for (let t = 0; t < n; t++) {
      g2.fillStyle = run.failed[t].length ? '#cb3915' : run.weak[t] ? '#d9a441' : '#a9d6c8';
      const from = Math.max(x0, x(t) - half), to = Math.min(x1, x(t) + half);
      g2.fillRect(from, lane, to - from + .5, slot === inspected ? 8 : 6);
    }
    if (run.first !== null) { g2.fillStyle = '#18292d'; g2.fillRect(x(run.first) - 1, lane - 2, 2, 12); }
  });
  g2.strokeStyle = '#18292d'; g2.lineWidth = 1;
  g2.beginPath(); g2.moveTo(x(frame), top - 5); g2.lineTo(x(frame), gh - 2); g2.stroke();
  for (const s of series) {
    const value = s.values[frame];
    if (s.slot < 0 || !Number.isFinite(value)) continue;
    g2.beginPath(); g2.arc(x(frame), y(value), s.slot === inspected ? 4 : 3, 0, 2 * Math.PI);
    g2.fillStyle = '#fcfdfb'; g2.fill(); g2.strokeStyle = s.color; g2.lineWidth = 2; g2.stroke();
  }
}

// --- Result --------------------------------------------------------------------
function cost(label, value, tip) {
  const dt = document.createElement('dt'), dd = document.createElement('dd');
  dt.textContent = label; dd.textContent = value;
  if (tip) dt.title = tip;
  $('costs').append(dt, dd);
}
function visit(t) {
  seek(t);
  if (matchMedia('(max-width: 880px)').matches) $('viewport').scrollIntoView({block: 'center'});
}
function jump(label, t, key) {
  const button = document.createElement('button'), at = document.createElement('b');
  at.textContent = `${stampOf(t)} ↗`; button.append(label, at);
  button.onclick = () => { if (key) select(key); visit(t); };
  $('proof').append(button);
}
// The sampled gates past their limit at the first failure. A failure between
// two samples leaves none: then only the contact gate or the substep is named.
function causes(run) {
  const out = run.failed[run.first];
  return out.length ? out.map(g => g.name.toLowerCase()).join(', ')
    : run.metrics.longestLossMs > lossLimit ? 'contact loss' : 'on a substep between two samples';
}
function outcome(key) {
  const run = current.runs[key], {name} = kinds[key];
  return run.metrics.pass ? `${name}: every criterion within its threshold for 2 s.`
    : `${name}: failed at sample ${stampOf(run.first)} (${fmt(run.first / current.fps)} s) · ${causes(run)}.`;
}
function report() {
  const c = current, simulated = Boolean(c && !c.reason);
  $('proof').replaceChildren(); $('costs').replaceChildren();
  for (const id of ['scores', 'scoreNote', 'gates', 'hops']) $(id).hidden = !simulated;
  $('railNote').hidden = true;
  $('radius').className = c?.reason ? 'bad' : '';
  if (!simulated) {
    fill(peakRows, [null, null]);
    text('verdict', c ? 'Not simulated' : document.body.dataset.state === 'pending' ? 'Simulating…' : 'No result');
    text('tag', c ? `${c.result.rig.name} · ${c.railed ? 'sliding body' : 'rigid body'}` : '');
    text('radius', c ? reasonOf(c.reason)[0] : ''); text('units', '');
    text('explain', !c ? '' : `${reasonOf(c.reason)[1]} ${c.result.reference
      ? 'The pose shown is only the Study 03 plan; it is not a forward-physics result.' : 'There is no plan to show either.'}`);
    text('stamp', c ? `Not simulated · ${reasonOf(c.reason)[0]}${c.result.reference ? ' · plan only' : ''}` : '');
    $('stamp').classList.toggle('bad', Boolean(c));
    return;
  }
  const {result, runs, fps} = c, {experiment: e} = result;
  const keys = slotKeys(), pair = keys.map(key => runs[key]), [a, b] = pair;
  const run = pair[inspected], key = keys[inspected], m = run.metrics;
  text('tag', `${result.rig.name} · ${c.railed ? 'sliding body' : 'rigid body'}`);
  text('verdict', a.metrics.pass && b.metrics.pass ? 'A and B tracked the plan'
    : b.metrics.pass ? 'Only B tracked the plan' : a.metrics.pass ? 'Only A tracked the plan' : 'Plan not tracked');
  text('radius', m.pass ? 'Passed' : 'Failed'); $('radius').classList.toggle('bad', !m.pass);
  text('units', `${letters[inspected]} · ${kinds[key].brief} · ${m.pass ? 'every criterion within its threshold' : `first failure ${stampOf(run.first)} · ${fmt(run.first / fps)} s`}`);
  for (const name of Object.keys(kinds)) {
    const line = $(name + 'Score'), scored = runs[name], slot = keys.indexOf(name);
    line.hidden = !scored || name === 'direct' && !c.distinct;
    if (line.hidden) continue;
    const [label, bar, value] = line.children;
    label.textContent = `${slot < 0 ? '' : `${letters[slot]} · `}${kinds[name].brief}`;
    // The bar is how much of its gate the worst criterion used, not a success rate.
    bar.style.setProperty('--f', Math.min(1, scored.ratio)); bar.classList.toggle('over', !scored.metrics.pass);
    value.textContent = scored.metrics.pass ? 'Passed' : `Failed · ${stampOf(scored.first)}`;
    line.title = `${kinds[name].name}. Bar: the worst criterion used ${percent(scored.ratio)} of its threshold; the bar is full at the threshold.`;
    line.dataset.pass = scored.metrics.pass; line.classList.toggle('on', slot === inspected);
  }
  const reserve = Number.isFinite(result.reserveMm) ? result.reserveMm : 0;
  text('explain', `${outcome('baseline')} ${outcome('feedback')}${c.distinct ? ` ${outcome('direct')}` : ''}${
    e.kick ? ` Unexpected force ${signed(e.kick, 0)} N, 0.75–0.85 s; the plan does not include it.` : ' No unexpected force.'}`);
  fill(peakRows, pair.map(item => item.metrics));
  if (c.railed) cost('Rail reserve · contact feedback', reserve > 0 ? `at most ${fmt(reserve, 2)} / 7 mm` : 'none',
    'Internal reserve added to the rail command of the contact-feedback trial so that contacts and torques do not sit on their limits. Error is measured against the original plan.');
  // A diagnostic, not a gate: the plan's 5 m/s² bound is not enforced on the plant.
  const surge = pair.map(item => item.metrics.railAccelMps2);
  if (c.railed && surge.every(Number.isFinite)) {
    cost('Peak measured rail acceleration', `A ${fmt(surge[0], 1)} · B ${fmt(surge[1], 1)} m/s²`, '5 m/s² is the plan limit, not a pass criterion');
    $('railNote').hidden = false;
  }
  cost('Physics step', `${fmt(1000 / (fps * e.substeps), 3)} ms · ${m.steps} steps`);
  if (result.engine) cost('Physics library', `MuJoCo ${result.engine}`);
  for (const name of Object.keys(kinds)) {
    if (name === 'direct' && !c.distinct) continue;
    if (runs[name].first !== null) jump(`First failure · ${kinds[name].brief}`, runs[name].first, name);
  }
  if (e.kick) jump('Unexpected force starts', kickSpan[0]);
  let worst = 0, apart = 0, gap = 0;
  run.frames.forEach((row, t) => { if (row.hipMm > run.frames[worst].hipMm) worst = t; });
  a.frames.forEach((row, t) => {
    const other = b.frames[t].pose.hip, d = Math.hypot(row.pose.hip[0] - other[0], row.pose.hip[1] - other[1]);
    if (d > gap) { gap = d; apart = t; }
  });
  if (run.frames[worst].hipMm > 0) jump(`Largest hip error · ${letters[inspected]} · ${amount(run.frames[worst].hipMm, gates[0])}`, worst);
  if (gap > 1e-6) jump(`A and B furthest apart · ${amount(1000 * gap, gates[0])}`, apart);
  $('hops').hidden = !run.marks.length;
  const out = stage.show.fit ? [] : leavers();
  const leaving = out.length ? ` · ${out.join(' and ')} ${out.length === 1 ? 'leaves' : 'leave'} the plan framing` : '';
  text('stamp', stage.show.side ? `A · ${kinds[keys[0]].brief}  |  B · ${kinds[keys[1]].brief} · no resets${leaving}`
    : `${letters[inspected]} · ${kinds[key].brief} · ${m.pass ? 'tracked for 2 s' : `first failure ${stampOf(run.first)}`} · no resets${leaving}`);
  $('stamp').classList.toggle('bad', stage.show.side ? !(a.metrics.pass && b.metrics.pass) : !m.pass);
}
function hop(direction) {
  const {marks} = current.runs[slotKeys()[inspected]];
  visit(direction > 0 ? marks.find(t => t > frame) ?? marks[0] : marks.findLast(t => t < frame) ?? marks.at(-1));
}
$('failPrev').onclick = () => hop(-1);
$('failNext').onclick = () => hop(1);

// Puts the chosen pair on the stage and refreshes everything that names it.
function compose() {
  const c = current, keys = slotKeys(), nameB = kinds[keys[1]];
  $('variant').value = keys[1]; $('variant').disabled = !c?.distinct;
  $('variant').title = c?.distinct ? 'B: the contact-feedback trial or plain PD + feedforward'
    : 'In this result the two feedforward trials have identical records; they are not shown separately';
  text('trialFeedback', nameB.brief); text('keyB', nameB.brief);
  for (const th of document.querySelectorAll('.nameB')) { th.textContent = `B · ${nameB.short}`; th.title = nameB.name; }
  pressed('trialBaseline', inspected === 0); pressed('trialFeedback', inspected === 1);
  for (const id of ['gates', 'now']) $(id).dataset.slot = inspected;
  const simulated = Boolean(c && !c.reason);
  $('side').disabled = !simulated;
  if (!simulated) stage.show.side = false;
  pressed('side', stage.show.side); pressed('overlap', !stage.show.side);
  stage.set(c ? {options: c.result.program, railed: c.railed, plan: c.result.reference,
    trials: keys.map(key => c.runs[key]?.frames ?? null)} : null);
  const leaving = leavers().length > 0;
  if (!leaving && stage.show.fit) { stage.show.fit = false; stage.reframe(); }
  $('fit').disabled = !leaving; pressed('fit', stage.show.fit);
  $('fit').classList.toggle('wanted', leaving && !stage.show.fit);
  report(); showFrame();
}
// `key` is a result key: baseline, feedback or direct.
function select(key) {
  if (key === 'baseline') inspected = 0;
  else { inspected = 1; variant = key; }
  compose();
}
$('trialBaseline').onclick = () => select('baseline');
$('trialFeedback').onclick = () => select(active());
$('variant').onchange = e => select(e.target.value);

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
  $('solveTime').title = 'Time of run() in the background: the Study 03 plan and the MuJoCo trials. The first call includes loading the WASM.';
  compose();
}

// --- Controls ------------------------------------------------------------------
const fields = [];
for (const [key, label, min, max, step, show] of [
  ['strength', 'Torque multiplier', .1, 3, .01, n => `${fmt(n)}×`],
  ['mu', 'Friction μ', 0, 1.2, .01, n => fmt(n)],
  ['push', 'Planned push', -400, 400, 1, n => `${signed(n, 0)} N`],
]) {
  const row = document.createElement('label'), name = document.createElement('span');
  name.textContent = label; row.className = 'row';
  const input = document.createElement('input'), output = document.createElement('output');
  Object.assign(input, {type: 'range', id: key, min, max, step});
  input.setAttribute('aria-label', label); output.htmlFor.add(key);
  row.append(name, input, output); $('programControls').append(row);
  input.oninput = () => edit(key, input.valueAsNumber);
  fields.push(() => {
    input.value = resolved[key]; output.value = show(resolved[key]);
    input.setAttribute('aria-valuetext', output.value);
  });
}
const tabs = resolved.bodies.map(({name}, i) => {
  const tab = document.createElement('button');
  tab.id = `rig${i}`; tab.textContent = name;
  tab.onclick = () => { if (resolved.rig !== i) edit('rig', i); };
  $('rigs').append(tab);
  return tab;
});
function sync() {
  const objective = program.objective ?? 'carriage', {kick, substeps} = experiment, rig = resolved.bodies[resolved.rig];
  for (const button of $('solver').children) button.setAttribute('aria-pressed', button.value === objective);
  tabs.forEach((tab, i) => tab.setAttribute('aria-pressed', i === resolved.rig));
  for (const update of fields) update();
  $('kick').value = kick; $('kickValue').value = `${signed(kick, 0)} N`;
  $('kick').setAttribute('aria-valuetext', kick ? `${signed(kick, 0)} newtons, ${kick > 0 ? 'forward' : 'backward'}` : 'No force');
  $('kickZero').disabled = kick === 0;
  for (const button of $('substeps').children) button.setAttribute('aria-pressed', Number(button.value) === substeps);
  text('factSteps', `${substeps} substeps · ${fmt(1000 / (60 * substeps), 2)} ms${substeps === usual.substeps ? ' · default' : ''}`);
  text('factKick', kick ? `0.75–0.85 s · ${signed(kick, 0)} N unexpected force` : '0.75–0.85 s force window · no force');
  $('factSteps').classList.toggle('changed', substeps !== usual.substeps);
  $('factKick').classList.toggle('changed', kick !== 0);
  text('activeName', title); $('activeName').title = title; $('activeName').classList.toggle('dirty', dirty);
  text('programNote', `${rig.name} skeleton · thigh ${fmt(rig.thigh)} m · shin ${fmt(rig.shin)} m. The planned push is part of the program and included in the plan; it is not the unexpected force.`);
}
// A control edits one field of the program as written; omitted fields stay omitted.
function edit(key, value) {
  const next = {...program, [key]: value};
  try { resolved = validated(next); }
  catch (err) { sync(); return notice(err.message, true); }
  program = next; dirty = true;
  sync(); request();
}
function vary(next) {
  experiment = {...experiment, ...next}; dirty = true;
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
  const {yaw, pitch, zoom} = stage.view;
  $('camera').value = Object.keys(angles).find(key => angles[key][0] === yaw && angles[key][1] === pitch) ?? 'free';
  pressed('focus', zoom > 1);
};
function frameAll(on) {
  stage.show.fit = on; stage.view.zoom = 1; stage.reframe(); stage.onview(); compose();
}
$('camera').onchange = e => stage.orbit(...angles[e.target.value]);
$('home').onclick = () => { stage.show.fit = false; stage.view.zoom = 1; stage.orbit(...angles.quarter); compose(); };
$('focus').onclick = () => {
  if (stage.view.zoom > 1) return stage.zoom(1);
  if (stage.show.fit) frameAll(false);
  stage.zoom(6);
};
$('fit').onclick = () => frameAll(!stage.show.fit);
if (!stage.webgl) text('cameraTip', 'No WebGL 2 · Line view');

// --- Program documents -------------------------------------------------------------
const pretty = record => Object.keys(record).length ? format(record) : '{}';
function checked(next) {
  if (!next || typeof next !== 'object' || Array.isArray(next)) throw new TypeError('experiment: an object is expected.');
  const {kick, substeps} = {...usual, ...next};
  if (!Number.isFinite(kick) || Math.abs(kick) > 300) throw new RangeError('kick: a number between −300 and 300 N is expected.');
  if (![8, 16, 32].includes(substeps)) throw new RangeError('substeps: must be 8, 16 or 32.');
  return {kick, substeps};
}
// Accepts a program, a Study 03 trace or an exported forward result. Only the
// program, and a forward result's experiment, are read: nothing is replayed.
function parse(source) {
  let data;
  try { data = JSON.parse(source); }
  catch { throw new Error('Could not read the JSON. Check the quotes, commas and brackets.'); }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('The program must be a JSON object.');
  let next = data, settings = null;
  if (typeof data.format === 'string') {
    if (!data.program || typeof data.program !== 'object' || Array.isArray(data.program)) throw new Error('This file contains no program.');
    next = data.program;
    if (data.format === resultFormat && data.experiment) settings = checked(data.experiment);
  }
  validated(next);
  return {program: next, experiment: settings};
}
const conditions = ({kick, substeps}) => `${signed(kick, 0)} N, ${substeps} substeps`;
function apply(next, settings, name) {
  resolved = validated(next); program = next; experiment = checked(settings);
  title = name; dirty = false;
  sync(); request();
}
const dialog = $('editor');
// What "Apply" adds to the text: an example's or a file's name and experiment.
let draft = null;
function load(next, settings, name, message) {
  $('data').value = pretty(next); $('data').scrollTop = 0;
  draft = {experiment: settings, name};
  text('invalid', ''); text('storage', message);
}
for (const example of examples) $('examples').add(new Option(example.name, example.key));
$('examples').onchange = e => {
  const example = examples.find(item => item.key === e.target.value);
  if (!example) return;
  const settings = {...usual, ...example.experiment};
  load(example.program, settings, example.name, `Experiment settings once applied: ${conditions(settings)}.`);
};
$('data').oninput = () => { draft = null; $('examples').value = ''; text('invalid', ''); text('storage', ''); };
$('json').onclick = () => {
  pause();
  $('examples').value = '';
  load(program, null, dirty ? null : title, '');
  dialog.showModal();
};
$('closeEditor').onclick = () => dialog.close();
$('apply').onclick = () => {
  try {
    const parsed = parse($('data').value);
    apply(parsed.program, parsed.experiment ?? draft?.experiment ?? experiment, draft?.name ?? 'Custom program');
    dialog.close();
  } catch (err) { text('invalid', err.message); }
};
$('import').onclick = () => $('file').click();
$('file').onchange = async () => {
  const [file] = $('file').files;
  $('file').value = '';
  if (!file) return;
  try {
    if (file.size > 16 * 1024 * 1024) throw new Error('The file exceeds the 16 MB limit.');
    const parsed = parse(await file.text());
    $('examples').value = '';
    load(parsed.program, parsed.experiment, file.name, `Read ${file.name}. Applying it simulates again${
      parsed.experiment ? `; experiment settings: ${conditions(parsed.experiment)}` : ''}.`);
  } catch (err) { text('storage', ''); text('invalid', err.message); }
};
$('download').onclick = () => {
  try {
    const parsed = parse($('data').value);
    download('motion-forward-program.json', pretty(parsed.program));
    text('storage', 'Program downloaded.');
  } catch (err) { text('invalid', err.message); }
};
// Only the result on screen, and only while it answers the current request.
$('exportResult').onclick = () => {
  if (!current || document.body.dataset.state === 'pending') return;
  download('motion-forward-result.json', JSON.stringify({format: resultFormat,
    units: 'm, rad, N, N·m; errors in mm and degrees', basis: 'X-forward Y-up Z-right', ...current.result}));
  text('storage', 'The result on screen was downloaded.');
};
$('reset').onclick = () => {
  frame = 60; inspected = 1; variant = 'feedback'; quantity = quantities[0];
  $('speed').value = '1'; $('quantity').value = quantity.key;
  for (const key of ['joints', 'forces', 'trails']) { stage.show[key] = true; pressed(key, true); }
  stage.show.side = stage.show.fit = false; stage.view.zoom = 1; stage.orbit(...angles.quarter);
  const url = new URL(location.href);
  url.searchParams.delete('example');
  if (url.href !== location.href) history.replaceState(null, '', url);
  compose();
  apply({}, usual, examples[0].name);
};

const observer = new ResizeObserver(() => { stage.resize(); resizeGraph(); });
observer.observe($('viewport')); observer.observe(graph);
// `?example=<key>` opens one of the listed examples.
const wanted = new URLSearchParams(location.search).get('example');
const opening = examples.find(example => example.key === wanted) ?? examples[0];
compose();
if (wanted !== null && opening.key !== wanted) {
  sync(); setState('error'); notice(`Unknown example: ${wanted}`, true);
} else apply(opening.program, {...usual, ...opening.experiment}, opening.name);
