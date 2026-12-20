// Page wiring of the three games. It loads GAUGE, has the lab's engine repair
// the clips of the chosen game once, and then runs the game of
// scenarios/logic.mjs with both figures of scenarios-world.mjs posed from its
// single state. Every figure on the page is read back from those two figures
// or from the engine's own measurement of the baked clips; none is written here.
import {mm, escape} from './format.mjs';
import {loadGauge, createTroupe} from './scenarios-cast.mjs';
import {createWorld, viewNames} from './scenarios-world.mjs';
import {ACT, DT, autopilot, copy, createMeter, digest, goals, medal, ready, seconds, sensor, start, step, tally} from './scenarios/logic.mjs';
import {limbs, specs} from './scenarios/specs.mjs';

const $ = id => document.getElementById(id);
const still = matchMedia('(prefers-reduced-motion: reduce)').matches, touch = matchMedia('(hover: none)').matches;
const medals = {gold: 'Gold', silver: 'Silver', bronze: 'Bronze'};
const whose = {demo: 'the auto-demo', play: 'your run', replay: 'the redo of your run'};
const sourceName = {labelled: 'Authored contacts', auto: 'Automatic contacts'};

const shell = $('console'), host = $('stage'), query = new URLSearchParams(location.search);
const sides = [0, 1].map(i => ({mm: $(`mm${i}`), last: $(`last${i}`), sum: $(`sum${i}`), held: null}));
const pick = (list, key, fallback) => list.some(item => item === key || item.id === key || item.key === key) ? key : fallback;
const choice = {game: pick(specs, query.get('game'), 'action'), build: query.get('build'), contacts: pick(['labelled', 'auto'], query.get('contacts'), 'labelled')};
let world, troupe, made = null, rules = null, meter = null, pilot = [];
// The run on screen. `mode` is `demo`, `play` or `replay`; `script` is the input log that drives the first and the last.
const run = {mode: 'demo', s: null, prev: null, script: [], at: 0, queue: [], record: [], acc: 0, rate: 1, paused: false, over: 0, apart: 0};
// The player's last run of each game, by what was staged; and the last run that ended, kept for the table.
const kept = new Map();
let ended = null, view = pick(viewNames, query.get('view'), 'chase'), last = performance.now(), seen = true, ticket = 0;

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
const stagedKey = () => [made.spec.id, made.build.key, made.contacts].join();
const P = () => rules.paces.length;
const channelName = c => c < P() ? rules.paces[c].name : rules.actions[c - P()].name;

// ── Choosing a game: the one bake ──────────────────────────────────────────

async function choose(patch = {}) {
  Object.assign(choice, patch);
  const mine = ++ticket, spec = specs.find(item => item.id === choice.game);
  if (!spec.builds.some(build => build.key === choice.build)) choice.build = spec.build ?? spec.builds[0].key;
  for (const tab of $('games').children) tab.setAttribute('aria-selected', String(tab.dataset.game === spec.id));
  shell.dataset.game = spec.id;
  $('card').hidden = true;
  say('loading', `Repairing the ${spec.paces.length + spec.actions.length} clips of ${spec.name} with Motion Ground…`);
  // The status is painted before the bake holds the tab.
  await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));
  if (mine !== ticket) return;
  made = troupe.stage(spec.id, choice);
  rules = made.rules;
  world.load(made);
  meter = createMeter(rules, {
    sample: made.cast.contact,
    closed(stance, plant) {
      world.closed(stance);
      sides.forEach((side, i) => { side.held = {chain: plant.chain, mm: plant.mm[i]}; });
      ledger();
    },
  });
  pilot = autopilot(rules);
  const next = new URLSearchParams({game: spec.id, ...spec.builds.length > 1 ? {build: made.build.key} : {}, ...made.contacts === 'auto' ? {contacts: 'auto'} : {}, ...view === 'chase' ? {} : {view}});
  history.replaceState(null, '', `?${next}${location.hash}`);
  build();
  describe();
  begin('demo');
  say('ready', '');
}

