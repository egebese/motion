// Page wiring of "Repair your own GLB": one local file, one of its clips, one
// call to autoRepair per method, and the pair on one clock. The file is read
// in this tab and nothing leaves it. No number shown here is a score: a
// stranger's file has no labels, so the page reports what was decided, which
// method the library used or that it stepped aside, and what the solver says
// about its own targets, and leaves the judgement to the two figures. Only a
// built-in example whose clip is known is measured, on its skin, in each run.
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {autoRepair} from '../../ground/clip.mjs';
import {doctor} from '../../ground/doctor.mjs';
import {measurePair} from '../../research/ground-force/replay.mjs';
import {measureWalk} from './people.mjs';
import {createPair, viewNames} from './pair.mjs';
import {readGlb, writeGlb} from './glb.mjs';
import {mm, count, escape} from './format.mjs';

const $ = id => document.getElementById(id);
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
// The detector's own rate, and the most samples one solve takes.
const FRAME = 1 / 60, HZ = 240, MOST = 8191, SLOWEST = 30;
// The built-in examples: fixed files of this site, and the only addresses this
// page ever fetches. The `example` of a link picks a key here and nothing more.
// `source` is the speed a game walk was made for, before its path was edited.
// `game` names such a walk to the replay that measures it on its skin; those
// rigs are small under bulky shells, so the camera frames their surface too.
// `walk` names the one clip of a built-in person whose soles are measured.
const examples = {
  hiker: {url: new URL('./people/hiker.glb', import.meta.url), name: 'hiker.glb', origin: 'Hiker, in hiking boots', clip: 'walk', options: {loop: 'yes', travel: 'speed', method: 'doctor'}, speed: 1, walk: 'walk'},
  casual: {url: new URL('./people/casual.glb', import.meta.url), name: 'casual.glb', origin: 'Casual Walker, in white trainers', clip: 'walk', options: {loop: 'yes', travel: 'speed', method: 'doctor'}, speed: 1, walk: 'walk'},
  caution: {url: new URL('../11-escort/gauge.glb', import.meta.url), name: 'gauge.glb', origin: 'the lab’s mannequin', clip: 'Caution', options: {loop: 'yes', travel: 'speed'}, speed: .68},
  astronaut: {url: new URL('../../research/ground-force/travel.glb', import.meta.url), name: 'travel.glb', origin: 'Astronaut, a walk made for 1.2 m/s', clip: 'Accelerate', source: 1.2, game: 'astronaut'},
  knight: {url: new URL('../../research/ground-force/travel-knight.glb', import.meta.url), name: 'travel-knight.glb', origin: 'Knight, a walk made for 1.0 m/s', clip: 'Accelerate', source: 1, game: 'knight'},
  'cesium-man': {url: new URL('../../research/ground-force/travel-walker.glb', import.meta.url), name: 'travel-walker.glb', origin: 'Cesium Man, a walk made for 1.0 m/s', clip: 'Accelerate', source: 1, game: 'walker'},
};
// The two measures of a game walk, each a mean in mm. They pull apart: locking
// the feet lowers the first, keeping the walk's own movement lowers the second.
const measures = [['slide', 'Sole slide'], ['recovery', '<i>Original-</i>motion error']];
// The ways to ask. Four are options of autoRepair; the last two of those take
// no travel hint: one reads the path change from the poses, the other from the
// clip's own moving parent and the one speed given here. Doctor is the
// library's own second opinion on Auto: it may recover a support the speed
// test dropped, measures its result on the skin and hands back the clip
// unchanged when a check fails. Auto stays the plain call, so the two can be
// told apart on the same clip.
const methods = {
  auto: {label: 'Auto', ask: () => ({})},
  doctor: {label: 'Doctor', ask: () => ({})},
  lock: {label: 'Lock feet', ask: () => ({preserveRoll: false})},
  preserve: {label: 'Preserve motion', ask: () => ({preserveRoll: true})},
  source: {label: 'Original speed', ask() {
    const sourceSpeed = $('source').valueAsNumber;
    if (!(sourceSpeed > 0)) throw new Error('enter the speed this walk was made for, above 0 m/s, beside Original speed');
    return {sourceSpeed};
  }},
};
const hintless = ['preserve', 'source'];
// What a run did, by the library's own report. `pins` holds planted points to
// the floor. `motion` keeps the walk's own foot movement, and with it any
// slide that walk had. `bypass` changed nothing and is never shown as a repair;
// `refused` is a method the library would not run on this clip at all.
const kinds = {
  pins: {name: 'Feet locked', tag: 'point pins', short: 'pins'},
  motion: {name: 'Motion preserved', tag: 'slide kept', short: 'kept'},
  bypass: {name: 'Not repaired', tag: 'stepped aside', short: 'aside'},
  refused: {name: 'Not repaired', tag: 'refused', short: 'refused'},
  // The doctor's two ways of changing nothing: its own checks vetoed the result, or there was nothing to repair.
  vetoed: {name: 'Not repaired', tag: 'vetoed by its checks', short: 'vetoed'},
  steady: {name: 'Left as it is', tag: 'within tolerance', short: 'as is'},
};
const kindOf = detection => detection.method === 'bypass' ? 'bypass' : detection.method === 'plant' ? 'pins' : 'motion';
/** A run of this kind handed the clip back as it was: the right half plays the raw clip and there is nothing to keep. */
const untouched = kind => kind === 'bypass' || kind === 'vetoed' || kind === 'steady';
// The doctor's reasons, in the page's words. A reason on one foot is said of that foot.
const vetoes = {
  'residual-slide': 'sole would still slide 10 mm or more',
  'contact-regression': 'sole would slide more than it did',
  'increased-penetration': 'sole would sink more than 3 mm deeper into the floor',
  'insufficient-improvement': 'The worst slide would fall by less than a tenth',
  'cycle-discontinuity': 'The loop would no longer close on itself',
  'trajectory-change': 'The travel per lap would change',
  'pelvis-disruption': 'The pelvis would be moved too far, or backwards against its travel',
  'pelvis-acceleration': 'The pelvis would jolt',
  'knee-acceleration': 'A knee would snap',
  'ankle-acceleration': 'An ankle would snap',
  'style-change': 'The pose would be turned too far from the original',
  'no-foot-support': 'No planted foot was found to check',
  'already-within-tolerance': 'Every support already slides less than 10 mm',
  'ambiguous-stride': 'The two feet disagree about the stride',
  'no-support': 'No planted foot or hand was found',
  airborne: 'The clip was given as airborne',
};
function reasonText(code) {
  const [, side, rest] = /^(left|right)-(.+)$/.exec(code) ?? [];
  const text = vetoes[side ? rest : code];
  return text ? (side ? `The ${side} ${text}` : text) : `The doctor gave “${code}”`;
}
const refusals = {
  'insufficient-walk-evidence': 'Keeping the walk’s own movement without a hint needs a clip that does not loop, a forefoot joint on both feet and enough clean supports per foot to read the path change from, and this clip did not give that',
  'ambiguous-stride': 'The clip walks in place and its two feet disagree about the stride, so no travel was assumed and nothing was held. Set a speed on the left',
  'no-support': 'No planted foot or hand was found',
};
// Refusals of Original speed, in the page's words.
const plain = {
  'sourceSpeed requires a separate animated translation parent': 'Original speed reads the path from an animated node above the skeleton, and this clip has none',
  'sourceSpeed requires a moving carrier throughout': 'Original speed needs the node that carries the character to keep moving through the whole clip, and here it stands still at some point',
};
const why = error => plain[error.message] ?? error.message;
const usual = $('downloadNote').textContent;
// Names and figures run along the top of this picture, so the light rig overhead is left out of it.
const host = $('stage'), pair = createPair(host, $('scene'), $('pad'), {overhead: false});
const state = {loop: 'auto', travel: 'auto', method: 'auto', against: 'raw', rate: 1, view: 'body', playing: !still, time: 0, show: {marks: true, bones: false}};
let file = null, picked = -1, result = null, info = {run: 1, laps: 1, tall: 0}, ticket = 0;
// What each method came to on the clip and options last run, shown on its button.
let tried = {key: '', tags: {}};
let settle = 2, last = performance.now(), scrubbing = false, seen = true;
// The picture's box guards a stranger's figure against clipping and leaves a built-in person small in it.
// Their walk is framed closer in the views of the whole body, by what each view has to spare under the
// names and figures along its top; `lens` is the factor now on the camera.
const CLOSER = {body: 1.3, side: 1.15};
let lens = 1;
/** Puts the closer framing on or takes it off. `fresh` says the camera was just put back, which undid it. */
function frame(fresh = false) {
  const want = result?.close ? CLOSER[state.view] ?? 1 : 1;
  if (fresh) lens = 1;
  if (want !== lens) pair.zoom(want / lens);
  lens = want;
}

