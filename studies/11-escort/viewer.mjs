// Page wiring of the escort study: one clock, one request, two halves.
// Scores are read from the tracks the engine measured; nothing is recomputed.
import {createStage, RUN} from './stage.mjs';
import {showResults} from './results.mjs';

const $ = id => document.getElementById(id);
const num = (value, digits = 1) => value.toLocaleString('en-US', {minimumFractionDigits: digits, maximumFractionDigits: digits});
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const FRAME = 1 / 60, TIE = .05;

const methods = {
  raw: {name: 'Fixed 1×', tag: 'Before', how: 'The clip plays at its recorded tempo; the body is carried at the game speed. No correction at all.'},
  ratio: {name: 'Tempo ratio', tag: 'Before', how: 'The usual fix: the clip’s tempo is scaled by the ratio of the game speed to the clip’s average speed.'},
  plain: {name: 'A · Independent solver', tag: 'Fair comparison', how: 'Same task text, same model (GPT‑6.3 Astra), separate session: a solver written from scratch, without the library.'},
};

const query = new URLSearchParams(location.search);
const state = {
  clip: query.get('clip'), speed: Number(query.get('v')) || 0,
  profile: ['locked', 'standard', 'wide'].includes(query.get('tempo')) ? query.get('tempo') : 'standard',
  versus: query.get('vs') in methods ? query.get('vs') : 'raw',
  view: ['wide', 'feet', 'hand'].includes(query.get('view')) ? query.get('view') : 'wide',
  rate: 1, playing: !still, time: 0,
};

const host = $('stage'), stage = createStage(host, $('scene'), $('pad'));
const halves = [$('left'), $('right')].map(node => ({node, box: node.querySelector('.score'), tags: [...node.querySelectorAll('.tag')]}));
let lab = null, plans = null, settle = 2, last = performance.now(), scrubbing = false, seen = true;

stage.frame(0);

function press(group, key, value) {
  for (const button of group.querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset[key] === String(value)));
}

function share() {
  const next = new URLSearchParams({clip: state.clip, v: String(Number(state.speed.toFixed(6))), tempo: state.profile, vs: state.versus});
  if (state.view !== 'wide') next.set('view', state.view);
  history.replaceState(null, '', `?${next}${location.hash}`);
}

function score({node, box}, track, method, top) {
  const refused = !track.accepted && method !== 'raw' && method !== 'ratio';
  box.hidden = false;
  node.classList.toggle('pass', track.accepted);
  node.classList.toggle('refused', refused);
  box.querySelector('.verdict').textContent = track.accepted ? 'Pass' : refused ? 'Refused · diagnostic preview' : 'Fail';
  box.querySelector('strong').textContent = num(track.slipMm);
  box.querySelector('.limit').textContent = num(2 * track.toleranceMm, 0);
  box.querySelector('.meter b').style.width = `${Math.min(100, track.slipMm / top * 100)}%`;
  box.querySelector('.meter u').style.left = `${2 * track.toleranceMm / top * 100}%`;
  const change = (track.playback - 1) * 100;
  box.querySelector('.pace').textContent = Math.abs(change) < .05 ? 'Tempo ×1.00 · as recorded'
    : `Tempo ×${num(track.playback, 2)} · ${num(Math.abs(change))}% ${change > 0 ? 'faster' : 'slower'}`;
}

function verdict(base, motion) {
  const name = methods[state.versus].name, same = Math.abs(base.slipMm - motion.slipMm) < TIE && Math.abs(base.playback - motion.playback) < 1e-4;
  const limit = num(2 * motion.toleranceMm, 0), gentler = Math.abs(base.playback - 1) < Math.abs(motion.playback - 1) ? name : 'Motion';
  if (base.accepted && motion.accepted) {
    return same ? `<b>A tie.</b> ${name} and Motion pass the same ${limit} mm limit at the same tempo.`
      : `<b>Both are within the ${limit} mm limit.</b> The one that changes the tempo less: ${gentler}.`;
  }
  if (motion.accepted) return `<b>Slip ${num(base.slipMm)} mm → ${num(motion.slipMm)} mm.</b> The cart speed did not change; only the clip’s tempo and a small body offset were chosen.`;
  if (base.accepted) return `<b>On this request ${name} passes and Motion refuses.</b> The Motion picture is a diagnostic, not a solution.`;
  const lead = state.versus === 'plain' && same ? '<b>A tie: both refuse this request.</b>' : '<b>Motion refuses this request.</b>';
  return `${lead} With this tempo allowance this clip cannot get down to the ${limit} mm limit; the Motion picture is a diagnostic, not a solution.`;
}