// The deck, the lane strip and the words that belong to the chosen game.
function build() {
  const {spec} = made;
  const rows = spec.stances.map(stance => rules.paces.map((pace, i) => ({pace, i})).filter(({pace}) => pace.stance === stance.key));
  $('paces').style.setProperty('--cols', Math.max(...rows.map(row => row.length)));
  $('paces').innerHTML = rows.map(row => row.map(({pace, i}) => {
    const factor = pace.speed / pace.authored, as = Math.abs(factor - 1) < .005 ? 'as authored' : `${factor.toFixed(2)}× authored`;
    return `<button type="button" data-pace="${i}" aria-pressed="false" data-over="false" title="${escape(made.bakes[i].move.title)}, carried at ${pace.speed.toFixed(2)} m/s: ${as}. Its clip plays at its own tempo, ${pace.period.toFixed(2)} s a cycle"><kbd>${i + 1}</kbd><b>${escape(pace.name)}</b><small>${pace.speed.toFixed(2)} m/s · ${Math.abs(factor - 1) < .005 ? 'authored' : `${factor.toFixed(2)}×`}</small></button>`;
  }).join('') + '<i hidden></i>'.repeat(Math.max(...rows.map(r => r.length)) - row.length)).join('');
  $('acts').innerHTML = rules.actions.map((action, k) => `<button type="button" data-act="${k}" title="${escape(made.bakes[P() + k].move.title)}: ${escape(made.bakes[P() + k].move.description)}"><kbd>Space</kbd><b>${escape(action.name)}</b><small>${action.duration.toFixed(2)} s · ${Math.abs(action.path.at(-1)) > .005 ? `${action.path.at(-1).toFixed(2)} m of its own travel` : 'in place'}</small></button>`).join('');
  $('builds').hidden = spec.builds.length < 2;
  $('builds').dataset.label = 'Body';
  $('contacts').dataset.label = 'Contacts';
  $('builds').innerHTML = spec.builds.map(item => `<button type="button" data-build="${item.key}" aria-pressed="${item.key === made.build.key}" title="Thigh and shin at ${item.legs.toFixed(2)} of their authored length. Joints, skin and bind matrices are rebuilt; trunk, arms and boots are unchanged">${escape(item.name)}</button>`).join('');
  press($('contacts'), 'contacts', made.contacts);
  $('keys').textContent = touch ? spec.touch : `${spec.keys} · Enter plays · R resets · E redoes your last run · V changes the camera · P pauses`;

  const {course} = rules, at = z => `${(clamp(z / course.length) * 100).toFixed(2)}%`, wide = (a, b) => `${((clamp(b / course.length) - clamp(a / course.length)) * 100).toFixed(2)}%`;
  const marks = course.items.map((item, i) => item.kind === 'low' ? `<i class="zone" style="left:${at(item.from)};width:${wide(item.from, item.to)}" title="${escape(item.name)}: a low pose only"></i>`
    : item.kind === 'mark' ? `<i class="dot" data-i="${i}" style="left:${at(item.z)}" title="Mark: a steady aim at ${item.max.toFixed(2)} m/s or less"></i>`
    : `<i class="dot" data-i="${i}" style="left:${at(item.z)}" title="Ward: lunge from the band before it"></i>`);
  if (course.pad) marks.push(`<i class="zone" data-kind="pad" style="left:${at(course.pad.from)};width:${wide(course.pad.from, course.length)}" title="Signal pad"></i>`);
  for (const node of [...$('track').querySelectorAll('.zone, .dot')]) node.remove();
  $('track').insertAdjacentHTML('afterbegin', marks.join(''));
  $('rightTag').innerHTML = `Motion Ground <small>(${made.contacts === 'auto' ? 'automatic' : 'authored'} contacts)</small>`;
  $('note0').textContent = spec.builds.length > 1 ? `${made.build.name}: the clip as a game retargets it` : 'Clips as the game plays them';
}

