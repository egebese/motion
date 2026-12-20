// Page wiring of the ground lab: one clock, one take, two halves.
// Every number shown is read from the take the engine prepared or from
// results.json as published; this file formats and compares, it never scores.
import {createStage, viewNames, HOLD_MM} from './stage.mjs';
import {showCorpus} from './corpus.mjs';
import {methods, names, contacts, mm, count, percent, contactName, escape, score, TIE} from './format.mjs';
import {propNames} from './props.mjs';

const $ = id => document.getElementById(id);
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const FRAME = 1 / 60, STRESS = 1.12, controls = ['raw', 'root', 'ik'];
const query = new URLSearchParams(location.search);
const among = (value, list, fallback) => list.includes(value) ? value : fallback;
const state = {
  move: query.get('move') || 'caution',
  vs: among(query.get('vs'), controls, 'raw'),
  // true: Motion Ground finds the contacts; false: it is given the labels; null: not asked, decided by the report.
  auto: {1: true, 0: false}[query.get('auto')] ?? null,
  travel: query.get('travel') === 'stress' ? STRESS : 1,
  view: among(query.get('view'), viewNames, 'body'),
  split: among(query.get('split'), ['auto', 'cols', 'rows'], 'auto'),
  rate: among(Number(query.get('rate')), [1, .25, .1], 1),
  playing: !still && query.get('paused') !== '1',
  time: Math.max(0, Number(query.get('t')) || 0),
  genre: query.get('genre') || 'All', q: query.get('q') || '', order: among(query.get('order'), ['genre', 'slide'], 'genre'),
  show: {pins: query.get('marks') !== '0', trails: query.get('marks') !== '0', tags: query.get('marks') !== '0', bones: query.get('bones') === '1', props: query.get('props') !== '0'},
};

const host = $('stage'), stage = createStage(host, $('scene'), $('pad'));
const halves = [$('left'), $('right')].map(node => ({node, box: node.querySelector('.score'), tags: [...node.querySelectorAll('.tag')]}));
const blank = () => ({1: new Map(), [STRESS]: new Map()});
const sheets = {labelled: blank(), auto: blank()}, cache = new Map(), byId = new Map();
let lab = null, engine = null, take = null, info = {run: 1, step: FRAME, laps: 1, distance: 0}, corpus = null, legacy = null;
let settle = 2, last = performance.now(), scrubbing = false, seen = true, ticket = 0, liveAt = 0, liveKey = '', shown = [];

stage.setSplit(state.split);
stage.show(state.show);
stage.frame(0);

const mode = () => state.auto ? 'auto' : 'labelled';
const row = id => sheets[mode()][state.travel].get(id);
/** The published Motion Ground figures of the same take with the other source of contacts. */
const counterpart = id => sheets[state.auto ? 'labelled' : 'auto'][state.travel].get(id)?.ground;
const travelWord = () => state.travel === 1 ? 'authored travel' : '+12% world travel';

function press(group, key, value) {
  for (const button of group.querySelectorAll(`button[data-${key}]`)) button.setAttribute('aria-pressed', String(button.dataset[key] === String(value)));
}

function share() {
  const next = new URLSearchParams({move: state.move, auto: state.auto ? '1' : '0'});
  if (state.vs !== 'raw') next.set('vs', state.vs);
  if (state.travel !== 1) next.set('travel', 'stress');
  if (state.view !== 'body') next.set('view', state.view);
  if (state.split !== 'auto') next.set('split', state.split);
  if (state.rate !== 1) next.set('rate', String(state.rate));
  if (state.genre !== 'All') next.set('genre', state.genre);
  if (state.q) next.set('q', state.q);
  if (state.order !== 'genre') next.set('order', state.order);
  if (!state.show.pins) next.set('marks', '0');
  if (state.show.bones) next.set('bones', '1');
  if (!state.show.props) next.set('props', '0');
  history.replaceState(null, '', `?${next}${location.hash}`);
}

// ── Movement library ───────────────────────────────────────────────────────

const haystack = new Map();
const hay = move => haystack.get(move.id) ?? haystack.set(move.id, `${move.title} ${move.family} ${move.genre} ${move.description} ${move.prop ?? ''} ${move.loop ? 'loop' : 'one-shot'}`.toLowerCase()).get(move.id);

function listed() {
  const words = state.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const list = lab.moves.filter(move => (state.genre === 'All' || move.genre === state.genre) && words.every(word => hay(move).includes(word)));
  if (state.order !== 'slide') return list;
  const raw = move => row(move.id) ? score(row(move.id).raw) : -1;
  return [...list].sort((a, b) => raw(b) - raw(a));
}

