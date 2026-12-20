// Instrument for Study 10. One in-place clip is carried forward at a game
// speed on a rig between a short and a long skeleton. Slot A moves the root at
// that constant speed; slot B adds the root correction the stride compiler
// returns. The viewer decides nothing: acceptance, the region, the limiting
// cycle and the roots come from runtime/stride.mjs, the slide figures from
// study.mjs measuring the marker positions that are drawn.
import {fmt, signed, frameName} from '../03-repair/labels.mjs';
import {download} from '../03-repair/library.mjs';
import {createStage, angles, colours} from './stage.mjs';
import {createRegion} from './region.mjs';
import * as gait from './gait.mjs';
import {examples as presets, open, ask, checked, format, kindOf, loops, playback, regionDocument, rootDocument} from './study.mjs';

const $ = id => document.getElementById(id);
function text(id, value) {
  const node = $(id);
  if (node.textContent !== value) node.textContent = value;
}
const pressed = (id, on) => $(id).setAttribute('aria-pressed', on);
const stage = createStage($('viewport'), $('scene'), $('overlay'));
const narrow = matchMedia('(max-width: 680px)');
const orders = [[1, 0], [0, 1]];
const ink = '#18292d', dim = '#53666a', red = '#aa3518', indigo = '#475281';

const local = n => String(n).replace('.', ',');
const mm = (metres, digits = 1) => fmt(metres * 1000, digits);
const mps = (value, digits = 3) => `${fmt(value, digits)} m/s`;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

// Labels describe the request, never the outcome: the compiler decides that.
const titles = {
  walk: 'Varsayılan · döngü çift destekte başlar',
  fast: 'Aynı anatomi, daha yüksek hız',
  long: 'Uzun iskelet',
  seam: 'Dikiş kaydırılmış · aynı yürüyüş, kesim 11',
  marks: 'İskeletsiz sözleşme · iki işaret',
};
const examples = presets.map(example => ({...example, name: titles[example.id] ?? example.id}));
const names = {'left heel': 'Sol topuk', 'left toe': 'Sol burun', 'right heel': 'Sağ topuk', 'right toe': 'Sağ burun'};
const nameOf = name => names[name] ?? name;
// What a limiting cycle leans on: [short label, sentence].
const kinds = {
  offset: ['Kök payı B', 'Kök düzeltmesi dikişteki sıfırdan en çok B kadar uzaklaşabilir; bu döngü o payın tamamını kullanır'],
  rate: ['Kök hızı U', 'Kök düzeltmesi iki temas örneği arasında U’nun izin verdiğinden hızlı değişemez'],
  seamRate: ['Dikiş · kök hızı U', 'Kök düzeltmesi dikişte sıfırdır ve oradan U’nun izin verdiğinden hızlı uzaklaşamaz'],
  seam: ['Dikiş', 'Kök düzeltmesi dikişte sıfıra bağlıdır; bu döngü dikişteki bir temas örneğine dayanır'],
  contacts: ['Temas zinciri', 'Yalnız temas örnekleri: aynı anda yerde olan işaretler birbirine göre bu hızda bu kadar yol alamaz'],
};
const quantities = [
  {key: 'slide', name: 'Temas kayması', unit: 'mm'},
  {key: 'root', name: 'Kök düzeltmesi r', unit: 'mm'},
  {key: 'rate', name: 'Kökün ileri hızı', unit: 'm/s'},
];

// --- State ---------------------------------------------------------------------
// `exp` is the compiled contract (or null with `failure` set), `answer` what
// the study reports for `query`. `picked` is a cut chosen in the list, or null
// to follow the cycle that limits the query.
let exp = null, failure = null, source = examples[0].contract, query = {...examples[0].query}, answer = null;
let frame = 0, inspected = 1, quantity = quantities[0], picked = null;
let playing = null, clock, lastTick, periodStart, draws;

const last = () => exp ? loops * exp.N : 0;
const bounded = ({blend, speed}) => ({blend: clamp(blend, 0, 1), speed: clamp(speed, ...source.speed)});
const limiting = () => answer?.why?.cut ?? null;
const chosen = () => exp && picked !== null ? exp.map.cuts[picked] : limiting();

function notice(message, bad = false) {
  text('notice', message); $('notice').classList.toggle('bad', bad);
}
function extentOf({contract, clip}) {
  let back = Infinity, front = -Infinity;
  for (const {x, to = x} of contract.contacts) for (const value of [...x, ...to]) { back = Math.min(back, value); front = Math.max(front, value); }
  return {back, front, top: clip ? Math.max(...clip.map(pose => pose.height)) * gait.reach + .72 : .3};
}
// What the stage draws: the clip and rig if there is a body, each contact's
// window and lane, and per slot the root with the anchors and deviations the
// study measured under it.
function sceneOf() {
  const {contract, clip, N, T, dt} = exp, {blend, speed, rows, before, after, shown} = answer, count = contract.contacts.length;
  const contacts = contract.contacts.map(({name, start, x}, k) => {
    const marker = clip && gait.markers[k];
    return {label: nameOf(name), start, length: x.length, leg: marker?.leg, point: marker?.point,
      z: marker ? (marker.leg ? .09 : -.09) : clamp((k - (count - 1) / 2) * .14, -.24, .24)};
  });
  const slot = (position, measured) => ({position, anchors: measured.contacts.map(c => c.anchor), dev: measured.contacts.map(c => c.dev)});
  return {N, T, dt, speed, tolerance: contract.tolerance, clip, rig: clip && gait.rigOf(blend), contacts, rows, extent: exp.extent,
    slots: [slot(seconds => speed * seconds, before), shown ? slot(shown.position, after) : null]};
}