// What the engine did, said as it measured it. A clip the repair left sliding is never dressed as a repair.
function describe() {
  const {spec, bakes, legs} = made, missed = bakes.filter(({take}) => failed(take));
  $('bakeNote').textContent = `Here the ${bakes.length} repairs of ${spec.name} took ${made.spent < 10 ? made.spent.toFixed(1) : Math.round(made.spent)} ms in all.`;
  $('note1').textContent = missed.length ? `Not repaired here: ${missed.map(({item}) => item.name).join(', ')}` : 'Baked once, when the game was chosen';
  $('contactNote').innerHTML = (made.contacts === 'auto'
    ? '<b>Automatic, in this run.</b> The solver was given joint positions only and found the plants itself; the author’s labels were kept from it. They are still what the meter measures on, for both halves, so a plant the detector missed counts in full.'
    : '<b>Authored, in this run.</b> Every movement of the lab’s catalogue was written with its contacts: which foot or hand is down, on which point, from when to when. The solver was given those labels. The meter uses the same labels to know when to look, on both halves.')
    + ` Switch <b>Contacts</b> under the picture to ${made.contacts === 'auto' ? 'give the solver the labels' : 'make the solver find them itself'}: everything else stays as it is.`
    + (legs ? ` <b>${escape(made.build.name)}:</b> thigh and shin are ${made.build.legs.toFixed(2)} of their authored length, so the hip rests at ${legs.now.hip.toFixed(3)} m instead of ${legs.was.hip.toFixed(3)} m. Before either half plays it, the game carries the clip’s pelvis higher or lower in that proportion, as a plain retarget does; every joint angle is the authored one.` : '');
  ledger();
}
/** A bake whose repaired clip slides about as much as the untreated one, or more. */
const failed = take => take.metrics.raw.denseMm > 1 && take.metrics.ground.denseMm > .5 * take.metrics.raw.denseMm;

function ledger() {
  if (!made) return;
  const live = meter.plants.length || !ended || ended.key !== stagedKey(), plants = live ? meter.plants : ended.plants, cut = live ? meter.cut : ended.cut, mode = live ? run.mode : ended.mode;
  $('rows').innerHTML = made.bakes.map(({item, move, factor, take}, c) => {
    const pace = c < P() ? rules.paces[c] : null, action = pace ? null : rules.actions[c - P()], t = tally(plants.filter(plant => plant.channel === c));
    const raw = take.metrics.raw.denseMm, fixed = take.metrics.ground.denseMm, d = take.detection;
    const speed = pace ? `${pace.speed.toFixed(2)} m/s${Math.abs(factor - 1) < .005 ? ', as authored' : `, ${factor.toFixed(2)}× its authored ${pace.authored.toFixed(2)}`}` : Math.abs(action.path.at(-1)) > .005 ? `${action.path.at(-1).toFixed(2)} m of its own travel` : 'in place';
    return `<tr><th scope="row">${escape(item.name)}<small>${pace ? escape(made.spec.stances.find(s => s.key === pace.stance).name) : 'action'}</small></th>`
      + `<td>${escape(move.title)} <code>${escape(move.id)}</code><small>${speed} · ${take.duration.toFixed(2)} s ${move.loop ? 'cycle' : 'once'}</small></td>`
      + `<td>${made.contacts === 'auto' ? `Automatic<small>${d ? `${Math.round(d.recall * 100)}% of labelled samples found, ${Math.round(d.precision * 100)}% of found ones labelled` : ''}</small>` : `Authored<small>${take.segments.length} plants on ${new Set(take.segments.map(s => s.i)).size} limbs</small>`}</td>`
      + `<td class="raw">${mm(raw)}</td><td class="fixed${failed(take) ? ' miss' : ''}">${mm(fixed)}</td>`
      + (t.count ? `<td>${t.count}</td><td class="raw">${mm(t.sides[0].mean)}</td><td class="fixed${t.sides[0].mean > 1 && t.sides[1].mean > .5 * t.sides[0].mean ? ' miss' : ''}">${mm(t.sides[1].mean)}</td>` : '<td>0</td><td>—</td><td>—</td>') + '</tr>';
  }).join('');
  $('cutNote').textContent = plants.length + cut ? `In ${whose[mode]}${live ? ' so far' : ', the last to end'}: ${plants.length} stances scored, ${cut} touched by a blend and scored for neither.` : '';
}