// A new request restarts the take, as the protocol says. A paused picture
// keeps its moment so the same instant can be compared across requests.
function request() {
  plans = lab.compare(state.clip, state.speed, state.profile);
  const base = plans[state.versus], motion = plans.motion;
  stage.load([base, motion], state.speed, num(state.speed, 2));
  if (state.playing) state.time = 0;
  const clip = lab.clips.find(c => c.id === state.clip), method = methods[state.versus];
  const top = Math.max(base.slipMm, motion.slipMm, 4 * motion.toleranceMm) * 1.04;
  score(halves[0], base, state.versus, top);
  score(halves[1], motion, 'motion', top);
  $('leftTag').textContent = method.tag;
  $('rightTag').textContent = state.versus === 'plain' ? 'Same task, with the package' : 'After';
  $('leftHow').textContent = method.how;
  $('left').setAttribute('aria-label', method.name);
  $('verdict').innerHTML = verdict(base, motion);
  $('cueSpeed').textContent = num(state.speed, 2);
  $('cue').hidden = false;
  $('zone').textContent = `±${num(motion.toleranceMm, 0)} mm allowance`;
  $('speed').value = state.speed;
  $('speedValue').textContent = `${num(state.speed, 2)} m/s`;
  $('native').style.left = `${(clip.native - clip.min) / (clip.max - clip.min) * 100}%`;
  $('native').hidden = false;
  press($('clips'), 'clip', state.clip);
  press($('versus'), 'versus', state.versus);
  press($('tempo'), 'profile', state.profile);
  for (const stop of $('stops').children) stop.setAttribute('aria-pressed', String(Math.abs(Number(stop.dataset.speed) - state.speed) < 5e-4));
  const offer = $('suggest'), other = motion.accepted ? null : lab.suggest(state.clip, state.speed, state.profile);
  offer.hidden = motion.accepted;
  offer.disabled = !other;
  if (other) {
    offer.dataset.clip = other.id;
    offer.innerHTML = `Switch to the <b>${other.label}</b> clip at the same speed <small>tempo ×${num(other.playback, 2)}</small>`;
  } else if (!motion.accepted) {
    offer.textContent = state.profile === 'wide' ? 'All three clips are refused at this speed' : 'All three clips are refused at this tempo allowance';
  }
  document.dispatchEvent(new CustomEvent('escort:request', {detail: {id: state.clip, velocity: state.speed, profile: state.profile}}));
  share();
  settle = 40;
}

function clock() {
  if (!scrubbing) $('scrub').value = state.time;
  $('clock').textContent = `${num(state.time, 2)} s`;
  $('scrub').style.setProperty('--at', `${state.time / RUN * 100}%`);
}