// --- Playback ----------------------------------------------------------------
function pause() {
  if (playing === null) return;
  cancelAnimationFrame(playing);
  playing = null;
  frame = Math.min(last(), Math.round(frame));
  $('play').classList.remove('playing');
  $('play').setAttribute('aria-label', $('play').title = 'Oynat');
  text('fps', '');
  showFrame();
}
function seek(t) {
  if (!exp) return;
  pause(); frame = clamp(Math.round(t), 0, last()); showFrame();
}
// Playback runs on the clip's own clock, slowed for viewing; between two
// samples the stage blends them, the readouts keep to the sample just passed.
function tick(now) {
  clock += (now - lastTick) / 1000 / exp.dt * Number($('tempo').value);
  lastTick = now;
  if (clock >= last()) clock %= last();
  const whole = Math.floor(clock) !== Math.floor(frame);
  frame = clock; draws++;
  stage.seek(frame, inspected);
  if (whole) showSample();
  if (now - periodStart >= 500) {
    text('fps', `${fmt(1000 * draws / (now - periodStart), 0)} fps`);
    periodStart = now; draws = 0;
  }
  playing = requestAnimationFrame(tick);
}
$('fps').title = 'Saniyede çizilen kare; klip örnekleri arasındaki pozlar doğrusal karışımdır';
$('play').onclick = () => {
  if (!exp || !answer) return;
  if (playing !== null) return pause();
  clock = frame >= last() ? 0 : frame; draws = 0; lastTick = periodStart = performance.now();
  $('play').classList.add('playing');
  $('play').setAttribute('aria-label', $('play').title = 'Duraklat');
  playing = requestAnimationFrame(tick);
};
$('prev').onclick = () => seek(Math.round(frame) - 1);
$('next').onclick = () => seek(Math.round(frame) + 1);
$('scrub').onpointerdown = pause;
$('scrub').oninput = e => seek(e.target.valueAsNumber);
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

// Contacts in their window at timeline frame `at`, with the slide each slot
// shows there: [{k, j, a, b}], deviations in metres or null.
function planted(at) {
  const {contract, N} = exp, out = [];
  contract.contacts.forEach(({start, x}, k) => {
    const j = at - start - Math.floor((at - start) / N) * N;
    if (j <= x.length - 1) out.push({k, j, a: answer.before.contacts[k].dev[j], b: answer.after?.contacts[k].dev[j] ?? null});
  });
  return out;
}
function showSample() {
  const at = Math.floor(frame), {N, dt, contract} = exp;
  text('frame', frameName(at)); text('last', String(last()));
  text('seconds', `${fmt(at * dt, 3)} s · döngü ${Math.min(loops, Math.floor(at / N) + 1)}/${loops}`);
  $('scrub').value = at;
  $('scrub').setAttribute('aria-valuetext', `Örnek ${at}, ${fmt(at * dt, 3)} saniye`);
  const node = $('eventKey');
  node.replaceChildren();
  const down = planted(at);
  node.append(`Klip karesi ${at % N}/${N} · `);
  if (!down.length) node.append('yerde işaret yok');
  down.forEach(({k, a, b}, i) => {
    const bold = document.createElement('b');
    bold.textContent = nameOf(contract.contacts[k].name);
    node.append(i ? ' · ' : 'yerde: ', bold, ` A ${signed(a * 1000, 1)}${b === null ? '' : ` / B ${signed(b * 1000, 1)}`} mm`);
  });
  plot();
}
function showFrame() {
  if (!exp || !answer) return;
  stage.seek(frame, inspected);
  showSample();
}