function option(move) {
  const r = row(move.id), on = move.id === state.move;
  let figure = '';
  if (r) {
    const a = score(r.raw), b = score(r.ground);
    figure = Math.abs(a - b) <= TIE
      ? `<span class="n tie" title="Raw and Motion Ground with ${contacts[mode()].plain} are within ${TIE} mm of each other at ${travelWord()}">tie · ${mm(Math.max(a, b))}</span>`
      : `<span class="n" title="Worst plant slide in mm at ${travelWord()}: raw, then Motion Ground with ${contacts[mode()].plain}"><i>${mm(a)}</i><b>${mm(b)}</b></span>`;
  }
  const held = r?.split === 'holdout' ? `<abbr title="${state.auto ? 'Held out in the original split, made for the labelled solver. Not blind evidence for automatic contacts.' : 'Held out: never used while tuning the solver'}">H</abbr>` : '';
  return `<button type="button" role="option" id="m-${escape(move.id)}" data-id="${escape(move.id)}" aria-selected="${on}" tabindex="${on ? 0 : -1}">
    <span class="t">${escape(move.title)}${held}</span>
    <span class="s">${escape(move.family)} · ${move.duration.toFixed(2)} s ${move.loop ? 'loop' : 'one-shot'}${move.prop && move.prop !== 'none' ? ` · ${escape(move.prop)}` : ''}</span>${figure}</button>`;
}

function renderLibrary() {
  if (!lab) return;
  shown = listed();
  const root = $('moves');
  if (state.order === 'slide') root.innerHTML = shown.map(option).join('');
  else {
    const groups = new Map();
    for (const move of shown) groups.set(move.genre, [...groups.get(move.genre) ?? [], move]);
    root.innerHTML = [...groups].map(([genre, list]) => `<div role="group" aria-label="${escape(genre)}"><p class="grp" aria-hidden="true">${escape(genre)}<span>${list.length}</span></p>${list.map(option).join('')}</div>`).join('');
  }
  $('none').hidden = shown.length > 0;
  $('count').textContent = shown.length === lab.moves.length ? `${lab.moves.length}` : `${shown.length} of ${lab.moves.length}`;
  press($('genres'), 'genre', state.genre);
  press($('order'), 'order', state.order);
  $('order').querySelector('[data-order=slide]').disabled = !sheets[mode()][1].size;
  if (!root.querySelector('[tabindex="0"]')) root.querySelector('button')?.setAttribute('tabindex', '0');
  position();
}

function position() {
  const at = shown.findIndex(move => move.id === state.move);
  $('place').textContent = at < 0 ? `${lab.moves.findIndex(move => move.id === state.move) + 1} / ${lab.moves.length}` : `${at + 1} / ${shown.length}`;
}

function markSelected(focus) {
  for (const button of $('moves').querySelectorAll('button[role=option]')) {
    const on = button.dataset.id === state.move;
    button.setAttribute('aria-selected', String(on));
    button.tabIndex = on ? 0 : -1;
    if (!on) continue;
    // Scroll the list, never the page.
    const list = $('moves'), top = button.offsetTop - 34, bottom = button.offsetTop + button.offsetHeight + 8;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
    if (focus) button.focus({preventScroll: true});
  }
  position();
}

/** Steps through the list as it is filtered and ordered right now. */
function neighbour(step, focus = false) {
  const list = shown.length ? shown : lab.moves, at = list.findIndex(move => move.id === state.move);
  const next = list[at < 0 ? 0 : (at + step + list.length) % list.length];
  if (next) select(next.id, {delay: 110, focus});
}

// ── Inspector ──────────────────────────────────────────────────────────────

