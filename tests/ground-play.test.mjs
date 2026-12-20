import {test} from 'node:test';
import assert from 'node:assert/strict';
import {models, loadModel} from '../benchmarks/field-source.mjs';
import {bake, createCast} from '../studies/12-ground/play-cast.mjs';
import {HZ, DT, BLEND, HALF, CLEAR, course, raised, lethal, signal, start, step, copy, seconds, medal, play, autopilot, spread, createMeter, tally}
  from '../studies/12-ground/play-logic.mjs';

// The speeds and windows of the field protocol for the Knight's four clips, with their durations.
const nominal = [
  {speed: 0, period: 16 / 15, windows: [{from: 0, to: 1}, {from: 0, to: 1}]},
  {speed: .65, period: 1.6, windows: [{from: .125, to: .4375}, {from: .625, to: .9375}]},
  {speed: 1, period: 16 / 15, windows: [{from: .125, to: .4375}, {from: .625, to: .9375}]},
  {speed: 2.5, period: 16 / 15, windows: [{from: .125, to: .25}, {from: .625, to: .75}]},
];
const open = {length: 1000, limit: 600, medals: course.medals, obstacles: []};
const run = (paces, script, options) => play(paces, script, options);

test('a portcullis drops fast, climbs slowly and warns before it shuts', () => {
  const gate = course.obstacles.find(o => o.kind === 'gate'), shut = gate.open + gate.fall;
  assert.equal(raised(gate, -gate.offset), 1);
  assert.equal(raised(gate, shut - gate.offset + .01), 0);
  assert.equal(raised(gate, -gate.offset + gate.period * 7), 1);
  let was = 'open', warned = false;
  for (let t = 0; t < 3 * gate.period; t += DT) {
    const now = signal(gate, t);
    assert.equal(now === 'shut', raised(gate, t) < CLEAR);
    // It is never shut without having warned first.
    if (now === 'shut' && was !== 'shut') assert.equal(was, 'warn');
    warned ||= now === 'warn';
    was = now;
  }
  assert(warned);
});

test('a change of pace is one cross-fade and the knight moves at the blended speed', () => {
  const s = start(nominal);
  while (s.tick < 0) step(nominal, s, 3, open);
  assert.equal(s.z, 0, 'the knight stands through the countdown');
  for (let n = 1; n <= 2 * BLEND * HZ; n++) {
    step(nominal, s, 2, open);
    assert(Math.abs(s.w.reduce((a, b) => a + b) - 1) < 1e-12);
    assert.equal(s.w[2] === 1, n >= Math.round(BLEND * HZ));
  }
  assert.equal(s.v, 1);
  // Half the blend at half the speed on average, then full speed.
  assert(Math.abs(s.z - (BLEND / 2 + BLEND)) < .01);
  step(nominal, s, 9, open);
  assert.equal(s.target, 2, 'a pace that does not exist is ignored');
});

test('gates, carpet and planks end a run; the keep and the clock do too', () => {
  const [carpet, gate] = course.obstacles;
  assert.equal(run(nominal, [[0, 3]]).status, 'heard');
  assert.equal(run(nominal, [[0, 3]]).cause, 0);
  // At a walk the carpet is fine and the first gate is shut on arrival.
  const walked = run(nominal, [[0, 2]]);
  assert.equal(walked.status, 'caught');
  assert.equal(walked.cause, 1);
  assert(Math.abs(walked.z - gate.z) < HALF && lethal(gate, seconds(walked)) && walked.z > carpet.end);
  assert.equal(medal(walked), null);
  const stood = run(nominal, []);
  assert.equal(stood.status, 'late');
  assert.equal(seconds(stood), course.limit);
  const clear = run(nominal, [[0, 3]], {track: {...open, length: 10}});
  assert.equal(clear.status, 'won');
  assert.equal(medal(clear, {...open, length: 10}), 'gold');
});

test('the auto-demo finishes the course on the same rules, and a script replays exactly', () => {
  const script = autopilot(nominal);
  assert.deepEqual(script, autopilot(nominal));
  const states = [], end = run(nominal, script, {each: s => states.push(copy(s))});
  assert.equal(end.status, 'won');
  assert.equal(end.next, course.obstacles.length);
  assert.equal(medal(end), 'gold');
  assert(seconds(end) > 25, 'the course is not a sprint');
  // Every pace is asked for, so every repaired clip is on show.
  assert.deepEqual([...new Set(script.map(([, pace]) => pace))].sort(), [0, 1, 2, 3]);
  const again = [];
  assert.deepEqual(run(nominal, script, {each: s => again.push(copy(s))}), end);
  assert.deepEqual(again, states);
  // Stopping the script short gives the same run up to there.
  assert.deepEqual(run(nominal, script, {until: 1000}), states.find(s => s.tick === 1000));
  // Each naive plan fails: the course asks for timing.
  for (const pace of [1, 2, 3]) assert.notEqual(run(nominal, [[0, pace]]).status, 'won');
});