// The one state both halves are posed from, and the list of inputs that made it.
function proof() {
  const {s, mode} = run, script = mode === 'play' ? run.record : run.script, given = script.filter(([tick]) => tick < s.tick || s.status !== 'run');
  $('proofMode').textContent = `${made.spec.name} · ${whose[mode]}`;
  $('proof').innerHTML = [
    ['Simulations', '1, stepped 120 times a second; both figures are posed from its state'],
    ['Rig and source', `GAUGE, ${made.build.legs === 1 ? 'as authored' : `${made.build.name.toLowerCase()} (${made.build.legs.toFixed(2)}×)`}: two copies of one skeleton and one skin`],
    ['Input log', `${given.length} input${given.length === 1 ? '' : 's'} · fingerprint <code>${digest(given)}</code>`],
    ['Game state', `tick ${Math.max(0, s.tick)} · ${s.z.toFixed(3)} m along the lane · fingerprint <code>${digest([s.tick, s.z, s.cycles, s.w, s.act, s.at, s.a, s.done])}</code>`],
    ['Path, tempo, camera', 'one pivot on one straight lane; every clip at its own duration; one camera, drawn once per half'],
    ['Pelvis, left to right', `${mm(1000 * run.apart)} mm apart at most so far: what the solver moved the body by`],
  ].map(([term, value]) => `<dt>${term}</dt><dd>${value}</dd>`).join('');
  $('logCount').textContent = `${given.length} of ${whose[mode]}`;
  $('log').innerHTML = given.map(([tick, code]) => `<li><b>${Math.max(0, tick * DT).toFixed(2)} s</b>${escape(code >= ACT ? rules.actions[code - ACT].name : rules.paces[code].name)}</li>`).join('');
}

// ── The game ───────────────────────────────────────────────────────────────

/** Starts a run: the auto-demo, a run of the player's own, or the redo of the last one. `codes` are given at once. */
function begin(mode, codes = []) {
  Object.assign(run, {mode, s: start(rules), prev: null, at: 0, queue: mode === 'play' ? codes.slice() : [], acc: 0, paused: false, over: 0, apart: 0});
  run.script = mode === 'demo' ? pilot : mode === 'replay' ? kept.get(stagedKey()) : [];
  if (mode === 'play') {
    run.record = [];
    run.rate = 1;
  } else if (mode === 'replay') run.rate = .25;
  // Only a run of the player's own waits on the start plate.
  if (mode !== 'play') while (run.s.tick < -24) tick(false);
  run.prev = copy(run.s);
  meter.reset();
  world.wipe();
  for (const side of sides) side.held = null;
  shell.dataset.mode = mode;
  shell.dataset.over = '';
  shell.dataset.paused = 'false';
  $('card').hidden = true;
  $('play').firstChild.textContent = mode === 'play' ? 'Restart ' : 'Play it yourself ';
  $('mode').textContent = {demo: 'Auto-demo', play: 'Your run', replay: 'Redo'}[mode];
  $('pause').setAttribute('aria-pressed', 'false');
  $('replay').disabled = !kept.has(stagedKey());
  press($('rate'), 'rate', run.rate);
  for (const button of $('rate').querySelectorAll('button')) button.disabled = mode === 'play';
  ledger();
  proof();
  if (mode === 'play') host.focus({preventScroll: true});
}