// --- Chart ---------------------------------------------------------------------
// Top: one quantity over three repeats of the clip, both slots. Below: a lane
// per contact, filled over the samples the contract counts as planted and red
// where the inspected slot leaves the tolerance there.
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
function rule(xa, ya, xb, yb) {
  g2.beginPath(); g2.moveTo(xa, ya); g2.lineTo(xb, yb); g2.stroke();
}
function caption(str, x, y) {
  g2.textAlign = 'left';
  g2.lineWidth = 4; g2.strokeStyle = '#fcfdfbd9'; g2.strokeText(str, x, y);
  g2.fillStyle = dim; g2.fillText(str, x, y);
}
const tidy = value => fmt(value, Math.abs(value) >= 10 ? 0 : Math.abs(value) >= 1 ? 1 : 2);
// Every plant of contact k that touches the timeline: its first frame.
function* plants(k) {
  const {contract: {contacts}, N} = exp, {start, x} = contacts[k];
  for (let first = start - N; first <= last(); first += N) if (first + x.length - 1 >= 0) yield first;
}
const slotColor = slot => slot === 1 && !answer.fit ? colours.refused : colours.slots[slot];
function curves(x, x0, x1, top, base) {
  const {contract, N, dt} = exp, {before, after, shown, speed} = answer, at = Math.floor(frame);
  const scale = quantity.key === 'rate' ? 1 : 1000, runs = [before, after];
  const root = i => shown ? shown.root[i] : 0;
  let min, max, limit, centre = 0;
  if (quantity.key === 'slide') {
    limit = contract.tolerance * scale;
    max = 1.12 * Math.max(1.6 * limit, before.half * scale, (after?.half ?? 0) * scale, .5); min = -max;
  } else if (quantity.key === 'root') {
    limit = contract.offset * scale;
    max = 1.15 * Math.max(limit, answer.used ? answer.used.offset * scale : 0, 1); min = -max;
  } else {
    limit = contract.rate; centre = speed;
    const span = 1.25 * Math.max(limit, answer.used?.rate ?? 0, .02);
    min = speed - span; max = speed + span;
  }
  const y = value => base - (base - top) * (clamp(value, min, max) - min) / (max - min);
  // The budget of this quantity: a band for the tolerance, dashed limits else.
  if (quantity.key === 'slide') { g2.fillStyle = '#dbe7e2'; g2.fillRect(x0, y(limit), x1 - x0, y(-limit) - y(limit)); }
  g2.strokeStyle = quantity.key === 'slide' ? '#8fb3a8' : red; g2.setLineDash([5, 4]); g2.lineWidth = 1.2;
  for (const bound of [centre + limit, centre - limit]) rule(x0, y(bound), x1, y(bound));
  g2.setLineDash([]);
  g2.strokeStyle = '#9fb0ae'; g2.lineWidth = 1; rule(x0, y(centre), x1, y(centre));
  g2.textAlign = 'right'; g2.fillStyle = dim;
  g2.fillText(`${tidy(max)} ${quantity.unit}`, x0 - 7, top + 2);
  g2.fillText(tidy(min), x0 - 7, base - 2);
  if (y(centre) - top > 13 && base - y(centre) > 13) g2.fillText(centre ? tidy(centre) : '0', x0 - 7, y(centre));
  g2.save();
  g2.beginPath(); g2.rect(x0 - 2, top - 3, x1 - x0 + 4, base - top + 6); g2.clip();
  for (const slot of orders[inspected]) {
    if (slot === 1 && !shown) continue;
    g2.beginPath();
    if (quantity.key === 'slide') {
      runs[slot].contacts.forEach(({dev}, k) => {
        for (const first of plants(k)) dev.forEach((d, j) => { if (j) g2.lineTo(x(first + j), y(d * scale)); else g2.moveTo(x(first + j), y(d * scale)); });
      });
    } else if (quantity.key === 'root') {
      for (let f = 0; f <= last(); f++) { const value = slot ? root(f % N) * scale : 0; if (f) g2.lineTo(x(f), y(value)); else g2.moveTo(x(f), y(value)); }
    } else {
      // Constant over each interval between two samples.
      for (let f = 0; f < last(); f++) {
        const i = f % N, value = speed + (slot ? (root(i + 1) - root(i)) / dt : 0);
        if (f) g2.lineTo(x(f), y(value)); else g2.moveTo(x(f), y(value));
        g2.lineTo(x(f + 1), y(value));
      }
    }
    g2.strokeStyle = slotColor(slot);
    g2.lineWidth = slot === inspected ? 2.2 : 1.4;
    g2.globalAlpha = slot === inspected ? 1 : .75;
    if (slot === 1 && !answer.fit) g2.setLineDash([6, 3]);
    g2.stroke(); g2.setLineDash([]);
  }
  g2.globalAlpha = 1;
  g2.restore();
  const dot = (value, slot) => {
    g2.beginPath(); g2.arc(x(at), y(value), slot === inspected ? 4 : 3, 0, 2 * Math.PI);
    g2.fillStyle = '#fcfdfb'; g2.fill(); g2.strokeStyle = slotColor(slot); g2.lineWidth = 2; g2.stroke();
  };
  if (quantity.key === 'slide') for (const {a, b} of planted(at)) { dot(a * scale, 0); if (b !== null) dot(b * scale, 1); }
  else if (quantity.key === 'root') { dot(0, 0); if (shown) dot(root(at % N) * scale, 1); }
  const budget = quantity.key === 'slide' ? `±${local(limit)} mm tolerans` : quantity.key === 'root' ? `±${local(limit)} mm pay` : `hız ± ${local(limit)} m/s`;
  caption(x1 - x0 < 420 ? quantity.name : `${quantity.name} · ${budget} · örnek kareleri`, x0 + 6, top + 7);
}
function plot() {
  g2.clearRect(0, 0, gw, gh);
  text('plotName', exp && answer ? 'Ölçüm ve temas pencereleri' : '');
  $('bandKey').hidden = quantity.key !== 'slide';
  if (!exp || !answer || !gw) return;
  const {contract, N} = exp, x0 = pad.left, x1 = gw - pad.right, total = last();
  const x = f => x0 + (x1 - x0) * f / total;
  const shownLanes = Math.min(contract.contacts.length, 6), pitch = 11;
  const top = 12, lanesTop = gh - 2 - pitch * shownLanes, base = lanesTop - 9, at = Math.floor(frame);
  g2.lineCap = g2.lineJoin = 'round';
  g2.font = '600 11px ui-monospace, monospace';
  g2.textBaseline = 'middle';
  // The loop seam, once per repeat: the root correction is zero there.
  g2.strokeStyle = indigo; g2.lineWidth = 1; g2.setLineDash([2, 3]);
  for (let f = 0; f <= total; f += N) rule(x(f), top - 6, x(f), gh - 1);
  g2.setLineDash([]);
  curves(x, x0, x1, top, base);
  g2.font = '600 9px ui-monospace, monospace';
  const run = (inspected ? answer.after : null) ?? answer.before, cut = chosen(), wide = (x1 - x0) / total;
  for (let k = 0; k < shownLanes; k++) {
    const lane = lanesTop + pitch * k, {dev} = run.contacts[k];
    g2.fillStyle = dim; g2.textAlign = 'right';
    g2.fillText(nameOf(contract.contacts[k].name).slice(0, 9), x0 - 7, lane + 4);
    for (const first of plants(k)) {
      const from = Math.max(0, first), to = Math.min(total, first + dev.length - 1);
      g2.fillStyle = '#8fcab9';
      g2.fillRect(x(from), lane, x(to) - x(from) + 1, 7);
      g2.fillStyle = '#cb3915';
      dev.forEach((d, j) => {
        const f = first + j;
        if (f >= 0 && f <= total && Math.abs(d) > contract.tolerance + 1e-9) g2.fillRect(x(f) - Math.max(1, wide / 2), lane, Math.max(2, wide), 7);
      });
    }
    // Samples the selected cycle rests on, repeated in every loop.
    if (cut) for (const step of cut.steps) for (const [who, f] of [[step.from, step.i], [step.to, step.j]]) {
      if (who !== k) continue;
      g2.fillStyle = ink;
      for (let mark = f % N; mark <= total; mark += N) if ([...plants(k)].some(first => mark >= first && mark <= first + dev.length - 1)) g2.fillRect(x(mark) - 1, lane - 1.5, 2, 10);
    }
  }
  g2.strokeStyle = ink; g2.lineWidth = 1; rule(x(at), top - 5, x(at), gh - 1);
}

