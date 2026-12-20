import {demand, limits} from '../02-load/study.mjs';
import {fmt, signed, frameName, percent, count, states, paths} from './labels.mjs';
import {createStage, skins, tints, angles} from './stage.mjs';
import {createTimeline, motionStates} from './timeline.mjs';
import {bindEditor} from './editor.mjs';
import {validated, fromHash, withSolver} from './library.mjs';

const $ = id => document.getElementById(id);
function text(id, value) {
  const node = $(id);
  if (node.textContent !== value) node.textContent = value;
}
const pressed = (id, on) => $(id).setAttribute('aria-pressed', on);
const stage = createStage($('viewport'), $('scene'), $('overlay'));
const timeline = createTimeline($('graph'));
const metres = n => `${fmt(n)} m`;
const legLength = rig => rig.thigh + rig.shin;
const cm = n => `${signed(n * 100, 2)} cm`;
const strength = n => `${fmt(n, 3)}×`;
const units = (n, unit) => `${fmt(n, Number.isInteger(n) ? 0 : 2)} ${unit}`;
const status = row => row?.status ?? 'unavailable';
const required = new WeakMap();
const peakFrame = ({baseline, repaired, stats}) => {
  if (!stats.peakEdit) return null;
  return repaired.findIndex(({pose}, i) => Math.abs(pose.height - baseline[i].pose.height) === stats.peakEdit);
};
let settings = validated({}), title = 'Varsayılan', result, frame = 60;
let compare = 'repaired', prefer = 'repaired', inspected = 1;
let playing = null, clock, lastTick, periodStart, draws;
let solving = false, requested = false, revision = 0, pendingTrace;
let worker, sent, impatient;
// Tally of the displayed motion result; null for the unchanged static study.
let moving = null;
const patience = 300;
// The static study is the program without `objective`; the others are opt-in.
// `carriage` is a different synthetic anatomy, not a better rigid solver.
const solvers = {static: 'Sabit pozlar', motion: 'İvmeli hareket', carriage: 'Kayar gövde'};
const chosen = () => settings.objective ?? 'static';
const shown = () => result.options.objective ?? 'static';