function tick(measure = true) {
  const before = copy(run.s), codes = [];
  if (run.mode === 'play') {
    for (const code of run.queue.splice(0)) {
      codes.push(code);
      run.record.push([run.s.tick, code]);
    }
  } else while (run.at < run.script.length && run.script[run.at][0] <= run.s.tick) codes.push(run.script[run.at++][1]);
  step(rules, run.s, codes);
  if (measure) meter.advance(before, run.s);
  run.prev = before;
  if (codes.length) proof();
  if (run.s.status !== 'run') finish();
}

function finish() {
  const {s, mode} = run, {spec} = made, won = s.status === 'won';
  if (mode === 'play') kept.set(stagedKey(), run.record.slice());
  ended = {key: stagedKey(), mode, plants: meter.plants.slice(), cut: meter.cut};
  ledger();
  proof();
  shell.dataset.over = s.status;
  run.over = performance.now();
  $('replay').disabled = !kept.has(stagedKey());
  if (mode === 'demo') return;
  const all = tally(meter.plants), grade = medal(rules, s), list = goals(rules, s), open = list.filter(goal => goal.state !== 'done').length;
  const [title, why] = won ? [open ? 'Reached the pad' : 'Cleared', ''] : spec.ends[s.cause];
  $('cardKind').textContent = `${mode === 'replay' ? 'Redo of your run · ' : ''}${won ? `${grade ? `${medals[grade]} · ` : ''}${seconds(s).toFixed(1)} s` : `${s.z.toFixed(1)} of ${rules.course.length} m · ${seconds(s).toFixed(1)} s`}`;
  $('cardTitle').textContent = title;
  $('cardText').textContent = won
    ? open ? 'The pad was reached, but not every objective was met.' : grade === 'gold' ? 'Under the gold time.' : `${grade === 'silver' ? 'Gold' : 'Silver'} is ${rules.course.medals[grade === 'silver' ? 'gold' : 'silver']} s. The auto-demo shows one way to do it.`
    : why;
  $('cardGoals').innerHTML = list.map(goal => `<li data-state="${goal.state}">${escape(spec.goals[goal.key])}${goal.of ? ` · ${goal.got} of ${goal.of}` : ''}</li>`).join('');
  $('cardNumbers').innerHTML = all.count ? ['Untreated', 'Motion Ground'].map((name, i) =>
    `<div data-side="${i ? 'fixed' : 'raw'}"><dt>${name}</dt><dd>${mm(all.sides[i].mean)} <small>mm mean</small></dd><dd class="more">${mm(all.sides[i].worst)} mm worst · ${(all.sides[i].sum / 1000).toFixed(2)} m in all</dd></div>`).join('') : '';
  $('cardFine').textContent = (all.count
    ? `Contact slide over the ${all.count} stances this run scored, the same ones for both halves, with ${made.contacts === 'auto' ? 'automatic' : 'authored'} contacts.${meter.cut ? ` ${meter.cut} more were touched by a blend and count for neither.` : ''}`
    : 'No stance was scored in this run: a stance counts once it passes whole at one pace.') + ` Input log ${digest(mode === 'play' ? run.record : run.script)}.`;
  $('redo').disabled = !kept.has(stagedKey());
  $('card').hidden = false;
  $('again').focus({preventScroll: true});
}

const live = () => run.mode === 'play' && run.s.status === 'run';
/** Asks for a pace or an action. Outside a run of the player's own, that starts one with it. */
function ask(code) {
  if (!rules) return;
  if (!live()) return begin('play', code < ACT ? [code] : []);
  run.queue.push(code);
}
/** The pace asked for last: what is queued counts before the state has it. */
const wanted = () => run.queue.findLast(code => code < ACT) ?? run.s.target;
function gear(by) {
  const now = live() ? wanted() : rules.first, row = rules.paces.map((pace, i) => i).filter(i => rules.paces[i].stance === rules.paces[now].stance);
  ask(row[Math.min(row.length - 1, Math.max(0, row.indexOf(now) + by))]);
}
function stance() {
  const now = live() ? wanted() : rules.first, keys = made.spec.stances.map(item => item.key);
  if (keys.length < 2) return;
  const here = rules.paces.map((pace, i) => i).filter(i => rules.paces[i].stance === rules.paces[now].stance);
  const there = keys[(keys.indexOf(rules.paces[now].stance) + 1) % keys.length], row = rules.paces.map((pace, i) => i).filter(i => rules.paces[i].stance === there);
  ask(row[Math.min(row.length - 1, here.indexOf(now))]);
}
function act(k = 0) {
  if (!rules.actions[k]) return stance();
  if (!live()) return begin('play');
  run.queue.push(ACT + k);
}

