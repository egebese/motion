import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {loadRig} from '../ground/node.mjs';
import {moves} from '../ground/catalog.mjs';
import {prepare} from '../ground/evaluate.mjs';
import {createTroupe} from '../studies/12-ground/scenarios-cast.mjs';
import {legRest} from '../studies/12-ground/scenarios/legs.mjs';
import {ACT, HZ, autopilot, copy, createMeter, digest, goals, medal, play, seconds, stancesOf, start, step, tally} from '../studies/12-ground/scenarios/logic.mjs';

const {asset, repair} = await loadRig();
const troupe = createTroupe(asset, repair);
const pace = (rules, key) => rules.paces.findIndex(p => p.key === key);
/** Plays an input log with the page's meter on the page's two figures. */
function measured({rules, cast}, script) {
  const meter = createMeter(rules, {sample: cast.contact}), states = [];
  let apart = 0, off = 0;
  const end = play(rules, script, {each(s, before) {
    meter.advance(before, s);
    cast.pose(s);
    apart = Math.max(apart, cast.apart());
    // The untreated figure's root is the game's pivot itself.
    off = Math.max(off, Math.abs(cast.actors[0].root.position.z - s.z), Math.abs(cast.actors[0].root.position.x));
    states.push(digest([s.tick, s.z, s.cycles, s.w, s.act, s.at, s.a, s.done]));
  }});
  return {end, meter, states, apart, off};
}

test('every game: the auto-demo clears its course, and its input log replays to the same run on both figures', () => {
  for (const spec of troupe.specs) {
    const made = troupe.stage(spec.id), {rules} = made, script = autopilot(rules);
    assert.deepEqual(script, autopilot(rules));
    const a = measured(made, script), b = measured(made, script);
    assert.equal(a.end.status, 'won', `${spec.id}: ${a.end.cause}`);
    assert(goals(rules, a.end).every(goal => goal.state === 'done'), spec.id);
    assert.equal(medal(rules, a.end), 'gold');
    assert(seconds(a.end) > 8 && seconds(a.end) < rules.course.limit);
    // One log, one run: every state and every reading of both figures comes out the same again.
    assert.deepEqual(a.states, b.states);
    assert.deepEqual(a.meter.plants, b.meter.plants);
    // Same pivot for both: the untreated root is on the lane, the repaired pelvis within the solver's body bound of it.
    assert(a.off < 1e-9 && a.apart <= .0605, `${spec.id}: ${a.off} ${a.apart}`);
    const all = tally(a.meter.plants);
    assert(all.count >= 8 && a.meter.cut > 0, `${spec.id}: ${all.count} stances`);
    assert(all.sides[0].worst > 60 && all.sides[1].worst < 1, `${spec.id}: ${all.sides[0].worst} → ${all.sides[1].worst}`);
    // The meter on the page agrees with the engine's own measure of the same baked clips.
    for (const [c, {take}] of made.bakes.entries()) {
      const mine = a.meter.plants.filter(plant => plant.channel === c);
      if (!mine.length || c >= rules.paces.length) continue;
      assert(Math.abs(Math.max(...mine.map(plant => plant.mm[0])) - take.metrics.raw.denseMm) < 1.5, `${spec.id} ${made.bakes[c].item.key}`);
    }
  }
});

test('a pace is one clip at one game speed: the tempo never changes, only the travel', () => {
  const {rules, bakes} = troupe.stage('action');
  for (const [i, p] of rules.paces.entries()) {
    assert.equal(p.period, bakes[i].move.duration);
    assert(Math.abs(p.speed - p.authored * bakes[i].factor) < 1e-9);
  }
  assert(rules.paces[pace(rules, 'push')].speed > 2.5 * rules.paces[pace(rules, 'steady')].speed);
  // Both halves share the same joint angles wherever the clip is untreated: gears differ in the root's travel alone.
  const [a, b] = [bakes[pace(rules, 'steady')].take, bakes[pace(rules, 'push')].take], w = a.actor.width;
  for (let k = 0; k < a.tracks.raw.length; k++) if (k % w > 2) assert.equal(a.tracks.raw[k], b.tracks.raw[k]);
});

