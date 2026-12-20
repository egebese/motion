// Page wiring of Gate Run. It loads the Knight, has the library repair one
// clip per pace, once, and then runs the game of play-logic.mjs with both
// knights of play-world.mjs posed from its single state. Every figure on the
// page is read back from those two knights; none is written here.
import {readGlb} from './glb.mjs';
import {mm, escape} from './format.mjs';
import {bake, createCast} from './play-cast.mjs';
import {createWorld, viewNames} from './play-world.mjs';
import {DT, course, start, step, copy, seconds, medal, signal, autopilot, createMeter, spread, tally} from './play-logic.mjs';

const $ = id => document.getElementById(id);
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const feet = ['Left sole', 'Right sole'];
const ends = {
  won: ['Through the keep gate', ''],
  caught: ['Caught', 'The gate was shut when the Knight stood in it. Watch the lamps: amber means it shuts within the next half second.'],
  heard: ['Too fast', ''],
  late: ['Out of time', `The keep closes after ${course.limit} seconds.`],
};
const medals = {gold: 'Gold', silver: 'Silver', bronze: 'Bronze'};
const whose = {demo: 'the auto-demo', play: 'your run', replay: 'the replay of your run'};
const touch = matchMedia('(hover: none)').matches;

const shell = $('console'), host = $('stage');
const sides = [0, 1].map(i => ({mm: $(`mm${i}`), sum: $(`sum${i}`), cam: $(`cam${i}`), foot: $(`foot${i}`), drift: $(`drift${i}`), held: null}));
let world, paces, meter, pilot = [], bakes = [];
// The run on screen. `mode` is `demo`, `play` or `replay`; `script` drives the last two kinds of run.
const run = {mode: 'demo', s: null, prev: null, script: [], at: 0, want: 0, sent: 0, record: [], acc: 0, rate: 1, paused: false, over: 0};
// The last run that ended, kept for the table while the next one has nothing to show yet.
let mine = null, ended = null, view = 'run', last = performance.now(), seen = true, settle = 3;

function say(kind, text) {
  shell.dataset.state = kind;
  $('status').textContent = text;
}
function press(group, key, value) {
  for (const button of group.querySelectorAll(`button[data-${key}]`)) button.setAttribute('aria-pressed', String(button.dataset[key] === String(value)));
}
const text = (node, value) => {
  if (node.textContent !== value) node.textContent = value;
};

// ── Loading and the one bake ───────────────────────────────────────────────

async function load() {
  const response = await fetch(new URL('./field/knight.glb', import.meta.url));
  if (!response.ok) throw new Error(`The Knight could not be loaded (${response.status}).`);
  const {scene, clips} = await readGlb(await response.arrayBuffer());
  say('loading', 'Repairing four clips with Motion Ground…');
  await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));
  const baked = await bake(scene, clips), cast = createCast(scene, baked);
  ({paces, bakes} = baked);
  world.cast(cast);
  meter = createMeter(paces, {
    sample: cast.sole,
    opened: world.opened,
    closed(trace, plant) {
      world.closed(trace, true);
      sides.forEach((side, i) => { side.held = {foot: trace.foot, mm: plant.mm[i]}; });
      ledger();
    },
    dropped: trace => world.closed(trace, false),
  });
  pilot = autopilot(paces);
  describe(baked.spent);
  build();
  begin('demo');
  say('ready', '');
}

// What the library did, said as it reports it. A clip it stepped aside on is never dressed as a repair.
function describe(spent) {
  const aside = bakes.filter(({made}) => made.detection.method !== 'plant');
  $('bakeNote').textContent = `Here the four repairs took ${spent < 10 ? spent.toFixed(1) : Math.round(spent)} ms in all, when the page loaded.`;
  if (aside.length) {
    $('rightTag').innerHTML = 'Autorepair <small>(see table)</small>';
    $('rightNote').textContent = `${aside.map(({rung}) => rung.name).join(', ')}: not pinned by the library`;
  }
  ledger();
}

function ledger() {
  const live = meter.plants.length || !ended, plants = live ? meter.plants : ended.plants, cut = live ? meter.cut : ended.cut;
  const by = paces.map((_, pace) => tally(plants.filter(plant => plant.pace === pace)));
  $('rows').innerHTML = bakes.map(({rung, row, clip, made, bench}, i) => {
    const d = made.detection, speed = row.velocity[2], run = by[i];
    return `<tr><th scope="row">${rung.name}</th><td>${escape(clip.name)} · ${speed ? `${speed.toFixed(2)} m/s` : 'in place'}</td><td><code>${escape(d.refusal ? `${d.method}: ${d.refusal}` : d.method)}</code></td>`
      + `<td class="raw">${mm(bench.rawSkinMm)}</td><td class="fixed">${mm(bench.fixedSkinMm)}</td>`
      + (run.count ? `<td>${run.count}</td><td class="raw">${mm(run.sides[0].mean)}</td><td class="fixed">${mm(run.sides[1].mean)}</td>` : '<td>0</td><td>—</td><td>—</td>') + '</tr>';
  }).join('');
  $('cutNote').textContent = plants.length + cut ? `${live ? `In ${whose[run.mode]} so far` : `In ${whose[ended.mode]}, the last to end`}: ${plants.length} plants scored, ${cut} cut by a change of pace.` : '';
}

