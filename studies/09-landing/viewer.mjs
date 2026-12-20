// Instrument for Study 09. It sets one push on the articulated body beside
// itself: trial A may not move its feet, trial B may take a step. Everything
// shown is read from run()'s result and the study's own `gates`; the viewer adds
// no physics and names no outcome before the simulation has reported it.
import {fmt, signed, frameName} from '../03-repair/labels.mjs';
import {download} from '../03-repair/library.mjs';
import {createStage, angles, colours, contactOf} from './stage.mjs';
import {gates, examples as presets} from './study.mjs';

const $ = id => document.getElementById(id);
function text(id, value) {
  const node = $(id);
  if (node.textContent !== value) node.textContent = value;
}
const pressed = (id, on) => $(id).setAttribute('aria-pressed', on);
const stage = createStage($('viewport'), $('scene'), $('overlay'));
const narrow = matchMedia('(max-width: 680px)');

const keys = ['hold', 'step'], names = ['Adımsız', 'Adımlı'];
const letters = 'AB', readings = ['a', 'b'], none = [null, null], orders = [[1, 0], [0, 1]];
const resultFormat = 'motion.landing/1';
const degrees = 180 / Math.PI, minShare = gates.minShare ?? 0;
const usual = Object.freeze({kick: presets[0].kick, substeps: presets[0].substeps});

const local = n => String(n).replace('.', ',');
// A force exactly as requested: 22.5 N is not shown as 23 N.
const force = n => `${n > 0 ? '+' : n < 0 ? '−' : ''}${local(Math.abs(n))} N`;
const windowOf = ({start, stop}, fps) => `${fmt(start / fps)}–${fmt(stop / fps)} s`;
const sideOf = x => x > 0 ? 'ileri' : 'geri';

// Labels describe the request, never the outcome: the simulation decides that.
const titles = {rescue: 'Varsayılan', small: 'Hafif itme', overload: 'Büyük itme', back: 'Geriye itme', quiet: 'İtme yok'};
const examples = presets.map(({id, kick, substeps}) =>
  ({key: id, name: `${titles[id] ?? id} · ${force(kick)}`, experiment: {kick, substeps}}));
const phases = {fixed: 'Çift destek', unload: 'Yük boşaltma', swing: 'Savurma · ön ayak havada', stance: 'Yeni destek'};
const words = {hold: 'yerinde kaldı', recovered: 'toparlandı', fail: 'kaldı'};
// Why the study ended a trial: [headline, sentence]. The numbers are its gates.
const reasons = {
  slip: ['Ayak sapması', `Yerdeki bir ayağın bileği, topuğu ya da burnu bastığı yerden ${local(gates.driftMm)} mm’den fazla uzaklaştı; ayağın burnu ya da topuğu üzerinde dönmesi de sayılır`],
  penetration: ['Zemine gömülme', `Bir ayak yastığı zemine ${local(gates.penetrationMm)} mm’den fazla girdi`],
  pitch: ['Gövde eğimi', `Gövde dikeyden ${local(gates.pitchDeg)}°’den fazla saptı`],
  joint: ['Açı sınırı', `Bir diz ya da bilek açı sınırını ${local(gates.angleExcessDeg)}°’den fazla aştı`],
  contact: ['Temas kaybı', `Yerde olması gereken bir ayak ${local(gates.lossMs)} ms’den uzun yüksüz kaldı ya da savrulan ayak zeminden ayrılmadan yeniden yüklendi`],
  torque: ['Tork sınırı', 'Bir motor komutu tork sınırını aştı'],
  impact: ['Sert konma', `Ön bilek yeni temasa ${local(gates.landingSpeedMps)} m/s’den hızlı vardı`],
  shortStep: ['Kısa adım', `Yeni temas başlangıçtan en az ${local(gates.stepMm)} mm uzakta ve hedef yönünde değil`],
  lowStep: ['Alçak adım', `Ayak en az ${local(gates.clearanceMm)} mm yükselmedi ya da en az ${local(gates.airMs)} ms havada kalmadı`],
  noLanding: ['Konma yok', 'Adım kararı verildi ama ön ayak deneme bitene kadar yeni bir temas kurmadı'],
  noDwell: ['Denge yok', `Deneme sonunda ${local(gates.dwellMs)} ms kesintisiz denge sağlanmadı`],
  noExcursion: ['Gereksiz adım', 'Beden sarsılma eşiğini aşmadan adım kararı verildi'],
};
const reasonOf = key => reasons[key] ?? [key, 'Deney bu denemeyi bir sınır aşımıyla durdurdu'];