function press(group, key, value) {
  for (const button of group.querySelectorAll(`button[data-${key}]`)) button.setAttribute('aria-pressed', String(button.dataset[key] === String(value)));
}
const plural = (n, word) => `${count(n)} ${word}${n === 1 ? '' : 's'}`;
const megabytes = bytes => `${(bytes / 1048576).toFixed(bytes < 1048576 ? 2 : 1)} MB`;
const given = node => node.userData.name ?? node.name;

function say(text, bad = false) {
  $('fileNote').innerHTML = text;
  $('fileNote').classList.toggle('bad', bad);
}
function stageSays(kind, text) {
  host.dataset.state = kind;
  $('status').textContent = text;
}
// The names on the picture: what a half shows and, for a run, what the library reports it did.
// A measured half carries its `figures` under its name: a term, millimetres, and whether that is the lower of the two halves.
function title(side, eyebrow, kind = '', figures = null) {
  const half = $(side), tally = half.querySelector('.tally');
  half.dataset.kind = kind;
  half.querySelector('.eyebrow').textContent = eyebrow;
  half.querySelector('.name').innerHTML = kind ? `${kinds[kind].name} <small>${kinds[kind].tag}</small>` : side === 'left' ? 'Raw clip' : 'Repaired <small>no labels</small>';
  tally.hidden = !figures;
  tally.innerHTML = figures ? figures.map(([term, value, low]) => `<div${low ? ' class="low"' : ''}><dt>${term}</dt><dd>${mm(value)} <small>mm</small></dd></div>`).join('') : '';
  clearance();
}
// The figures of one half beside the other's: the lower of each pair is marked, and two within 0.05 mm both are.
const rank = (mine, other) => mine.map(([term, value], i) => [term, value, value <= other[i][1] + .05]);
// The figures are framed clear of what is written along the top of the halves:
// the names, and on a measured pair the millimetres under them.
function clearance() {
  const top = host.getBoundingClientRect().top;
  pair.headroom(Math.max(76, ...['left', 'right'].map(side => $(side).querySelector('.who').getBoundingClientRect().bottom - top + 12)));
}
// One line under the methods, only when something needs saying.
function advise(text = '') {
  $('methodNote').textContent = text || (state.travel === 'speed' ? 'Travel is set by hand, so Preserve motion and Original speed are off: neither takes a travel hint.' : '');
}
// A run that stepped aside left the clip as it was, so there is nothing to keep.
function shelf() {
  const note = $('downloadNote'), idle = !!result && untouched(result.kind);
  $('download').disabled = !result || idle;
  note.classList.remove('bad');
  note.textContent = idle ? 'Nothing was repaired in this run, so there is no repaired clip to download.' : usual;
}
/** The speeds to try are offered for a built-in person's walk only; the one in use is marked. */
function paces() {
  const group = $('paces');
  group.hidden = !file?.walk || state.travel !== 'speed';
  const now = $('speed').valueAsNumber;
  for (const button of group.querySelectorAll('button')) button.setAttribute('aria-pressed', String(Math.abs(Number(button.dataset.speed) - now) < .005));
}

// ── File and clips ─────────────────────────────────────────────────────────

function forget() {
  result = null;
  pair.clear();
  for (const id of ['found', 'solver', 'facts', 'gist', 'walk', 'gate']) $(id).hidden = true;
  $('resultKind').textContent = 'Result';
  $('resultTitle').textContent = 'Nothing repaired yet';
  $('moveText').textContent = 'The facts of the repair appear here: what was found, how the clip travels, and what the solver reports.';
  $('caution').textContent = $('verdict').textContent = '';
  title('left', 'Before');
  title('right', 'After · Motion Ground');
  shelf();
  state.time = 0;
  settle = 2;
}