test('the meter reads a known slide to the edge of its window, the same instants for both halves', () => {
  // A sole that creeps forward at `drift` m/s wherever it is asked, and one that stands still.
  const drift = .25, asked = [];
  const meter = createMeter(nominal, {
    sample(s, pace, foot) {
      asked.push([s.tick, pace, foot]);
      return [.2, drift * s.tick * DT, .2, 7];
    },
  });
  let prev = null;
  run(nominal, [[0, 2]], {track: open, until: 8 * HZ, each(s) {
    if (prev) meter.advance(prev, s);
    prev = copy(s);
  }});
  assert(meter.plants.length >= 12 && meter.cut === 0);
  const window = (nominal[2].windows[0].to - nominal[2].windows[0].from) * nominal[2].period;
  for (const plant of meter.plants) {
    assert.equal(plant.pace, 2);
    assert(Math.abs(plant.mm[0] - 1000 * drift * window) < 1e-6, `${plant.mm[0]} mm`);
    assert.equal(plant.mm[1], 0);
  }
  // The first left window opens inside the starting cross-fade and is not scored; the feet then alternate.
  assert.deepEqual(meter.plants.map(plant => plant.foot).slice(0, 4), [1, 0, 1, 0]);
  const sums = tally(meter.plants);
  assert.equal(sums.count, meter.plants.length);
  assert(Math.abs(sums.sides[0].mean - 1000 * drift * window) < 1e-6 && sums.sides[1].sum === 0);
  // Samples are asked for only inside windows: a third of the cycle per foot here.
  assert(asked.length < .75 * 8 * HZ);
});

test('a plant that a change of pace cuts into is scored for neither half', () => {
  const meter = createMeter(nominal, {sample: s => [0, s.z, 0, 0]});
  let prev = null;
  // Walk, then change to a run in the middle of a planted window: the left foot's, in the second cycle.
  const change = Math.round(1.28 * nominal[2].period * HZ);
  run(nominal, [[0, 2], [change, 3]], {track: open, until: change + 3 * HZ, each(s) {
    if (prev) meter.advance(prev, s);
    prev = copy(s);
  }});
  assert.equal(meter.cut, 1);
  assert(meter.plants.every(plant => plant.tick < change || plant.pace === 3));
  assert(meter.plants.some(plant => plant.pace === 3));
});

test('spread is the widest gap between any two points', () => {
  assert.equal(spread([[0, 0], [.003, .004]]), 5);
  assert(Math.abs(spread([[0, 0, 1, 1], [0, 0, 1, 1.002], [0, 0, 1, .999]], 2) - 3) < 1e-9);
  assert.equal(spread([[1, 2]]), 0);
});

// The page's own knights and meter against the field study's scorer: the game's
// figures are the scorer's, read through the game. Nothing here is rendered.
test('in the game, each pace slides as the field scorer says, on both knights', async () => {
  const {scene, animations} = await loadModel(models.find(model => model.id === 'knight'));
  const baked = await bake(scene, animations), cast = createCast(scene, baked), {paces, bakes} = baked;
  assert.deepEqual(paces.map(pace => pace.speed), [0, .65, 1, 2.5]);
  for (const {made} of bakes) assert.equal(made.detection.method, 'plant');
  const meter = createMeter(paces, {sample: cast.sole});
  for (const [pace, {bench, rung}] of bakes.entries()) {
    meter.reset();
    let prev = null;
    play(paces, [[0, pace]], {track: open, until: 6 * HZ, each(s) {
      if (prev) meter.advance(prev, s);
      prev = copy(s);
    }});
    assert(meter.plants.length >= 4, `${rung.key}: ${meter.plants.length} plants`);
    for (const plant of meter.plants) {
      const peak = bench.peaks[plant.foot];
      assert(Math.abs(plant.mm[0] - peak.rawSkinMm) < .1, `${rung.key} untreated: ${plant.mm[0]} against ${peak.rawSkinMm} mm`);
      assert(Math.abs(plant.mm[1] - peak.fixedSkinMm) < .1, `${rung.key} repaired: ${plant.mm[1]} against ${peak.fixedSkinMm} mm`);
      if (pace) assert(plant.mm[1] < 10 && plant.mm[0] > 3 * plant.mm[1]);
    }
  }
  // The two knights stand in the same place: same hips, to within the body shift the solver allows itself.
  const s = start(paces);
  for (let n = 0; n < 5 * HZ; n++) step(paces, s, 2, open);
  cast.pose(s);
  const [a, b] = cast.figures.map(figure => figure.root.getObjectByName('hips').getWorldPosition(figure.root.position.clone()));
  assert(a.distanceTo(b) < .07 && Math.abs(a.z - s.z) < .1);
  // The whole auto-demo, on the real clips: it wins, and its sums come out the same every time.
  const sums = () => {
    meter.reset();
    let prev = null;
    const end = play(paces, autopilot(paces), {each(state) {
      if (prev) meter.advance(prev, state);
      prev = copy(state);
    }});
    return {status: end.status, time: seconds(end), cut: meter.cut, ...tally(meter.plants)};
  };
  const first = sums();
  assert.equal(first.status, 'won');
  assert(first.count > 20 && first.sides[0].mean > 5 * first.sides[1].mean);
  assert.deepEqual(sums(), first);
});