// --- Region --------------------------------------------------------------------
const pick = (blend, speed) => setQuery({blend, speed});
const plots = [createRegion($('box'), 'box', pick), createRegion($('band'), 'band', pick)];
function paintRegion() {
  const data = exp && answer ? (() => {
    const cuts = [], hard = limiting(), extra = picked !== null ? exp.map.cuts[picked] : null;
    if (hard) cuts.push({cut: hard, color: red});
    if (extra && extra !== hard) cuts.push({cut: extra, color: indigo});
    return {vertices: exp.map.vertices, box: exp.contract.speed, query, accepted: Boolean(answer.fit), range: answer.range, near: answer.near, cuts};
  })() : null;
  for (const region of plots) region.set(data);
}
function visit(t) {
  seek(t);
  if (matchMedia('(max-width: 880px)').matches) $('viewport').scrollIntoView({block: 'center'});
}
function hop(t) {
  const button = document.createElement('button');
  button.textContent = `${frameName(t)} ↗`;
  button.title = `Örnek ${t}’e git`;
  button.onclick = () => visit(t);
  return button;
}
// The cycles the compiler cut the search box with, and the steps of the one in
// view. A step bounds how far the root may travel between two samples.
function listCuts() {
  const list = $('cuts'), detail = $('cutSteps');
  list.replaceChildren(); detail.replaceChildren();
  if (!exp || !answer) return text('cutsNote', '');
  const {map, contract} = exp, hard = limiting(), view = chosen();
  text('cutsNote', map.cuts.length
    ? `Derleyici arama kutusunu ${map.cuts.length} döngüyle kesti. Her biri, birlikte sağlanamayan temas örneklerinden oluşur ve çokgenin bir kenarını ya da dışında kalan bir doğruyu verir. Birini seçince dayandığı örnekler aşağıda ve zaman çizgisinde işaretlenir.`
    : 'Derleyici arama kutusunu hiç kesmedi: kutunun tamamı kabul ediliyor.');
  map.cuts.forEach((cut, i) => {
    const button = document.createElement('button'), kind = kinds[kindOf(cut, contract)];
    button.textContent = `${i + 1} · ${kind[0]}`;
    button.title = kind[1];
    button.setAttribute('aria-pressed', cut === view);
    if (cut === hard) button.classList.add('limiting');
    button.onclick = () => { picked = picked === i || (picked === null && cut === hard) ? null : i; paintRegion(); listCuts(); plot(); };
    list.append(button);
  });
  if (!view) return;
  const slack = view.c + view.b * query.blend + view.v * query.speed, head = document.createElement('p'), items = document.createElement('ol');
  const kind = kinds[kindOf(view, contract)];
  head.append(`${view === hard ? 'Sorguyu sınırlayan döngü' : 'Seçili döngü'} · ${kind[0]}. ${kind[1]}. Bu sorguda `);
  const amount = document.createElement('b');
  amount.textContent = slack < 0 ? `${mm(-slack, 2)} mm eksik` : `${mm(slack, 2)} mm pay kalıyor`;
  if (slack < 0) amount.className = 'bad';
  head.append(amount, '.');
  const who = id => id < 0 ? 'Dikiş' : nameOf(contract.contacts[id].name);
  for (const step of view.steps) {
    const item = document.createElement('li'), note = document.createElement('small');
    note.textContent = step.distance > 0 ? `kök yolu ≤ ${mm(step.distance)} mm` : 'aynı kök örneği';
    item.append(who(step.from), ' ', hop(step.i), ' → ', who(step.to), ' ', hop(step.j), ' ', note);
    items.append(item);
  }
  detail.append(head, items);
}