function listClips() {
  const clips = file?.clips ?? [];
  $('count').textContent = clips.length ? plural(clips.length, 'clip') : '';
  $('clips').innerHTML = clips.length
    ? clips.map((clip, i) => `<button type="button" role="option" data-index="${i}" aria-selected="${i === picked}" tabindex="${i === Math.max(picked, 0) ? 0 : -1}">
        <span class="t">${escape(clip.name || `Clip ${i + 1}`)}</span><span class="s">${clip.duration.toFixed(2)} s · ${plural(clip.tracks.length, 'channel')}</span></button>`).join('')
    : `<p class="quiet">${file ? 'This file has no animation clip, so there is nothing to repair.' : 'The clips of your file are listed here.'}</p>`;
  $('run').disabled = picked < 0;
}

function pick(index, focus = false) {
  if (!file?.clips[index]) return;
  picked = index;
  for (const button of $('clips').querySelectorAll('button')) {
    const on = Number(button.dataset.index) === index;
    button.setAttribute('aria-selected', String(on));
    button.tabIndex = on ? 0 : -1;
    if (!on) continue;
    // Scroll the list, never the page: on a narrow screen the list sits below the picture.
    const list = $('clips'), top = button.offsetTop - 8, bottom = button.offsetTop + button.offsetHeight + 8;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
    if (focus) button.focus({preventScroll: true});
  }
  $('run').disabled = false;
}

/**
 * Reads the bytes as a GLB and lists its clips. `images` are the local image files chosen beside it, for a
 * GLB that names its textures instead of holding them. Resolves to whether a file is now open.
 */
async function open(name, buffer, origin = '', images = []) {
  const mine = ++ticket;
  say(`Reading ${escape(name)}…`);
  let glb;
  try {
    glb = await readGlb(buffer, images);
  } catch (error) {
    if (mine === ticket) say(escape(error.message), true);
    return false;
  }
  if (mine !== ticket) return false;
  file = {name, stem: name.replace(/\.[^.]+$/, ''), ...glb};
  picked = file.clips.length === 1 ? 0 : -1;
  // Options belong to the file they were chosen for; the example sets its own after this.
  tried = {key: '', tags: {}};
  $('source').value = '';
  choose({loop: 'auto', travel: 'auto', method: 'auto', against: 'raw'});
  forget();
  listClips();
  say(`<b>${escape(name)}</b> · ${megabytes(buffer.byteLength)}${origin}${images.length ? ` · with ${plural(images.length, 'image')} chosen beside it` : ''} · ${file.clips.length ? plural(file.clips.length, 'clip') : 'no clips'}`, !file.clips.length);
  stageSays('empty', !file.clips.length ? 'This file has no animation clip.' : picked < 0 ? 'Pick a clip on the left, then press Repair this clip.' : 'Press Repair this clip.');
  return true;
}

/** Opens the one .glb among the chosen or dropped `files`; every other file is handed to it as an image of its own. */
async function take(files) {
  const all = [...files ?? []], model = blob => /\.glb$/i.test(blob.name) || blob.type === 'model/gltf-binary';
  if (!all.length) return;
  const models = all.filter(model);
  if (models.length !== 1) return say(models.length ? 'Choose one .glb at a time. Only its own image files may come with it.' : all.length === 1 ? `${escape(all[0].name)} is not a .glb file.` : 'None of these is a .glb file. Choose one .glb, with its image files if it has any beside it.', true);
  await open(models[0].name, await models[0].arrayBuffer(), '', all.filter(blob => !model(blob)));
}

/** Loads one of the built-in `examples` by key and repairs its clip. `asked` replaces the starting speed of a person's walk. */
async function runExample(id = 'caution', asked = 0) {
  const example = examples[id], mine = ++ticket;
  say(`Loading ${escape(example.name)}…`);
  try {
    const response = await fetch(example.url);
    if (!response.ok) throw new Error(`${example.name} ${response.status}`);
    const buffer = await response.arrayBuffer();
    // A later choice of file or example is not replaced by this one arriving late.
    if (mine !== ticket || !await open(example.name, buffer, ` · ${example.origin}`)) return;
  } catch (error) {
    return mine === ticket && say(`The example could not load: ${escape(error.message)}`, true);
  }
  // What is known about this clip is set as an option, exactly as a visitor would.
  file.game = example.game;
  file.walk = example.walk;
  if (example.speed) $('speed').value = (example.walk && asked > 0 ? asked : example.speed).toFixed(2);
  if (example.source) $('source').value = example.source.toFixed(2);
  choose(example.options ?? {});
  // The options are laid out first: a set speed adds a row, and the picked clip is scrolled into what is left of the list.
  pick(file.clips.findIndex(clip => clip.name === example.clip));
  repair();
}

function choose(patch) {
  Object.assign(state, patch);
  // A set speed is a travel hint, which the methods that preserve the walk do not take.
  const barred = name => state.travel === 'speed' && hintless.includes(name);
  if (barred(state.method)) state.method = 'auto';
  if (state.against === state.method || barred(state.against)) state.against = 'raw';
  press($('loop'), 'loop', state.loop);
  press($('travel'), 'travel', state.travel);
  press($('method'), 'method', state.method);
  $('speed').disabled = state.travel !== 'speed';
  $('source').disabled = state.method !== 'source' && state.against !== 'source';
  for (const button of $('method').querySelectorAll('button')) {
    button.disabled = barred(button.dataset.method);
    button.lastElementChild.textContent = tried.tags[button.dataset.method] ?? '';
  }
  $('against').value = state.against;
  for (const option of $('against').options) option.disabled = option.value === state.method || barred(option.value);
  paces();
  advise();
}

// ── The repair ─────────────────────────────────────────────────────────────

// On a narrow screen the file, the clips and the Repair button sit below the
// picture. What a run produced is brought back to the top of the screen; a
// picture whose top edge is already in view, as on a desktop, is left alone.
function reveal() {
  const {top} = host.getBoundingClientRect();
  if (top < 0 || top >= innerHeight) host.scrollIntoView({block: 'start'});
}