test('the course rules: beam, marks, wards, sensor and pad end or score a run as the page says', () => {
  const action = troupe.stage('action').rules, low = action.course.items[0];
  const upright = play(action, [[-1, pace(action, 'push')]]);
  assert.deepEqual([upright.status, upright.cause], ['lost', 'seen']);
  assert(upright.z > low.from && upright.z < low.from + .05);
  // Crouched through the beam but pushing past the marks: the pad is reached with no mark painted.
  const hasty = play(action, [[-1, pace(action, 'scurry')], [Math.round(15 * HZ), pace(action, 'push')]]);
  assert.equal(hasty.status, 'won');
  assert.deepEqual(goals(action, hasty).map(goal => goal.state), ['done', 'failed', 'done']);
  assert.equal(medal(action, hasty), null);

  const rpg = troupe.stage('rpg').rules, lunge = ACT + 0, ward = rpg.course.items[0];
  const bump = play(rpg, [[-1, 0]]);
  assert.deepEqual([bump.status, bump.cause], ['lost', 'ward']);
  assert(bump.z < ward.z);
  // A lunge thrown at once lands short of the first ward and breaks nothing.
  const early = play(rpg, [[-1, 0], [1, lunge]], {until: 3 * HZ});
  assert.equal(early.struck, 1);
  assert.equal(early.done[0], 0);
  // While it plays, a second one is not taken.
  const twice = play(rpg, [[-1, 0], [1, lunge], [30, lunge]], {until: 3 * HZ});
  assert.equal(twice.struck, 1);

  const tactical = troupe.stage('tactical').rules;
  const loud = play(tactical, [[-1, pace(tactical, 'scramble')]]);
  assert.deepEqual([loud.status, loud.cause], ['lost', 'heard']);
  assert(Math.abs(seconds(loud) - tactical.course.listen.from) < .02);
  const tall = play(tactical, [[-1, pace(tactical, 'knees')]], {until: 3.4 * HZ});
  assert.deepEqual([tall.status, tall.cause], ['lost', 'seen']);
  // The signal is refused until hands and knees plays alone.
  const s = start(tactical);
  while (s.tick < 10) step(tactical, s, [pace(tactical, 'crawl')]);
  step(tactical, s, [ACT]);
  assert.equal(s.act, -1);
});

test('three builds: the legs are rebuilt, nothing else is, and each plays the authored clip joint for joint', () => {
  const builds = Object.fromEntries(['short', 'standard', 'tall'].map(key => [key, troupe.stage('rpg', {build: key})]));
  const {rules} = builds.standard, script = autopilot(rules);
  const length = (root, name) => root.getObjectByName(name).position.length();
  for (const key of ['short', 'tall']) {
    const made = builds[key], ratio = made.build.legs, scene = troupe.body(ratio).asset.scene, {was, now} = made.legs;
    for (const side of 'LR') {
      assert(Math.abs(length(scene, `Shin${side}`) / length(asset.scene, `Shin${side}`) - ratio) < 1e-9);
      assert(Math.abs(length(scene, `Foot${side}`) / length(asset.scene, `Foot${side}`) - ratio) < 1e-9);
      for (const name of ['Toe', 'Heel', 'Forearm', 'Hand']) assert.equal(length(scene, name + side), length(asset.scene, name + side));
    }
    for (const name of ['Spine', 'Chest', 'Neck', 'Head']) assert.equal(length(scene, name), length(asset.scene, name));
    assert(Math.abs(now.hip - now.ankle - ratio * (was.hip - was.ankle)) < 1e-9 && Math.abs(now.ankle - was.ankle) < 1e-6);
    assert.deepEqual(legRest(asset.scene), was, 'the original is left as it was');
    // The skin: trunk and boots keep their shape, the legs span the new distance, and the rest pose still binds exactly.
    let trunk = 0, boots = 0, bound = 0;
    const v = new Vector3(), meshes = [], originals = [];
    scene.traverse(node => node.isSkinnedMesh && meshes.push(node));
    asset.scene.traverse(node => node.isSkinnedMesh && originals.push(node));
    meshes.forEach((mesh, m) => {
      const position = mesh.geometry.getAttribute('position'), before = originals[m].geometry.getAttribute('position');
      assert.notEqual(mesh.geometry, originals[m].geometry);
      for (let i = 0; i < position.count; i += 7) {
        const dy = position.getY(i) - before.getY(i);
        assert.equal(position.getX(i), before.getX(i));
        if (before.getY(i) > was.hip + .12) trunk = Math.max(trunk, Math.abs(dy - made.legs.lift));
        if (before.getY(i) < was.ankle + .12 && /boots/i.test(mesh.name)) boots = Math.max(boots, Math.abs(dy));
        bound = Math.max(bound, mesh.getVertexPosition(i, v).distanceTo(new Vector3().fromBufferAttribute(position, i)));
      }
    });
    assert(trunk < 1e-6 && boots < 1e-6 && bound < 1e-5, `${key}: ${trunk} ${boots} ${bound}`);
    // Same clip: every joint angle of the untreated track is the authored one; only the pelvis height was carried.
    for (const [c, {take}] of made.bakes.entries()) {
      const source = builds.standard.bakes[c].take.tracks.raw, raw = take.tracks.raw, w = take.actor.width;
      assert.equal(raw.length, source.length);
      for (let k = 0; k < raw.length; k++) if (k % w !== 5) assert.equal(raw[k], source[k]);
    }
    // Same game: one input log gives the same run on every body.
    const run = measured(made, script), ref = measured(builds.standard, script);
    assert.deepEqual(run.states, ref.states);
    const all = tally(run.meter.plants), walked = run.meter.plants.filter(plant => plant.channel < rules.paces.length);
    assert(tally(walked).sides[0].mean > 3 * tally(ref.meter.plants.filter(plant => plant.channel < rules.paces.length)).sides[0].mean, 'other legs slide more on the same clip');
    assert(all.sides[1].worst < 1, `${key}: ${all.sides[1].worst}`);
  }
});