function describe() {
  const move = byId.get(state.move), r = row(move.id), here = take?.move.id === move.id && !!take.detection === state.auto;
  $('moveKind').textContent = `${move.genre} · ${move.family}`;
  $('moveTitle').textContent = move.title;
  $('moveText').textContent = move.description;
  const facts = [['Clip', `${move.duration.toFixed(2)} s ${move.loop ? 'loop' : 'one-shot'}`]];
  if (here) {
    const metres = info.distance;
    facts.push(['World travel', metres < .01 ? 'in place' : move.loop ? `${(metres / move.duration).toFixed(2)} m/s` : `${metres.toFixed(2)} m`]);
    facts.push(['Authored plants', `${count(take.metrics.raw.contacts)}${move.loop ? ' per loop' : ''}`]);
  }
  facts.push(['Prop', propNames[move.prop] ?? 'None']);
  if (r?.split) facts.push([state.auto ? 'Original split' : 'Partition', r.split === 'holdout' ? 'Held out' : 'Development']);
  if (Number.isFinite(r?.maxRootMm)) facts.push(['Largest root shift', `${mm(r.maxRootMm)} mm`]);
  if (Number.isFinite(r?.maxLengthMm)) facts.push(['Bone length change', `${mm(r.maxLengthMm)} mm`]);
  $('facts').innerHTML = facts.map(([name, value]) => `<div><dt>${name}</dt><dd>${escape(value)}</dd></div>`).join('');
  $('export').disabled = !engine?.downloadPair || !here;
  history11(move);
}

function ledger() {
  const twin = counterpart(take.move.id), to = state.auto ? 'labelled' : 'auto';
  const top = Math.max(...methods.map(key => score(take.metrics[key])), twin ? score(twin) : 0, 1e-9);
  const cells = (m, value) => `<td class="main"><b>${mm(value)}</b><i style="--f:${(value / top).toFixed(4)}"></i></td>
      <td>${mm(m.slipMm)}</td><td>${mm(m.denseHeightMm ?? m.heightMm)}</td><td>${count(m.clamped)}</td></tr>`;
  const rows = methods.map(key => {
    const m = take.metrics[key], value = score(m);
    const who = key === 'ground'
      ? `<span class="who2" title="${escape(contacts[mode()].how)}">Motion Ground<small>${contacts[mode()].name.toLowerCase()} · right half</small></span>`
      : `<button type="button" data-vs="${key}" aria-pressed="${key === state.vs}" title="${escape(names[key].how)}">${names[key].name}<small>${key === state.vs ? 'left half' : 'show on the left'}</small></button>`;
    return `<tr class="${key}${value <= HOLD_MM ? ' held' : ''}"><th scope="row">${who}</th>${cells(m, value)}`;
  });
  // The same take with the other source of contacts, from the published sheet, so the two can be read together.
  if (twin) rows.push(`<tr class="twin${score(twin) <= HOLD_MM ? ' held' : ''}"><th scope="row"><button type="button" data-contacts="${to}" aria-pressed="false" title="${escape(contacts[to].how)} These figures are the published row of this take; choose it to solve it here and show it on the right.">Motion Ground<small>${contacts[to].name.toLowerCase()} · published row</small></button></th>${cells(twin, score(twin))}`);
  $('metrics').innerHTML = rows.join('');
}

// What the detector marked on this take, counted against the author's labels.
function detection() {
  const d = take.detection;
  $('detection').hidden = !d;
  $('fair').textContent = d
    ? 'Root only and IK only are given the author’s contact labels; Motion Ground is not. Every row is measured on the same authored plants, including any the detector missed.'
    : 'All three corrections are given the same authored contact labels and are measured on them.';
  $('pinKey').textContent = d ? 'Pin: an authored plant, also where the detector missed it' : 'Pin: where the plant is anchored';
  if (!d) return;
  $('detected').innerHTML = [
    ['Recall', percent(d.recall), 'Share of the limb-samples the author marked as planted that the detector marked too'],
    ['Precision', percent(d.precision), 'Share of the limb-samples the detector marked as planted that the author marked too'],
    ['Matched', count(d.tp), 'Limb-samples marked by both'],
    ['Missed', count(d.fn), 'Limb-samples the author marked and the detector did not'],
    ['Extra', count(d.fp), 'Limb-samples the detector marked and the author did not'],
    ['Detected spans', count(d.spans), 'Separate plants the detector reported, over all limbs'],
  ].map(([name, value, title]) => `<div title="${title}"><dt>${name}</dt><dd>${value}</dd></div>`).join('');
}