// ── One frame ──────────────────────────────────────────────────────────────

const clamp = value => Math.min(1, Math.max(0, value));
const lerp = (a, b, f) => a + (b - a) * f;

function frame(now) {
  const dt = Math.min((now - last) / 1000, .1);
  last = now;
  requestAnimationFrame(frame);
  if (!seen || !rules || shell.dataset.state !== 'ready') return;
  const going = run.s.status === 'run' && !run.paused;
  if (going) {
    run.acc += dt * run.rate;
    let n = 0;
    for (; run.acc >= DT && run.s.status === 'run' && n < 12; n++, run.acc -= DT) tick();
    if (n === 12) run.acc = 0;
  } else if (run.mode === 'demo' && run.over && now - run.over > 3500 && !still) begin('demo');
  const s = run.s, a = run.prev, f = s.status === 'run' ? clamp(run.acc / DT) : 1;
  // Drawn between the last two ticks, so slow motion stays smooth.
  const shown = {...s, tick: lerp(a.tick, s.tick, f), z: lerp(a.z, s.z, f), cycles: lerp(a.cycles, s.cycles, f), at: a.act === s.act ? lerp(a.at, s.at, f) : s.at, a: lerp(a.a, s.a, f), w: s.w.map((w, i) => lerp(a.w[i], w, f))};
  world.frame(shown, meter.live, going ? dt : 0);
  run.apart = Math.max(run.apart, made.cast.apart());
  hud(shown);
}

/** Whether pace `i` is one the stretch ahead does not allow: a hint on its button, from the same rules the game applies. */
function barred(s, i) {
  const pace = rules.paces[i], {course} = rules;
  if (course.listen && sensor(course, seconds(s)) !== 'quiet' && pace.speed > course.listen.max + 1e-9) return true;
  for (const [index, item] of course.items.entries()) {
    if (item.kind === 'low' && s.z > item.from - .5 && s.z < item.to && !pace.low) return true;
    if (item.kind === 'mark' && !s.done[index] && item.z - s.z < .7 && item.z >= s.z && (!pace.aims || pace.speed > item.max + 1e-9)) return true;
  }
  return false;
}