function settings(clip, method) {
  const options = methods[method].ask(), hz = clip.duration * HZ > MOST ? Math.floor(MOST / clip.duration) : HZ;
  if (hz < SLOWEST) throw new Error(`the clip is ${clip.duration.toFixed(1)} s long, and one solve takes at most ${count(MOST + 1)} poses: that would be fewer than ${SLOWEST} a second. Cut it into shorter clips`);
  if (hz !== HZ) options.hz = hz;
  if (state.loop !== 'auto') options.looped = state.loop === 'yes';
  if (state.travel === 'speed') {
    options.speed = $('speed').valueAsNumber;
    if (!Number.isFinite(options.speed)) throw new Error('enter a speed in metres per second, or set Travel to Auto');
  }
  return options;
}

/**
 * One method on one clip: the library's answer, and which of the `kinds` it is. The doctor's answer comes with its
 * `report`; a clip it handed back unchanged is `vetoed` or `steady`, never a repair. A rig it cannot read is an error
 * here, as it is for the other methods.
 */
async function solve(clip, method) {
  const options = settings(clip, method);
  if (method !== 'doctor') {
    const made = await autoRepair(file.scene, clip, options);
    return {method, options, made, kind: kindOf(made.detection)};
  }
  const {take: made, report} = await doctor(file.scene, clip, {speed: options.speed, looped: options.looped});
  if (report.detection.method === 'unsupported') throw new Error(report.reasons[0]);
  const kind = report.status === 'repaired' ? kindOf(made.detection) : made.detection.method === 'bypass' ? 'bypass' : report.status === 'unchanged' ? 'steady' : 'vetoed';
  return {method, options, made, report, kind};
}

// Two runs can share the picture when they carry the clip along the same path.
const alike = (a, b) => a.detection.looped === b.detection.looped && a.detection.frames === b.detection.frames && a.stride.distanceTo(b.stride) < 1e-6;

/** Runs the chosen method on the picked clip. `stay` leaves the page where it is, for a switch made beside the picture. */
async function repair({stay = false} = {}) {
  const clip = file?.clips[picked];
  if (!clip) return;
  const mine = ++ticket, name = clip.name || `Clip ${picked + 1}`, again = result?.source === clip;
  const key = [picked, state.loop, state.travel, state.travel === 'speed' ? $('speed').value : ''].join();
  if (key !== tried.key) tried = {key, tags: {}};
  // Another method on the clip already shown takes its place in the picture, on the same clock.
  if (!again) {
    forget();
    stageSays('busy', `Finding the plants of “${name}” and solving…`);
    // The status is painted before the solve holds the tab.
    await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));
  }
  let run, beside = null, aside = '';
  try {
    run = await solve(clip, state.method);
  } catch (error) {
    if (mine !== ticket) return;
    tried.tags[state.method] = kinds.refused.short;
    choose({});
    forget();
    title('right', `After · ${methods[state.method].label}`, 'refused');
    stageSays('error', `Could not repair “${name}”: ${why(error)}.`);
    if (!stay) reveal();
    return console.error(error);
  }
  if (state.against !== 'raw') {
    const label = methods[state.against].label;
    try {
      beside = await solve(clip, state.against);
      tried.tags[state.against] = kinds[beside.kind].short;
      if (!alike(beside.made, run.made)) {
        beside = null;
        aside = `${label} carries the clip along another path than the right half, so the left half shows the raw clip.`;
      }
    } catch (error) {
      tried.tags[state.against] = kinds.refused.short;
      aside = `${label} could not run for the left half: ${why(error)}. It shows the raw clip.`;
    }
  }
  if (mine !== ticket) return;
  tried.tags[run.method] = kinds[run.kind].short;
  choose(aside ? {against: 'raw'} : {});
  advise(aside);
  try {
    present(run, beside, clip, name, again);
  } catch (error) {
    // A picture that could not be made or measured is said so, and the error is left to surface.
    forget();
    stageSays('error', `Could not show “${name}”: ${error.message}.`);
    throw error;
  } finally {
    if (!stay) reveal();
  }
}

// What the solver says about its own pins: columns 12, 17 to 19, 29 and 31 of its rows.
function account(solution, frames, chains) {
  const sum = {planted: 0, shift: 0, limited: 0, left: 0};
  for (let f = 0; f < frames; f++) {
    const k = f * chains * 32;
    sum.shift = Math.max(sum.shift, Math.hypot(solution[k + 17], solution[k + 18], solution[k + 19]));
    for (let r = k; r < k + chains * 32; r += 32) {
      if (solution[r + 12] !== 1) continue;
      sum.planted++;
      sum.limited += solution[r + 31];
      sum.left = Math.max(sum.left, solution[r + 29]);
    }
  }
  return sum;
}