// ── The game ───────────────────────────────────────────────────────────────

function build() {
  $('paces').innerHTML = paces.map((pace, i) => `<button type="button" data-pace="${i}" aria-pressed="false"><kbd>${i + 1}</kbd><b>${pace.name}</b><small>${pace.speed ? `${pace.speed.toFixed(2)} m/s` : 'stand'}</small></button>`).join('');
  $('track').insertAdjacentHTML('afterbegin', course.obstacles.map((o, i) => {
    const at = o.z / course.length * 100;
    return o.kind === 'hush'
      ? `<i class="zone" data-surface="${o.surface}" style="left:${at}%;width:${(o.end - o.z) / course.length * 100}%" title="${o.surface === 'carpet' ? 'Carpet: no faster than a walk' : 'Planks: no faster than a creep'}"></i>`
      : `<i class="gate" data-i="${i}" data-kind="${o.kind}" style="left:${at}%" title="${o.kind === 'gate' ? 'Portcullis' : 'Blade'}"></i>`;
  }).join(''));
  $('medals').textContent = `gold ${course.medals.gold} s · silver ${course.medals.silver} s`;
}

/** Starts a run: the auto-demo, a run of the player's own, or the replay of the last one. */
function begin(mode, want = 0) {
  Object.assign(run, {mode, s: start(paces), prev: null, at: 0, want: mode === 'play' ? want : 0, sent: 0, acc: 0, paused: false, over: 0});
  run.script = mode === 'demo' ? pilot : mode === 'replay' ? mine.script : [];
  if (mode === 'play') {
    run.record = [];
    run.rate = 1;
  } else if (mode === 'replay') run.rate = .25;
  // Only a run of the player's own waits through the countdown: nothing happens in it but the gates moving.
  if (mode !== 'play') while (run.s.tick < -48) step(paces, run.s, 0);
  run.prev = copy(run.s);
  meter.reset();
  world.wipe();
  for (const side of sides) side.held = null;
  shell.dataset.mode = mode;
  shell.dataset.over = '';
  $('card').hidden = true;
  $('play').firstChild.textContent = mode === 'play' ? 'Restart ' : mode === 'replay' ? 'Play again ' : 'Play it yourself ';
  $('mode').textContent = {demo: 'Auto-demo', play: 'Your run', replay: 'Replay'}[mode];
  $('pause').setAttribute('aria-pressed', 'false');
  press($('rate'), 'rate', run.rate);
  for (const button of $('rate').querySelectorAll('button')) button.disabled = mode === 'play';
  ledger();
  if (mode === 'play') host.focus({preventScroll: true});
  settle = 3;
}

function tick() {
  const before = copy(run.s);
  if (run.mode === 'play') {
    if (run.want !== run.sent) run.record.push([run.s.tick, run.sent = run.want]);
  } else while (run.at < run.script.length && run.script[run.at][0] <= run.s.tick) run.want = run.script[run.at++][1];
  step(paces, run.s, run.want);
  meter.advance(before, run.s);
  run.prev = before;
  if (run.s.status !== 'run') finish();
}

function finish() {
  const {s, mode} = run, [title, why] = ends[s.status], o = course.obstacles[s.cause];
  if (mode === 'play') mine = {script: run.record.slice(), status: s.status};
  ended = {mode, plants: meter.plants.slice(), cut: meter.cut};
  ledger();
  shell.dataset.over = s.status;
  run.over = performance.now();
  settle = 3;
  if (mode === 'demo') return;
  const all = tally(meter.plants), won = s.status === 'won', grade = medal(s);
  $('cardKind').textContent = mode === 'replay' ? 'Replay of your run' : won ? `${medals[grade]} · ${seconds(s).toFixed(1)} s` : `${s.next} of ${course.obstacles.length} cleared · ${seconds(s).toFixed(1)} s`;
  $('cardTitle').textContent = mode === 'replay' && won ? `${title} in ${seconds(s).toFixed(1)} s` : title;
  $('cardText').textContent = won
    ? grade === 'gold' ? 'Under the gold time.' : `${grade === 'silver' ? 'Gold' : 'Silver'} is ${course.medals[grade === 'silver' ? 'gold' : 'silver']} s. The auto-demo shows one way to do it.`
    : s.status === 'heard' ? (o.surface === 'carpet' ? 'No running on the carpet: a walk at most.' : 'The planks creak under anything faster than a creep.') : why;
  $('cardNumbers').innerHTML = all.count ? ['Untreated', 'Autorepair'].map((name, i) =>
    `<div data-side="${i ? 'fixed' : 'raw'}"><dt>${name}</dt><dd>${mm(all.sides[i].mean)} <small>mm mean</small></dd><dd class="more">${mm(all.sides[i].worst)} mm worst · ${(all.sides[i].sum / 1000).toFixed(2)} m in all</dd></div>`).join('') : '';
  $('cardFine').textContent = all.count
    ? `Sole slide over the ${all.count} plants this run scored, the same ones for both halves.${meter.cut ? ` ${meter.cut} more were cut by a change of pace and count for neither.` : ''}`
    : 'No plant was scored in this run: a plant counts once a whole planted window passes at one pace.';
  $('slow').disabled = !mine;
  $('card').hidden = false;
  $('again').focus({preventScroll: true});
}