// --- Result --------------------------------------------------------------------
function cost(label, value, tip, bad = false) {
  const dt = document.createElement('dt'), dd = document.createElement('dd');
  dt.textContent = label; dd.textContent = value;
  if (tip) dt.title = tip;
  if (bad) dd.className = 'bad';
  $('costs').append(dt, dd);
}
function action(label, value, run) {
  const button = document.createElement('button'), mark = document.createElement('b');
  mark.textContent = `${value} ↗`; button.append(label, mark);
  button.onclick = run;
  $('proof').append(button);
}
function report() {
  $('costs').replaceChildren(); $('proof').replaceChildren();
  const body = $('contacts').tBodies[0];
  body.replaceChildren();
  const radius = $('radius');
  radius.className = '';
  for (const id of ['aState', 'aNote', 'bState', 'bNote', 'stamp', 'units', 'explain', 'paceNote', 'witnessNote', 'tag', 'regionTag']) text(id, '');
  $('stamp').classList.remove('bad'); $('bState').className = 'reading'; $('bNote').className = 'sub';
  $('exportRoot').disabled = !answer?.fit;
  $('exportRegion').disabled = !exp;
  $('cycleKey').hidden = !chosen();
  if (!exp || !answer) {
    text('verdict', 'Sözleşme okunamadı');
    text('radius', '—'); radius.className = 'bad';
    text('explain', failure ? `${failure.message} Sözleşmeyi JSON düğmesiyle düzeltin ya da Sıfırla’ya basın.` : '');
    text('solveTime', '');
    return;
  }
  const {contract, map, clip, ms} = exp, {fit, why, best, before, after, used, range, near, pace, fine, gap, blend, speed, verified} = answer;
  const e = contract.tolerance, limit = `${local(e * 1000)} mm`;
  text('tag', `anatomi ${fmt(blend, 2)} · ${mps(speed)}`);
  text('regionTag', map.vertices.length ? `${map.vertices.length} köşe · ${map.cuts.length} döngü` : 'boş');
  text('solveTime', `derleme ${fmt(ms, ms < 10 ? 1 : 0)} ms`);
  $('solveTime').title = 'Bölgenin tamamını derleme süresi; sorgular yeniden çözmez';
  text('aState', `±${mm(before.half)} mm kayma`);
  text('aNote', `kök sabit ${mps(speed)}`);
  text('legendB', fit ? 'B' : 'B · reddedildi');
  $('legendB').classList.toggle('refused', !fit);
  if (fit) {
    const ok = verified;
    text('verdict', ok ? 'Kabul edildi' : 'Kabul edildi · ölçüm doğrulamadı');
    text('radius', `${mm(before.half)} → ${mm(after.half)} mm`);
    if (!ok) radius.className = 'partial';
    text('units', 'ileri kayma · en kötü temas, yarı aralık');
    text('explain', `Kök sabit hızla ilerlerken en kötü temas, kendisine en iyi uyan sabit noktanın çevresinde ±${mm(before.half)} mm kayar. Derlenen kök aynı pozlarla bunu ±${mm(after.half)} mm’ye indirir` +
      `${after.half > 0 ? `: ${fmt(before.half / after.half, 1)} kat` : ''}. Sözleşme ±${limit} istiyordu; kök, payının ${mm(used.offset)} / ${local(contract.offset * 1000)} mm’sini kullanır.` +
      (ok ? '' : ' Ancak çizilen konumlardaki ölçüm sözleşme sınırlarından birini aşıyor; bu yanıt doğrulanmış sayılmaz.'));
    text('bState', `±${mm(after.half)} mm kayma`);
    text('bNote', `kök düzeltmesi en çok ${mm(used.offset)} mm`);
    text('stamp', `Kabul · ±${mm(before.half)} → ±${mm(after.half)} mm`);
  } else {
    text('verdict', 'Reddedildi');
    text('radius', 'Kök düzeltmesi yok'); radius.className = 'bad';
    $('bState').className = 'reading bad'; $('bNote').className = 'sub bad';
    text('bState', 'Reddedildi');
    $('stamp').classList.add('bad');
    if (why.reason === 'domain' || !best) {
      text('units', 'sorgu arama kutusunun dışında');
      text('explain', `Bu sorgu, sözleşmenin aradığı ${fmt(contract.speed[0], 2)}–${fmt(contract.speed[1], 2)} m/s kutusunun ya da 0–1 anatomi aralığının dışında; derleyici burada yanıt vermez.`);
      text('stamp', 'Reddedildi · arama kutusunun dışında');
    } else {
      const kind = kinds[kindOf(why.cut, contract)];
      text('units', `sabit hızda ±${mm(before.half)} mm · sınır ±${limit}`);
      text('explain', `Bu anatomi ve hızda, payı ${local(contract.offset * 1000)} mm’yi ve hızı ${local(contract.rate)} m/s’yi aşmayan hiçbir döngüsel kök, bütün temas örneklerini ±${limit} içinde tutamaz. ` +
        `Sınırlayan döngü: ${kind[0]}, ${mm(why.deficit, 2)} mm eksik. Bu noktada erişilebilen en küçük tolerans ${mm(best.tolerance, 2)} mm’dir. ` +
        `B’de çizilen, o en küçük sapmalı köktür (±${mm(after.half)} mm); sözleşmeyi karşılamaz.`);
      text('bNote', `en iyi kök ±${mm(after.half)} mm > ${limit}`);
      text('stamp', `Reddedildi · B’deki kök sözleşmeyi karşılamaz (±${mm(after.half)} mm > ${limit})`);
    }
    if (near?.anatomy) action('En yakın kabul edilen anatomi', `${fmt(near.blend, 2)} · ${mps(near.speed)}`, () => setQuery(near));
    else if (near) action('En yakın kabul edilen hız', mps(near.speed), () => setQuery(near));
    else { const none = document.createElement('p'); none.textContent = 'Bu sözleşmede kabul edilen hiçbir (anatomi, hız) çifti yok.'; $('proof').append(none); }
    // A different playback rate is only calculated, never applied here.
    if (why.reason === 'cycle') text('paceNote', pace
      ? `Hızı korumak için klibi ${fmt(pace.playback, 3)}× oynatın: döngü ${fmt(pace.duration, 3)} s sürer ve ${mps(speed)} bu anatomide kabul edilir (uygun aralık ${fmt(pace.range[0], 3)}–${fmt(pace.range[1], 3)}×). Yalnız hesaptır; bu ekranda uygulanmaz ve 1× sözleşmesi bu hızı reddetmeyi sürdürür.`
      : `Oynatma hızını değiştirmek de kurtarmıyor: ${local(playback[0])}× ile ${local(playback[1])}× arasında hiçbir hız, bu anatomide ${mps(speed)} için kabul edilmiyor.`);
  }
  cost('Bu anatomide kabul edilen hızlar', range ? `${fmt(range[0], 3)} – ${fmt(range[1], 3)} m/s` : 'yok',
    'Bölgenin bu anatomideki dikey kesiti: yeniden çözmeden okunur', !range);
  if (best) cost('Bu noktada en küçük tolerans', `${mm(best.tolerance, 2)} mm`,
    'Aynı kök sınırlarıyla bu sorguda erişilebilen en küçük tolerans; derleyicinin ayrı, tam bir çözümüdür. Sözleşmenin toleransından büyükse sorgu reddedilir', best.tolerance > e + 1e-12);
  if (used) {
    cost(fit ? 'Kök payı · kullanılan / B' : 'Kök payı · çizilen kök / B', `${mm(used.offset)} / ${local(contract.offset * 1000)} mm`, 'Kök düzeltmesinin dikişteki sıfıra göre en büyük büyüklüğü', used.offset > contract.offset + 1e-9);
    cost(fit ? 'Kök hızı · kullanılan / U' : 'Kök hızı · çizilen kök / U', `${fmt(used.rate, 3)} / ${local(contract.rate)} m/s`, 'Kök düzeltmesinin iki örnek arasındaki en büyük değişim hızı, dikiş dahil', used.rate > contract.rate + 1e-9);
  }
  // Contact witness: slide per contact under each root, and where it peaks.
  const row = (name, a, b, tail, cls) => {
    const tr = body.insertRow(), th = document.createElement('th');
    th.scope = 'row'; th.textContent = name;
    if (cls) tr.className = cls;
    tr.append(th);
    for (const value of [a, b]) {
      const td = tr.insertCell();
      td.textContent = value === null ? '—' : mm(value);
      if (value === null) td.className = 'none'; else if (value > e + 1e-9) td.className = 'bad';
    }
    tr.insertCell().append(tail ?? '');
    return tr;
  };
  contract.contacts.forEach(({name}, k) => {
    const a = before.contacts[k], b = after?.contacts[k];
    row(nameOf(name), a.half, b ? b.half : null, hop((inspected && b ? b : a).frame)).title =
      `${nameOf(name)}: ${contract.contacts[k].x.length} örnek, ${contract.contacts[k].start}. kareden başlar`;
  });
  row('En kötü temas', before.half, after ? after.half : null, `sınır ${limit}`, 'strict');
  if (fine) row('Ara pozlar · 8×', fine.before, fine.after, 'güvence dışı', 'info').title =
    'Her iki örnek arasına 8 ara poz konarak ölçülen yarı aralık. Sözleşme yalnız örnek karelerini kapsar';
  text('witnessNote', (fit ? '' : 'B sütunu reddedilen sorgunun en küçük sapmalı köküdür, kabul edilmiş bir yanıt değildir. ') +
    (clip ? `Konumlar çizilen iskeletin ileri kinematiğinden okunur; sözleşmenin anatomiye göre doğrusal karışımından en büyük farkı ${gap < 1e-12 ? '10⁻¹² m’nin altında' : `${gap.toExponential(1).replace('.', ',')} m`}.`
      : 'Bu sözleşmenin arkasında iskelet yok; konumlar sözleşmedeki örneklerin anatomiye göre doğrusal karışımıdır.'));
}