function notice(message, bad = false) {
  text('notice', message); $('notice').classList.toggle('bad', bad);
}
function pause() {
  if (playing !== null) cancelAnimationFrame(playing);
  playing = null;
  $('play').classList.remove('playing');
  $('play').setAttribute('aria-label', $('play').title = 'Oynat');
  text('fps', '');
}
function seek(t) {
  if (!result) return;
  pause(); frame = Math.min(result.frames - 1, Math.max(0, t)); showFrame();
}
function tick(now) {
  clock += (now - lastTick) * result.fps * Number($('speed').value) / 1000;
  lastTick = now;
  if (clock > result.frames - 1) clock %= result.frames - 1;
  const t = Math.round(clock);
  if (t !== frame) { frame = t; showFrame(); draws++; }
  if (now - periodStart >= 500) {
    text('fps', `${fmt(1000 * draws / (now - periodStart), 0)} fps`);
    periodStart = now; draws = 0;
  }
  playing = requestAnimationFrame(tick);
}
$('fps').title = 'Saniyede çizilen farklı kare sayısı; örnekleme daima 60 Hz';
$('drawTime').title = 'Son sahnenin çizim komutları için geçen süre; GPU süresi değil';
$('play').onclick = () => {
  if (!result) return;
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

// Read only the viewed frame. Reusing the Study 02 minimum-strength diagnostic
// requires the effective load at this sample, not the uneventful base program.
function need(row) {
  if (!row) return null;
  if (!required.has(row)) {
    required.set(row, demand(row, {...result.options, push: row.push, payload: row.payload}));
  }
  return required.get(row);
}
function reactions(row) {
  return {loads: row?.loads ?? need(row)?.loads, assumed: row?.status === 'torque'};
}
const jointNames = {hip: 'Kalça', knee: 'Diz', ankle: 'Bilek'};
const torqueCells = {};
for (const [joint, label] of Object.entries(jointNames)) {
  const tr = $('loads').tBodies[0].insertRow();
  const th = document.createElement('th'); th.scope = 'row'; th.textContent = label; tr.append(th);
  const cells = torqueCells[joint] = {};
  for (const side of ['rear', 'front']) {
    const value = document.createElement('span'), bar = document.createElement('i');
    tr.insertCell().append(value, bar); cells[side] = {value, bar};
  }
  cells.limit = tr.insertCell();
}
const pathCells = {};
for (const [key, {short, color}] of Object.entries(paths)) {
  const tr = $('paths').tBodies[0].insertRow(); tr.style.setProperty('--c', color);
  const th = document.createElement('th'); th.scope = 'row'; th.textContent = short; tr.append(th);
  pathCells[key] = {tr, hold: tr.insertCell(), need: tr.insertCell()};
}
function readings(id, row, before, dynamic = 'ok') {
  const verdict = status(row), held = verdict === 'ok';
  // A frozen hold that fails, or was never scored, as motion is not announced as a pass.
  const label = !row ? id === 'b' && result.diagnosis ? 'Onarım reddedildi' : 'Yol yok'
    : !held || dynamic === 'ok' ? states[verdict][2]
    : dynamic === 'unknown' ? motionStates.unknown[2] : `İvmeli hata · ${motionStates[dynamic][0]}`;
  text(id + 'State', label);
  $(id + 'State').classList.toggle('bad', !held || (dynamic !== 'ok' && dynamic !== 'unknown'));
  $(id + 'State').classList.toggle('unscored', held && dynamic === 'unknown');
  let note = '';
  if (row) {
    note = `Kalça ${fmt(row.pose.hip[1], 3)} m`;
    if (before) note += ` · ${cm(row.pose.hip[1] - before.pose.hip[1])}`;
    if (row.pose.carriage !== undefined) note += ` · Ray ${cm(row.pose.carriage)}`;
  } else if (result.diagnosis) note = `K${frameName(result.diagnosis.frame)} · ${reasons[result.diagnosis.reason]}`;
  text(id + 'Note', note);
}
function inspect(row, {loads, assumed}) {
  const {options: o} = result;
  for (const [joint, cells] of Object.entries(torqueCells)) {
    const cap = o.strength * limits[joint];
    cells.limit.textContent = `±${fmt(cap, 1)}`;
    for (const side of ['rear', 'front']) {
      const {value, bar} = cells[side];
      bar.classList.toggle('off', !loads);
      if (!loads) { value.textContent = '—'; continue; }
      const torque = loads[side].torques[joint];
      value.textContent = signed(torque);
      bar.style.setProperty('--f', Math.min(1, Math.abs(torque) / cap));
      bar.classList.toggle('over', Math.abs(torque) > cap + 1e-6);
    }
  }
  const verdict = status(row);
  let note;
  switch (verdict) {
    case 'ok': note = `${moving?.statuses ? 'Donmuş poz için geçerli' : 'Geçerli'} bir tork dağılımı. Gereken en düşük çarpan ≈ ${strength(need(row).scale)}.`; break;
    case 'torque': note = `Varsayımsal torklar: en az ≈ ${strength(need(row).scale)} gerekiyor; mevcut ${strength(o.strength)}.`; break;
    case 'friction': note = `İtme ${units(Math.abs(row.push), 'N')}, iki tabanın toplam sürtünme sınırı ${fmt(o.mu * 9.81 * (o.mass + row.payload), 1)} N.`; break;
    case 'ankle': note = `Kaval eğimi arkada ${signed(row.angles.rear)}°, önde ${signed(row.angles.front)}°. Sınır ±${o.ankleRange}°. Tork sınanmadı.`; break;
    case 'support': note = 'Sınırsız torkla bile iki tabanda denge sağlayan temas tepkisi yok.'; break;
    case 'unavailable': note = 'Poz olmadığı için eklem torku hesaplanmadı.'; break;
  }
  text('frameNote', note); $('frameNote').classList.toggle('bad', verdict !== 'ok');
  text('activeLoad', row ? `İtme ${units(row.push, 'N')} · Yük ${units(row.payload, 'kg')}` : '');
  $('forceKey').hidden = !row || !stage.show.forces;
  const both = stage.show.side && result.baseline && compare;
  const dashed = both ? result.baseline[frame].status === 'torque' || result[compare][frame].status === 'torque' : assumed;
  // The arrows are always the frozen-pose forces; no inertial force is drawn.
  const frozen = moving ? 'statik ' : '';
  text('forceText', dashed ? `Kesikli ${frozen}tepki: varsayımsal` : both ? moving ? 'Statik kuvvetler' : 'Kuvvetler' : `${inspected ? 'B' : 'A'} ${frozen}kuvvetleri`);
  $('forceKey').title = moving ? 'Oklar donmuş pozun statik kuvvetleridir. İvmeli sınamanın eylemsizlik kuvvetleri çizilmez.' : '';
  $('forceKey').classList.toggle('assumed', dashed);
}
const motionNotes = {
  ok: 'Uygun. Komşu karelerden hesaplanan ivmelerle de tutuluyor.',
  unknown: 'Sınanamadı. Uç karede ya da yük kütlesinin değiştiği aralıkta ivme hesaplanmaz; başarı sayılmaz.',
  torque: 'Tork yetersiz. İvmeler eklenince hiçbir temas dağılımı eklem torku sınırlarına sığmıyor.',
  support: 'Destek yetersiz. İvmeler eklenince iki tabanda dengeyi sağlayan temas tepkisi yok.',
  friction: 'Sürtünme yetersiz. İtme ile yatay ivmenin toplamı anlık sürtünme sınırını aşıyor.',
  liftoff: 'Zeminden kalkış. Düşey ivme toplam normal kuvveti sıfıra ya da altına indiriyor.',
  ankle: 'Bilek sınırı aşıldı. İvmeli tork sınanmadı.',
};
// The verdicts belong to the repaired plan, whichever path B currently shows.
function motionFrame() {
  const statuses = moving?.statuses;
  $('motionFrame').hidden = !statuses;
  if (!statuses) return;
  const verdict = statuses[frame], {failures} = moving;
  text('motionFrame', `Onarılan yol · ivmeli sınama: ${motionNotes[verdict]}`);
  $('motionFrame').classList.toggle('bad', verdict !== 'ok' && verdict !== 'unknown');
  const at = failures.indexOf(frame);
  text('failAt', at < 0 ? `${failures.length} hatalı kare` : `${at + 1} / ${failures.length} · ${motionStates[verdict][0]}`);
}
function showFrame() {
  if (!result) return;
  const a = result.baseline?.[frame], b = result[compare]?.[frame];
  const hints = [reactions(a), reactions(b)];
  readings('a', a); readings('b', b, a, compare === 'repaired' ? moving?.statuses?.[frame] : undefined);
  motionFrame();
  text('frame', frameName(frame)); text('seconds', `${fmt(frame / result.fps)} s`);
  text('where', `${result.rig.name} · K${frameName(frame)}`);
  $('scrub').value = frame;
  $('scrub').setAttribute('aria-valuetext', `Kare ${frame}. A: ${$('aState').textContent}. B: ${$('bState').textContent}.`);
  $('prev').disabled = frame === 0; $('next').disabled = frame === result.frames - 1;
  for (const [key, cells] of Object.entries(pathCells)) {
    const row = result[key]?.[frame], verdict = status(row), demand = need(row);
    cells.tr.classList.toggle('selected', key === (inspected ? compare : 'baseline'));
    cells.hold.className = !row ? 'none' : verdict === 'ok' ? 'hold' : 'bad';
    cells.hold.textContent = !row && key === 'repaired' ? 'Ret' : states[verdict][0];
    cells.need.textContent = demand ? strength(demand.scale) : '—';
  }
  text('delta', a && b ? `B − A · Kalça ${cm(b.pose.hip[1] - a.pose.hip[1])} · KM ${cm(b.com[1] - a.com[1])}${
    b.pose.carriage === undefined ? '' : ` · Gövde rayı ${cm(b.pose.carriage)}`}` : '');
  inspect(inspected ? b : a, hints[inspected]);
  const duration = stage.seek(frame, hints, inspected);
  if (duration && (playing === null || !draws)) text('drawTime', `Çizim ${fmt(duration, 1)} ms`);
  timeline.seek(frame);
}

const reasons = {unavailable: 'Başlangıç yolu yok', friction: 'Sürtünme yetersiz', noCandidate: 'Uygun yükseklik yok', rate: 'Hız sınırı', carriage: 'Ray yolu bulunamadı'};
function explainFailure({reason, frame: t, counts, rig}) {
  const where = `${t}. kare`;
  // Unproven unless the solver also returned an exclusion certificate.
  if (reason === 'carriage') return `${where}: Doğrulanmış bir ray yolu bulunamadı.${moving?.exclusion ? '' : ' Bu bir arama sonucudur; kayar gövdeyle çözümün olanaksız olduğunu göstermez.'}`;
  if (reason === 'unavailable') return `${where}: ${rig} iskeletin kinematik sınırları çelişiyor. ${result.independent ? 'B yalnızca bağımsız referanstır; başlangıç yolunun yerine geçmez.' : 'Yük sınaması yapılamadı.'}`;
  if (reason === 'friction') {
    const {push, payload} = result.baseline[t], {mass, mu} = result.options;
    return `${where}: ${units(Math.abs(push), 'N')} itme, ${fmt(mu * 9.81 * (mass + payload), 1)} N sürtünme sınırını aşıyor. Yüksekliği değiştirmek yetmez.`;
  }
  const details = Object.entries(counts).map(([k, n]) => `${states[k][0]}: ${n}`).join(' · ');
  const cause = reason === 'rate' ? 'Önceki kareden hız sınırı içinde ulaşılabilen bir devam yok.' : 'Bu pay ve ızgaradaki hiçbir aday tutulamadı.';
  return `${where}: ${cause} Bu ret, tüm ara yüksekliklerin olanaksız olduğunu göstermez.${details ? ' Elenenler: ' + details + '.' : ''}`;
}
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
function jump(label, t) {
  const button = document.createElement('button'), at = document.createElement('b');
  at.textContent = `K${frameName(t)} ↗`; button.append(label, at);
  button.onclick = () => visit(t);
  $('proof').append(button);
}
// Tally the solver's own per-frame verdicts. `unknown` frames are unscored: they
// leave the denominator, exactly as in the static study, and never count as passes.
function assess({movement, frames}) {
  if (!movement) return null;
  const {statuses, previous, exclusion} = movement;
  if (!statuses) return {previous, exclusion, statuses};
  const counts = {}, failures = [];
  statuses.forEach((verdict, t) => {
    counts[verdict] = (counts[verdict] ?? 0) + 1;
    if (verdict !== 'ok' && verdict !== 'unknown') failures.push(t);
  });
  const ok = counts.ok ?? 0, unknown = counts.unknown ?? 0;
  return {previous, exclusion, statuses, counts, failures, ok, unknown, scorable: frames - unknown};
}
// Rounded down: a partial result never reads as %100.
const share = (n, of) => n === of ? '%100' : `%${fmt(Math.floor(1000 * n / of) / 10, 1)}`;
function score(id, n, of) {
  const known = n !== null && of > 0;
  text(id + 'Score', known ? `${n} / ${of}` : '—');
  $(id + 'Bar').style.setProperty('--f', known ? n / of : 0);
  $(id + 'Bar').classList.toggle('off', !known);
  $(id + 'Bar').classList.toggle('short', known && n < of);
}
const rail = 'Kayar gövde ayrı bir yapay anatomidir: üst gövde, yük ve itme noktasıyla birlikte, kalçaya bağlı ±18 cm’lik bir bel rayında en çok 0,75 m/s hız ve 5 m/s² ivmeyle kayar. Rijit gövdeli sonuçların yerine geçmez; aradaki fark salt bir yükseklik kazanımı değildir.';
function reportMotion() {
  const m = moving, railed = shown() === 'carriage';
  $('motion').hidden = !m;
  document.body.classList.toggle('moving', Boolean(m?.statuses));
  if (!m) return;
  const {statuses, previous, exclusion, failures} = m;
  text('beforeName', railed ? 'Sabit pozlar · rijit' : solvers.static); text('afterName', solvers[shown()]);
  for (const id of ['scored', 'unscored', 'failures', 'hops']) $(id).hidden = !statuses;
  for (const row of document.querySelectorAll('.score')) row.hidden = !statuses;
  text('excluded', exclusion ? `K${frameName(exclusion.frame)}: sayısal aralık sertifikası, izinli yükseklik payının${railed ? ' ve ray kaymasının' : ''} tamamında statik tutuşu dışlıyor. Bu programda eksiksiz bir plan yok; %100 olanaksız.` : '');
  if (!statuses) return;
  text('scored', m.scorable ? `İvmeli sınama · ${m.scorable} sınanabilen kare` : 'İvmeli sınama · sınanabilen kare yok');
  score('before', previous, m.scorable); score('after', m.ok, m.scorable);
  text('unscored', `${m.unknown} kare sınanamadı. Paydaya girmez, başarı sayılmaz.`);
  const kinds = Object.keys(motionStates).filter(key => key !== 'ok' && key !== 'unknown' && m.counts[key]);
  // Nothing scored is neither a failure nor a pass.
  text('failures', failures.length ? `Kalan hata · ${kinds.map(key => `${motionStates[key][0]} ${m.counts[key]}`).join(' · ')}`
    : m.scorable ? 'Sınanan karelerde hata kalmadı.' : 'Sınanabilen kare yok. Hareket olarak sınanmadı; başarı sayılmaz.');
  $('failures').classList.toggle('bad', failures.length > 0);
  $('hops').hidden = !failures.length;
}
function hop(direction) {
  const {failures} = moving;
  visit(direction > 0 ? failures.find(t => t > frame) ?? failures[0] : failures.findLast(t => t < frame) ?? failures.at(-1));
}
$('failPrev').onclick = () => hop(-1);
$('failNext').onclick = () => hop(1);
function explainMotion({ok, unknown, scorable, failures, previous}) {
  if (!scorable) return 'Hiçbir karede ivme hesaplanamadı. Plan 121 statik tutuşu korur; hareket olarak sınanmış sayılmaz.';
  const versus = previous === null ? ''
    : shown() === 'carriage' ? ` Rijit gövdeli sabit pozlar çözümü ${previous} karede uygundu; anatomi farklı olduğundan fark doğrudan kazanım sayılmaz.`
    : ok > previous ? ` Sabit pozlar çözümüne göre ${ok - previous} kare kazanıldı.`
    : ok < previous ? ` Sabit pozlar çözümüne göre ${previous - ok} kare kaybedildi.` : ' Sabit pozlar çözümüne göre kazanım yok.';
  if (failures.length) return `${failures.length} kare ivmelerle tutulamıyor. Plan 121 statik tutuşun tümünü korur, ama hareket olarak tam geçerli değildir.${versus}`;
  return `Sınanabilen ${scorable} karenin tümü ivmelerle de uygun.${versus} Sınanamayan ${unknown} kare başarı sayılmaz.`;
}
const comparator = 'Bağımsız yol, başlangıca göre aynı değişim payıyla her karede sınırlandırılır. Başlangıç yoksa yalnızca referanstır.';
function report(dynamics) {
  const {rig, stats: s, baseline, frames, diagnosis: d} = result;
  // Set only for a motion plan that exists; every other case reads as the static study.
  const m = !d && moving?.statuses ? moving : null;
  const partial = Boolean(m?.failures.length), unscored = Boolean(m && !m.scorable);
  text('verdict', d ? 'Onarım reddedildi' : m ? unscored ? 'İvmeler sınanamadı' : partial ? 'Kısmi sonuç' : 'Sınanan kareler uygun'
    : s.before ? 'Onarım başarılı' : 'Değişiklik gerekmiyor');
  text('tag', `${rig.name} · ${frames} kare`);
  $('radius').classList.toggle('bad', Boolean(d)); $('radius').classList.toggle('partial', partial);
  $('radius').classList.toggle('unscored', unscored);
  text('radius', d ? reasons[d.reason] : m ? unscored ? 'Sınanabilen kare yok' : `${m.ok} / ${m.scorable}` : percent(s.peakEdit));
  text('units', d ? '' : m ? unscored ? 'ivmeli sınama yapılamadı · başarı sayılmaz' : `sınanabilen kare ivmelerle uygun · ${share(m.ok, m.scorable)}`
    : `L · en çok ${fmt(100 * legLength(rig) * s.peakEdit)} cm`);
  reportMotion(); text('anatomy', shown() === 'carriage' ? rail : '');
  $('costs').replaceChildren(); $('proof').replaceChildren();
  const failed = n => n === null ? '—' : `${n} / ${frames}`;
  cost('Tutulamayan · önce', failed(s.before));
  cost(baseline ? 'Bağımsız · aynı pay' : 'Bağımsız · referans', failed(s.independent), comparator);
  cost('Tutulamayan · onarım', failed(s.after));
  if (!d) {
    if (m) cost('En büyük değişim', `${percent(s.peakEdit)} L · ${fmt(100 * legLength(rig) * s.peakEdit)} cm`);
    if (shown() === 'carriage') {
      const reach = result.repaired.reduce((peak, {pose}) => Math.max(peak, Math.abs(pose.carriage ?? 0)), 0);
      cost('En büyük ray kayması / sınır', `${fmt(100 * reach, 1)} / 18 cm`);
    }
    cost('Değişimin RMS değeri', `${percent(s.rmsEdit)} L`, 'Karelerdeki değişimlerin karelerinin ortalamasının karekökü (RMS).');
    cost('En yüksek hız / sınır', `${fmt(s.peakSpeed, 3)} / ${fmt(rig.rate)} L/s`);
    cost('En büyük ayak hatası', `${s.peakFootMm > 0 && s.peakFootMm < .001 ? '<0,001' : fmt(s.peakFootMm, 3)} mm`);
    if (s.extraFromSource !== null) cost('Ortak kaynaktan en çok sapma', `${percent(s.extraFromSource)} L`);
  }
  cost('Taranan aday', count(s.visited));
  if (dynamics) cost('İvmelerle uygun', dynamics.unknown === frames ? 'Sınanamadı' : `${dynamics.ok} / ${frames - dynamics.unknown}`);
  text('dynamicNote', m ? 'İvmeler, aynı 60 Hz örneklemede ters dinamik sınamasıdır. Uç kareler ve yük kütlesinin değiştiği aralıklar sınanamaz. İleri benzetim ya da denge garantisi değildir.'
    : d && moving ? d.reason === 'carriage' ? 'Ray yolu doğrulanamadığı için plan gösterilmiyor; ivmeli sınama yapılmadı.'
      : `${solvers[shown()]} çözücüsü statik tutuşları gevşetmez. Statik onarım reddedildiği için plan üretilmedi.`
    : dynamics ? 'İvmeler ayrı bir ters dinamik sınamasıdır. Uç kareler ve yük kütlesinin değiştiği aralıklar atlanır. Denge garantisi vermez.' : '');
  text('explain', d ? explainFailure(d) : m ? explainMotion(m) : s.before ? 'Seçilen iskelette bütün pozlar tutulabiliyor. Taranan yollar içinde en büyük yükseklik değişimi en aza indirildi.' : 'Başlangıçtaki tüm pozlar zaten tutulabiliyor. Arama yapılmadı.');
  if (m?.failures.length) jump('İlk ivmeli hata', m.failures[0]);
  if (moving?.exclusion && moving.exclusion.frame !== d?.frame) jump('Statik olarak dışlanan kare', moving.exclusion.frame);
  if (d) jump('Ret karesine git', d.frame);
  if (s.before) {
    const first = baseline.findIndex(row => row.status !== 'ok');
    if (d?.frame !== first) jump('İlk tutulamayan poz', first);
  }
  if (s.peakEdit) jump('En büyük düzeltme', peakFrame(result));
}
function selectInspection(i) {
  inspected = i;
  pressed('inspectA', !i && Boolean(result.baseline)); pressed('inspectB', Boolean(i && compare));
  showFrame();
}
function comparePaths() {
  const {baseline, independent, repaired, frames, fps, options} = result;
  const own = Boolean(independent && options.mode !== 'independent');
  compare = own && prefer === 'independent' ? 'independent' : repaired ? 'repaired' : own ? 'independent' : '';
  const choices = $('compareTo');
  choices.options[0].disabled = !repaired; choices.options[1].disabled = !own;
  choices.options[1].textContent = baseline ? 'Bağımsız' : 'Referans';
  choices.value = compare; choices.disabled = !(repaired && own);
  choices.title = comparator;
  text('aName', options.mode === 'adapted' ? 'Ortak eğri' : 'Bağımsız');
  $('inspectA').disabled = !baseline; $('inspectB').disabled = !compare;
  $('side').disabled = !baseline || !compare;
  $('ownKey').hidden = options.mode === 'independent';
  $('ownKey').title = pathCells.independent.tr.title = comparator;
  pathCells.independent.tr.hidden = options.mode === 'independent';
  const rows = [], seen = new Set();
  for (const [key, path] of Object.entries(paths)) {
    if (key === 'independent' && options.mode === 'independent') continue;
    const samples = result[key];
    rows.push({key, label: path.short, samples, bold: compare === key});
    if (!samples) seen.add('unavailable');
    else for (const row of samples) seen.add(row.status);
  }
  const legend = $('legend'); legend.replaceChildren(legend.firstElementChild);
  for (const key of seen) {
    const swatch = document.createElement('span'); swatch.className = key;
    swatch.style.setProperty('--c', states[key][1]); swatch.textContent = states[key][0]; legend.append(swatch);
  }
  const scored = repaired && moving?.statuses ? moving : null;
  const marks = $('motionLegend'); marks.replaceChildren(marks.firstElementChild); marks.hidden = !scored;
  if (scored) for (const [key, [label, color]] of Object.entries(motionStates)) {
    if (!scored.counts[key]) continue;
    const swatch = document.createElement('span'); swatch.className = key;
    swatch.style.setProperty('--c', color); swatch.textContent = `${label} ${scored.counts[key]}`; marks.append(swatch);
  }
  timeline.set({rows, frames, fps, budget: options.budget, events: options.events, peak: peakFrame(result), motion: scored?.statuses ?? null});
  stage.set({a: baseline, b: result[compare], options});
  text('stamp', !baseline ? independent ? 'Başlangıç yok · Yalnızca referans' : 'Kinematik yol yok' : !repaired ? 'Onarım reddedildi'
    : !scored ? 'Sabit pozlar · Gerçek ölçek' : scored.scorable ? `${solvers[shown()]} · ${scored.ok} / ${scored.scorable} kare uygun` : `${solvers[shown()]} · Sınanabilen kare yok`);
  $('stamp').classList.toggle('bad', !repaired || Boolean(scored?.failures.length));
  pressed('overlap', !stage.show.side || $('side').disabled); pressed('side', stage.show.side && !$('side').disabled);
  selectInspection(!compare ? 0 : !baseline ? 1 : inspected);
}
$('compareTo').onchange = e => { prefer = e.target.value; comparePaths(); };
$('inspectA').onclick = () => selectInspection(0);
$('inspectB').onclick = () => selectInspection(1);

// The display keeps its last complete solution until the current request returns.
// Slider storms coalesce to at most one running search and one pending revision.
function solve() {
  if (!requested || solving || !worker) return;
  solving = true; requested = false; sent = performance.now();
  worker.postMessage({id: revision, kind: 'solve', settings});
}
function spawn() {
  worker = new Worker(new URL('./worker.mjs', import.meta.url), {type: 'module'});
  worker.onmessage = receive;
  worker.onerror = () => {
    const message = 'Hesaplama işçisi durdu. Sayfayı yenileyin.';
    stop(message); solveError(message);
  };
}
function stop(message) {
  worker.terminate(); worker = null; solving = false;
  pendingTrace?.reject(new Error(message)); pendingTrace = null;
}
// A search still running after `patience` ms answers a program that has since
// changed: abandon it, so the newest program never queues behind a discarded one.
function supersede() {
  if (!solving || !requested || !worker) return;
  stop('Hesaplama yeniden başlatıldı. İzi yeniden isteyin.');
  try { spawn(); } catch (err) { return solveError(`Hesaplama başlatılamadı: ${err.message}`); }
  solve();
}
function request() {
  pause(); revision++; requested = true;
  if (!worker) return solveError('Hesaplama işçisi kullanılamıyor. Sayfayı yenileyin.');
  // Until the answer arrives the display is marked stale; after a solver switch
  // it is another solver's result and says so at once.
  const wanted = chosen(), switching = Boolean(result) && wanted !== shown();
  document.body.classList.add('pending'); document.body.classList.toggle('switching', switching);
  $('solveTime').classList.add('busy'); text('solveTime', 'Hesaplanıyor…');
  notice(!result ? wanted === 'static' ? 'Program hesaplanıyor…' : `${solvers[wanted]} hesaplanıyor…`
    : switching ? `Gösterilen sonuç ${solvers[shown()]} çözümü · ${solvers[wanted]} hesaplanıyor…`
    : 'Önceki sonuç gösteriliyor · Hesaplanıyor…');
  if (solving) {
    clearTimeout(impatient);
    impatient = setTimeout(supersede, Math.max(0, patience - (performance.now() - sent)));
  }
  solve();
}
function solveError(message) {
  text('solveTime', 'Hesaplanamadı');
  notice(`${message}${result ? ' Önceki sonuç gösteriliyor.' : ''}`, true);
}
function receive({data}) {
  if (data.id === 'trace') {
    if (data.error) pendingTrace.reject(new Error(data.error)); else pendingTrace.resolve(data.trace);
    pendingTrace = null;
    return;
  }
  solving = false;
  if (data.id !== revision) return solve();
  $('solveTime').classList.remove('busy');
  if (data.error) return solveError(data.error);
  document.body.classList.remove('pending', 'switching');
  result = data.result; moving = assess(result);
  notice(''); text('solveTime', `Çözüm ${data.ms < 10000 ? `${fmt(data.ms, 1)} ms` : `${fmt(data.ms / 1000, 1)} s`}`);
  $('solveTime').title = 'Arka planda run() süresi. Aktarım, ters dinamik sınaması ve çizim hariç.';
  text('last', frameName(result.frames - 1)); $('scrub').max = result.frames - 1;
  report(data.dynamics); comparePaths();
}
function exportTrace(program) {
  return new Promise((resolve, reject) => {
    if (!worker) return reject(new Error('Hesaplama işçisi başlatılamadı.'));
    pendingTrace = {resolve, reject};
    worker.postMessage({id: 'trace', kind: 'trace', settings: program});
  });
}

const fields = [];
function controls(parent, specs, source = () => settings) {
  for (const [key, label, min, max, step, format] of specs) {
    const row = document.createElement('label'), name = document.createElement('span');
    name.textContent = label; row.className = 'row';
    const input = document.createElement('input'), output = document.createElement('output');
    Object.assign(input, {type: 'range', id: key, min, max, step});
    input.setAttribute('aria-label', label); output.htmlFor.add(key);
    row.append(name, input, output); $(parent).append(row);
    input.oninput = () => { source()[key] = input.valueAsNumber; change(); };
    fields.push(() => {
      const n = source()[key]; input.value = n; output.value = format(n);
      input.setAttribute('aria-valuetext', output.value);
    });
  }
}
controls('repair', [['budget', 'Değişim payı', 0, .12, .005, n => `${percent(n)} L`]]);
controls('load', [
  ['push', 'Yatay itme', -400, 400, 1, n => units(n, 'N')],
  ['mass', 'Beden kütlesi', 40, 120, 1, n => units(n, 'kg')],
  ['payload', 'Taşınan yük', 0, 40, 1, n => units(n, 'kg')],
  ['offset', 'Yük ötelemesi', -.4, .4, .01, metres],
  ['strength', 'Tork çarpanı', .1, 3, .01, n => `${fmt(n)}×`],
]);
controls('terrain', [
  ['mu', 'Sürtünme μ', 0, 1.2, .01, n => fmt(n)],
  ['sole', 'Taban boyu', 0, .36, .01, metres],
  ['ankleRange', 'Bilek sınırı', 0, 90, 1, n => `±${n}°`],
  ['stride', 'Hedef aralığı', .25, .85, .01, metres],
  ['rise', 'Basamak', 0, .36, .01, metres],
]);
controls('bodyControls', [
  ['thigh', 'Uyluk', .25, .7, .01, metres], ['shin', 'Kaval', .25, .7, .01, metres],
  ['kneeMax', 'Diz üst sınırı', 40, 150, 1, n => `${n}°`],
], () => settings.bodies[settings.rig]);
const tabs = settings.bodies.map(({name}, i) => {
  const tab = document.createElement('button'); tab.textContent = name;
  tab.onclick = () => { if (settings.rig !== i) { settings.rig = i; change(); } };
  $('rigs').append(tab); return tab;
});
function sync() {
  const rig = settings.bodies[settings.rig], length = legLength(rig);
  for (const update of fields) update();
  tabs.forEach((tab, i) => tab.setAttribute('aria-pressed', i === settings.rig));
  for (const button of $('solver').children) button.setAttribute('aria-pressed', button.value === chosen());
  $('mode').value = settings.mode; $('step').value = String(settings.step);
  text('activeName', title); $('activeName').title = title;
  text('bodyName', `${rig.name} iskelet`); text('length', `L = ${metres(length)}`);
  text('fixed', `En az ${rig.kneeMin}° diz bükümü · Hız sınırı ${fmt(rig.rate)} L/s. Uzunluk değişiklikleri çözümü etkiler.`);
  text('eventSummary', `${settings.events.length} yük aralığı`);
  text('budgetNote', `Her karede en çok ±${fmt(settings.budget * length * 100)} cm değişim. Daha küçük ızgara adımı daha çok yüksekliği sınar.`);
}
function change() {
  $('activeName').classList.add('dirty'); sync(); request();
}
// Switching always drops the previous objective first; `static` writes none.
for (const button of $('solver').children) {
  button.onclick = () => {
    if (chosen() === button.value) return;
    delete settings.objective;
    if (button.value !== 'static') settings.objective = button.value;
    prefer = 'repaired'; change();
  };
}
$('mode').onchange = e => { settings.mode = e.target.value; change(); };
$('step').onchange = e => { settings.step = Number(e.target.value); change(); };
for (const [key, skin] of Object.entries(skins)) $('skin').add(new Option(skin.name, key));
for (const [key, [name]] of Object.entries(tints)) $('tint').add(new Option(name, key));
$('skin').onchange = $('tint').onchange = () => stage.reskin($('skin').value, $('tint').value);
for (const key of ['joints', 'forces', 'trails']) {
  $(key).onclick = () => { stage.show[key] = !stage.show[key]; pressed(key, stage.show[key]); showFrame(); };
}
function layout(side) {
  stage.show.side = side; pressed('side', side); pressed('overlap', !side);
  stage.reframe(); showFrame();
}
$('side').onclick = () => layout(true); $('overlap').onclick = () => layout(false);
stage.onview = () => {
  const {yaw, pitch, zoom} = stage.view;
  $('camera').value = Object.keys(angles).find(key => angles[key][0] === yaw && angles[key][1] === pitch) ?? 'free';
  pressed('focus', zoom > 1);
};
$('camera').onchange = e => stage.orbit(...angles[e.target.value]);
$('home').onclick = () => { stage.view.zoom = 1; stage.orbit(...angles.quarter); };
$('focus').onclick = () => stage.zoom(stage.view.zoom > 1 ? 1 : 2.6);
if (!stage.webgl) {
  text('cameraTip', 'WebGL 2 yok · Çizgi görünümü');
  $('skin').disabled = $('tint').disabled = true;
}
function apply(program, name) {
  settings = program; title = name; prefer = 'repaired'; inspected = 1;
  $('activeName').classList.remove('dirty'); sync(); request();
}
const openEditor = bindEditor({current: () => ({settings, title, frame}), apply, exportTrace});
$('json').onclick = () => { pause(); openEditor(false); };
$('editEvents').onclick = () => { pause(); openEditor(true); };
$('reset').onclick = () => {
  frame = 60; $('speed').value = '1';
  for (const key of ['joints', 'forces', 'trails']) { stage.show[key] = true; pressed(key, true); }
  stage.show.side = false; $('skin').value = 'manken'; $('tint').value = 'teal';
  stage.reskin('manken', 'teal'); $('home').onclick();
  const url = new URL(location.href);
  url.hash = ''; url.searchParams.delete('solver');
  if (url.href !== location.href) history.replaceState(null, '', url);
  apply(validated({}), 'Varsayılan');
};
function replay() {
  pause();
  try {
    const parsed = fromHash(location.hash);
    const program = validated(withSolver(parsed.program ?? {}, location.search));
    frame = parsed.frame ?? 60;
    apply(program, parsed.program ? 'Bağlantıdan' : 'Varsayılan');
  } catch (err) {
    revision++; requested = false;
    solveError(`Program açılmadı: ${err.message}`);
  }
}
const observer = new ResizeObserver(() => { stage.resize(); timeline.resize(); });
observer.observe($('viewport')); observer.observe($('graph'));
sync();
try {
  spawn();
  window.addEventListener('hashchange', replay);
  replay();
} catch (err) { solveError(`Hesaplama başlatılamadı: ${err.message}`); }
