// The two Couriers of the native demo, the one place the library is called,
// and the measurement. Like native-figure.mjs this has no page and no renderer
// in it: the tests pose and measure the same pair the page draws.
import {AnimationMixer, Group, LoopOnce, Vector3} from 'three';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {autoRepair} from '../../ground/clip.mjs';
import {spread} from './play-logic.mjs';

/** Samples a second for every measurement, the laps in one take, and how near the floor counts as planted (m). */
export const HZ = 240, LAPS = 6, LOW = .006;
/** The speeds the game moves the loop at. An in-place loop has none of its own. */
export const ladder = [
  {key: 'slow', name: 'Slow', speed: .8},
  {key: 'fitted', name: 'Best fit', speed: 1},
  {key: 'brisk', name: 'Brisk', speed: 1.2},
];
export const feet = ['Left', 'Right'];

/**
 * Where each toe pad is planted, as fractions of the cycle, from the untouched
 * clip alone: the longest unbroken stretch in which the pad vertex is within
 * `LOW` of the floor. Nothing the library reports enters this. A window may
 * run past the end of the cycle (`to > 1`).
 */
export function windows({scene, mesh, probes}, clip) {
  const mixer = new AnimationMixer(scene), action = mixer.clipAction(clip), n = Math.round(clip.duration * HZ), v = new Vector3();
  action.setLoop(LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();
  const low = probes.map(() => new Uint8Array(n));
  for (let i = 0; i < n; i++) {
    mixer.setTime(i / n * clip.duration);
    scene.updateMatrixWorld(true);
    probes.forEach(({pad}, f) => { low[f][i] = mesh.getVertexPosition(pad, v).y <= LOW ? 1 : 0; });
  }
  mixer.stopAllAction();
  mixer.uncacheRoot(scene);
  scene.updateMatrixWorld(true);
  return low.map(row => {
    let best = {from: 0, to: 0};
    for (let i = 0; i < n; i++) {
      if (!row[i] || row[(i + n - 1) % n]) continue;
      let last = i;
      while (last - i < n - 1 && row[(last + 1) % n]) last++;
      if (last - i > (best.to - best.from) * n) best = {from: i / n, to: last / n};
    }
    return best;
  });
}

/**
 * Two Couriers posed from one clock. The first plays the clip as written and
 * is moved by the game. The second plays a repaired clip, which moves its own
 * root through each cycle; its carrier supplies the laps before, so both stand
 * at the same place on the path at every instant.
 * @param bakes one `{speed, made}` per pace, `made` being what `autoRepair` returned
 */
export function createCast({scene, probes}, clip, bakes) {
  const figure = (root, clips, carrier = null) => {
    const mixer = new AnimationMixer(root);
    let mesh;
    root.traverse(node => { if (node.isSkinnedMesh) mesh = node; });
    return {root, carrier, top: carrier ?? root, mesh, mixer, actions: clips.map(item => mixer.clipAction(item).play())};
  };
  const repaired = clone(bakes[0].made.root);
  const figures = [figure(clone(scene), [clip]), figure(repaired, bakes.map(bake => bake.made.clip), new Group().add(repaired))];
  const period = clip.duration;
  let shown = -1;

  /** Puts both figures where they are `t` seconds into a take at pace `p`. */
  function pose(p, t) {
    const lap = Math.floor(t / period), time = t - lap * period, {speed, made} = bakes[p];
    if (p !== shown) figures[1].actions.forEach((action, i) => action.setEffectiveWeight(i === p ? 1 : 0));
    shown = p;
    figures[0].actions[0].time = time;
    figures[1].actions[p].time = time;
    figures[0].root.position.set(0, 0, speed * t);
    figures[1].carrier.position.copy(made.stride).multiplyScalar(lap);
    for (const {mixer, top} of figures) {
      mixer.update(0);
      top.updateMatrixWorld(true);
    }
  }
  /** World position of the toe-pad vertex of `foot` on figure `h`, as posed. */
  function pad(h, foot, target) {
    const {mesh} = figures[h];
    return mesh.getVertexPosition(probes[foot].pad, target).applyMatrix4(mesh.matrixWorld);
  }
  return {figures, period, pose, pad};
}

/**
 * Follows one toe pad on both figures through one planted window at pace `p`:
 * every 1/`HZ` s and at the window's exact ends, the same instants for both.
 * @returns `times` (seconds from the start of the lap), `points` as `[x, z, x, z]` with the untreated figure
 *   first, `heights` as `[y, y]`, `running[h][i]`: the widest gap in mm between any two readings so far, and
 *   `mm[h]`: that gap over the whole window. `lift[h]` is `[lowest, highest]` in mm above the floor.
 */
export function trace(cast, p, foot, {from, to}) {
  const a = from * cast.period, b = to * cast.period, steps = Math.ceil((b - a) * HZ - 1e-9), v = new Vector3();
  const times = [], points = [], heights = [], running = [[], []], lift = [[Infinity, -Infinity], [Infinity, -Infinity]];
  for (let i = 0; i <= steps; i++) {
    const t = Math.min(b, a + i / HZ), point = [], height = [];
    cast.pose(p, t);
    for (const h of [0, 1]) {
      const {x, y, z} = cast.pad(h, foot, v);
      point.push(x, z);
      height.push(y);
      lift[h] = [Math.min(lift[h][0], 1000 * y), Math.max(lift[h][1], 1000 * y)];
    }
    times.push(t);
    points.push(point);
    heights.push(height);
    for (const h of [0, 1]) {
      let peak = i ? running[h][i - 1] : 0;
      for (let j = 0; j < i; j++) peak = Math.max(peak, 1000 * Math.hypot(points[j][2 * h] - point[2 * h], points[j][2 * h + 1] - point[2 * h + 1]));
      running[h].push(peak);
    }
  }
  return {foot, from, to, times, points, heights, running, lift, mm: [spread(points, 0), spread(points, 2)]};
}

/** The largest distance, in mm, between the two figures' hip bones over one cycle at pace `p`. */
export function apart(cast, p) {
  const hips = cast.figures.map(figure => figure.root.getObjectByName('Hips')), a = new Vector3(), b = new Vector3(), n = Math.round(cast.period * HZ);
  let peak = 0;
  for (let i = 0; i <= n; i++) {
    cast.pose(p, i / n * cast.period);
    peak = Math.max(peak, a.setFromMatrixPosition(hips[0].matrixWorld).distanceTo(b.setFromMatrixPosition(hips[1].matrixWorld)));
  }
  return 1000 * peak;
}

/**
 * Repairs the clip once per pace (the only calls to the library), builds the
 * pair and measures every pace.
 * @returns `paces` (each with its `made`, the cycle `period`, `plants[foot]` from `trace` and `apart`), the `cast`, the
 *   `windows` used, the library's own `estimate` of the loop's speed in m/s, and the milliseconds `spent` in it
 */
export async function prepare(figure, clip) {
  const frames = windows(figure, clip), began = performance.now();
  const guess = await autoRepair(figure.scene, clip, {looped: true}), bakes = [];
  for (const rung of ladder) {
    const made = await autoRepair(figure.scene, clip, {looped: true, travel: u => [0, 0, rung.speed * clip.duration * u]});
    bakes.push({...rung, made});
  }
  const spent = performance.now() - began, cast = createCast(figure, clip, bakes);
  const paces = bakes.map((bake, p) => ({...bake, period: clip.duration, plants: frames.map((frame, foot) => trace(cast, p, foot, frame)), apart: apart(cast, p)}));
  return {paces, cast, windows: frames, estimate: guess.detection.travel === 'estimated' ? guess.stride.length() / clip.duration : null, spent};
}
