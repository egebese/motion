// The two figures of a scenario and the one place the library is called for
// them. This module has no page and no renderer in it, so the tests pose and
// measure the same pair the page draws.
//
// Everything is made from GAUGE and the lab's catalogue with the lab's own
// engine: `prepare` samples a movement, hands its contacts to the Rust solver
// and bakes the answer. A body with other legs gets the same clip, joint angle
// for joint angle, through `transfer`, which does for a rebuilt skeleton what
// `sample` and `prepare` do for the original. Nothing is solved while a game
// runs: a pose is a look-up in two baked tracks, blended by the game state.
import {Quaternion, Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {ground} from '../../ground/wasm.mjs';
import {moves} from '../../ground/catalog.mjs';
import {inspect, limits, modes, observeTake, prepare} from '../../ground/evaluate.mjs';
import {bake, player, sample} from '../../ground/three.mjs';
import {reshapeLegs} from './scenarios/legs.mjs';
import {stancesOf} from './scenarios/logic.mjs';
import {specs} from './scenarios/specs.mjs';

/** Samples per authored key: the engine's own setting for its published takes. */
const DENSITY = 4;
const catalogue = new Map(moves.map(move => [move.id, move]));

/** Fetches GAUGE and the solver. The only two requests a scenario makes. */
export async function loadGauge() {
  const response = await fetch(new URL('../11-escort/gauge.glb', import.meta.url));
  if (!response.ok) throw new Error(`GAUGE could not be loaded (${response.status}).`);
  const [asset, repair] = await Promise.all([new GLTFLoader().parseAsync(await response.arrayBuffer(), ''), ground()]);
  return {asset, repair};
}

/**
 * Plays the clip of `source`, a take sampled on the original GAUGE, on `body`, a GAUGE whose legs were
 * rebuilt, and repairs it there. The untreated track is what a game does without the library: every joint
 * keeps its angle, the same pivot travels the same path, and the pelvis is carried higher or lower in
 * proportion to the legs. The contact labels are the clip's own; each names a point of a bone, which the
 * new body has too. From there on this is the engine's own sequence: rows from forward kinematics, the
 * solver, the bake, and the engine's measurement of both tracks.
 */
export function transfer(source, body, repair, {automatic = false} = {}) {
  const actor = player(body.asset), {frames, move, density} = source, width = actor.width, raw = source.tracks.raw.slice();
  const {was, now} = body.legs, ratio = (now.hip - now.ankle) / (was.hip - was.ankle);
  // Pelvis height is the third number of its place in the root's frame.
  for (let f = 0; f <= frames; f++) raw[f * width + 5] = was.ankle + (raw[f * width + 5] - was.ankle) * ratio;
  const runs = new Map(), own = point => point && (runs.get(point) ?? runs.set(point, {...point, anchors: {}}).get(point));
  const poses = source.poses.map(pose => ({...pose, points: pose.points.map(own)})), segments = source.segments.map(own);
  const rows = new Float64Array((frames + 1) * 4 * 32);
  for (let f = 0; f <= frames; f++) {
    actor.apply(raw, f);
    for (let i = 0; i < 4; i++) {
      const r = (f * 4 + i) * 32, point = poses[f].points[i];
      actor.rig.pose(rows, r, i);
      if (!point) continue;
      const prev = f ? poses[f - 1].points[i] : move.loop ? poses[frames - 1].points[i] : null;
      actor.marker(point).toArray(rows, r + 9);
      rows[r + 12] = 1;
      actor.marker(prev ?? point).toArray(rows, r + 13);
      if (prev && prev !== point) rows[r + 16] = (rows[r + 10] - rows[r + 14]) * .5;
    }
  }
  const take = {...source, actor, poses, segments, rows, tracks: {raw}};
  take.metrics = {raw: inspect(take, 'raw', 2)};
  const options = {frames: frames + 1, chains: 4, looped: move.loop, ...limits, blend: limits.blend * density};
  let input = rows;
  if (automatic) {
    input = repair.detect(observeTake(actor, raw, frames), {...options, hz: frames / take.duration});
    take.detection = occupancy(rows, input);
  }
  const output = repair(input, {...options, mode: modes.ground});
  take.tracks.ground = bake(take, output);
  const metric = inspect(take, 'ground', 2);
  for (let k = 0; k < output.length; k += 32) if (output[k + 12] === 1) metric.clamped += output[k + 31];
  take.metrics.ground = metric;
  return take;
}

/** How the detector's planted samples compare with the labels, sample by sample: the engine's own account, for a transferred clip. */
function occupancy(labelled, detected) {
  let tp = 0, fp = 0, fn = 0;
  for (let k = 12; k < labelled.length; k += 32) {
    if (detected[k]) labelled[k] ? tp++ : fp++;
    else if (labelled[k]) fn++;
  }
  return {tp, fp, fn, precision: tp / (tp + fp || 1), recall: tp / (tp + fn || 1)};
}

/**
 * Everything the scenarios make from one GAUGE and one solver. `stage(id, {build, contacts})` bakes one
 * scenario for one body and one source of contacts (`labelled` or `auto`) and returns its `rules` for
 * scenarios/logic.mjs, its `cast` and what was baked. Bodies and bakes are kept, so asking twice is free.
 */
export function createTroupe(asset, repair) {
  const bodies = new Map(), sources = new Map(), staged = new Map();

  /** GAUGE with its legs at `legs` times their length: the original itself at 1. */
  function body(legs) {
    if (!bodies.has(legs)) {
      if (legs === 1) bodies.set(legs, {asset, legs: null, ratio: 1});
      else {
        const scene = clone(asset.scene);
        bodies.set(legs, {asset: {scene, animations: asset.animations}, legs: reshapeLegs(scene, {thigh: legs, shin: legs}), ratio: legs});
      }
    }
    return bodies.get(legs);
  }

  /** One movement at one factor on its travel, repaired on one body. */
  function take(id, factor, on, automatic) {
    const move = catalogue.get(id);
    if (!move) throw new RangeError(`Unknown movement ${id}`);
    if (!on.legs) return prepare(asset, move, repair, {travelFactor: factor, automatic});
    const key = `${id}@${factor}`;
    if (!sources.has(key)) sources.set(key, sample(asset, move, {density: DENSITY, travelFactor: factor}));
    return transfer(sources.get(key), on, repair, {automatic});
  }

  function stage(id, {build, contacts = 'labelled'} = {}) {
    const spec = specs.find(item => item.id === id);
    if (!spec) throw new RangeError(`Unknown scenario ${id}`);
    const shape = spec.builds.find(item => item.key === (build ?? spec.build)) ?? spec.builds[0], automatic = contacts === 'auto';
    const key = [id, shape.key, automatic].join();
    if (staged.has(key)) return staged.get(key);
    const on = body(shape.legs), began = performance.now();
    const bakes = [...spec.paces, ...spec.actions].map(item => {
      const move = catalogue.get(item.move), factor = item.native ? item.native / move.speed : item.factor ?? 1;
      return {item, move, factor, take: take(item.move, factor, on, automatic)};
    });
    const spent = performance.now() - began, P = spec.paces.length, cast = createCast(on, bakes.map(b => b.take), P);
    const windows = ({take: t}) => stancesOf(t.segments.map(s => ({key: s.id, chain: s.i, first: s.first, last: s.last})), t.frames, t.move.loop);
    const paces = bakes.slice(0, P).map(b => {
      const {take: t, item} = b, stride = t.stride;
      if (!t.move.loop || Math.abs(stride.x) > 1e-6 || Math.abs(stride.y) > 1e-6) throw new Error(`${item.move} is not a loop along the lane`);
      return {key: item.key, name: item.name, stance: item.stance, low: !!item.low, aims: !!item.aims, speed: stride.z / t.duration, period: t.duration, authored: stride.z / t.duration / b.factor, stances: windows(b)};
    });
    const actions = bakes.slice(P).map((b, k) => {
      const {take: t, item} = b, w = cast.width, raw = t.tracks.raw, path = new Float64Array(t.frames + 1);
      for (let f = 0; f <= t.frames; f++) path[f] = raw[f * w + 2] - raw[2];
      const hit = item.hit == null ? null : item.hit * t.duration;
      return {key: item.key, name: item.name, duration: t.duration, path, hit, ease: item.ease, low: !!item.low, signal: !!item.signal, strikes: !!item.strikes,
        needs: item.needs == null ? null : spec.paces.findIndex(p => p.key === item.needs), stances: windows(b), ...hit == null ? {} : cast.strike(k, hit)};
    });
    const rules = {id, first: spec.first ?? 0, blend: spec.blend, paces, actions, course: spec.course, pilot: spec.pilot};
    const made = {spec, build: shape, contacts: automatic ? 'auto' : 'labelled', rules, cast, bakes, spent, legs: on.legs};
    staged.set(key, made);
    return made;
  }
  return {stage, body, specs};
}

/**
 * Two GAUGEs posed from one game state. The first plays the untreated tracks, the second the repaired
 * ones; both are placed by the same pivot on the lane, and the second adds only what the solver moved its
 * body by. `takes` are the paces first, then the actions.
 */
export function createCast(body, takes, P) {
  const actors = [player(body.asset), player(body.asset)], width = actors[0].width, joints = actors[0].joints.length;
  const pelvis = actors.map(actor => actor.bones.get('Pelvis'));
  const one = new Float64Array(width), sum = new Float64Array(width), base = new Float64Array(3);
  const aim = new Vector3(), v = new Vector3(), u = new Vector3();
  const specOf = takes.map(take => new Map(take.segments.map(s => [s.id, s])));
  const cue = {aim: new Vector3(0, 0, 1), share: 0, fire: 0};
  let posed = null, at = NaN;

  /** The pose of `track` at `frame`, a place between two of its samples, into `out`. */
  function read(track, frames, frame, out) {
    const i = Math.min(frames, Math.max(0, Math.floor(frame))), t = i < frames ? frame - i : 0, k = i * width, n = t > 0 ? k + width : k;
    for (let d = 0; d < 6; d++) out[d] = track[k + d] + (track[n + d] - track[k + d]) * t;
    for (let d = 6; d < width; d += 4) Quaternion.slerpFlat(out, d, track, k + d, track, n + d, t);
  }
  /** Folds `one` into `sum` so that it holds `share` of the total. */
  function fold(share) {
    if (share >= 1) return sum.set(one);
    for (let d = 0; d < 6; d++) sum[d] += (one[d] - sum[d]) * share;
    for (let d = 6; d < width; d += 4) Quaternion.slerpFlat(sum, d, sum, d, one, d, share);
  }
  const frameOf = (s, c) => c < P ? (s.cycles - Math.floor(s.cycles)) * takes[c].frames : s.at / takes[c].duration * takes[c].frames;

  /** Puts both figures in the pose of game state `s`. */
  function pose(s) {
    if (posed === s && at === s.tick) return;
    posed = s;
    at = s.tick;
    aim.set(0, 0, 0);
    cue.share = cue.fire = 0;
    for (let h = 0; h < 2; h++) {
      let total = 0;
      base.fill(0);
      const add = (c, weight) => {
        if (!(weight > 0)) return;
        const take = takes[c], frame = frameOf(s, c);
        total += weight;
        // Where the game's pivot is in this clip: the untreated root, which is the travel alone.
        read(take.tracks.raw, take.frames, frame, one);
        for (let d = 0; d < 3; d++) base[d] += (one[d] - base[d]) * weight / total;
        if (h) read(take.tracks.ground, take.frames, frame, one);
        else {
          const i = Math.min(take.frames, Math.round(frame)), from = take.poses[i];
          if (from.aimed) {
            aim.addScaledVector(from.aim, weight);
            cue.share += weight;
          }
          cue.fire += weight * from.fire;
        }
        fold(weight / total);
      };
      for (let c = 0; c < P; c++) add(c, s.w[c] * (1 - s.a));
      if (s.act >= 0) add(P + s.act, s.a);
      const actor = actors[h];
      // The pivot's place on the lane comes from the game; the clip adds its sideways and vertical part, and the solver its shift.
      actor.root.position.set(sum[0], sum[1], s.z + sum[2] - base[2]);
      pelvis[h].position.set(sum[3], sum[4], sum[5]);
      for (let j = 0; j < joints; j++) actor.joints[j].quaternion.fromArray(sum, 6 + 4 * j).normalize();
      actor.root.updateMatrixWorld(true);
    }
    if (cue.share > 0) cue.aim.copy(aim).normalize();
  }

  /** World position of contact `key` of channel `c` on figure `h`, as posed. */
  const point = (h, c, key, target = new Vector3()) => actors[h].marker(specOf[c].get(key), target);

  return {
    actors, takes, width, pose, point, cue,
    /** Where a contact's point is on the floor in both figures at a game state: `[x, z, x, z, y, y]`, untreated first. */
    contact(s, c, key) {
      pose(s);
      const a = point(0, c, key, v), out = [a.x, a.z, 0, 0, a.y, 0], b = point(1, c, key, v);
      out[2] = b.x;
      out[3] = b.z;
      out[5] = b.y;
      return out;
    },
    /** The contacts of channel `c` that are planted at state `s`: their keys, for the marks on the floor. */
    planted(s, c) {
      const take = takes[c], frame = frameOf(s, c), keys = [];
      for (const run of take.segments) {
        const local = take.move.loop && frame < run.first ? frame + take.frames : frame;
        if (local >= run.first && local <= run.last) keys.push(run.id);
      }
      return keys;
    },
    /** Metres between the two figures' pelvises as posed: what the repair moved the body by. */
    apart() {
      return v.setFromMatrixPosition(pelvis[0].matrixWorld).distanceTo(u.setFromMatrixPosition(pelvis[1].matrixWorld));
    },
    /**
     * For a striking action: how far ahead of the pivot the blade's tip is at `hit` seconds on the untreated
     * figure (`reach`), and where in a walk cycle the feet best match its last pose (`resume`).
     */
    strike(k, hit) {
      const take = takes[P + k], actor = actors[0], frame = hit / take.duration * take.frames, hand = actor.bones.get('Hand_R');
      read(take.tracks.raw, take.frames, frame, one);
      const pivot = one[2], from = take.poses[Math.round(frame)];
      actor.apply(take.tracks.raw, Math.round(frame));
      const grip = v.setFromMatrixPosition(hand.matrixWorld).z, tip = from.aimed ? from.aim.z * .95 : 0;
      actor.apply(take.tracks.raw, take.frames);
      const feet = ['Foot_L', 'Foot_R'].map(name => new Vector3().setFromMatrixPosition(actor.bones.get(name).matrixWorld).z);
      posed = null;
      return {reach: grip + tip - pivot, resume: feet[1] > feet[0] ? .55 : .05};
    },
  };
}