function hud(s) {
  const t = seconds(s), {course} = rules, {spec} = made, playing = s.status === 'run';
  text($('clock'), Math.max(0, t).toFixed(1));
  $('runner').style.left = `${clamp(s.z / course.length) * 100}%`;
  const listening = sensor(course, t);
  if ($('track').dataset.sensor !== listening) $('track').dataset.sensor = listening;
  for (const dot of $('track').querySelectorAll('.dot')) {
    const state = ['failed', 'open', 'done'][s.done[dot.dataset.i] + 1];
    if (dot.dataset.state !== state) dot.dataset.state = state;
  }
  const list = goals(rules, s), html = list.map(goal => `<li data-state="${goal.state}" title="${escape(spec.goals[goal.key])}"><span>${escape(spec.goals[goal.key].split(' ').slice(0, 3).join(' '))}</span>${goal.of ? `${goal.got}/${goal.of}` : ''}</li>`).join('');
  if ($('goals').dataset.html !== html) $('goals').innerHTML = $('goals').dataset.html = html;

  // Before the clock starts the character stands; say so, and what is asked for.
  const waiting = t < 0 && playing;
  text($('count'), waiting ? (run.mode === 'play' ? 'Ready' : '') : t < .7 && playing && run.mode === 'play' ? 'Go' : '');
  text($('tip'), run.mode === 'play' ? (waiting ? (touch ? spec.touch : spec.keys) : '')
    : run.mode === 'demo' && !playing ? `The auto-demo ${s.status === 'won' ? `finished in ${t.toFixed(1)} s` : 'ended'}${still ? '.' : ' and starts again.'}` : '');

  // What is next on the lane, in a word.
  let call = '', tone = '';
  const index = course.items.findIndex((item, i) => !s.done[i] && (item.to ?? item.z) > s.z), item = course.items[index];
  if (playing && listening !== 'quiet') [call, tone] = [listening === 'listen' ? `Sensor listening · ${course.listen.max.toFixed(2)} m/s at most` : 'Sensor about to listen', listening === 'listen' ? 'bad' : 'warn'];
  else if (playing && course.pad && s.z >= course.pad.from) call = 'Pad · hands and knees, then signal';
  else if (playing && item && (item.from ?? item.z) - s.z < 2.2) call = item.kind === 'low' ? `${item.name} · stay low` : item.kind === 'mark' ? `Mark · aim, ${item.max.toFixed(2)} m/s at most` : 'Ward · lunge from the band';
  text($('call'), call);
  if ($('call').dataset.tone !== tone) $('call').dataset.tone = tone;

  for (const button of $('paces').querySelectorAll('button')) {
    const i = Number(button.dataset.pace), on = String(i === s.target), over = String(playing && barred(s, i));
    if (button.getAttribute('aria-pressed') !== on) button.setAttribute('aria-pressed', on);
    if (button.dataset.over !== over) button.dataset.over = over;
  }
  for (const button of $('acts').querySelectorAll('button')) {
    const off = run.mode === 'play' && playing && !ready(rules, s, Number(button.dataset.act));
    if (button.disabled !== off) button.disabled = off;
  }
  const all = tally(meter.plants);
  sides.forEach((side, i) => {
    text(side.mm, side.held ? mm(side.held.mm) : '—');
    text(side.last, side.held ? `last stance · ${limbs[side.held.chain].toLowerCase()}` : 'last stance');
    text(side.sum, all.count ? `${all.count} stances · mean ${mm(all.sides[i].mean)} mm · worst ${mm(all.sides[i].worst)} mm` : 'No stance scored yet');
  });
}

// ── Controls ───────────────────────────────────────────────────────────────

function pause(on = !run.paused) {
  run.paused = on && run.s.status === 'run';
  $('pause').setAttribute('aria-pressed', String(run.paused));
  shell.dataset.paused = String(run.paused);
}
function camera(name) {
  view = name;
  world.setView(name);
  press($('views'), 'view', name);
}
const redo = () => kept.has(stagedKey()) && begin('replay');

