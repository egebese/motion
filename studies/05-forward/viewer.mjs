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
  baseline: {name: 'Yalnız PD', brief: 'Yalnız PD', short: 'PD'},
  feedback: {name: 'PD + ileri besleme + temas geri beslemesi', brief: 'Temas geri beslemeli', short: 'Temas'},
  direct: {name: 'PD + ileri besleme', brief: 'İleri besleme', short: 'İB'},
};
const letters = 'AB', readings = ['a', 'b'];
const kickSpan = [45, 51];                 // samples: from 45 up to, not including, 51
const caps = [140, 115, 90, 140, 115, 90]; // N·m before the strength multiplier
const railCap = 450, lossLimit = 10, weakShare = .02;
const resultFormat = 'motion.forward/1';
const usual = Object.freeze({kick: 0, substeps: 16});

// The pass gates, as study.mjs applies them on every physics substep.
const gates = [
  {key: 'hipMm', name: 'Kalça konumu', unit: 'mm', limit: 30, digits: 1, tip: 'Simüle kalçanın planlanan kalçaya uzaklığı'},
  {key: 'driftMm', name: 'Bilek kayması', unit: 'mm', limit: 10, digits: 1, tip: 'Bileğin ayak hedefinden yatay uzaklığı; kötü ayak'},
  {key: 'pitchDeg', name: 'Gövde eğimi', unit: '°', limit: 5, digits: 2, tip: 'Gövdenin dikeyden sapması; yönsüz'},
  {key: 'jointDeg', name: 'Eklem açısı', unit: '°', limit: 10, digits: 2, tip: 'Altı eklemde planlanan açıdan en büyük sapma'},
  {key: 'angleExcessDeg', name: 'Açı sınırı aşımı', unit: '°', limit: 1, digits: 2, tip: 'Diz ve bilek açı sınırlarının en büyük aşımı'},
  {key: 'railMm', name: 'Ray konumu', unit: 'mm', limit: 10, digits: 1, rail: true, tip: 'Bel rayında planlanan kaymadan sapma; yalnız kayar gövde'},
  {key: 'penetrationMm', name: 'Zemine gömülme', unit: 'mm', limit: 3, digits: 2, tip: 'Topuk ya da burun yastığının platforma girmesi'},
];
const lossTip = 'Bir ayağın normal kuvvetinin toplamın %2’sinin altında kaldığı (ya da iki ayağın yüksüz olduğu) en uzun kesintisiz süre';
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
const percent = (value, digits = 0) => Number.isFinite(value) ? `%${fmt(100 * value, digits)}` : '—';
const lift = {unit: 'mm', digits: 1};
const peakSpecs = [
  ...gates.map(g => ({...g, value: m => m[g.key], show: v => amount(v, g), bad: v => v > g.limit, bound: () => `≤ ${g.limit} ${g.unit}`})),
  {name: 'Temas kaybı', tip: lossTip, value: m => m.longestLossMs, show: v => amount(v, {unit: 'ms', digits: 1}), bad: v => v > lossLimit, bound: () => `≤ ${lossLimit} ms`},
  {info: true, name: 'En düşük temas payı', tip: 'Zayıf ayağın toplam normal kuvvetteki en düşük payı', value: m => m.minShare, show: v => percent(v, 1), bound: () => 'bilgi'},
  {info: true, name: 'Ayak kalkışı', tip: 'Topuk ve burun açıklığının küçüğü, kötü ayakta', value: m => m.liftMm, show: v => amount(v, lift), bound: () => 'bilgi'},
  {info: true, name: 'Motor kullanımı', tip: 'Uygulanan tork ya da ray kuvvetinin sınırına en yüksek oranı', value: m => m.peakUtilization, show: v => percent(v), bound: () => 'kırpılır'},
  {info: true, name: 'Doymuş alt adım', tip: 'En az bir motorun sınırına dayandığı fizik adımları', value: m => m.saturatedSteps, show: String, bound: m => `/ ${m.steps}`},
  {info: true, name: 'Temassız alt adım', tip: 'Bir ayağın payının %2’nin altında olduğu fizik adımları; kesintisiz olması gerekmez', value: m => m.lostSteps, show: String, bound: m => `/ ${m.steps}`},
];
const nowSpecs = [
  ...gates.map(g => ({...g, value: row => row[g.key], show: v => amount(v, g), bad: v => v > g.limit, bound: () => `≤ ${g.limit} ${g.unit}`})),
  {name: 'Zayıf ayağın payı', tip: 'Anlık pay. Hata sayılan, %2’nin altında 10 ms’yi aşan kesintisiz kayıptır', value: share, show: v => percent(v, 1), weak: v => v < weakShare, bound: () => '≥ %2'},
  {info: true, name: 'Ayak kalkışı', tip: 'Topuk ve burun açıklığının küçüğü, kötü ayakta', value: row => row.liftMm, show: v => amount(v, lift), bound: () => 'bilgi'},
  {info: true, name: 'Motor kullanımı', tip: 'Uygulanan tork ya da ray kuvvetinin sınırına en yüksek oranı', value: use, show: v => percent(v), bound: () => 'kırpılır'},
];
// What the chart can plot: every gate, then the informative quantities.
const quantities = [
  ...gates.map(g => ({...g, at: row => row[g.key]})),
  {key: 'share', name: 'Zayıf ayağın temas payı', unit: '%', digits: 1, floor: 100 * weakShare, span: 50, at: row => 100 * share(row)},
  {key: 'liftMm', name: 'Ayak kalkışı', unit: 'mm', digits: 1, least: 1, at: row => row.liftMm},
  {key: 'use', name: 'Motor kullanımı', unit: '%', digits: 0, limit: 100, soft: true, at: row => 100 * use(row)},
];
// Labels describe the request, never the outcome: the simulation decides that.
const examples = [
  {key: 'default', name: 'Varsayılan · kayar gövde', program: {}},
  {key: 'kick', name: 'Varsayılan · +120 N beklenmeyen kuvvet', program: {}, experiment: {kick: 120}},
  {key: 'kickBack', name: 'Varsayılan · −120 N beklenmeyen kuvvet', program: {}, experiment: {kick: -120}},
  {key: 'fine', name: 'Varsayılan · 32 alt adım', program: {}, experiment: {substeps: 32}},
  {key: 'rigid', name: 'Rijit gövde · Kısa iskelet, tork çarpanı 1', program: {objective: 'motion', rig: 0, strength: 1}},
  {key: 'rigidDefault', name: 'Rijit gövde · varsayılan program', program: {objective: 'motion'}},
  {key: 'slip', name: 'Kayar gövde · kaygan zemin, μ 0,06', program: {objective: 'carriage', mu: .06}},
  {key: 'point', name: 'Nokta taban · Kısa iskelet, düz zemin, taban boyu 0', program: {objective: 'carriage', strength: 1, rig: 0, stride: .32, rise: 0, sole: 0}},
  {key: 'carry', name: 'Yük alma · kare 40’tan sonra 12 kg', program: {offset: .24, events: [{from: 40, to: 120, payload: 12}]}},
];
// Why no simulation was run: [headline, sentence].
const reasons = {
  unavailable: ['Başlangıç yolu yok', 'Seçilen iskeletin kinematik sınırları çelişiyor; Deney 03 bir başlangıç yolu kuramıyor.'],
  friction: ['Sürtünme yetersiz', 'Planlı itme sürtünme sınırını aşıyor; Deney 03 planı reddetti.'],
  noCandidate: ['Uygun yükseklik yok', 'Deney 03, izinli pay içinde tutulabilen bir kalça yüksekliği bulamadı.'],
  rate: ['Hız sınırı', 'Deney 03, hız sınırı içinde süren bir kalça yolu bulamadı.'],
  carriage: ['Ray yolu bulunamadı', 'Deney 03 doğrulanmış bir ray yolu bulamadı.'],
  partial: ['Plan kısmi', 'Deney 03 planı ters dinamik sınamasını her karede geçmiyor. Kısmi plan ileri benzetime verilmez.'],
  unscored: ['Plan sınanmadı', 'Deney 03 planının ivmeleri sınanamadı. Kabul edilmemiş plan benzetilmez.'],
  payloadChange: ['Değişken yük', 'Taşınan yük hareket sırasında değişiyor. Bu model yalnız sabit yükü benzetir.'],
  point: ['Nokta taban', 'Taban boyu sıfır. Topuk ve burun yastığı olmayan nokta temas benzetilmez.'],
};
const reasonOf = key => reasons[key] ?? [key, 'Deney 03 bu program için kabul edilmiş bir plan vermedi.'];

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
const stampOf = t => `K${frameName(t)}`;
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
  const reject = why => { throw new Error(`Beklenmeyen sonuç biçimi: ${why}.`); };
  if (!result || typeof result !== 'object') reject('nesne yok');
  const {program: o, experiment: e, rig, reference, reason, fps} = result;
  if (!o || typeof o !== 'object' || !e || typeof e !== 'object' || !rig) reject('program ya da deney eksik');
  if (reference !== null && !Array.isArray(reference)) reject('reference');
  if (reason !== null && typeof reason !== 'string') reject('reason');
  if (!(fps > 0)) reject('fps');
  const railed = o.objective === 'carriage';
  const digestOf = {result, reason, railed, fps, limits: caps.map(cap => cap * o.strength), runs: {}, n: reference?.length ?? 0};
  for (const key of Object.keys(kinds)) {
    const trial = reason === null ? result[key] ?? null : null;
    digestOf.runs[key] = null;
    if (!trial) { if (reason === null && key !== 'direct') reject(`${key} yok`); continue; }
    const {frames, metrics: m} = trial;
    if (!Array.isArray(frames) || !frames.length || !m) reject(key);
    if (reference && frames.length !== reference.length || key !== 'baseline' && frames.length !== digestOf.n) reject(`${key} uzunluğu`);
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
  $('play').setAttribute('aria-label', $('play').title = 'Oynat');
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
$('fps').title = 'Saniyede çizilen farklı örnek sayısı; kayıt daima 60 Hz';
$('play').onclick = () => {
  if (!current || current.n < 2) return;
  if (playing !== null) return pause();
  clock = frame; draws = 0; lastTick = periodStart = performance.now();
  $('play').classList.add('playing');
  $('play').setAttribute('aria-label', $('play').title = 'Duraklat');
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
const torqueCells = ['Kalça', 'Diz', 'Bilek'].map(name => {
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
  const th = document.createElement('th'); th.scope = 'row'; th.textContent = 'Ray · N'; tr.append(th);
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
for (const g of [...gates, {name: 'Temas kaybı', limit: lossLimit, unit: 'ms', tip: lossTip}]) {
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
      text(id + 'State', c?.reason ? 'Benzetim yapılmadı' : ''); $(id + 'State').className = 'reading unscored';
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
    let state = 'Benzetim yapılmadı', kind = 'unscored', note = c.reason ? reasonOf(c.reason)[0] : '';
    if (run) {
      const out = run.failed[frame];
      kind = out.length || run.first !== null && frame >= run.first ? 'bad' : '';
      state = out.length ? `Eşik dışı · ${out.slice(0, 2).map(g => g.name).join(', ')}${out.length > 2 ? ` +${out.length - 2}` : ''}`
        : kind ? `Eşik içinde · ${stampOf(run.first)} örneğinde kaldı`
        : run.weak[frame] ? 'Eşik içinde · temas zayıf' : 'Eşik içinde';
      note = `Kalça ${amount(row.hipMm, gates[0])} · Eğim ${fmt(row.pitchDeg, 1)}°${c.railed ? ` · Ray ${amount(row.railMm, gates[5])}` : ''}`;
    }
    text(id + 'State', state); $(id + 'State').className = `reading ${kind}`; text(id + 'Note', note);
    $(id + 'Reading').classList.toggle('off', Boolean(run) && !stage.show.side && i !== inspected);
  });
  $('scrub').setAttribute('aria-valuetext', `Örnek ${frame}, ${fmt(frame / c.fps)} s. A: ${$('aState').textContent}. B: ${$('bState').textContent}.`);
  fill(nowRows, rows);
  const run = runs[inspected], row = rows[inspected], plan = c.result.reference?.[frame];
  const letter = letters[inspected];
  // Signed components of what the gates report as magnitudes.
  text('delta', row && plan ? `${letter} − plan · kalça Δx ${signed(1000 * (row.pose.hip[0] - plan.hip[0]))} mm · Δy ${signed(1000 * (row.pose.hip[1] - plan.hip[1]))} mm · eğim ${signed((row.pose.pitch - (plan.pitch ?? 0)) * 180 / Math.PI, 2)}°${
    c.railed ? ` · ray ${signed(1000 * (row.pose.carriage - (plan.carriage ?? 0)))} mm` : ''}` : '');
  text('loadsOf', row ? `${letter} · ${kinds[keys[inspected]].brief}` : '');
  torqueCells.forEach(({sides, limit}, joint) => {
    limit.textContent = `±${fmt(c.limits[joint], 1)}`;
    sides.forEach((side, i) => gauge(side, row ? row.torques[3 * i + joint] : null, c.limits[joint]));
  });
  railCells.tr.hidden = !c.railed;
  gauge(railCells, row && c.railed ? row.railN : null, railCap); railCells.limit.textContent = `±${railCap}`;
  text('contact', row ? `Normal · arka ${fmt(row.normal[0], 0)} N · ön ${fmt(row.normal[1], 0)} N${
    row.kickN ? ` · beklenmeyen kuvvet ${signed(row.kickN, 0)} N` : ''}` : '');
  $('contact').classList.toggle('bad', Boolean(row?.kickN));
  const at = run ? run.marks.indexOf(frame) : -1;
  if (run) text('failAt', at < 0 ? `${run.marks.length} işaretli örnek` : `${at + 1} / ${run.marks.length} · ${
    run.failed[frame].map(g => g.name).join(', ') || 'alt adımda aşıldı'}`);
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
  text('limitKey', q.soft ? 'Sınır' : q.floor === undefined ? 'Eşik' : 'Kayıp eşiği');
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
  return out.length ? out.map(g => g.name.toLocaleLowerCase('tr')).join(', ')
    : run.metrics.longestLossMs > lossLimit ? 'temas kaybı' : 'iki örnek arasındaki bir alt adımda';
}
function outcome(key) {
  const run = current.runs[key], {name} = kinds[key];
  return run.metrics.pass ? `${name}: 2 s boyunca tüm ölçütler eşik içinde.`
    : `${name}: ${stampOf(run.first)} (${fmt(run.first / current.fps)} s) örneğinde kaldı · ${causes(run)}.`;
}
function report() {
  const c = current, simulated = Boolean(c && !c.reason);
  $('proof').replaceChildren(); $('costs').replaceChildren();
  for (const id of ['scores', 'scoreNote', 'gates', 'hops']) $(id).hidden = !simulated;
  $('railNote').hidden = true;
  $('radius').className = c?.reason ? 'bad' : '';
  if (!simulated) {
    fill(peakRows, [null, null]);
    text('verdict', c ? 'Benzetim yapılmadı' : document.body.dataset.state === 'pending' ? 'Benzetiliyor…' : 'Sonuç yok');
    text('tag', c ? `${c.result.rig.name} · ${c.railed ? 'kayar gövde' : 'rijit gövde'}` : '');
    text('radius', c ? reasonOf(c.reason)[0] : ''); text('units', '');
    text('explain', !c ? '' : `${reasonOf(c.reason)[1]} ${c.result.reference
      ? 'Gösterilen poz yalnızca Deney 03 planıdır; ileri fizik sonucu değildir.' : 'Gösterilecek plan da yok.'}`);
    text('stamp', c ? `Benzetim yapılmadı · ${reasonOf(c.reason)[0]}${c.result.reference ? ' · yalnız plan' : ''}` : '');
    $('stamp').classList.toggle('bad', Boolean(c));
    return;
  }
  const {result, runs, fps} = c, {experiment: e} = result;
  const keys = slotKeys(), pair = keys.map(key => runs[key]), [a, b] = pair;
  const run = pair[inspected], key = keys[inspected], m = run.metrics;
  text('tag', `${result.rig.name} · ${c.railed ? 'kayar gövde' : 'rijit gövde'}`);
  text('verdict', a.metrics.pass && b.metrics.pass ? 'A ve B planı izledi'
    : b.metrics.pass ? 'Planı yalnız B izledi' : a.metrics.pass ? 'Planı yalnız A izledi' : 'Plan izlenemedi');
  text('radius', m.pass ? 'Geçti' : 'Kaldı'); $('radius').classList.toggle('bad', !m.pass);
  text('units', `${letters[inspected]} · ${kinds[key].brief} · ${m.pass ? 'tüm ölçütler eşik içinde' : `ilk hata ${stampOf(run.first)} · ${fmt(run.first / fps)} s`}`);
  for (const name of Object.keys(kinds)) {
    const line = $(name + 'Score'), scored = runs[name], slot = keys.indexOf(name);
    line.hidden = !scored || name === 'direct' && !c.distinct;
    if (line.hidden) continue;
    const [label, bar, value] = line.children;
    label.textContent = `${slot < 0 ? '' : `${letters[slot]} · `}${kinds[name].brief}`;
    // The bar is how much of its gate the worst criterion used, not a success rate.
    bar.style.setProperty('--f', Math.min(1, scored.ratio)); bar.classList.toggle('over', !scored.metrics.pass);
    value.textContent = scored.metrics.pass ? 'Geçti' : `Kaldı · ${stampOf(scored.first)}`;
    line.title = `${kinds[name].name}. Çubuk: en kötü ölçüt eşiğinin ${percent(scored.ratio)} kadarını kullandı; çubuk eşikte dolar.`;
    line.dataset.pass = scored.metrics.pass; line.classList.toggle('on', slot === inspected);
  }
  const reserve = Number.isFinite(result.reserveMm) ? result.reserveMm : 0;
  text('explain', `${outcome('baseline')} ${outcome('feedback')}${c.distinct ? ` ${outcome('direct')}` : ''}${
    e.kick ? ` Beklenmeyen kuvvet ${signed(e.kick, 0)} N, 0,75–0,85 s; plan bunu içermez.` : ' Beklenmeyen kuvvet yok.'}`);
  fill(peakRows, pair.map(item => item.metrics));
  if (c.railed) cost('Ray payı · temas geri beslemeli', reserve > 0 ? `en çok ${fmt(reserve, 2)} / 7 mm` : 'yok',
    'Temasları ve torkları sınıra dayamamak için temas geri beslemeli denemenin ray komutuna eklenen iç pay. Hata özgün plana göre ölçülür.');
  // A diagnostic, not a gate: the plan's 5 m/s² bound is not enforced on the plant.
  const surge = pair.map(item => item.metrics.railAccelMps2);
  if (c.railed && surge.every(Number.isFinite)) {
    cost('Ölçülen en büyük ray ivmesi', `A ${fmt(surge[0], 1)} · B ${fmt(surge[1], 1)} m/s²`, '5 m/s² plan sınırı, geçme ölçütü değil');
    $('railNote').hidden = false;
  }
  cost('Fizik adımı', `${fmt(1000 / (fps * e.substeps), 3)} ms · ${m.steps} adım`);
  if (result.engine) cost('Fizik kitaplığı', `MuJoCo ${result.engine}`);
  for (const name of Object.keys(kinds)) {
    if (name === 'direct' && !c.distinct) continue;
    if (runs[name].first !== null) jump(`İlk hata · ${kinds[name].brief}`, runs[name].first, name);
  }
  if (e.kick) jump('Beklenmeyen kuvvet başlıyor', kickSpan[0]);
  let worst = 0, apart = 0, gap = 0;
  run.frames.forEach((row, t) => { if (row.hipMm > run.frames[worst].hipMm) worst = t; });
  a.frames.forEach((row, t) => {
    const other = b.frames[t].pose.hip, d = Math.hypot(row.pose.hip[0] - other[0], row.pose.hip[1] - other[1]);
    if (d > gap) { gap = d; apart = t; }
  });
  if (run.frames[worst].hipMm > 0) jump(`En büyük kalça hatası · ${letters[inspected]} · ${amount(run.frames[worst].hipMm, gates[0])}`, worst);
  if (gap > 1e-6) jump(`A ile B en çok ayrışıyor · ${amount(1000 * gap, gates[0])}`, apart);
  $('hops').hidden = !run.marks.length;
  const out = stage.show.fit ? [] : leavers();
  const leaving = out.length ? ` · ${out.join(' ve ')} plan çerçevesinin dışına çıkıyor` : '';
  text('stamp', stage.show.side ? `A · ${kinds[keys[0]].brief}  |  B · ${kinds[keys[1]].brief} · sıfırlama yok${leaving}`
    : `${letters[inspected]} · ${kinds[key].brief} · ${m.pass ? '2 s izlendi' : `ilk hata ${stampOf(run.first)}`} · sıfırlama yok${leaving}`);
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
  $('variant').title = c?.distinct ? 'B: temas geri beslemeli deneme ya da yalın PD + ileri besleme'
    : 'Bu sonuçta iki ileri besleme denemesinin kaydı aynı; ayrıca gösterilmez';
  text('trialFeedback', nameB.brief); text('keyB', nameB.brief);
  for (const th of document.querySelectorAll('.nameB')) th.textContent = `B · ${nameB.short}`;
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
    else fail(`Hesaplama işçisi durdu${event.message ? `: ${event.message}` : ''}. Bir ayarı değiştirerek yeniden deneyin.`);
  };
  worker.onmessageerror = () => { drop(); fail('Sonuç iş parçacığından okunamadı.'); };
}
function drop() {
  worker?.terminate(); worker = null; solving = false; clearTimeout(impatient);
}
function solve() {
  if (!requested || solving) return;
  requested = false;
  try { if (!worker) spawn(); }
  catch (err) { return fail(`Hesaplama başlatılamadı: ${err.message}`); }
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
  $('solveTime').classList.add('busy'); text('solveTime', 'Benzetiliyor…');
  notice(current ? 'Önceki sonuç soluk gösteriliyor · yeniden benzetiliyor…' : 'MuJoCo yükleniyor · program benzetiliyor…');
  if (!current) text('verdict', 'Benzetiliyor…');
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
  $('solveTime').classList.remove('busy'); text('solveTime', 'Benzetilemedi');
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
  text('solveTime', current.reason ? `Plan ${fmt(data.ms, 0)} ms` : `Benzetim ${data.ms < 10000 ? `${fmt(data.ms, 0)} ms` : `${fmt(data.ms / 1000, 1)} s`}`);
  $('solveTime').title = 'Arka planda run() süresi: Deney 03 planı ve MuJoCo denemeleri. İlk çağrıda WASM yüklemesi dâhil.';
  compose();
}

// --- Controls ------------------------------------------------------------------
const fields = [];
for (const [key, label, min, max, step, show] of [
  ['strength', 'Tork çarpanı', .1, 3, .01, n => `${fmt(n)}×`],
  ['mu', 'Sürtünme μ', 0, 1.2, .01, n => fmt(n)],
  ['push', 'Planlı itme', -400, 400, 1, n => `${signed(n, 0)} N`],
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
  $('kick').setAttribute('aria-valuetext', kick ? `${signed(kick, 0)} newton, ${kick > 0 ? 'ileri' : 'geri'}` : 'Kuvvet yok');
  $('kickZero').disabled = kick === 0;
  for (const button of $('substeps').children) button.setAttribute('aria-pressed', Number(button.value) === substeps);
  text('factSteps', `${substeps} alt adım · ${fmt(1000 / (60 * substeps), 2)} ms${substeps === usual.substeps ? ' · varsayılan' : ''}`);
  text('factKick', kick ? `0,75–0,85 s · ${signed(kick, 0)} N beklenmeyen kuvvet` : '0,75–0,85 s kuvvet penceresi · kuvvet yok');
  $('factSteps').classList.toggle('changed', substeps !== usual.substeps);
  $('factKick').classList.toggle('changed', kick !== 0);
  text('activeName', title); $('activeName').title = title; $('activeName').classList.toggle('dirty', dirty);
  text('programNote', `${rig.name} iskelet · uyluk ${fmt(rig.thigh)} m · kaval ${fmt(rig.shin)} m. Planlı itme programın parçasıdır ve plana dâhildir; beklenmeyen kuvvet değildir.`);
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
if (!stage.webgl) text('cameraTip', 'WebGL 2 yok · Çizgi görünümü');

// --- Program documents -------------------------------------------------------------
const pretty = record => Object.keys(record).length ? format(record) : '{}';
function checked(next) {
  if (!next || typeof next !== 'object' || Array.isArray(next)) throw new TypeError('experiment: nesne bekleniyor.');
  const {kick, substeps} = {...usual, ...next};
  if (!Number.isFinite(kick) || Math.abs(kick) > 300) throw new RangeError('kick: −300 ile 300 N arasında sayı bekleniyor.');
  if (![8, 16, 32].includes(substeps)) throw new RangeError('substeps: 8, 16 veya 32 olmalı.');
  return {kick, substeps};
}
// Accepts a program, a Study 03 trace or an exported forward result. Only the
// program, and a forward result's experiment, are read: nothing is replayed.
function parse(source) {
  let data;
  try { data = JSON.parse(source); }
  catch { throw new Error('JSON okunamadı. Tırnakları, virgülleri ve parantezleri kontrol edin.'); }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Program bir JSON nesnesi olmalı.');
  let next = data, settings = null;
  if (typeof data.format === 'string') {
    if (!data.program || typeof data.program !== 'object' || Array.isArray(data.program)) throw new Error('Bu dosyada program yok.');
    next = data.program;
    if (data.format === resultFormat && data.experiment) settings = checked(data.experiment);
  }
  validated(next);
  return {program: next, experiment: settings};
}
const conditions = ({kick, substeps}) => `${signed(kick, 0)} N, ${substeps} alt adım`;
function apply(next, settings, name) {
  resolved = validated(next); program = next; experiment = checked(settings);
  title = name; dirty = false;
  sync(); request();
}
const dialog = $('editor');
// What "Uygula" adds to the text: an example's or a file's name and experiment.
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
  load(example.program, settings, example.name, `Uygulanınca deney ayarları: ${conditions(settings)}.`);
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
    apply(parsed.program, parsed.experiment ?? draft?.experiment ?? experiment, draft?.name ?? 'Özel program');
    dialog.close();
  } catch (err) { text('invalid', err.message); }
};
$('import').onclick = () => $('file').click();
$('file').onchange = async () => {
  const [file] = $('file').files;
  $('file').value = '';
  if (!file) return;
  try {
    if (file.size > 16 * 1024 * 1024) throw new Error('Dosya 16 MB sınırını aşıyor.');
    const parsed = parse(await file.text());
    $('examples').value = '';
    load(parsed.program, parsed.experiment, file.name, `${file.name} okundu. Uygulanınca yeniden benzetilir${
      parsed.experiment ? `; deney ayarları: ${conditions(parsed.experiment)}` : ''}.`);
  } catch (err) { text('storage', ''); text('invalid', err.message); }
};
$('download').onclick = () => {
  try {
    const parsed = parse($('data').value);
    download('motion-forward-program.json', pretty(parsed.program));
    text('storage', 'Program indirildi.');
  } catch (err) { text('invalid', err.message); }
};
// Only the result on screen, and only while it answers the current request.
$('exportResult').onclick = () => {
  if (!current || document.body.dataset.state === 'pending') return;
  download('motion-forward-result.json', JSON.stringify({format: resultFormat,
    units: 'm, rad, N, N·m; errors in mm and degrees', basis: 'X-forward Y-up Z-right', ...current.result}));
  text('storage', 'Ekrandaki sonuç indirildi.');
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
  sync(); setState('error'); notice(`Bilinmeyen örnek: ${wanted}`, true);
} else apply(opening.program, {...usual, ...opening.experiment}, opening.name);