// What the study measures over a whole trial. Rows with a `limit` or `floor` are
// its gates, `step` rows apply only once a foot has left the floor, `info` rows
// decide nothing. A value the study did not report leaves its cell empty.
const peaks = [
  {key: 'drift', name: 'Ayak sapması', unit: 'mm', digits: 2, limit: gates.driftMm, peak: m => m.driftMm,
    tip: 'Yerdeki ayağın bileğinin, topuk ya da burun yastığının bastığı yerden en büyük yatay uzaklığı. Sürtünmeli kayma kanıtı değildir: ayağın burnu ya da topuğu üzerinde dönmesi de sayılır. Arka ayak tüm deneme boyunca, ön ayak yerdeyken ölçülür'},
  {key: 'pen', name: 'Zemine gömülme', unit: 'mm', digits: 2, limit: gates.penetrationMm, peak: m => m.penetrationMm,
    tip: 'Topuk ya da burun yastığının zemine en derin girişi'},
  {key: 'pitch', name: 'Gövde eğimi', unit: '°', digits: 2, limit: gates.pitchDeg, peak: m => m.pitchDeg,
    tip: 'Gövdenin dikeyden en büyük sapması; yönsüz'},
  {key: 'excess', name: 'Açı sınırı aşımı', unit: '°', digits: 2, limit: gates.angleExcessDeg, peak: m => m.angleExcessDeg,
    tip: 'Diz ve bilek açı sınırlarının en büyük aşımı'},
  {key: 'loss', name: 'Temas kaybı', unit: 'ms', digits: 1, limit: gates.lossMs, peak: m => m.longestLossMs,
    tip: `Yerde olması gereken bir ayağın toplam normal kuvvetin %${local(100 * minShare)}’sinden azını taşıdığı en uzun kesintisiz süre`},
  {key: 'use', name: 'Motor kullanımı', unit: '%', digits: 0, limit: 100 * gates.utilization, peak: m => 100 * m.peakUtilization,
    tip: 'Altı bacak ekleminde uygulanan torkun sınırına en yüksek oranı; komut sınırda kırpılır'},
  {key: 'impact', name: 'Konma hızı', unit: 'm/s', digits: 3, bare: true, limit: gates.landingSpeedMps, kind: 'step', peak: m => m.landing?.speed,
    tip: 'Ön bileğin ilk yeni temas anındaki hızı'},
  {key: 'length', name: 'Adım boyu', unit: 'mm', digits: 0, floor: gates.stepMm, kind: 'step', peak: m => m.landing ? m.stepMm : undefined,
    tip: 'Ölçülen yeni temasın başlangıç yerinden uzaklığı'},
  {key: 'clearance', name: 'Ayak yüksekliği', unit: 'mm', digits: 1, floor: gates.clearanceMm, kind: 'step', peak: m => m.liftoff == null ? undefined : m.clearanceMm,
    tip: 'Havadaki ön ayağın zemine en yakın yastığının ulaştığı en büyük açıklık'},
  {key: 'air', name: 'Havada kalma', unit: 'ms', digits: 0, floor: gates.airMs, kind: 'step', peak: m => m.liftoff == null ? undefined : m.airMs,
    tip: 'Ön ayağın kesintisiz havada kaldığı süre'},
  {key: 'dwell', name: 'Denge süresi', unit: 'ms', digits: 0, floor: gates.dwellMs, kind: 'end', peak: m => m.dwellMs,
    tip: `Deneme sonunda kesintisiz dengede geçen süre. Denge: iki ayak da yüklü, kütle merkezi hedefinden en çok ${local(gates.positionMm)} mm uzakta ve hızı en çok ${local(gates.speedMps)} m/s, gövde ve eklem hızları en çok ${local(gates.jointSpeedRad)} rad/s, bilek hızları en çok ${local(gates.footSpeedMps)} m/s`},
  {key: 'slide', name: 'Destek kayması', unit: 'mm', digits: 2, kind: 'info', peak: m => m.stanceSlipMm,
    tip: 'Destek ayağının zemin üzerinde biriken kayma yolu'},
  {key: 'speed', name: 'KM hızı', unit: 'm/s', digits: 3, bare: true, kind: 'info', peak: m => m.peakSpeed,
    tip: 'Kütle merkezi hızının en büyük değeri'},
  {key: 'estimate', name: 'Kuvvet kestirimi', unit: 'N', digits: 0, kind: 'info', peak: m => m.peakEstimateN,
    tip: 'Denetleyicinin momentum değişiminden çıkardığı dış kuvvetin en büyük değeri. İtme denetleyiciye bildirilmez'},
  {key: 'saturated', name: 'Sınırda adım', unit: 'adım', digits: 0, kind: 'info', peak: m => m.saturatedSteps,
    tip: 'Bir motor komutunun tork sınırında kırpıldığı fizik adımı sayısı'},
];
// What one 60 Hz sample holds: `value(row, run)` for the chart and the table,
// `say(row)` for a row of words. `guide` is a reference line that gates nothing.
const samples = [
  {key: 'phase', name: 'Evre', say: row => phases[row.phase]?.split(' · ')[0] ?? row.phase,
    tip: 'Denetleyicinin ve ölçülen temasın evresi: çift destek, yük boşaltma, savurma, yeni destek'},
  {key: 'front', name: 'Ön ayak yükü', unit: 'N', digits: 0, guide: 'weight', value: row => row.normal[1],
    tip: 'Ön ayağın zemin normal kuvveti'},
  {key: 'rear', name: 'Arka ayak yükü', unit: 'N', digits: 0, guide: 'weight', value: row => row.normal[0],
    tip: 'Arka ayağın zemin normal kuvveti'},
  {key: 'gapFront', name: 'Ön ayak açıklığı', unit: 'mm', digits: 1, signed: true, guide: 'clearance', value: row => row.gapMm[1],
    tip: 'Ön ayağın zemine en yakın yastığının açıklığı; eksi değer zemine giriştir'},
  {key: 'gapRear', name: 'Arka ayak açıklığı', unit: 'mm', digits: 1, signed: true, value: row => row.gapMm[0],
    tip: 'Arka ayağın zemine en yakın yastığının açıklığı; eksi değer zemine giriştir'},
  {key: 'com', name: 'KM konumu', unit: 'mm', digits: 1, signed: true, value: (row, run) => 1000 * (row.com[0] - run.frames[0].com[0]),
    tip: 'Kütle merkezinin başlangıca göre yatay konumu; artı ileri'},
  {key: 'velocity', name: 'KM hızı', unit: 'm/s', digits: 3, signed: true, bare: true, value: row => row.comVelocity[0],
    tip: 'Kütle merkezinin yatay hızı; artı ileri'},
  {key: 'pitch', name: 'Gövde eğimi', unit: '°', digits: 2, signed: true, limit: gates.pitchDeg, value: row => row.pose.pitch * degrees,
    tip: 'Gövdenin dikeyden sapması'},
  {key: 'drift', name: 'Ayak sapması', unit: 'mm', digits: 2, limit: gates.driftMm, value: row => row.driftMm, tip: peaks[0].tip},
  {key: 'pen', name: 'Zemine gömülme', unit: 'mm', digits: 2, limit: gates.penetrationMm, value: row => row.penetrationMm, tip: peaks[1].tip},
  {key: 'use', name: 'Motor kullanımı', unit: '%', digits: 0, limit: 100 * gates.utilization, value: row => 100 * row.utilization, tip: peaks[5].tip},
  {key: 'settled', name: 'Dengede', say: row => row.settled === undefined ? '—' : row.settled ? 'evet' : 'hayır', tip: peaks.find(p => p.key === 'dwell').tip},
];
const plotted = samples.filter(s => s.value);
// A gate miss never reads as equal to its bound: a value past a limit that
// rounds to the limit at the shown precision is marked as beyond it.
function beyond(value, {limit, floor, digits}) {
  if (Math.abs(value) > limit && fmt(Math.abs(value), digits) === fmt(limit, digits)) return value < 0 ? '< ' : '> ';
  return value < floor && fmt(value, digits) === fmt(floor, digits) ? '< ' : '';
}
// A `bare` row names its unit in its heading and keeps it out of the cells.
function amount(value, spec) {
  const {unit, digits, signed: both, bare} = spec;
  if (!Number.isFinite(value)) return '—';
  const mark = beyond(value, spec);
  if (unit === '%') return `${mark}%${fmt(value, digits)}`;
  if (unit === 'mm' && Math.abs(value) >= 1000) return `${fmt(value / 1000, 2)} m`;
  const number = both ? signed(value, digits) : fmt(value, digits);
  return `${mark}${bare ? number : `${number} ${unit}`}`;
}
const boundOf = s => s.limit !== undefined ? `${s.signed ? '±' : '≤'} ${s.unit === '%' ? `%${local(s.limit)}` : s.bare ? local(s.limit) : `${local(s.limit)} ${s.unit}`}`
  : s.floor !== undefined ? `≥ ${local(s.floor)} ${s.unit}` : s.value || s.peak ? 'bilgi' : '';
const outside = (value, s) => Math.abs(value) > s.limit || value < s.floor;