function wire() {
  $('games').innerHTML = specs.map(spec => `<button type="button" role="tab" data-game="${spec.id}" aria-selected="false"><small>${escape(spec.genre)}</small><b>${escape(spec.name)}</b><span>${escape(spec.claim)}</span></button>`).join('');
  $('games').addEventListener('click', event => {
    const game = event.target.closest('button')?.dataset.game;
    if (game && game !== choice.game) choose({game, build: null});
  });
  $('briefs').innerHTML = specs.map(spec => `<article><h3><small>${escape(spec.genre)}</small>${escape(spec.name)}</h3><p>${escape(spec.brief)}</p>
    <dl><dt>Clips</dt><dd>${[...new Set([...spec.paces, ...spec.actions].map(item => item.move))].map(id => `<code>${escape(id)}</code>`).join(', ')} from the lab’s catalogue of 161</dd>
    <dt>Objectives</dt><dd>${Object.values(spec.goals).map(escape).join(' · ')}</dd>
    <dt>Keys</dt><dd>${escape(spec.keys)}</dd><dt>Touch</dt><dd>${escape(spec.touch)}</dd></dl>
    <a class="open" href="?game=${spec.id}" data-game="${spec.id}">Play ${escape(spec.name)} <span aria-hidden="true">↑</span></a></article>`).join('');
  $('briefs').addEventListener('click', event => {
    const game = event.target.closest('a[data-game]')?.dataset.game;
    if (!game) return;
    event.preventDefault();
    if (game !== choice.game) choose({game, build: null});
    shell.scrollIntoView({block: 'start'});
  });
  // A press, not a click: a pace has to answer at once under a thumb. A click with no pointer is the keyboard's.
  for (const [id, key, handle] of [['paces', 'pace', value => ask(value)], ['acts', 'act', value => act(value)]]) {
    $(id).addEventListener('pointerdown', event => {
      const button = event.target.closest('button');
      if (!button || button.disabled) return;
      event.preventDefault();
      handle(Number(button.dataset[key]));
    });
    $(id).addEventListener('click', event => {
      const button = event.target.closest('button');
      if (button && event.detail === 0) handle(Number(button.dataset[key]));
    });
  }
  for (const id of ['play', 'again', 'reset']) $(id).addEventListener('click', () => begin('play'));
  for (const id of ['replay', 'redo']) $(id).addEventListener('click', redo);
  $('watch').addEventListener('click', () => begin('demo'));
  $('pause').addEventListener('click', () => pause());
  $('rate').addEventListener('click', event => {
    const rate = Number(event.target.dataset.rate);
    if (!rate || run.mode === 'play') return;
    run.rate = rate;
    press($('rate'), 'rate', rate);
  });
  $('views').addEventListener('click', event => viewNames.includes(event.target.dataset.view) && camera(event.target.dataset.view));
  $('builds').addEventListener('click', event => {
    const build = event.target.dataset.build;
    if (build && build !== made.build.key) choose({build});
  });
  $('contacts').addEventListener('click', event => {
    const contacts = event.target.dataset.contacts;
    if (contacts && contacts !== made.contacts) choose({contacts});
  });
  addEventListener('keydown', event => {
    if (!rules || event.metaKey || event.ctrlKey || event.altKey || event.target.closest('a, input, select, textarea')) return;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    // A focused button keeps its own Enter and Space.
    if (event.target.closest('button') && (key === ' ' || key === 'Enter')) return;
    if (key === 'Enter' || key === 'r') begin('play');
    else if (key === ' ') act(0);
    else if (key >= '1' && key <= String(P())) ask(Number(key) - 1);
    else if (key === 'ArrowUp' || key === 'ArrowRight' || key === 'w' || key === 'd') gear(1);
    else if (key === 'ArrowDown' || key === 'ArrowLeft' || key === 's' || key === 'a') gear(-1);
    else if (key === 'c' || key === 'Shift') stance();
    else if (key === 'e') redo();
    else if (key === 'p') pause();
    else if (key === 'v') camera(viewNames[(viewNames.indexOf(view) + 1) % viewNames.length]);
    else if (key === 'Escape') begin('demo');
    else return;
    event.preventDefault();
  });
  new IntersectionObserver(entries => { seen = entries.at(-1).isIntersecting; }).observe(host);
  addEventListener('blur', () => live() && pause(true));
}

async function load() {
  world = createWorld(host, $('scene'), {halves: [$('left'), $('right')]});
  world.setView(view);
  press($('views'), 'view', view);
  wire();
  requestAnimationFrame(frame);
  const {asset, repair} = await loadGauge();
  troupe = createTroupe(asset, repair);
  await choose();
}
load().catch(error => {
  say('error', `This page could not start: ${error.message}`);
  console.error(error);
});

// A handle for manual checks from the console.
window.groundGames = {choice, run, choose, begin, ask, act, get made() { return made; }, get rules() { return rules; }, get meter() { return meter; }, get world() { return world; }};