// The three clips of Study 11 are in the library unchanged; their old result
// is read from that study's published sheet, never retyped here.
async function history11(move) {
  const box = $('history');
  box.hidden = !move.clip;
  if (!move.clip) return;
  const link = `../11-escort/?clip=${encodeURIComponent(move.clip)}&v=${move.speed}&tempo=standard&vs=raw`;
  const now = take?.move.id === move.id ? ` Here, at ${travelWord()}${take.detection ? ' and with automatic contacts' : ''}: <b>${mm(score(take.metrics.raw))} → ${mm(score(take.metrics.ground))} mm</b> in the whole ground plane.` : '';
  const frame = text => `<p class="eyebrow">Same clip in Study 11</p><p>${text}${now} Motion Ground may turn the limbs; Study 11 could not. Read this as a different contract with more freedom, not a like-for-like win.</p><a href="${link}">Open it in Study 11 <small>archived, Turkish</small></a>`;
  box.innerHTML = frame('Study 11 kept every joint angle: it chose one tempo and a body shift of at most 30 mm, and accepted a plant that stayed within <b>10 mm</b>, measured forwards only.');
  try {
    legacy ??= fetch('../11-escort/results.json').then(response => response.ok ? response.json() : Promise.reject(new Error(String(response.status))));
    const old = (await legacy).rows.filter(r => r.id === move.clip && r.profile === 'standard').sort((a, b) => Math.abs(a.velocity - move.speed) - Math.abs(b.velocity - move.speed))[0];
    if (!old || byId.get(state.move) !== move) return;
    box.innerHTML = frame(`Study 11 kept every joint angle: it chose one tempo and a body shift of at most 30 mm. Its nearest published row, ${old.velocity.toFixed(3)} m/s, slid <b>${mm(old.raw.slipMm)} mm</b> at fixed tempo and <b>${mm(old.motion.slipMm)} mm</b> with Motion Stride, measured forwards only against a 10 mm limit.`);
  } catch { /* The sentence without the old figures stays. */ }
}

// With automatic contacts the sentence always says who was given labels, and
// never calls a slide that is still there "already planted".
function verdictAuto(A, B, name, where, clamped) {
  const d = take.detection, twin = counterpart(take.move.id), raw = state.vs === 'raw';
  const missed = d.fn ? `${count(d.fn)} authored limb-samples were missed` : 'no authored limb-sample was missed';
  const extra = d.fp ? `${count(d.fp)} were marked that the author did not mark` : 'none was marked that the author did not mark';
  let text = ` The detector reached ${percent(d.recall)} recall and ${percent(d.precision)} precision on this take: ${missed}, ${extra}.`;
  if (twin && B - score(twin) > TIE) text += ` Given the labels, Motion Ground’s published figure for this take is ${mm(score(twin))} mm.`;
  if (Math.abs(A - B) <= TIE) {
    const within = `${mm(Math.max(A, B))} mm`;
    if (!raw) return `<b>Tie${where}.</b> ${name}, given the author’s labels, and Motion Ground, given none, both keep the worst authored plant to ${within}.${text}`;
    if (A <= HOLD_MM) return `<b>Tie${where}: this source is already planted.</b> Raw and Motion Ground with automatic contacts both keep the worst authored plant to ${within}.${text}`;
    return `<b>Tie${where}: the automatic repair changed nothing measurable.</b> The worst authored plant slides ${within} before and after.${text}`;
  }
  if (B < A) {
    const head = raw ? `Worst authored plant ${mm(A)} mm → ${mm(B)} mm${where}, with no contact labels given.` : `Motion Ground without labels ${mm(B)} mm, ${name} with the author’s labels ${mm(A)} mm${where}.`;
    return `<b>${head}</b>${text} ${clamped ? `${count(clamped)} chain-frames reached a correction limit.` : 'No correction limit was reached.'}`;
  }
  const head = raw ? `The automatic repair is worse than the raw clip here${where}: ${mm(A)} mm raw, ${mm(B)} mm after.` : `${name}, given the author’s labels, holds better here${where}: ${mm(A)} mm against ${mm(B)} mm for Motion Ground without labels.`;
  return `<b>${head}</b>${text}`;
}

function verdict() {
  const a = take.metrics[state.vs], b = take.metrics.ground, A = score(a), B = score(b), name = names[state.vs].name;
  const where = state.travel === 1 ? '' : ' at +12% world travel';
  if (take.detection) return verdictAuto(A, B, name, where, b.clamped);
  if (Math.abs(A - B) <= TIE) {
    const within = `${mm(Math.max(A, B))} mm`;
    if (state.vs !== 'raw') return `<b>Tie${where}.</b> ${name} and Motion Ground both keep the worst plant to ${within}. On this take the simpler control is enough.`;
    return `<b>Tie${where}: this source is already planted.</b> Raw and Motion Ground both keep the worst plant to ${within}.${state.travel === 1 ? ' Switch world travel to +12% to give the solver something to correct.' : ''}`;
  }
  if (B < A) return `<b>Worst plant slide ${mm(A)} mm → ${mm(B)} mm${where}.</b> Same source poses, same world travel, same clock. ${b.clamped ? `${count(b.clamped)} chain-frames reached a correction limit.` : 'No correction limit was reached.'}`;
  return `<b>${name} holds better here${where}: ${mm(A)} mm against ${mm(B)} mm for Motion Ground.</b>`;
}