// --- Controls ------------------------------------------------------------------
for (const example of examples) $('examples').add(new Option(example.name, example.id));
for (const q of quantities) $('quantity').add(new Option(q.name, q.key));
const sameContract = (a, b) => format(a) === format(b);
function sync() {
  const {tolerance, offset, rate, speed: [low, high]} = source, cut = exp?.cut ?? null;
  $('examples').value = examples.find(e => sameContract(e.contract, source) && Math.abs(e.query.blend - query.blend) < 1e-9 && Math.abs(e.query.speed - query.speed) < 1e-9)?.id ?? '';
  $('blend').value = query.blend; $('blendValue').value = fmt(query.blend, 2);
  $('blend').setAttribute('aria-valuetext', `${fmt(query.blend, 2)}; 0 kısa iskelet, 1 uzun iskelet`);
  $('speed').min = low; $('speed').max = high;
  $('speed').value = query.speed; $('speedValue').value = mps(query.speed);
  $('tolerance').value = tolerance * 1000; $('toleranceValue').value = `${local(+(tolerance * 1000).toFixed(3))} mm`;
  $('offset').value = offset * 1000; $('offsetValue').value = `${local(+(offset * 1000).toFixed(3))} mm`;
  $('rate').value = rate; $('rateValue').value = `${local(+rate.toFixed(4))} m/s`;
  $('cut').disabled = cut === null;
  $('cut').max = gait.frames - 1;
  $('cut').value = cut ?? 0; $('cutValue').value = cut === null ? '—' : `kare ${cut}`;
  text('inputTag', exp ? `${source.frames} kare · ${local(source.duration)} s` : '');
  text('inputNote', !exp ? '' : cut === null
    ? 'Bu sözleşme yerleşik yürüyüşün örnekleriyle uyuşmuyor: iskelet çizilmez, döngü kesimi değiştirilemez; yalnız işaretler izlenir. Üç bütçe yine değiştirilebilir.'
    : 'Her değişiklik bölgenin tamamını yeniden derler. Döngü kesimi hareketi değil, yalnız dikişin yerini değiştirir: aynı yürüyüş, aynı bütçeyle çok farklı bir bölge verebilir.');
  text('rigNote', cut === null ? 'Açık olan sözleşmenin arkasında iskelet yoktur. Uydurma bir beden çizilmez: her temas, zeminde kendi şeridinde ilerleyen bir işaret olarak gösterilir.'
    : `Buradaki yürüyüş sentetiktir ve gerçeği bilinir: kısa iskelette topuk ve burun işaretleri dünyada tam yerinde duracak biçimde yazılmış, kökün düzgün olmayan ilerleyişi (en çok ±${mm(amplitude(), 0)} mm) sonradan çıkarılmıştır. Uzun iskelet aynı eklem açılarını ${local(gait.reach)} kat uzun bacak ve ayakla oynatır. Kısa iskelet ${gait.frames} karede ${local(gait.stride)} m yol alır.`);
  for (const id of ['joints', 'feet']) $(id).disabled = cut === null;
  pressed('slotA', inspected === 0); pressed('slotB', inspected === 1);
  pressed('side', stage.show.side); pressed('overlap', !stage.show.side);
}
// Half the peak-to-peak of the authored, shared nonlinear hip travel.
function amplitude() {
  let low = Infinity, high = -Infinity;
  for (let i = 0; i < 360; i++) { const n = gait.drift(i / 360); low = Math.min(low, n); high = Math.max(high, n); }
  return (high - low) / 2;
}
function refresh() {
  document.body.dataset.state = exp ? 'ready' : 'error';
  answer = exp ? ask(exp, query.blend, query.speed) : null;
  sync();
  notice(!exp ? 'Sözleşme derlenemedi' : exp.cut === null ? 'İskelet yok · yalnız sözleşmedeki işaretler çizilir' : '', !exp);
  stage.set(exp ? sceneOf() : null);
  $('scrub').max = last();
  paintRegion(); listCuts(); report();
  if (exp) showFrame(); else plot();
}
// Compile a contract and ask the query again. A new clock restarts the timeline.
function apply(contract, next = query) {
  const timing = exp && [exp.N, exp.T].join();
  source = contract; picked = null;
  try { exp = open(contract); exp.extent = extentOf(exp); failure = null; }
  catch (err) { pause(); exp = null; failure = err; }
  query = bounded(next);
  if (exp && [exp.N, exp.T].join() !== timing) { pause(); frame = 0; }
  refresh();
}
function setQuery(next) {
  query = bounded(next);
  if (exp) refresh();
}
const vary = change => apply({...source, ...change});
$('examples').onchange = e => {
  const example = examples.find(item => item.id === e.target.value);
  apply(example.contract, example.query);
};
$('blend').oninput = e => setQuery({...query, blend: e.target.valueAsNumber});
$('speed').oninput = e => setQuery({...query, speed: e.target.valueAsNumber});
$('tolerance').oninput = e => vary({tolerance: e.target.valueAsNumber / 1000});
$('offset').oninput = e => vary({offset: e.target.valueAsNumber / 1000});
$('rate').oninput = e => vary({rate: e.target.valueAsNumber});
$('cut').oninput = e => {
  const {speed, tolerance, offset, rate} = source;
  apply(gait.contractOf({cut: e.target.valueAsNumber, speed, tolerance, offset, rate}));
};
$('quantity').onchange = e => { quantity = quantities.find(q => q.key === e.target.value); plot(); };
function inspect(slot) {
  inspected = slot; sync(); report(); showFrame();
}
$('slotA').onclick = () => inspect(0); $('slotB').onclick = () => inspect(1);
$('aReading').onclick = () => inspect(0); $('bReading').onclick = () => inspect(1);
for (const key of ['joints', 'marks', 'trails']) {
  $(key).onclick = () => { stage.show[key] = !stage.show[key]; pressed(key, stage.show[key]); stage.reframe(); };
}
$('feet').onclick = () => { stage.show.feet = !stage.show.feet; pressed('feet', stage.show.feet); stage.view.zoom = 1; stage.reframe(); };
function layout(side) {
  stage.show.side = side; sync(); stage.reframe();
}
$('side').onclick = () => layout(true); $('overlap').onclick = () => layout(false);
stage.onview = () => {
  const {yaw, pitch} = stage.view;
  $('camera').value = Object.keys(angles).find(key => angles[key][0] === yaw && angles[key][1] === pitch) ?? 'free';
};
$('camera').onchange = e => stage.orbit(...angles[e.target.value]);
$('home').onclick = () => { stage.show.feet = false; pressed('feet', false); stage.view.zoom = 1; stage.orbit(...angles.quarter); };
if (!stage.webgl) text('cameraTip', 'WebGL 2 yok · Çizgi görünümü');