function tick(now) {
  const dt = Math.min((now - last) / 1000, .1);
  last = now;
  // Off screen the take holds still and nothing is drawn.
  if (!seen) return requestAnimationFrame(tick);
  if (state.playing && plans) {
    state.time += dt * state.rate;
    if (state.time >= RUN) {
      state.time = 0;
      host.classList.remove('retake');
      void host.offsetWidth;
      host.classList.add('retake');
    }
  }
  if (state.playing || settle > 0) {
    settle--;
    const tags = stage.frame(state.time, dt);
    const feet = state.view === 'feet', width = host.dataset.split === 'cols' ? host.clientWidth / 2 : host.clientWidth;
    const height = host.dataset.split === 'cols' ? host.clientHeight : host.clientHeight / 2;
    halves.forEach((half, i) => half.tags.forEach((node, k) => {
      const tag = feet ? tags[i][k] : null;
      node.hidden = !tag;
      if (!tag) return;
      node.textContent = `${tag.mm > 0 ? '+' : tag.mm < 0 ? '−' : ''}${num(Math.abs(tag.mm), Math.abs(tag.mm) < 10 ? 1 : 0)} mm`;
      node.classList.toggle('bad', tag.bad);
      node.style.transform = `translate(${(tag.x * width).toFixed(1)}px, ${(tag.y * height).toFixed(1)}px) translate(-50%, -100%)`;
    }));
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
  state.time = Math.min(RUN - FRAME, Math.max(0, seconds));
  settle = 40;
}

function look(name) {
  state.view = name;
  stage.setView(name);
  host.dataset.view = name;
  press($('views'), 'view', name);
  $('home').hidden = true;
  settle = 40;
  if (lab) share();
}

function go(patch) {
  Object.assign(state, patch);
  request();
}

$('views').addEventListener('click', event => event.target.dataset.view && look(event.target.dataset.view));
$('home').addEventListener('click', () => {
  stage.home();
  $('home').hidden = true;
  settle = 40;
});
stage.onmove = () => {
  $('home').hidden = false;
  settle = 40;
};
stage.onstale = () => { settle = 40; };
new IntersectionObserver(entries => { seen = entries.at(-1).isIntersecting; }).observe(host);
$('play').addEventListener('click', () => play(!state.playing));
$('back').addEventListener('click', () => { play(false); seek(state.time - FRAME); });
$('fwd').addEventListener('click', () => { play(false); seek(state.time + FRAME); });
$('rate').addEventListener('click', event => {
  if (!event.target.dataset.rate) return;
  state.rate = Number(event.target.dataset.rate);
  press($('rate'), 'rate', event.target.dataset.rate);
});
$('scrub').addEventListener('pointerdown', () => { scrubbing = true; });
addEventListener('pointerup', () => { scrubbing = false; });
$('scrub').addEventListener('input', event => { play(false); seek(Number(event.target.value)); });
$('versus').addEventListener('click', event => event.target.dataset.versus && lab && go({versus: event.target.dataset.versus}));
$('tempo').addEventListener('click', event => event.target.dataset.profile && lab && go({profile: event.target.dataset.profile}));
$('clips').addEventListener('click', event => {
  const button = event.target.closest('button');
  if (button) go({clip: button.dataset.clip});
});
$('stops').addEventListener('click', event => event.target.dataset.speed && go({speed: Number(event.target.dataset.speed)}));
$('speed').addEventListener('input', event => go({speed: Number(event.target.value)}));
$('suggest').addEventListener('click', event => go({clip: event.currentTarget.dataset.clip}));
addEventListener('keydown', event => {
  if (event.target.closest('input, select, textarea, button, a, canvas') || event.metaKey || event.ctrlKey || event.altKey || !plans) return;
  if (event.key === ' ') play(!state.playing);
  else if (event.key === ',') { play(false); seek(state.time - FRAME); }
  else if (event.key === '.') { play(false); seek(state.time + FRAME); }
  else return;
  event.preventDefault();
});

play(state.playing);
look(state.view);
clock();
requestAnimationFrame(tick);

// The result sheet does not wait for the model, and the model does not wait
// for it; a cell of the sheet drives the stage once both exist.
const sheet = fetch('./results.json').then(response => {
  if (!response.ok) throw new Error(`results.json ${response.status}`);
  return response.json();
});

try {
  const {loadEscort} = await import('./engine.mjs');
  lab = await loadEscort();
} catch (error) {
  host.dataset.state = 'failed';
  $('status').textContent = `The mannequin could not be loaded: ${error.message}`;
  $('rigStatus').textContent = 'The mannequin could not be loaded.';
  showResults($('results'), sheet, new Map(), null);
  throw error;
}

if (!lab.clips.some(clip => clip.id === state.clip)) state.clip = lab.defaultId;
const first = lab.clips.find(clip => clip.id === state.clip);
if (!(state.speed >= first.min && state.speed <= first.max)) state.speed = first.speed;
$('speed').min = first.min;
$('speed').max = first.max;
$('speed').disabled = false;
$('clips').replaceChildren(...lab.clips.map(clip => {
  const button = document.createElement('button');
  button.dataset.clip = clip.id;
  button.title = `Recorded average speed ${num(clip.native, 2)} m/s`;
  button.textContent = clip.label;
  return button;
}));
// Starter speeds of the three clips and the two refusals worth seeing.
$('stops').replaceChildren(...[...new Set([...lab.clips.map(clip => clip.speed), 1.7, 2])].sort((a, b) => a - b).map(speed => {
  const button = document.createElement('button');
  button.dataset.speed = speed;
  button.textContent = num(speed, 2);
  return button;
}));

stage.mount([lab.create(), lab.create()]);
if (still) state.time = 3.2;
request();
host.dataset.state = 'ready';
$('status').textContent = '';

showResults($('results'), sheet, new Map(lab.clips.map(clip => [clip.id, clip.label])), row => {
  play(!still);
  go({clip: row.id, speed: row.velocity, profile: row.profile, versus: row.method === 'motion' ? state.versus : row.method});
  host.scrollIntoView({behavior: still ? 'auto' : 'smooth', block: 'center'});
});

const {showRig} = await import('./inspect.mjs');
showRig(lab, still);