/** Shows `run` on the right, beside the raw clip or the run `beside`. `again` keeps the clock and the camera of the clip already shown. */
function present(run, beside, clip, name, again) {
  const {made, options, method, kind, report} = run, {label} = methods[method];
  const d = made.detection, hz = Math.round((d.frames - 1) / clip.duration), metres = made.stride.length(), speed = metres / clip.duration;
  // Copies at rest before anything plays: one to write the download from, one to stand beside the result as the raw clip.
  const rest = clone(made.root);
  const left = beside ? {root: beside.made.root, clip: beside.made.clip, spans: beside.made.detection.spans} : {root: clone(made.root), clip: made.rawClip};
  // Only a bundled game walk on its own authored path has a reference to be measured against; no upload does.
  const scores = file.game && options.speed === undefined && !d.looped && d.travel === 'authored' ? measurePair(file.game, file.scene, clip, beside?.made ?? null, made) : null;
  // A built-in person's walk is measured on the soles, raw against this run, before the picture plays the result.
  // Another clip, another method on the left or a run that changed nothing has no such before and after.
  // A run the doctor handed back unchanged is measured too: its two columns are then the same clip, and say so.
  const walking = file.walk === clip.name, feet = walking && !beside && kind !== 'bypass' ? measureWalk(file.scene, clip, made) : null;
  const recovered = report?.detection.recovered ?? [], whyNot = report ? report.reasons.map(reasonText) : [];
  const tallies = scores ? ['left', 'right'].map(half => measures.map(([key, term]) => [term, scores[half][key]]))
    : feet ? ['rawMm', 'fixedMm'].map(key => feet.map(foot => [`${foot.side} sole<i> drift</i>`, foot[key]])) : null;
  // A rig outside the standard chain is answered by the library's adapter for non-standard legs. Every chain it
  // reports is a leg, whatever their number, and a leg of one rigid bone is reported as that bone alone.
  const shaped = d.adapter === 'surface', legs = shaped ? d.chains.length : 2, arms = d.chains.length - legs;
  // A built-in character is framed by its skin; a stranger's file, whose vertex count is unknown, by its joints.
  const skinned = !!file.game || !!file.walk || shaped;
  info = pair.load({figures: [left, {root: made.root, clip: made.clip}], chains: d.chains, legs, spans: d.spans, frames: d.frames, duration: clip.duration, looped: d.looped, stride: made.stride, fitSurface: skinned, follow: !!file.game, hold: again});
  result = {made, rest, name, source: clip, method, kind, scores, feet, close: walking, note: {source: file.name, clip: name, looped: d.looped, travel: d.travel, stride: made.stride.toArray(), hz, method: d.method}};
  frame();
  title('left', beside ? `After · ${methods[beside.method].label}` : 'Before', beside?.kind, tallies && rank(tallies[0], tallies[1]));
  title('right', `After · ${label}`, kind, tallies && rank(tallies[1], tallies[0]));

  const limbs = new Set(d.spans.map(s => s.chain)).size;
  const reason = kind === 'bypass' ? refusals[d.refusal] ?? `The library gave “${d.refusal}” as its reason` : '';
  const regained = recovered.length ? ` At this speed Auto’s speed test dropped the ${recovered.join(' and the ')} support; the doctor put it back from the clip’s own in-place gait, as occupancy only.` : '';
  const travel = {
    authored: `${metres.toFixed(2)} m per pass, as the clip moves`,
    estimated: `${speed.toFixed(2)} m/s, estimated from the planted feet`,
    provided: `${speed.toFixed(2)} m/s, as set`,
    stationary: 'in place',
  }[d.travel];
  $('resultKind').textContent = file.name;
  $('resultTitle').textContent = name;
  $('moveText').textContent = {
    authored: 'The clip moves the character itself; that travel is kept as it is.',
    estimated: 'The clip stays in place. Its travel was estimated from the planted feet; set a speed on the left to replace the estimate.',
    provided: 'The clip is carried along +Z at the speed you set.',
    stationary: 'The clip stays in place and no travel was estimated for it. Set a speed on the left if a game moves this character.',
  }[d.travel];
  $('gist').hidden = false;
  $('gist').dataset.kind = kind;
  $('gist').innerHTML = {
    pins: shaped
      ? `<b>Planted legs are held by a projection.</b> This rig is outside the standard hip, knee and foot chain, so the library’s adapter for non-standard looping legs answered: a geometry-aware projection in JavaScript, not the general rigid solver. Each planted leg is held at one spot on the floor for as long as it is planted.${method === 'auto' ? ' This is what Auto chose for this clip.' : ''}`
      : `<b>Planted points are pinned.</b> Each is held at one spot on the floor for as long as it is planted. Roll or slide the original walk had on purpose goes with the rest.${method === 'auto' ? ' This is what Auto chose for this clip.' : report ? `${escape(regained)} The result passed every check of the doctor’s report below.` : ''}`,
    motion: `<b>The walk’s own movement is kept, slide included.</b> The feet go where the original walk would have put them along the new path. Where that walk rolled or slid, this does too: nothing is pinned to the floor. ${options.sourceSpeed ? `The path change was read from the moving parent node and ${options.sourceSpeed.toFixed(2)} m/s.` : 'The path change was read from the poses alone.'}${method === 'auto' ? ' This is what Auto chose for this clip.' : ''}`,
    bypass: `<b>${escape(label)} stepped aside: nothing was changed.</b> ${escape(reason)}. The right half plays the clip as it is, and this run is not a repair.`,
    vetoed: `<b>The doctor vetoed its own repair: nothing was changed.</b> ${escape(whyNot.join('. '))}. The right half plays the clip as it is, and this run is not a repair. What the attempt measured is in the doctor’s report below.`,
    steady: '<b>The doctor found nothing to repair: nothing was changed.</b> Every support it checked already slides less than 10 mm at this travel. The right half plays the clip as it is.',
  }[kind];
  $('facts').hidden = false;
  $('facts').innerHTML = [
    ['Method asked', options.sourceSpeed ? `${label}, ${options.sourceSpeed.toFixed(2)} m/s` : label],
    ['Library reports', d.refusal ? `${d.method}: ${d.refusal}` : shaped ? `${d.method}, by its ${d.adapter} adapter` : d.method],
    ...report ? [['Doctor reports', `${report.status}${report.reasons.length ? `: ${report.reasons.join(', ')}` : ''}`]] : [],
    ['Clip', `${clip.duration.toFixed(2)} s ${d.looped ? 'loop' : 'one-shot'}, ${options.looped === undefined ? 'detected' : 'as chosen'}`],
    ['World travel', travel],
    ['Sampled', `${count(d.frames)} poses at ${hz} Hz`],
    ['Limbs read', `${plural(legs, 'leg')}${arms > 0 ? `, ${plural(arms, 'arm')}` : ''}${shaped ? ', non-standard rig' : ''}`],
    ['Planted spans', `${count(d.spans.length)} on ${plural(limbs, 'limb')}`],
    [skinned ? 'Figure height' : 'Skeleton height', `${info.tall.toFixed(2)} m`],
  ].map(([term, value]) => `<div><dt>${term}</dt><dd>${escape(value)}</dd></div>`).join('');
  $('caution').textContent = info.tall < .5 || info.tall > 3
    ? `The ${skinned ? 'figure' : 'skeleton'} spans ${info.tall.toPrecision(3)} in the file’s units. Motion Ground reads them as metres with the floor at height 0; if this character is not that tall in metres, the result means little.`
    : '';

  // The measured walk: one row per foot, its window on the cycle with the clock over it, and the two figures of this run.
  $('walk').hidden = !feet;
  if (feet) {
    $('walkAt').textContent = `this run, ${speed.toFixed(2)} m/s`;
    $('walkAfter').textContent = label;
    $('feet').innerHTML = feet.map(foot => `<tr><th scope="row">${foot.side} <small>ticks ${foot.from} to ${foot.to} of 24</small><i aria-hidden="true"><b style="left:${(foot.from / 24 * 100).toFixed(2)}%;width:${((foot.to - foot.from) / 24 * 100).toFixed(2)}%"></b><u></u></i></th>`
      + ['rawMm', 'fixedMm'].map((key, i) => `<td${foot[key] <= foot[i ? 'rawMm' : 'fixedMm'] + .05 ? ' class="low"' : ''}>${mm(foot[key])} <span>mm</span></td>`).join('') + '</tr>').join('');
    // A foot the run left as it was, or made worse, is said so in words: two equal figures are easy to read past.
    const stuck = feet.filter(foot => foot.fixedMm > foot.rawMm - .05).map(foot => foot.side.toLowerCase());
    $('walkMiss').textContent = untouched(kind) ? 'This run changed nothing, so both columns are the raw clip.' : stuck.length ? `This run did not reduce the drift of the ${stuck.join(' or the ')} sole.` : '';
    $('walkNote').innerHTML = `<b>Sole drift</b> is how far one point of the shoe sole spreads over the floor inside a fixed window of this walk’s cycle. The point is picked once on the file’s skin and followed in both halves, on the same clock at ${speed.toFixed(2)} m/s, anew in every run. <b>It checks foot placement only:</b> ${kind === 'motion' ? 'this run keeps the walk’s own foot movement, so drift the walk had is kept too, and no' : 'no'} other fault of the animation is looked for or repaired.`;
  }

  gate(report, kind, speed, clip.duration);
  // A run that stepped aside holds nothing: no spans to list and no targets to account for. One the doctor
  // handed back unchanged still found its plants, yet none of the solver's targets is in what plays.
  $('found').hidden = kind === 'bypass';
  $('solver').hidden = untouched(kind);
  // A lane is named by the last joint of its chain. On a non-standard rig that joint is where the ring is drawn,
  // not the surface that meets the floor, and for a leg of one bone it is the hip itself.
  $('ringKey').lastChild.textContent = shaped ? 'Ring: under the last joint of a leg held as planted, not its contact surface' : 'Ring: a limb the detector holds as planted';
  $('lanes').innerHTML = d.chains.map((names, i) => `<div class="lane"><span title="${escape(`${names.join(' › ')}${shaped ? ' · a joint of this leg, not its contact surface' : ''}`)}">${escape(given(made.root.getObjectByName(names.at(-1))))}</span><i>${d.spans.filter(s => s.chain === i).map(s =>
    `<b style="left:${(s.first / (d.frames - 1) * 100).toFixed(2)}%;width:${((s.last - s.first) / (d.frames - 1) * 100).toFixed(2)}%"></b>`).join('')}<u></u></i></div>`).join('')
    + (d.looped && d.spans.length ? '<p>A plant that crosses the loop’s seam shows as two bars and counts as two spans.</p>' : '');

  // A take that was refined after the solve carries no solver rows of its own, so there is nothing of the solver's to report.
  const sum = made.solution ? account(made.solution, d.frames, d.chains.length) : {planted: NaN, shift: NaN, limited: NaN, left: NaN};
  if (!made.solution) $('solver').hidden = true;
  // The adapter moves no body and so reports no shift of it.
  $('report').innerHTML = [
    ['Planted', count(sum.planted), 'Limb-samples the solver held: one limb at one sampled pose'],
    ['At a limit', count(sum.limited), 'Planted limb-samples where the correction reached its bound and the target could not be fully reached'],
    ...shaped ? [] : [['Body shift', `${mm(1000 * sum.shift)} mm`, 'Largest shift of the whole body at any sample']],
    ['Target residual', `${mm(1000 * sum.left)} mm`, 'Largest distance the solver itself reports between a planted point and the target it set for that point. Not foot slide'],
  ].map(([term, value, title]) => `<div title="${title}"><dt>${term}</dt><dd>${value}</dd></div>`).join('');
  $('solverNote').innerHTML = `<b>Target residual is not foot slide.</b> It is the distance from a planted point to the target the solver set for it, by the ${shaped ? 'adapter' : 'solver'}’s own account. ${kind === 'motion'
    ? 'Here the targets move as the original walk’s feet did, so a residual near zero says that movement was reproduced, slide included, not that the feet stand still.'
    : feet ? 'Here each target is one spot on the floor; what the skin did there is the sole drift measured above.' : 'Here each target is one spot on the floor, yet nothing is measured on the mesh.'} Judge the result with the two figures and the grid under their feet.`;

  const sides = beside ? `Left is ${methods[beside.method].label}, right ${label}, on the same clip and path.` : 'Left is the clip as it is in the file, right the same poses after the run.';
  // A measured pair has its figures on the picture; the caption only says what they are.
  const measured = scores && `Means on the same points of the skin over ${scores.windows} fixed intervals, not the target residual. Two goals compete: locking lowers slide, preserving lowers error.`;
  $('verdict').innerHTML = measured ? `<b>${kind === 'bypass' ? `${label} stepped aside, so nothing was changed.` : 'Sole slide and original-motion error, in mm.'}</b> ${measured}`
    : kind === 'vetoed' ? `<b>The doctor vetoed its own repair, so nothing was changed.</b> ${escape(whyNot.join('. '))}. The right half plays the clip as it is: a refusal, not a repair.`
    : kind === 'steady' ? '<b>The doctor found nothing to repair, so nothing was changed.</b> The right half plays the clip as it is.'
    : feet ? `<b>Sole drift per foot, in mm: raw clip, then ${escape(label)}.</b> One point of each shoe sole, followed on the skin of both halves at ${speed.toFixed(2)} m/s. Foot placement only.${escape(regained)}` : {
    pins: `<b>${plural(d.spans.length, 'planted span')} pinned on ${limbs} of ${plural(d.chains.length, 'limb')}, with no labels given.</b> ${sides} There is no score here: slow it down and watch the feet against the grid.`,
    motion: `<b>The walk’s own movement kept over ${plural(d.spans.length, 'planted span')}, slide included.</b> ${sides} The feet on the right are not pinned: they move on the grid as the original walk’s did.`,
    bypass: `<b>${label} stepped aside, so nothing was changed.</b> The right half plays the clip as it is: an abstention, not a repair. ${d.refusal !== 'no-support' ? ''
      : `${reason}. ${options.looped === undefined && options.speed === undefined ? 'Check that the floor is at height 0 and that the file is in metres with Y up.' : 'Loop or Travel was set by hand for this run: try both on Auto first, then check that the floor is at height 0 and the file is in metres with Y up.'}`}`,
  }[kind];
  shelf();
  $('scrub').max = info.run;
  state.time = again ? Math.min(state.time, info.run - FRAME / 4) : still ? .35 * clip.duration : 0;
  stageSays('ready', '');
  clock(0);
  settle = 45;
}