function pace(index) {
  const wanted = Math.max(0, Math.min(paces.length - 1, index));
  if (run.mode !== 'play' || run.s.status !== 'run') return begin('play', wanted);
  run.want = wanted;
}

// ── One frame ──────────────────────────────────────────────────────────────

function frame(now) {
  const dt = Math.min((now - last) / 1000, .1);
  last = now;
  requestAnimationFrame(frame);
  if (!seen || !paces) return;
  const going = run.s.status === 'run' && !run.paused;
  if (going) {
    run.acc += dt * run.rate;
    let n = 0;
    for (; run.acc >= DT && run.s.status === 'run' && n < 12; n++, run.acc -= DT) tick();
    if (n === 12) run.acc = 0;
  } else if (run.mode === 'demo' && run.over && now - run.over > 3500 && !still) begin('demo');
  if (!going && settle-- <= 0) return;
  const s = run.s, f = s.status === 'run' ? run.acc / DT : 1, a = run.prev;
  // Drawn between the last two ticks, so slow motion stays smooth.
  const shown = {...s, z: a.z + (s.z - a.z) * f, cycles: a.cycles + (s.cycles - a.cycles) * f, idle: a.idle + (s.idle - a.idle) * f, tick: a.tick + (s.tick - a.tick) * f, w: s.w.map((w, i) => a.w[i] + (w - a.w[i]) * f)};
  hud(shown, world.frame(shown, going ? dt : 0));
}

function hud(s, lenses) {
  const t = s.tick * DT;
  text($('clock'), Math.max(0, t).toFixed(1));
  $('runner').style.left = `${Math.min(100, s.z / course.length * 100)}%`;
  text($('gates'), `${s.next} / ${course.obstacles.length}`);
  for (const gate of $('track').querySelectorAll('.gate')) {
    const state = signal(course.obstacles[gate.dataset.i], t);
    if (gate.dataset.state !== state) gate.dataset.state = state;
  }
  // Before the clock starts the knight stands; say so, and what is asked for.
  const waiting = t < 0 && s.status === 'run';
  text($('count'), waiting ? (run.mode === 'play' ? 'Ready' : '') : t < .7 && s.status === 'run' && run.mode === 'play' ? 'Go' : '');
  text($('tip'), run.mode === 'play' ? (waiting ? (touch ? 'Tap a pace below to set it. Halt stops the Knight.' : '↑ ↓ or 1 to 4 set the pace · Space halts') : '')
    : run.mode === 'demo' && s.status !== 'run' ? `The auto-demo ${s.status === 'won' ? `finished in ${t.toFixed(1)} s` : 'ended'}${still ? '.' : ' and starts again.'}` : '');
  const o = course.obstacles[s.next], near = o && s.status === 'run' && o.z - s.z < 4.5;
  const cap = near && o.kind === 'hush' ? o.limit : Infinity;
  text($('call'), !near ? '' : o.kind === 'hush' ? (o.surface === 'carpet' ? 'Carpet · walk at most' : 'Planks · creep at most') : o.kind === 'gate' ? 'Portcullis' : 'Blade');
  $('call').dataset.kind = near ? o.kind : '';
  for (const button of $('paces').children) {
    const i = Number(button.dataset.pace), on = String(i === s.target), over = String(paces[i].speed > cap + 1e-9);
    if (button.getAttribute('aria-pressed') !== on) button.setAttribute('aria-pressed', on);
    if (button.dataset.over !== over) button.dataset.over = over;
  }
  const all = tally(meter.plants);
  sides.forEach((side, i) => {
    const lens = lenses[i], trace = meter.live.find(live => live.foot === lens?.foot);
    text(side.mm, side.held ? mm(side.held.mm) : '—');
    text(side.sum, all.count ? `${all.count} plants · mean ${mm(all.sides[i].mean)} mm · ${(all.sides[i].sum / 1000).toFixed(2)} m in all` : 'No plant scored yet');
    if (!lens) return;
    const locked = lens.locked && lens.foot >= 0;
    side.cam.dataset.locked = String(locked);
    text(side.foot.firstElementChild, locked ? feet[lens.foot] : 'Plant camera');
    text(side.foot.lastElementChild, locked ? ' · held still in the world' : ' · following');
    text(side.drift, !locked ? '' : trace ? `${mm(spread(trace.points, 2 * i))} mm` : side.held ? `${mm(side.held.mm)} mm` : '');
    if (!locked) return;
    const moved = (lens.now - lens.land) / world.lens * 100;
    side.cam.style.setProperty('--now', `${moved.toFixed(2)}%`);
    side.cam.style.setProperty('--low', `${Math.min(0, moved).toFixed(2)}%`);
    side.cam.style.setProperty('--wide', `${Math.abs(moved).toFixed(2)}%`);
  });
}