function scores() {
  const pair = [take.metrics[state.vs], take.metrics.ground], top = Math.max(score(pair[0]), score(pair[1]), 12) * 1.04;
  halves.forEach(({node, box}, i) => {
    const value = score(pair[i]);
    box.hidden = false;
    node.classList.toggle('held', value <= HOLD_MM);
    box.querySelector('strong').textContent = mm(value);
    box.querySelector('.meter b').style.width = `${Math.min(100, value / top * 100)}%`;
    box.querySelector('.meter u').style.left = `${10 / top * 100}%`;
    box.querySelector('.cap').textContent = i && take.detection ? 'worst authored-plant slide, solved without labels' : 'worst plant slide, sub-frames included';
    box.querySelector('.fine').textContent = `stored samples ${mm(pair[i].slipMm)} · height ${mm(pair[i].denseHeightMm ?? pair[i].heightMm)} mm`;
  });
  $('leftHow').textContent = `Left half, ${names[state.vs].plain}: ${names[state.vs].how}`;
  $('left').setAttribute('aria-label', `Comparison: ${names[state.vs].name}`);
  $('right').setAttribute('aria-label', `Motion Ground, Rust, ${contacts[mode()].plain}`);
  $('verdict').innerHTML = verdict();
  press($('versus'), 'versus', state.vs);
  ledger();
  detection();
}

// ── Opening a take ─────────────────────────────────────────────────────────

function select(id, {delay = 0, focus = false} = {}) {
  if (!byId.has(id)) return;
  state.move = id;
  markSelected(focus);
  describe();
  request(delay);
}

// Preparing a take solves it four ways and can take a moment. The status is
// painted first; arrow-key browsing only solves where it comes to rest.
function request(delay = 0) {
  const mine = ++ticket, move = byId.get(state.move);
  if (cache.has(`${move.id}|${state.travel}|${mode()}`)) return open();
  host.dataset.state = 'busy';
  $('status').textContent = state.auto ? `Finding the contacts of “${move.title}” and solving…` : `Solving “${move.title}”…`;
  setTimeout(() => requestAnimationFrame(() => setTimeout(() => { if (mine === ticket) open(); }, 0)), delay);
}

function open() {
  const move = byId.get(state.move), key = `${move.id}|${state.travel}|${mode()}`, first = !take;
  let next = cache.get(key);
  try {
    cache.delete(key);
    next ??= lab.open(move.id, state.travel, state.auto);
    // A labelled result must never be shown under the automatic heading.
    if (state.auto && !next.detection) throw new Error('the engine returned no automatic result; choose Labelled');
    cache.set(key, next);
    // A prepared take holds its own tracks and skeleton, a few megabytes each.
    if (cache.size > 6) cache.delete(cache.keys().next().value);
    info = stage.load(next, [state.vs, 'ground']);
  } catch (error) {
    host.dataset.state = 'error';
    $('status').textContent = `Could not prepare “${move.title}”: ${error.message}`;
    console.error(error);
    return;
  }
  take = next;
  host.dataset.state = 'ready';
  $('status').textContent = '';
  if (first && still && !query.has('t')) state.time = .35 * take.duration;
  state.time = first || !state.playing ? Math.min(state.time, info.run - FRAME) : 0;
  $('scrub').max = info.run;
  scores();
  describe();
  clock();
  share();
  document.dispatchEvent(new CustomEvent('ground:take', {detail: {id: move.id, travel: state.travel, auto: state.auto}}));
  settle = 45;
}

function go(patch) {
  const differs = key => patch[key] !== undefined && patch[key] !== state[key];
  // The figures in the list belong to one travel and one source of contacts.
  const relist = differs('travel') || differs('auto'), reopen = relist || differs('move');
  if (differs('travel')) {
    state.travel = patch.travel;
    press($('travel'), 'travel', state.travel === 1 ? 'authored' : 'stress');
  }
  if (differs('auto')) {
    state.auto = patch.auto;
    press($('contacts'), 'contacts', mode());
  }
  if (relist) renderLibrary();
  if (patch.vs !== undefined && patch.vs !== state.vs) {
    state.vs = patch.vs;
    if (take && !reopen) {
      stage.setMethod(0, state.vs);
      scores();
      describe();
    }
  }
  if (reopen) select(patch.move ?? state.move);
  else share();
  settle = 45;
}