// The doctor's own account of a run: its verdict, every reason, and the slide it measured on the supports it
// detected, before and after. After a veto the last column is what the discarded attempt measured.
function gate(report, kind, speed, duration) {
  $('gate').hidden = !report;
  if (!report) return;
  const {before, after, attempt, status, reasons} = report, shown = attempt ?? after, d = report.detection;
  const verdict = kind === 'bypass' ? 'Refused' : {repaired: 'Repaired', unchanged: 'Unchanged', refused: 'Vetoed'}[status];
  $('gate').dataset.status = kind === 'bypass' ? 'refused' : status;
  $('gateAt').textContent = `its own measurements, ${speed.toFixed(2)} m/s`;
  $('gateStatus').innerHTML = `<b>${verdict}</b> ${{
    repaired: 'The result passed every check and is what the right half plays.',
    unchanged: 'Nothing needed repair; the clip was handed back as it is.',
    refused: kind === 'bypass' ? 'No support could be read, so nothing was attempted.' : 'A check failed, so the attempt was discarded and the clip handed back as it is.',
  }[status]}`;
  $('gateWhy').innerHTML = reasons.map(code => `<li>${escape(reasonText(code))} <code>${escape(code)}</code></li>`).join('');
  $('gateAfter').textContent = attempt ? 'Attempt, discarded' : 'After';
  $('gateRows').innerHTML = before.contacts.map((contact, i) => {
    const then = shown?.contacts[i], better = then && then.slideMm < contact.slideMm - .05;
    const held = d.recovered?.includes(contact.side) ? ' · recovered' : '';
    return `<tr><th scope="row">${contact.side === 'left' ? 'Left' : 'Right'} <small>${contact.start.toFixed(2)} to ${contact.end.toFixed(2)} s${held}</small><i aria-hidden="true">`
      + [0, -duration].map(shift => `<b style="left:${(Math.max(0, contact.start + shift) / duration * 100).toFixed(2)}%;width:${(Math.max(0, Math.min(duration, contact.end + shift) - Math.max(0, contact.start + shift)) / duration * 100).toFixed(2)}%"></b>`).join('')
      + `<u></u></i></th><td${better ? '' : ' class="low"'}>${mm(contact.slideMm)} <span>mm</span></td><td${better ? ' class="low"' : ''}>${then ? `${mm(then.slideMm)} <span>mm</span>` : '—'}</td></tr>`;
  }).join('') || '<tr><th scope="row">No support was found</th><td>—</td><td>—</td></tr>';
  const pair = (term, a, b, unit, title) => `<div title="${title}"><dt>${term}</dt><dd>${a} → ${b} ${unit}</dd></div>`;
  $('gateFacts').innerHTML = !shown || !before.contacts.length ? '' : [
    pair('Worst slide', mm(before.peakSlideMm), mm(shown.peakSlideMm), 'mm', 'The largest slide over all supports the doctor checked. It vetoes 10 mm or more on any of them'),
    ...before.seamMm === null ? [] : [pair('Loop seam', mm(before.seamMm), mm(shown.seamMm), 'mm', 'How far pelvis, knees and ankles are from closing the loop after one lap of travel')],
    `<div title="The largest move of the body between raw and result, and its vertical part. Vetoed above 61 mm, or 45 mm vertically"><dt>Pelvis edit</dt><dd>${mm(shown.peakPelvisEditMm)} mm, ${mm(shown.verticalEditMm)} up or down</dd></div>`,
    `<div title="How far the leg joints were turned from the original pose: the largest turn of one joint and the root mean square over all. Vetoed above 60° or 22°"><dt>Pose edit</dt><dd>${shown.peakPoseEditDeg.toFixed(1)}° peak, ${shown.rmsPoseEditDeg.toFixed(1)}° rms</dd></div>`,
  ].join('');
  $('gateNote').innerHTML = `<b>These are the doctor’s windows and probes, not the fixed ones of the sole drift.</b> It follows a low skin vertex near each foot’s landmark through every support it detected${d.recovered?.length ? `, the ${d.recovered.join(' and ')} one recovered from the in-place gait,` : ''} and so reads more of the cycle, release included. That is why its figures are larger. Auto under the picture is the same repair without the recovery and without the veto.`;
}