let experiment = {...usual};
// `current` is the digest of the result on screen, or null: nothing is drawn
// from a result that failed, was refused by the shape check or went missing.
let current = null, frame = 0, inspected = 1, quantity = plotted[0], showcase = true;
let playing = null, clock, lastTick, periodStart, draws;
let worker = null, solving = false, requested = false, revision = 0, sent = 0, impatient;
const patience = 4000;

function notice(message, bad = false) {
  text('notice', message); $('notice').classList.toggle('bad', bad);
}
function setState(state) {
  document.body.dataset.state = state;
  document.body.classList.toggle('pending', state === 'pending');
  $('exportResult').disabled = !current || state === 'pending' || state === 'error';
}

// --- Result intake ---------------------------------------------------------
// A trial holds one sample per 60 Hz tick until the study ends it; a trial that
// crossed a gate ends there, with its exact terminal sample last. The timeline
// keeps the full length of the experiment so an early end reads as one.
function digest(result) {
  const reject = why => { throw new Error(`Beklenmeyen sonuç biçimi: ${why}.`); };
  if (!result || typeof result !== 'object') reject('nesne yok');
  const {options: o, rig, fps} = result;
  if (!o || typeof o !== 'object' || !rig) reject('deney koşulları eksik');
  if (!(fps > 0) || ![8, 16, 32].includes(o.substeps)) reject('fps ya da substeps');
  if (!Number.isInteger(o.start) || !Number.isInteger(o.stop) || !Number.isFinite(o.kick)) reject('itme penceresi');
  if (!(o.sole > 0) || !Number.isFinite(o.kickHeight)) reject('taban ya da itme yüksekliği');
  // A trial that passed ran the whole experiment, so its length is the duration.
  const whole = keys.map(key => result[key]).find(trial => trial?.metrics?.pass && Array.isArray(trial.frames));
  const seconds = o.duration ?? (whole ? (whole.frames.length - 1) / fps : 3), n = Math.round(seconds * fps) + 1;
  const c = {result, fps, n, seconds, hz: fps * o.substeps};
  c.pair = keys.map(key => {
    const trial = result[key];
    if (!trial || !Array.isArray(trial.frames) || !trial.frames.length || trial.frames.length > n || !trial.metrics) reject(key);
    const {frames, metrics, impulse} = trial;
    if (typeof metrics.pass !== 'boolean' || !(metrics.status in words)) reject(`${key}.metrics`);
    if (!frames.every(row => row?.pose?.rear && row.pose.front && row.normal?.length === 2 && row.gapMm?.length === 2 && Number.isFinite(row.t))) reject(`${key}.frames`);
    const last = frames.length - 1, ended = frames.length < n;
    if (ended && metrics.pass) reject(`${key}: geçen deneme erken bitmiş`);
    const at = (name, glyph, t) => Number.isFinite(t) ? [{name, glyph, t, frame: Math.min(n - 1, Math.ceil(t * fps - 1e-9))}] : [];
    const events = [
      ...at('adım kararı', 'K', metrics.decision), ...at('ayak kalktı', '↑', metrics.liftoff),
      ...at('yeni temas', '↓', metrics.landing?.t), ...at('dengeye giriş', '✓', metrics.recoveryTime),
      ...at(ended ? 'durduruldu' : 'kaldı', '✕', metrics.firstFailure),
    ].sort((a, b) => a.t - b.t);
    return {frames, metrics, impulse, last, ended, events,
      first: metrics.firstFailure == null ? null : Math.min(n - 1, Math.ceil(metrics.firstFailure * fps - 1e-9)),
      contact: frames.map(row => [contactOf(row, 0, minShare), contactOf(row, 1, minShare)])};
  });
  c.weight = (c.pair[1].impulse?.mass ?? o.mass) * 9.81;
  return c;
}
const rowOf = (run, t) => run.frames[Math.min(t, run.last)];
// The most telling sample of a result: mid-swing if a foot flew, else the push.
function telling(c) {
  const {liftoff, landing} = c.pair[1].metrics, {kick, start, stop} = c.result.options;
  if (liftoff != null && landing) return Math.round((liftoff + landing.t) / 2 * c.fps);
  return Math.min(c.n - 1, kick ? stop : start);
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
  if (!current) return;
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
  if (!current) return;
  if (playing !== null) return pause();
  clock = frame === current.n - 1 ? 0 : frame; draws = 0; lastTick = periodStart = performance.now();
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
    tr.className = spec.kind ?? (spec.say ? 'text' : '');
    const th = document.createElement('th');
    th.scope = 'row'; th.textContent = spec.bare ? `${spec.name} · ${spec.unit}` : spec.name; th.title = spec.tip; tr.append(th);
    const cells = [tr.insertCell(), tr.insertCell()];
    tr.insertCell().textContent = boundOf(spec);
    return {spec, tr, cells};
  });
}
// `read(spec, run)` gives one row's value for one trial, `say` its words.
function fill(rows, read) {
  const pair = current?.pair ?? none;
  for (const {spec, tr, cells} of rows) {
    let known = !current;
    pair.forEach((run, i) => {
      const value = run ? read(spec, run) : NaN;
      if (typeof value === 'string') { cells[i].textContent = value; cells[i].className = ''; known = true; return; }
      known ||= Number.isFinite(value);
      cells[i].textContent = amount(value, spec);
      cells[i].className = !Number.isFinite(value) ? 'none' : outside(value, spec) ? 'bad' : '';
    });
    // A row neither trial reported is left out rather than shown empty.
    tr.hidden = !known && spec.kind === 'info';
  }
}
const peakRows = table('gates', peaks), nowRows = table('now', samples);
const peakOf = (spec, run) => spec.peak(run.metrics);
const nowOf = (spec, run) => { const row = rowOf(run, frame); return spec.say ? spec.say(row) : spec.value(row, run); };
for (const p of peaks) {
  if (p.limit === undefined && p.floor === undefined) continue;
  const dt = document.createElement('dt'), dd = document.createElement('dd');
  dt.textContent = `${p.name} ${boundOf(p)}${p.bare ? ` ${p.unit}` : ''}`; dd.textContent = `${p.tip}.`;
  $('thresholds').append(dt, dd);
}
// What each trial came to, in the study's own events.
const stamp = t => t == null ? '—' : `${fmt(t, 3)} s`;
const facts = [
  {name: 'Sonuç', strict: true, tip: 'Denemenin sonucu: yerinde kaldı (sarsılma eşiği aşılmadı), toparlandı (aşıldı ve yeniden dengeye girdi) ya da kaldı',
    read: ({metrics: m}) => words[m.status], pass: ({metrics: m}) => m.pass},
  {name: 'Neden', tip: 'Denemeyi durduran ilk sınır', read: ({metrics: m}) => m.reason ? reasonOf(m.reason)[0] : '—', pass: ({metrics: m}) => m.reason ? false : null},
  {name: 'Durma anı', tip: 'Sınırın aşıldığı fizik adımının zamanı; deneme orada durdurulur', read: ({metrics: m}) => stamp(m.firstFailure), pass: ({metrics: m}) => m.firstFailure == null ? null : false},
  {name: 'Adım kararı', step: true, tip: 'Denetleyicinin adım atmaya karar verdiği an', read: ({metrics: m}) => stamp(m.decision)},
  {name: 'Ayak kalkışı', step: true, tip: 'Ön ayağın normal kuvvetinin sıfır ve iki yastığının da zeminden ayrık ölçüldüğü ilk an', read: ({metrics: m}) => stamp(m.liftoff)},
  {name: 'Yeni temas', step: true, tip: 'Havadaki ön ayağın yeniden normal kuvvet taşıdığı ilk an', read: ({metrics: m}) => stamp(m.landing?.t)},
  {name: 'Adım boyu', step: true, tip: 'Ölçülen yeni temasın başlangıç yerinden uzaklığı ve yönü', read: ({metrics: m}) => m.landing ? `${fmt(m.stepMm, 0)} mm ${sideOf(m.landing.x)}` : '—'},
  {name: 'Dengeye giriş', tip: 'Deneme sonuna kadar süren kesintisiz dengenin başladığı an', read: ({metrics: m}) => m.recoveryTime == null ? '—' : `${fmt(m.recoveryTime, 2)} s`},
].map(spec => {
  const tr = $('verdicts').tBodies[0].insertRow();
  if (spec.strict) tr.className = 'strict';
  const th = document.createElement('th');
  th.scope = 'row'; th.textContent = spec.name; th.title = spec.tip; tr.append(th);
  return {spec, cells: [tr.insertCell(), tr.insertCell()]};
});
for (const s of plotted) $('quantity').add(new Option(s.bare ? `${s.name} · ${s.unit}` : s.name, s.key));
$('quantity').onchange = e => { quantity = plotted.find(s => s.key === e.target.value); plot(); };