// --- Contract documents ----------------------------------------------------------
function parse(sourceText) {
  let data;
  try { data = JSON.parse(sourceText); }
  catch { throw new Error('JSON okunamadı. Tırnakları, virgülleri ve parantezleri kontrol edin.'); }
  return checked(data);
}
const dialog = $('editor');
$('data').oninput = () => { text('invalid', ''); text('storage', ''); };
$('json').onclick = () => {
  pause();
  $('data').value = format(source); $('data').scrollTop = 0;
  text('invalid', ''); text('storage', '');
  dialog.showModal();
};
$('closeEditor').onclick = () => dialog.close();
$('apply').onclick = () => {
  try {
    const next = parse($('data').value);
    open(next); // the compiler has the last word on validity
    apply(next);
    dialog.close();
  } catch (err) { text('invalid', err.message); }
};
$('import').onclick = () => $('file').click();
$('file').onchange = async () => {
  const [file] = $('file').files;
  $('file').value = '';
  if (!file) return;
  try {
    if (file.size > 8 * 1024 * 1024) throw new Error('Dosya 8 MB sınırını aşıyor.');
    const next = parse(await file.text());
    $('data').value = format(next); $('data').scrollTop = 0;
    text('invalid', '');
    text('storage', `${file.name} okundu: ${next.contacts.length} temas, ${next.frames} kare. Uygulanınca derlenir.`);
  } catch (err) { text('storage', ''); text('invalid', err.message); }
};
$('download').onclick = () => {
  try {
    download('motion-stride-contract.json', format(parse($('data').value)));
    text('storage', 'Sözleşme indirildi.');
  } catch (err) { text('invalid', err.message); }
};
$('exportRegion').onclick = () => {
  if (!exp) return;
  download('motion-stride-region.json', JSON.stringify(regionDocument(exp)));
  text('storage', `Ekrandaki sözleşmenin bölgesi indirildi: ${exp.map.vertices.length} köşe, ${exp.map.cuts.length} döngü.`);
};
// Only an accepted query has a root worth playing.
$('exportRoot').onclick = () => {
  if (!exp || !answer?.fit) return;
  download('motion-stride-root.json', JSON.stringify(rootDocument(exp, answer), null, 1));
  text('storage', `Kök örnekleri indirildi: anatomi ${fmt(query.blend, 2)}, ${mps(query.speed)}, ${exp.N + 1} örnek.`);
};