// ── Clock and picture ──────────────────────────────────────────────────────

function clock() {
  if (!scrubbing) $('scrub').value = state.time;
  const lap = take?.move.loop ? ` · lap ${Math.min(info.laps, Math.floor(state.time / take.duration) + 1)} of ${info.laps}` : '';
  $('clock').textContent = `${state.time.toFixed(2)} s${lap}`;
  $('scrub').style.setProperty('--at', `${state.time / info.run * 100}%`);
}

function readouts(out) {
  const cols = stage.split === 'cols', width = cols ? host.clientWidth / 2 : host.clientWidth, height = cols ? host.clientHeight : host.clientHeight / 2;
  const close = state.show.tags && state.show.pins;
  halves.forEach((half, i) => half.tags.forEach((node, k) => {
    const tag = close ? out.tags[i][k] : null;
    node.hidden = !tag;
    if (!tag) return;
    node.textContent = `${mm(tag.mm)} mm`;
    node.classList.toggle('bad', tag.sliding);
    node.style.transform = `translate(${(tag.x * width).toFixed(1)}px, ${(tag.y * height).toFixed(1)}px) translate(-50%, -100%)`;
  }));
}

// The live list is text for people, so it is refreshed a few times a second.
function live(out, now) {
  if (now - liveAt < 120) return;
  liveAt = now;
  const ids = new Map();
  out.live.forEach((list, i) => list.forEach(item => ids.set(item.id, {...ids.get(item.id), name: item.name, [i]: item})));
  const cell = item => item ? `<td class="${item.mm > HOLD_MM ? 'bad' : 'ok'}">${mm(item.mm)}</td>` : '<td>—</td>';
  const html = ids.size
    ? [...ids.values()].map(item => `<tr><th scope="row">${escape(contactName(item.name))}</th>${cell(item[0])}${cell(item[1])}</tr>`).join('')
    : '<tr class="none"><td colspan="3">No marked contact at this instant.</td></tr>';
  if (html === liveKey) return;
  liveKey = html;
  $('live').innerHTML = html;
}

function tick(now) {
  const dt = Math.min((now - last) / 1000, .1);
  last = now;
  // Off screen the take holds still and nothing is drawn.
  if (!seen) return requestAnimationFrame(tick);
  if (state.playing && take) {
    state.time += dt * state.rate;
    if (state.time >= info.run) {
      state.time = 0;
      if (info.distance > .02 || !take.move.loop) {
        host.classList.remove('retake');
        void host.offsetWidth;
        host.classList.add('retake');
      }
    }
  }
  if ((state.playing && take) || settle > 0) {
    settle--;
    const out = stage.frame(state.time, dt);
    readouts(out);
    live(out, now);
    clock();
  }
  requestAnimationFrame(tick);
}

function play(on) {
  state.playing = on;
  $('play').classList.toggle('playing', on);
  $('play').setAttribute('aria-label', on ? 'Pause' : 'Play');
}

function seek(seconds) {
  state.time = Math.min(info.run - FRAME / 4, Math.max(0, seconds));
  settle = 45;
}

function look(name) {
  state.view = name;
  stage.setView(name);
  host.dataset.view = name;
  press($('views'), 'view', name);
  $('home').disabled = true;
  settle = 45;
  if (lab) share();
}

// ── Controls ───────────────────────────────────────────────────────────────

$('views').addEventListener('click', event => event.target.dataset.view && look(event.target.dataset.view));
$('home').addEventListener('click', () => {
  stage.home();
  $('home').disabled = true;
  settle = 45;
});
$('zoomIn').addEventListener('click', () => { stage.zoom(1.25); $('home').disabled = false; settle = 45; });
$('zoomOut').addEventListener('click', () => { stage.zoom(.8); $('home').disabled = false; settle = 45; });
$('layout').addEventListener('click', () => {
  state.split = stage.split === 'cols' ? 'rows' : 'cols';
  stage.setSplit(state.split);
  settle = 45;
  share();
});
stage.onmove = back => {
  $('home').disabled = back === true;
  settle = 45;
};
stage.onstale = () => { settle = 45; };
new IntersectionObserver(entries => { seen = entries.at(-1).isIntersecting; }).observe(host);