// --- Frame ---------------------------------------------------------------------
function showFrame() {
  const c = current, n = c?.n ?? 0, pair = c?.pair ?? none;
  for (const id of ['prev', 'play', 'next', 'scrub']) $(id).disabled = !n;
  document.body.dataset.frame = n ? frame : '';
  text('frame', n ? frameName(frame) : '—'); text('last', n ? frameName(n - 1) : '—');
  text('seconds', n ? `${fmt(frame / c.fps)} s` : '');
  text('where', n ? `K${frameName(frame)} · ${fmt(frame / c.fps)} s` : '');
  if (n) {
    $('scrub').max = n - 1; $('scrub').value = frame;
    $('prev').disabled = frame === 0; $('next').disabled = frame === n - 1;
  }
  pair.forEach((run, i) => {
    const id = readings[i];
    let state = '', kind = 'unscored', note = '';
    if (run) {
      const row = rowOf(run, frame), late = run.first !== null && frame >= run.first;
      kind = late ? 'bad' : '';
      state = late ? `${run.ended ? 'Durduruldu' : 'Kaldı'} · ${reasonOf(run.metrics.reason)[0]} · ${fmt(run.metrics.firstFailure, 2)} s`
        : `${phases[row.phase] ?? row.phase}${row.settled ? ' · dengede' : ''}`;
      const [rear, front] = run.contact[Math.min(frame, run.last)];
      const foot = (state, k) => state === 'air' ? `havada ${fmt(row.gapMm[k], 0)} mm` : `${fmt(row.normal[k], 0)} N`;
      note = `Arka ${foot(rear, 0)} · Ön ${foot(front, 1)}`;
      $(id + 'Reading').dataset.phase = late ? 'stopped' : row.phase;
    }
    text(id + 'State', state); $(id + 'State').className = `reading ${kind}`; text(id + 'Note', note);
    $(id + 'Reading').classList.toggle('off', Boolean(run) && !stage.show.side && i !== inspected);
  });
  if (n) $('scrub').setAttribute('aria-valuetext', `Örnek ${frame}, ${fmt(frame / c.fps)} s. A: ${$('aState').textContent}. B: ${$('bState').textContent}.`);
  fill(nowRows, nowOf);
  const run = pair[inspected], row = run && rowOf(run, frame);
  text('contact', row ? `${letters[inspected]} · normal arka ${fmt(row.normal[0], 0)} N · ön ${fmt(row.normal[1], 0)} N${
    row.target == null ? '' : ` · konma hedefi ${signed(1000 * row.target, 0)} mm`}${
    row.kickN ? ` · itme ${force(row.kickN)}` : ''}${run.ended && frame >= run.last ? ` · son örnek ${fmt(row.t, 3)} s` : ''}` : '');
  $('contact').classList.toggle('bad', Boolean(row?.kickN));
  stage.seek(n ? frame : 0, inspected);
  plot();
}