// --- Measured data: heel-to-toe roll -------------------------------------------
// A separate, small disclosure. Nothing of it is drawn on the synthetic stage.
const rollBox = $('rollDialog');
let roll = null;
$('roll').onclick = async () => {
  pause();
  rollBox.showModal();
  if (roll) return;
  try {
    const {openRoll} = await import('./rolling.mjs');
    roll = await openRoll($('rollBody'));
  } catch (err) {
    text('rollStatus', `Veri yüklenemedi: ${err.message}`);
    $('rollStatus').className = 'bad';
  }
};
$('closeRoll').onclick = () => rollBox.close();

function defaults() {
  inspected = 1; quantity = quantities[0]; picked = null; frame = 0;
  $('quantity').value = quantity.key; $('tempo').value = '0.5';
  for (const key of ['joints', 'marks', 'trails']) { stage.show[key] = true; pressed(key, true); }
  // Two bodies side by side are too small to read on a phone: there the
  // inspected one is drawn alone, with the other as a shade.
  stage.show.side = !narrow.matches;
  stage.show.feet = false; pressed('feet', false);
}
$('reset').onclick = () => {
  pause(); defaults();
  stage.view.zoom = 1; stage.orbit(...angles.quarter);
  const url = new URL(location.href);
  for (const key of ['example', 'blend', 'speed']) url.searchParams.delete(key);
  if (url.href !== location.href) history.replaceState(null, '', url);
  apply(examples[0].contract, examples[0].query);
};

const observer = new ResizeObserver(() => { stage.resize(); resizeGraph(); for (const region of plots) region.resize(); });
for (const node of [$('viewport'), graph, $('box'), $('band')]) observer.observe(node);
// `?example=<id>` opens a preset; `?blend=<0…1>` and `?speed=<m/s>` move its query.
const params = new URLSearchParams(location.search), wanted = params.get('example');
defaults();
{
  const opening = examples.find(example => example.id === wanted) ?? examples[0];
  const number = key => params.has(key) && Number.isFinite(Number(params.get(key))) ? {[key]: Number(params.get(key))} : null;
  apply(opening.contract, {...opening.query, ...number('blend'), ...number('speed')});
  if (wanted !== null && opening.id !== wanted) notice(`Bilinmeyen örnek: ${wanted}. Varsayılan açıldı.`, true);
}