// ── Controls ───────────────────────────────────────────────────────────────

function pause(on = !run.paused) {
  run.paused = on && run.s.status === 'run';
  settle = 3;
  $('pause').setAttribute('aria-pressed', String(run.paused));
  shell.dataset.paused = String(run.paused);
}
function camera(name) {
  view = name;
  world.setView(name);
  press($('views'), 'view', name);
  settle = 3;
}
function cams(on) {
  $('cams').checked = on;
  shell.dataset.cams = String(on);
  world.setInsets(on);
  world.layout();
  settle = 3;
}

function wire() {
  // A press, not a click: a pace has to answer at once under a thumb. A click with no pointer is the keyboard's.
  $('paces').addEventListener('pointerdown', event => {
    const button = event.target.closest('button');
    if (!button) return;
    event.preventDefault();
    pace(Number(button.dataset.pace));
  });
  $('paces').addEventListener('click', event => {
    const button = event.target.closest('button');
    if (button && event.detail === 0) pace(Number(button.dataset.pace));
  });
  for (const id of ['play', 'again']) $(id).addEventListener('click', () => begin('play'));
  $('slow').addEventListener('click', () => mine && begin('replay'));
  $('watch').addEventListener('click', () => begin('demo'));
  $('pause').addEventListener('click', () => pause());
  $('rate').addEventListener('click', event => {
    const rate = Number(event.target.dataset.rate);
    if (!rate || run.mode === 'play') return;
    run.rate = rate;
    press($('rate'), 'rate', rate);
  });
  $('views').addEventListener('click', event => viewNames.includes(event.target.dataset.view) && camera(event.target.dataset.view));
  $('cams').addEventListener('change', event => cams(event.target.checked));
  addEventListener('keydown', event => {
    if (!paces || event.metaKey || event.ctrlKey || event.altKey || event.target.closest('a, input, select, textarea')) return;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key, live = run.mode === 'play' && run.s.status === 'run';
    // A focused button keeps its own Enter and Space.
    if (event.target.closest('button') && (key === ' ' || key === 'Enter')) return;
    if (key === 'Enter' || key === 'r') begin('play');
    else if (key === ' ') live ? pace(0) : begin('play');
    else if (key >= '1' && key <= String(paces.length)) pace(Number(key) - 1);
    else if (['ArrowUp', 'ArrowRight', 'w', 'd'].includes(key)) pace(live ? run.want + 1 : 1);
    else if (['ArrowDown', 'ArrowLeft', 's', 'a'].includes(key)) pace(live ? run.want - 1 : 0);
    else if (key === 'p') pause();
    else if (key === 'v') mine && begin('replay');
    else if (key === 'c') camera(viewNames[(viewNames.indexOf(view) + 1) % viewNames.length]);
    else if (key === 'f') cams(!$('cams').checked);
    else if (key === 'Escape') begin('demo');
    else return;
    event.preventDefault();
  });
  new IntersectionObserver(entries => {
    seen = entries.at(-1).isIntersecting;
    settle = 3;
  }).observe(host);
  // A hidden tab stops the frames; a run of the player's own waits there instead of losing time.
  document.addEventListener('visibilitychange', () => document.hidden && run.mode === 'play' && pause(true));
}

try {
  world = createWorld(host, $('scene'), {halves: [$('left'), $('right')], lenses: [$('lens0'), $('lens1')]}, course);
  world.onstale = () => { settle = 3; };
  wire();
  await load();
  // With reduced motion asked for, nothing moves until a run is started by hand.
  if (still) pause(true);
  requestAnimationFrame(frame);
} catch (error) {
  say('error', error.message);
  console.error(error);
}