test('what the page says it does not repair stays true', () => {
  // Automatic contacts misread a body with rebuilt legs: the page shows that run in the colour of a failure.
  const auto = troupe.stage('rpg', {build: 'tall', contacts: 'auto'}).bakes[0].take.metrics;
  assert(auto.ground.denseMm > .5 * auto.raw.denseMm);
  // And they find no plant on the fastest low crawl.
  const scramble = troupe.stage('tactical', {contacts: 'auto'}).bakes[2].take;
  assert.equal(scramble.detection.tp, 0);
  assert(scramble.metrics.ground.denseMm > 150);
  // Knees are not contacts: carried 1.6 times faster, the hands-and-knees crawl holds its palms and not its knees.
  const move = moves.find(item => item.id === 'crawl-diagonal'), calm = prepare(asset, move, repair), fast = prepare(asset, move, repair, {travelFactor: 1.6});
  const knee = (take, method, f, name) => {
    take.actor.apply(take.tracks[method], f);
    return take.actor.bones.get(name).getWorldPosition(new Vector3());
  };
  const drift = method => {
    let worst = 0;
    for (const name of ['Shin_L', 'Shin_R']) {
      let held = [], last = knee(calm, 'raw', 0, name);
      const close = () => {
        for (const a of held) for (const b of held) worst = Math.max(worst, 1000 * Math.hypot(a.x - b.x, a.z - b.z));
        held = [];
      };
      for (let f = 1; f <= calm.frames; f++) {
        const now = knee(calm, 'raw', f, name), still = Math.hypot(now.x - last.x, now.z - last.z) * 240 < .03 && now.y < .2;
        last = now;
        if (still) held.push(knee(fast, method, f, name));
        else close();
      }
      close();
    }
    return worst;
  };
  assert(Math.abs(fast.metrics.raw.denseMm - 156) < 1 && fast.metrics.ground.denseMm < .1);
  assert(Math.abs(drift('raw') - 153) < 1.5 && Math.abs(drift('ground') - 184) < 1.5);
});

test('a foot that rolls from heel to sole to ball across the seam is one stance of three runs', () => {
  const runs = [{key: 'ball', chain: 0, first: 2, last: 4}, {key: 'heel', chain: 0, first: 36, last: 39}, {key: 'sole', chain: 0, first: 39, last: 84},
    {key: 'hand', chain: 2, first: 10, last: 30}, {key: 'tap', chain: 2, first: 50, last: 50}];
  const [hand, foot] = stancesOf(runs, 82, true);
  assert.deepEqual(hand.parts.map(part => part.key), ['hand']);
  assert.deepEqual(foot.parts.map(part => part.key), ['heel', 'sole', 'ball']);
  assert(Math.abs(foot.from - 36 / 82) < 1e-12 && Math.abs(foot.to - 86 / 82) < 1e-12);
  assert.equal(copy(start(troupe.stage('action').rules)).w.reduce((a, b) => a + b), 1);
});