// ── Clock and picture ──────────────────────────────────────────────────────

function clock(place) {
  if (!scrubbing) $('scrub').value = state.time;
  const lap = result?.made.detection.looped ? ` · lap ${Math.min(info.laps, Math.floor(state.time / result.made.clip.duration) + 1)} of ${info.laps}` : '';
  $('clock').textContent = `${state.time.toFixed(2)} s${lap}`;
  $('scrub').style.setProperty('--at', `${state.time / info.run * 100}%`);
  for (const id of ['lanes', 'feet', 'gateRows']) $(id).style.setProperty('--at', `${place * 100}%`);
}

function tick(now) {
  const dt = Math.min((now - last) / 1000, .1);
  last = now;
  // Off screen the clip holds still and nothing is drawn.
  if (!seen) return requestAnimationFrame(tick);
  if (state.playing && result) {
    state.time += dt * state.rate;
    if (state.time >= info.run) state.time = 0;
  }
  if ((state.playing && result) || settle > 0) {
    settle--;
    clock(pair.frame(state.time, dt));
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

// ── Controls ───────────────────────────────────────────────────────────────

// One path for the file input, whether its change was heard or happened
// before this module ran. Emptying the input lets the same file be chosen
// again and makes sure a selection is read once.
function fromInput() {
  const input = $('file'), files = [...input.files];
  input.value = '';
  take(files);
  return files.length > 0;
}
$('file').addEventListener('change', fromInput);
// A file dropped anywhere on the page is read here and never opened by the browser.
for (const type of ['dragenter', 'dragover']) addEventListener(type, event => {
  if (!event.dataTransfer?.types.includes('Files')) return;
  event.preventDefault();
  $('drop').classList.add('over');
});
addEventListener('dragleave', event => event.relatedTarget || $('drop').classList.remove('over'));
addEventListener('drop', event => {
  if (!event.dataTransfer?.types.includes('Files')) return;
  event.preventDefault();
  $('drop').classList.remove('over');
  take(event.dataTransfer.files);
});
$('examples').addEventListener('click', event => {
  const id = event.target.closest('button')?.dataset.example;
  if (Object.hasOwn(examples, id ?? '')) runExample(id);
});

$('clips').addEventListener('click', event => {
  const button = event.target.closest('button[role=option]');
  if (button) pick(Number(button.dataset.index));
});
$('clips').addEventListener('keydown', event => {
  const step = {ArrowDown: 1, ArrowUp: -1}[event.key];
  if (!step || !file?.clips.length) return;
  event.preventDefault();
  pick((Math.max(picked, 0) + step + file.clips.length) % file.clips.length, true);
});
$('loop').addEventListener('click', event => event.target.dataset.loop && choose({loop: event.target.dataset.loop}));
$('travel').addEventListener('click', event => {
  if (!event.target.dataset.travel) return;
  choose({travel: event.target.dataset.travel});
  if (state.travel === 'speed') $('speed').focus();
});
$('opts').addEventListener('submit', event => {
  event.preventDefault();
  repair();
});
// A speed to try is one press: it is written where a typed speed goes and the chosen method runs again.
$('paces').addEventListener('click', event => {
  const speed = event.target.closest('button')?.dataset.speed;
  if (!speed) return;
  $('speed').value = speed;
  paces();
  if (picked >= 0) repair();
});
$('speed').addEventListener('input', paces);

// Beside the picture a method is a switch: once this file has had a run, choosing another runs it at once.
const live = () => picked >= 0 && (!!result || host.dataset.state === 'error');
$('method').addEventListener('click', event => {
  const method = event.target.closest('button')?.dataset.method;
  if (!method) return;
  choose({method});
  if (method === 'source' && !($('source').valueAsNumber > 0)) {
    $('source').focus();
    return advise('Enter the speed this walk was made for, in metres per second.');
  }
  if (live()) repair({stay: true});
});
$('source').addEventListener('change', () => live() && repair({stay: true}));
$('against').addEventListener('change', event => {
  choose({against: event.target.value});
  if (live()) repair({stay: true});
});

$('download').addEventListener('click', async () => {
  const button = $('download'), note = $('downloadNote');
  if (!result || untouched(result.kind)) return;
  const {made, rest, name} = result;
  button.disabled = true;
  note.classList.remove('bad');
  note.textContent = 'Writing the GLB…';
  try {
    await new Promise(resolve => setTimeout(resolve, 30));
    const bytes = await writeGlb(rest, made.clip, result.note), link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([bytes], {type: 'model/gltf-binary'}));
    link.download = `${file.stem}-${name.replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '') || 'clip'}-ground.glb`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    note.textContent = `Saved ${link.download}, ${megabytes(bytes.byteLength)}: your model with the repaired “${name}” as its one animation.`;
  } catch (error) {
    note.classList.add('bad');
    note.textContent = `The GLB could not be written: ${error.message}`;
    console.error(error);
  }
  button.disabled = !result || untouched(result.kind);
  setTimeout(() => {
    if (!note.classList.contains('bad')) shelf();
  }, 8000);
});

$('views').addEventListener('click', event => {
  const name = event.target.dataset.view;
  if (!viewNames.includes(name)) return;
  state.view = name;
  pair.setView(name);
  frame(true);
  press($('views'), 'view', name);
  $('home').disabled = true;
  settle = 45;
});
$('home').addEventListener('click', () => {
  pair.home();
  frame(true);
  $('home').disabled = true;
  settle = 45;
});
$('zoomIn').addEventListener('click', () => { pair.zoom(1.25); $('home').disabled = false; settle = 45; });
$('zoomOut').addEventListener('click', () => { pair.zoom(.8); $('home').disabled = false; settle = 45; });
pair.onmove = back => {
  if (back === true) frame(true);
  $('home').disabled = back === true;
  settle = 45;
};
pair.onstale = () => {
  clearance();
  settle = 45;
};
new IntersectionObserver(entries => { seen = entries.at(-1).isIntersecting; }).observe(host);

$('play').addEventListener('click', () => play(!state.playing));
$('back').addEventListener('click', () => { play(false); seek(Math.round(state.time / FRAME - 1) * FRAME); });
$('fwd').addEventListener('click', () => { play(false); seek(Math.round(state.time / FRAME + 1) * FRAME); });
$('rate').addEventListener('click', event => {
  if (!event.target.dataset.rate) return;
  state.rate = Number(event.target.dataset.rate);
  press($('rate'), 'rate', event.target.dataset.rate);
});
$('scrub').addEventListener('pointerdown', () => { scrubbing = true; });
addEventListener('pointerup', () => { scrubbing = false; });
$('scrub').addEventListener('input', event => { play(false); seek(Number(event.target.value)); });
$('show').addEventListener('change', event => {
  state.show[event.target.name] = event.target.checked;
  pair.show(state.show);
  settle = 45;
});

addEventListener('keydown', event => {
  if (event.target.closest('input, select, textarea, button, a, [role=application], [role=listbox]') || event.metaKey || event.ctrlKey || event.altKey || !result) return;
  if (event.key === ' ') play(!state.playing);
  else if (event.key === ',') $('back').click();
  else if (event.key === '.') $('fwd').click();
  else return;
  event.preventDefault();
});

play(state.playing);
pair.show(state.show);
choose({});
clock(0);
requestAnimationFrame(tick);
// A file chosen while the page was still loading comes before the example in the link.
// The link names a built-in example by its key; any other value is the mannequin.
// It may also give the speed a built-in person's walk starts at, in m/s; anything else is ignored.
const wanted = new URLSearchParams(location.search).get('example');
const pace = Number(new URLSearchParams(location.search).get('speed'));
if (!fromInput() && wanted !== null) runExample(Object.hasOwn(examples, wanted) ? wanted : 'caution', pace > 0 && pace <= 5 ? pace : 0);

// A handle for manual checks from the console.
window.groundTry = {state, pair, seek, play, runExample, get file() { return file; }, get result() { return result; }, get info() { return info; }};