// --- Chart -----------------------------------------------------------------------
// One sampled quantity for both trials over the whole experiment, a row of event
// marks for the inspected trial, then a contact lane per foot and trial: filled
// while the foot carries load, amber while it touches without load, hollow while
// it is in the air, and ended by a red tick where the study stopped the trial.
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
const tidy = value => fmt(value, Math.abs(value) >= 10 ? 0 : Math.abs(value) >= 1 ? 1 : 2);
function curves(c, x, x0, x1, top, base) {
  const q = quantity, {pair} = c;
  let low = 0, high = 0;
  for (const run of pair) for (const row of run.frames) {
    const value = q.value(row, run);
    if (Number.isFinite(value)) { low = Math.min(low, value); high = Math.max(high, value); }
  }
  const guide = q.guide === 'weight' ? {value: c.weight, name: 'ağırlık'}
    : q.guide === 'clearance' && gates.clearanceMm > 0 ? {value: gates.clearanceMm, name: `${local(gates.clearanceMm)} mm`} : null;
  let min = low, max = high, clipped = false;
  if (q.limit !== undefined) {
    // A gated quantity keeps its gate on the axis, which stops at four times it.
    const peak = Math.max(high, -low);
    max = Math.min(Math.max(peak, 1.25 * q.limit), 4 * q.limit);
    min = q.signed ? -max : 0;
    clipped = peak > max;
  } else {
    if (guide) max = Math.max(max, guide.value);
    const span = max - min || 1;
    max += .08 * span;
    if (min < 0) min -= .08 * span;
  }
  const y = value => base - (base - top) * (Math.min(max, Math.max(min, value)) - min) / (max - min);
  g2.strokeStyle = '#9fb0ae'; g2.lineWidth = 1; rule(x0, y(0), x1, y(0));
  g2.textAlign = 'right'; g2.fillStyle = dim;
  g2.fillText(`${clipped ? '> ' : ''}${tidy(max)} ${q.unit}`, x0 - 7, top + 2);
  if (min < 0) g2.fillText(tidy(min), x0 - 7, base - 2);
  if (y(0) - top > 13 && (min === 0 || base - y(0) > 13)) g2.fillText('0', x0 - 7, y(0));
  if (q.limit < max) {
    g2.strokeStyle = g2.fillStyle = red;
    g2.setLineDash([5, 4]); g2.lineWidth = 1.3;
    for (const bound of q.signed ? [q.limit, -q.limit] : [q.limit]) rule(x0, y(bound), x1, y(bound));
    g2.setLineDash([]);
    if (y(q.limit) - top > 13 && y(0) - y(q.limit) > 12) g2.fillText(`${local(q.limit)} ${q.unit}`, x0 - 7, y(q.limit));
  }
  if (guide) {
    g2.strokeStyle = '#7d9290'; g2.setLineDash([2, 4]); g2.lineWidth = 1.2; rule(x0, y(guide.value), x1, y(guide.value));
    g2.setLineDash([]);
    g2.textAlign = 'right'; g2.fillStyle = dim; g2.fillText(guide.name, x1 - 4, y(guide.value) - 7);
  }
  // The inspected trial is drawn last and heaviest; each curve ends where its
  // trial did, at the exact time of its terminal sample.
  g2.save();
  g2.beginPath(); g2.rect(x0 - 2, top - 3, x1 - x0 + 4, base - top + 6); g2.clip();
  for (const slot of orders[inspected]) {
    const run = pair[slot];
    g2.beginPath();
    let open = false;
    for (const row of run.frames) {
      const value = q.value(row, run);
      if (!Number.isFinite(value)) { open = false; continue; }
      if (open) g2.lineTo(x(row.t), y(value)); else g2.moveTo(x(row.t), y(value));
      open = true;
    }
    g2.strokeStyle = colours.trials[slot];
    g2.lineWidth = slot === inspected ? 2.4 : 1.5;
    g2.globalAlpha = slot === inspected ? 1 : .8;
    g2.stroke();
  }
  g2.restore();
  pair.forEach((run, slot) => {
    const row = rowOf(run, frame), value = q.value(row, run);
    if (!Number.isFinite(value)) return;
    g2.beginPath(); g2.arc(x(row.t), y(value), slot === inspected ? 4 : 3, 0, 2 * Math.PI);
    g2.fillStyle = '#fcfdfb'; g2.fill(); g2.strokeStyle = colours.trials[slot]; g2.lineWidth = 2; g2.stroke();
  });
  caption(x1 - x0 < 440 ? q.name : `${q.name} · 60 Hz örnekler`, x0 + 6, top + 7);
}
function plot() {
  g2.clearRect(0, 0, gw, gh);
  const c = current;
  text('plotName', c ? 'Ölçüm ve ayak temasları' : '');
  $('windowKey').hidden = !c?.result.options.kick;
  if (!c || !gw) return;
  const {pair, fps, seconds} = c, x0 = pad.left, x1 = gw - pad.right;
  const x = s => x0 + (x1 - x0) * s / seconds;
  const pitch = 11, top = 12, lanesTop = gh - 1 - pitch * 4, marksAt = lanesTop - 8, base = lanesTop - 17;
  g2.lineCap = g2.lineJoin = 'round';
  g2.font = '600 11px ui-monospace, monospace';
  g2.textBaseline = 'middle';
  // Push window, only when a force acts in it: samples start … stop, stop excluded.
  const {kick, start, stop} = c.result.options;
  if (kick) {
    g2.fillStyle = '#ac4b1630';
    g2.fillRect(x(start / fps), top - 6, x(stop / fps) - x(start / fps), gh - top + 6);
  }
  g2.strokeStyle = '#d5dfde'; g2.lineWidth = 1;
  for (let s = 0; s <= seconds; s += .5) rule(x(s), top, x(s), base);
  curves(c, x, x0, x1, top, base);
  // Events of the inspected trial; marks closer than a glyph share one label.
  const {events} = pair[inspected];
  let group = null;
  const flush = () => {
    if (!group) return;
    g2.textAlign = 'center'; g2.fillStyle = group.bad ? red : ink;
    g2.fillText(group.str, Math.min(x1 - 3 * group.str.length, Math.max(x0 + 3 * group.str.length, group.x)), marksAt);
    group = null;
  };
  for (const event of events) {
    const at = x(event.t), bad = event.glyph === '✕';
    g2.strokeStyle = bad ? red : '#18292d66'; g2.lineWidth = 1; rule(at, top, at, base + 2);
    if (group && at - group.x < 11) { group.str += event.glyph; group.bad ||= bad; }
    else { flush(); group = {x: at, str: event.glyph, bad}; }
  }
  flush();
  g2.font = '600 10px ui-monospace, monospace';
  pair.forEach((run, slot) => [0, 1].forEach(side => {
    const lane = lanesTop + pitch * (2 * slot + side), tall = slot === inspected ? 8 : 6, {frames} = run;
    g2.fillStyle = colours.trials[slot]; g2.textAlign = 'right';
    g2.fillText(`${letters[slot]} ${side ? 'ön' : 'arka'}`, x0 - 7, lane + 4);
    // A sample's contact state holds until the next sample of that trial.
    for (let k = 0; k < run.last; k++) {
      const from = x(frames[k].t), wide = x(frames[k + 1].t) - from + .5, state = run.contact[k][side];
      if (state === 'air') {
        g2.fillStyle = '#475281';
        g2.fillRect(from, lane, wide, 1); g2.fillRect(from, lane + tall - 1, wide, 1);
      } else {
        g2.fillStyle = state === 'loaded' ? '#8fcab9' : '#d9a441';
        g2.fillRect(from, lane, wide, tall);
      }
    }
    if (run.first !== null) { g2.fillStyle = '#cb3915'; g2.fillRect(x(frames[run.last].t) - 1, lane - 1, 2, tall + 2); }
  }));
  g2.strokeStyle = ink; g2.lineWidth = 1; rule(x(frame / fps), top - 5, x(frame / fps), gh - 1);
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
function jump(label, at, t, slot) {
  const button = document.createElement('button'), mark = document.createElement('b');
  mark.textContent = `${at} ↗`; button.append(label, mark);
  button.onclick = () => { if (slot !== undefined && slot !== inspected) { inspected = slot; compose(); } visit(t); };
  $('proof').append(button);
}
// One trial's outcome in words, from the study's verdict and measured events.
function outcome({metrics: m}) {
  if (!m.pass) return `${fmt(m.firstFailure, 2)} s’de kaldı · ${reasonOf(m.reason)[0].toLocaleLowerCase('tr')}${m.landing ? `; ${fmt(m.stepMm, 0)} mm ${sideOf(m.landing.x)} bir adım ölçülmüştü` : ''}`;
  if (m.status === 'hold') return `sarsılma eşiği aşılmadı; ${fmt(m.dwellMs, 0)} ms kesintisiz dengede`;
  return `${m.landing ? `${fmt(m.stepMm, 0)} mm ${sideOf(m.landing.x)} bir adımla` : 'adım atmadan'} ${fmt(m.recoveryTime, 2)} s’de dengeye girdi ve ${fmt(m.dwellMs, 0)} ms dengede kaldı`;
}
function headline([a, b]) {
  const stepped = Boolean(b.metrics.landing);
  if (a.metrics.pass && b.metrics.pass) return stepped ? 'İkisi de geçti · B adım attı'
    : a.metrics.status === 'hold' && b.metrics.status === 'hold' ? 'İkisi de yerinde kaldı' : 'İkisi de adımsız toparlandı';
  if (b.metrics.pass) return stepped ? 'Adım toparladı' : 'Yalnız adımlı geçti';
  return a.metrics.pass ? 'Yalnız adımsız geçti' : 'İkisi de kaldı';
}
function report() {
  const c = current;
  $('proof').replaceChildren(); $('costs').replaceChildren();
  for (const id of ['verdicts', 'gates']) $(id).hidden = !c;
  fill(peakRows, peakOf);
  if (!c) {
    text('verdict', document.body.dataset.state === 'pending' ? 'Benzetiliyor…' : 'Sonuç yok');
    for (const id of ['tag', 'radius', 'units', 'explain', 'stamp', 'eventKey', 'protocol']) text(id, '');
    return;
  }
  const {result, pair, fps, hz, seconds} = c, {options: o, rig} = result, [a, b] = pair;
  const run = pair[inspected], m = run.metrics;
  text('tag', `${rig.name ?? 'Beden'} · ${local(o.mass)} kg`);
  text('verdict', headline(pair));
  text('radius', m.pass ? words[m.status].replace(/^./, s => s.toLocaleUpperCase('tr')) : 'Kaldı');
  $('radius').className = m.pass ? '' : 'bad';
  text('units', `${letters[inspected]} · ${names[inspected]} · ${outcome(run)}`);
  for (const {spec, cells} of facts) pair.forEach((item, i) => {
    const cell = cells[i], off = spec.step && i === 0;
    cell.textContent = off ? 'izin yok' : spec.read(item);
    cell.className = off || cell.textContent === '—' ? 'none' : '';
    const pass = off ? null : spec.pass?.(item);
    if (pass == null) delete cell.dataset.pass; else cell.dataset.pass = pass;
  });
  const push = o.kick ? `İtme ${force(o.kick)}, ${windowOf(o, fps)} arasında, kalçanın ${fmt(100 * o.kickHeight, 0)} cm üstünden` : 'İtme yok';
  text('explain', `A: ${outcome(a)}. B: ${outcome(b)}. ${push}.`);
  text('protocol', `Her deneme ${local(seconds)} saniye sürer. ${push}; artı ileri, eksi geri iter. Kuvvet gövdeye gerçek bir dış kuvvet olarak uygulanır ve denetleyiciye bildirilmez. Beden: ${rig.name ?? ''} iskelet, uyluk ${fmt(rig.thigh, 2)} m, kaval ${fmt(rig.shin, 2)} m, ${local(o.mass)} kg, taban ${fmt(1000 * o.sole, 0)} mm, sürtünme μ ${local(o.mu)}. Pozlar 60 Hz örneklerde, sınırlar her fizik adımında (${hz} Hz) ölçülür.`);
  cost('Fizik adımı', `${fmt(1000 / hz, 3)} ms · ${hz} Hz`, 'Sınırlar her fizik adımında sınanır; pozlar ve anlık değerler 60 Hz örneklerdedir');
  if (result.engine) cost('Fizik kitaplığı', `MuJoCo ${result.engine}`);
  if (a.impulse && b.impulse) cost('İmpuls dengesi artığı', `A ${fmt(a.impulse.residualNs, 4)} · B ${fmt(b.impulse.residualNs, 4)} N·s`,
    'Kütle merkezi momentumundaki değişim ile ölçülen temas, itme ve ağırlık impulslarının toplamı arasındaki fark. Sıfıra yakınsa bedene bunların dışında bir kuvvet uygulanmamıştır');
  if (o.kick) jump(`İtme başlıyor · ${force(o.kick)}`, `${fmt(o.start / fps, 2)} s`, Math.min(o.start, c.n - 1));
  pair.forEach((item, i) => {
    for (const event of item.events) jump(`${letters[i]} · ${event.name}`, `${fmt(event.t, 3)} s`, event.frame, i);
  });
  text('eventKey', run.events.length ? `${letters[inspected]} · ${run.events.map(e => `${e.glyph} ${e.name} ${fmt(e.t, 3)} s`).join(' · ')}`
    : `${letters[inspected]} · adım kararı ya da durdurma yok`);
  text('stamp', stage.show.side ? `A · ${names[0]} ${words[a.metrics.status]}  |  B · ${names[1]} ${words[b.metrics.status]} · sıfırlama yok`
    : `${letters[inspected]} · ${names[inspected]} ${words[m.status]} · saydam: ${letters[1 - inspected]} · sıfırlama yok`);
  $('stamp').classList.toggle('bad', stage.show.side ? !(a.metrics.pass && b.metrics.pass) : !m.pass);
}

// Puts the result on the stage and refreshes everything that names it.
function compose() {
  const c = current;
  // The study's two verdicts, A then B, for anything that reads the page.
  document.body.dataset.pass = c ? c.pair.map(run => run.metrics.pass).join() : '';
  document.body.dataset.status = c ? c.pair.map(run => run.metrics.status).join() : '';
  pressed('trialHold', inspected === 0); pressed('trialStep', inspected === 1);
  for (const id of ['verdicts', 'gates', 'now']) $(id).dataset.slot = inspected;
  $('side').disabled = $('overlap').disabled = !c;
  pressed('side', stage.show.side); pressed('overlap', !stage.show.side);
  if (c) {
    const {options: o} = c.result, first = c.pair[0].frames[0].pose;
    stage.set({sole: o.sole, kickHeight: o.kickHeight, weight: c.weight, minShare,
      start: [first.rear.ankle[0], first.front.ankle[0]],
      trials: c.pair.map(run => run.frames),
      stops: c.pair.map(run => run.ended ? `Durduruldu · ${fmt(run.metrics.firstFailure, 2)} s` : null),
      landings: c.pair.map(({metrics: {landing, stepMm}}) => landing
        ? {frame: Math.ceil(landing.t * c.fps - 1e-9), x: landing.x, stepMm} : null)});
  } else stage.set(null);
  report(); showFrame(); paintSweep();
}
function inspect(slot) {
  inspected = slot; compose();
}
$('trialHold').onclick = () => inspect(0);
$('trialStep').onclick = () => inspect(1);

// --- Requests --------------------------------------------------------------------
// The newest experiment always wins. One simulation runs at a time; a change
// made meanwhile is sent when it returns, and its answer is dropped. A run
// still going after `patience` ms is abandoned with its worker.
const spawnWorker = () => new Worker(new URL('./worker.mjs', import.meta.url), {type: 'module'});
function spawn() {
  worker = spawnWorker();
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
  worker.postMessage({id: revision, experiment});
}
function supersede() {
  if (!solving || !requested) return;
  drop(); solve();
}
function request() {
  pause(); revision++; requested = true;
  setState('pending');
  $('solveTime').classList.add('busy'); text('solveTime', 'Benzetiliyor…');
  notice(current ? 'Önceki sonuç soluk gösteriliyor · yeniden benzetiliyor…' : 'MuJoCo yükleniyor · iki deneme benzetiliyor…');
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
  frame = showcase ? telling(current) : Math.min(frame, current.n - 1);
  showcase = false;
  setState('ready');
  notice(''); sync();
  $('solveTime').classList.remove('busy');
  text('solveTime', `Benzetim ${data.ms < 10000 ? `${fmt(data.ms, 0)} ms` : `${fmt(data.ms / 1000, 1)} s`}`);
  $('solveTime').title = 'Arka planda run() süresi: iki MuJoCo denemesi. İlk çağrıda WASM yüklemesi dâhil.';
  compose();
}

// --- Force sweep -----------------------------------------------------------------
// The same pair of trials at 25 forces, each a full simulation in a second
// worker. A cell is coloured only by what the study returned for that force.
const sweepKicks = Array.from({length: 25}, (_, i) => -300 + 25 * i);
const blank = () => ({substeps: null, rows: sweepKicks.map(() => null), state: 'idle', ms: 0});
let sweep = blank(), sweeper = null, sweepId = 0;
const classOf = brief => !brief ? '' : !brief.pass ? 'fell' : brief.stepped ? 'stepped' : brief.status === 'hold' ? 'still' : 'settled';
const told = brief => !brief.pass ? `kaldı (${reasonOf(brief.reason)[0].toLocaleLowerCase('tr')}, ${fmt(brief.firstFailure, 2)} s)`
  : brief.stepped ? `${fmt(brief.stepMm, 0)} mm adımla toparlandı` : brief.status === 'hold' ? 'yerinde kaldı' : 'adımsız toparlandı';
$('sweep').style.setProperty('--n', sweepKicks.length);
text('sweepLow', force(sweepKicks[0])); text('sweepHigh', force(sweepKicks.at(-1)));
const cells = sweepKicks.map(kick => {
  const button = document.createElement('button'), marks = [document.createElement('i'), document.createElement('i')];
  button.dataset.kick = kick;
  button.append(...marks);
  button.onclick = () => vary({kick});
  $('sweep').append(button);
  return {button, marks};
});
function paintSweep() {
  const {rows, state, substeps} = sweep, done = rows.filter(Boolean).length;
  document.body.dataset.sweep = state;
  cells.forEach(({button, marks}, i) => {
    const row = rows[i], kick = sweepKicks[i];
    marks[0].dataset.result = classOf(row?.hold); marks[1].dataset.result = classOf(row?.step);
    button.dataset.hold = row ? row.hold.status : ''; button.dataset.step = row ? row.step.status : '';
    button.title = row ? `${force(kick)} · A ${told(row.hold)} · B ${told(row.step)}` : `${force(kick)} · sınanmadı`;
    button.setAttribute('aria-label', button.title);
    button.setAttribute('aria-current', kick === experiment.kick);
  });
  text('sweepTag', state === 'idle' ? '' : `${substeps} alt adım`);
  text('sweepRun', state === 'running' ? `Durdur · ${done} / ${rows.length}` : state === 'idle' ? 'Taramayı çalıştır' : 'Yeniden tara');
  if (state === 'idle') return text('sweepNote', '');
  if (state === 'error') return;
  const count = pick => rows.filter(row => row && pick(row)).length;
  const a = count(row => row.hold.pass), b = count(row => row.step.pass);
  const fallen = count(row => !row.hold.pass), saved = count(row => !row.hold.pass && row.step.pass), lost = count(row => row.hold.pass && !row.step.pass);
  text('sweepNote', `${state === 'running' ? `Taranıyor · ${done} / ${rows.length}. ` : state === 'stopped' ? `Durduruldu · ${done} / ${rows.length}. ` : ''}Geçen deneme: A ${a} / ${done} · B ${b} / ${done}. ${
    fallen ? `A’nın kaldığı ${fallen} kuvvetten ${saved} tanesinde B geçti. ` : ''}${
    lost ? `A’nın geçtiği ${lost} kuvvette B kaldı. ` : done ? 'A’nın geçtiği her kuvvette B de geçti. ' : ''}${
    state === 'done' ? `Her sütun gerçek bir çift benzetim · ${fmt(sweep.ms / 1000, 1)} s.` : ''}`);
}
function endSweep(state) {
  sweeper?.terminate(); sweeper = null;
  sweep.state = state;
}
function startSweep() {
  endSweep('idle');
  sweep = {...blank(), substeps: experiment.substeps, state: 'running'};
  const id = ++sweepId;
  try { sweeper = spawnWorker(); }
  catch (err) { sweep.state = 'error'; paintSweep(); return text('sweepNote', `Tarama başlatılamadı: ${err.message}`); }
  const broken = message => { endSweep('error'); paintSweep(); text('sweepNote', `Tarama durdu: ${message}`); };
  sweeper.onerror = event => { event.preventDefault?.(); broken(event.message || 'hesaplama işçisi yanıt vermedi'); };
  sweeper.onmessage = ({data}) => {
    if (data.id !== id) return;
    if (data.error) return broken(data.error);
    if (data.done) { sweep.ms = data.ms; endSweep('done'); }
    else sweep.rows[data.index] = {hold: data.hold, step: data.step};
    paintSweep();
  };
  sweeper.postMessage({id, sweep: {kicks: sweepKicks, substeps: sweep.substeps}});
  paintSweep();
}
$('sweepRun').onclick = () => {
  if (sweep.state === 'running') { endSweep('stopped'); paintSweep(); }
  else startSweep();
};

// --- Controls ------------------------------------------------------------------
for (const example of examples) $('examples').add(new Option(example.name, example.key));
function sync() {
  const {kick, substeps} = experiment;
  $('examples').value = examples.find(e => e.experiment.kick === kick && e.experiment.substeps === substeps)?.key ?? '';
  $('kick').value = kick; $('kickValue').value = force(kick);
  $('kick').setAttribute('aria-valuetext', kick ? `${force(kick)}, ${sideOf(kick)}` : 'İtme yok');
  // The window is the study's, read from its result, and named only while a
  // force acts in it.
  text('kickWindow', kick && current ? windowOf(current.result.options, current.fps) : '');
  $('kickWindow').title = 'İtmenin uygulandığı aralık; deneyin sabit parçasıdır';
  $('kickZero').disabled = kick === 0;
  for (const button of $('substeps').children) button.setAttribute('aria-pressed', Number(button.value) === substeps);
}
function checked(next) {
  if (!next || typeof next !== 'object' || Array.isArray(next)) throw new TypeError('Deney ayarları bir JSON nesnesi olmalı.');
  const extra = Object.keys(next).find(key => key !== 'kick' && key !== 'substeps');
  if (extra) throw new RangeError(`Bilinmeyen alan: ${extra}. Yalnız "kick" ve "substeps" ayarlanır.`);
  const {kick, substeps} = {...usual, ...next};
  if (!Number.isFinite(kick) || Math.abs(kick) > 300) throw new RangeError('kick: −300 ile 300 N arasında sayı bekleniyor.');
  if (![8, 16, 32].includes(substeps)) throw new RangeError('substeps: 8, 16 veya 32 olmalı.');
  return {kick, substeps};
}
// A sweep answers for one step size; another one makes it stale.
function apply(next) {
  experiment = checked(next);
  if (sweep.substeps !== null && sweep.substeps !== experiment.substeps) { endSweep('idle'); sweep = blank(); }
  sync(); paintSweep(); request();
}
const vary = next => apply({...experiment, ...next});
$('examples').onchange = e => {
  showcase = true;
  apply(examples.find(item => item.key === e.target.value).experiment);
};
$('kick').oninput = e => vary({kick: e.target.valueAsNumber});
$('kickZero').onclick = () => vary({kick: 0});
for (const button of $('substeps').children) {
  button.onclick = () => { if (experiment.substeps !== Number(button.value)) vary({substeps: Number(button.value)}); };
}
for (const key of ['joints', 'forces', 'trails', 'balance']) {
  $(key).onclick = () => { stage.show[key] = !stage.show[key]; pressed(key, stage.show[key]); showFrame(); };
}
$('feet').onclick = () => { stage.show.feet = !stage.show.feet; pressed('feet', stage.show.feet); stage.view.zoom = 1; stage.reframe(); };
function layout(side) {
  stage.show.side = side; compose();
}
$('side').onclick = () => layout(true); $('overlap').onclick = () => layout(false);
stage.onview = () => {
  const {yaw, pitch} = stage.view;
  $('camera').value = Object.keys(angles).find(key => angles[key][0] === yaw && angles[key][1] === pitch) ?? 'free';
};
$('camera').onchange = e => stage.orbit(...angles[e.target.value]);
$('home').onclick = () => { stage.show.feet = false; pressed('feet', false); stage.view.zoom = 1; stage.orbit(...angles.quarter); };
if (!stage.webgl) text('cameraTip', 'WebGL 2 yok · Çizgi görünümü');

// --- Experiment documents ----------------------------------------------------------
const pretty = record => JSON.stringify(record, null, 2);
// Accepts the two settings or an exported Study 09 result, of which only the
// settings are read: nothing is replayed.
function parse(source) {
  let data;
  try { data = JSON.parse(source); }
  catch { throw new Error('JSON okunamadı. Tırnakları, virgülleri ve parantezleri kontrol edin.'); }
  if (data && typeof data === 'object' && typeof data.format === 'string') {
    if (data.format !== resultFormat || !data.options) throw new Error('Bu dosya bir Deney 09 sonucu değil.');
    return checked({kick: data.options.kick, substeps: data.options.substeps});
  }
  return checked(data);
}
const dialog = $('editor');
$('data').oninput = () => { text('invalid', ''); text('storage', ''); };
$('json').onclick = () => {
  pause();
  $('data').value = pretty(experiment); $('data').scrollTop = 0;
  text('invalid', ''); text('storage', '');
  dialog.showModal();
};
$('closeEditor').onclick = () => dialog.close();
$('apply').onclick = () => {
  try {
    const next = parse($('data').value);
    showcase = true; apply(next);
    dialog.close();
  } catch (err) { text('invalid', err.message); }
};
$('import').onclick = () => $('file').click();
$('file').onchange = async () => {
  const [file] = $('file').files;
  $('file').value = '';
  if (!file) return;
  try {
    if (file.size > 32 * 1024 * 1024) throw new Error('Dosya 32 MB sınırını aşıyor.');
    const next = parse(await file.text());
    $('data').value = pretty(next); $('data').scrollTop = 0;
    text('invalid', '');
    text('storage', `${file.name} okundu: ${force(next.kick)}, ${next.substeps} alt adım. Uygulanınca yeniden benzetilir.`);
  } catch (err) { text('storage', ''); text('invalid', err.message); }
};
$('download').onclick = () => {
  try {
    download('motion-landing-experiment.json', pretty(parse($('data').value)));
    text('storage', 'Ayarlar indirildi.');
  } catch (err) { text('invalid', err.message); }
};
// Only the result on screen, and only while it answers the current request.
$('exportResult').onclick = () => {
  if (!current || document.body.dataset.state === 'pending') return;
  download('motion-landing-result.json', JSON.stringify({format: resultFormat,
    units: 'm, rad, s, N, N·m; gaps, drift and penetration in mm', basis: 'X-forward Y-up Z-right', gates,
    ...current.result}, (_, value) => ArrayBuffer.isView(value) ? Array.from(value) : value));
  text('storage', 'Ekrandaki sonuç indirildi.');
};
function defaults() {
  inspected = 1; quantity = plotted[0]; showcase = true;
  $('quantity').value = quantity.key; $('speed').value = '0.5';
  for (const key of ['joints', 'forces', 'trails', 'balance']) { stage.show[key] = true; pressed(key, true); }
  // Two bodies side by side are too small to read on a phone: there the
  // inspected one is drawn alone, with the other as a shade.
  stage.show.side = !narrow.matches;
  stage.show.feet = false; pressed('feet', false);
}
$('reset').onclick = () => {
  defaults();
  stage.view.zoom = 1; stage.orbit(...angles.quarter);
  const url = new URL(location.href);
  for (const key of ['example', 'kick', 'substeps']) url.searchParams.delete(key);
  if (url.href !== location.href) history.replaceState(null, '', url);
  compose();
  apply(usual);
};

const observer = new ResizeObserver(() => { stage.resize(); resizeGraph(); });
observer.observe($('viewport')); observer.observe(graph);
// `?example=<id>` opens one of the listed forces; `?kick=<N>` and
// `?substeps=<8|16|32>` set the experiment directly.
const query = new URLSearchParams(location.search), wanted = query.get('example');
defaults(); compose();
try {
  if (wanted !== null) {
    const opening = examples.find(example => example.key === wanted);
    if (!opening) throw new RangeError(`Bilinmeyen örnek: ${wanted}`);
    apply(opening.experiment);
  } else {
    const number = key => query.has(key) ? {[key]: Number(query.get(key))} : null;
    apply({...usual, ...number('kick'), ...number('substeps')});
  }
} catch (err) { sync(); setState('error'); report(); notice(err.message, true); }