$('play').addEventListener('click', () => play(!state.playing));
$('back').addEventListener('click', () => { play(false); seek(Math.round(state.time / FRAME - 1) * FRAME); });
$('fwd').addEventListener('click', () => { play(false); seek(Math.round(state.time / FRAME + 1) * FRAME); });
$('rate').addEventListener('click', event => {
  if (!event.target.dataset.rate) return;
  state.rate = Number(event.target.dataset.rate);
  press($('rate'), 'rate', event.target.dataset.rate);
  share();
});
$('scrub').addEventListener('pointerdown', () => { scrubbing = true; });
addEventListener('pointerup', () => { scrubbing = false; });
$('scrub').addEventListener('input', event => { play(false); seek(Number(event.target.value)); });
$('versus').addEventListener('click', event => event.target.dataset.versus && go({vs: event.target.dataset.versus}));
$('metrics').addEventListener('click', event => {
  const button = event.target.closest('button[data-vs], button[data-contacts]');
  if (button?.dataset.vs) go({vs: button.dataset.vs});
  else if (button) go({auto: button.dataset.contacts === 'auto'});
});
$('contacts').addEventListener('click', event => event.target.dataset.contacts && lab && go({auto: event.target.dataset.contacts === 'auto'}));
$('travel').addEventListener('click', event => event.target.dataset.travel && lab && go({travel: event.target.dataset.travel === 'stress' ? STRESS : 1}));
$('starts').addEventListener('click', event => {
  const {move, travel, vs, auto} = event.target.dataset;
  if (move && lab) go({move, travel: travel === 'stress' ? STRESS : 1, vs, auto: auto === '1'});
});
$('prev').addEventListener('click', () => lab && neighbour(-1));
$('next').addEventListener('click', () => lab && neighbour(1));

$('show').addEventListener('change', event => {
  state.show[event.target.name] = event.target.checked;
  stage.show(state.show);
  settle = 45;
  share();
});
for (const input of $('show').querySelectorAll('input')) input.checked = state.show[input.name];

$('export').addEventListener('click', async () => {
  const button = $('export'), note = $('exportNote'), usual = note.dataset.usual ??= note.textContent;
  if (!take || !engine?.downloadPair) return;
  button.disabled = true;
  note.classList.remove('bad');
  note.textContent = 'Building the pair…';
  try {
    await new Promise(resolve => setTimeout(resolve, 30));
    await engine.downloadPair(take);
    note.textContent = `Saved “${take.move.title}” at ${take.travelFactor === STRESS ? '+12% travel' : 'authored travel'}: raw and Motion Ground with ${take.detection ? 'automatic' : 'labelled'} contacts, one GLB.`;
  } catch (error) {
    note.classList.add('bad');
    note.textContent = `Export failed: ${error.message}`;
    console.error(error);
  }
  button.disabled = false;
  setTimeout(() => {
    if (note.classList.contains('bad')) return;
    note.textContent = usual;
  }, 6000);
});

// Library: search, genre, order, and a list that answers to arrow keys.
$('search').value = state.q;
$('search').addEventListener('input', event => {
  state.q = event.target.value;
  renderLibrary();
  share();
});
$('search').addEventListener('keydown', event => {
  if (event.key === 'ArrowDown' && shown.length) {
    event.preventDefault();
    ($('moves').querySelector('[aria-selected=true]') ?? $('moves').querySelector('button'))?.focus();
  } else if (event.key === 'Enter' && shown.length) select(shown[0].id);
});
$('genres').addEventListener('click', event => {
  if (!event.target.dataset.genre) return;
  state.genre = event.target.dataset.genre;
  renderLibrary();
  share();
});
$('order').addEventListener('click', event => {
  if (!event.target.dataset.order || event.target.disabled) return;
  state.order = event.target.dataset.order;
  renderLibrary();
  $('moves').scrollTop = 0;
  share();
});
$('clear').addEventListener('click', () => {
  state.q = '';
  state.genre = 'All';
  $('search').value = '';
  renderLibrary();
  share();
});
$('moves').addEventListener('click', event => {
  const button = event.target.closest('button[role=option]');
  if (button) select(button.dataset.id);
});
$('moves').addEventListener('keydown', event => {
  const step = {ArrowDown: 1, ArrowUp: -1}[event.key];
  if (step) neighbour(step, true);
  else if (event.key === 'Home' && shown.length) select(shown[0].id, {delay: 110, focus: true});
  else if (event.key === 'End' && shown.length) select(shown.at(-1).id, {delay: 110, focus: true});
  else return;
  event.preventDefault();
});

addEventListener('keydown', event => {
  if (event.target.closest('input, select, textarea, button, a, [role=application], [role=listbox]') || event.metaKey || event.ctrlKey || event.altKey || !take) return;
  if (event.key === ' ') play(!state.playing);
  else if (event.key === ',') $('back').click();
  else if (event.key === '.') $('fwd').click();
  else if (event.key === '[') neighbour(-1);
  else if (event.key === ']') neighbour(1);
  else return;
  event.preventDefault();
});

play(state.playing);
look(state.view);
press($('rate'), 'rate', state.rate);
press($('travel'), 'travel', state.travel === 1 ? 'authored' : 'stress');
clock();
requestAnimationFrame(tick);

// ── Loading ────────────────────────────────────────────────────────────────

// The result sheets do not wait for the model, and the model does not wait
// for them; a cell of a sheet drives the stage once both exist. There is one
// sheet per source of contacts: the labels, and the detector.
const read = name => fetch(`./${name}`).then(response => {
  if (!response.ok) throw new Error(`${name} ${response.status}`);
  return response.json();
});
const published = {labelled: read('results.json'), auto: read('auto-results.json')};
for (const [key, sheet] of Object.entries(published)) sheet.then(data => {
  for (const r of data.rows ?? []) sheets[key][1].set(r.id, r);
  for (const r of data.stress ?? []) sheets[key][STRESS].set(r.id, r);
  renderLibrary();
  if (!lab) return;
  describe();
  weakest();
  if (take) scores();
}, () => {});
// Automatic contacts are what opens by default, but only once their published report is there to read.
const reported = published.auto.then(data => (data.rows ?? []).length > 0, () => false);

const pick = ({id, method, travel, auto}) => {
  play(!still);
  go({move: id, travel, auto, vs: controls.includes(method) ? method : state.vs});
  host.scrollIntoView({behavior: still ? 'auto' : 'smooth', block: 'center'});
};

// The movement that keeps the most slide after the automatic repair, by the
// published rows: a shortcut to its weakest case, not to its best.
function weakest() {
  const button = $('weakest');
  let worst = null;
  for (const r of sheets.auto[1].values()) if (byId.has(r.id) && r.detection && (!worst || score(r.ground) > score(worst.ground))) worst = r;
  button.hidden = !worst;
  if (!worst) return;
  button.dataset.move = worst.id;
  button.textContent = `Most slide left: ${byId.get(worst.id).title}`;
  button.title = `The movement with the largest slide left after the automatic repair at authored travel: ${mm(score(worst.raw))} mm raw, ${mm(score(worst.ground))} mm after. Detector: ${percent(worst.detection.recall)} recall, ${percent(worst.detection.precision)} precision`;
}

try {
  engine = await import('./engine.mjs');
  const loaded = await engine.loadLab();
  state.auto ??= await reported;
  lab = loaded;
} catch (error) {
  host.dataset.state = 'failed';
  $('status').textContent = `The lab could not load: ${error.message}`;
  $('moves').innerHTML = '<p class="quiet">The movement library could not load.</p>';
  showCorpus($('corpus'), published, new Map(), null, state.auto ?? await reported);
  throw error;
}
press($('contacts'), 'contacts', mode());

for (const move of lab.moves) byId.set(move.id, move);
if (!byId.has(state.move)) state.move = lab.moves[0].id;
const genres = [...new Set(lab.moves.map(move => move.genre))];
if (state.genre !== 'All' && !genres.includes(state.genre)) state.genre = 'All';
$('genres').innerHTML = [['All', lab.moves.length], ...genres.map(genre => [genre, lab.moves.filter(move => move.genre === genre).length])]
  .map(([genre, total]) => `<button type="button" data-genre="${escape(genre)}" aria-pressed="false">${escape(genre)}<small>${total}</small></button>`).join('');
$('search').placeholder = `Search ${lab.moves.length} movements`;
for (const button of $('starts').querySelectorAll('button')) button.hidden = !byId.has(button.dataset.move);
weakest();
$('families').textContent = `${lab.moves.length} movements, ${genres.length} genres, ${new Set(lab.moves.map(move => move.family)).size} families`;

stage.mount([lab.create(), lab.create()]);
renderLibrary();
markSelected(false);
describe();
request();

corpus = showCorpus($('corpus'), published, byId, pick, state.auto);
document.addEventListener('ground:take', event => corpus.then(api => api?.mark(event.detail)));

// A handle for manual checks from the console.
window.groundLab = {state, stage, go, seek, play, get take() { return take; }, get info() { return info; }};
