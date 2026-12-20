// The Courier: an original character modelled here in code, and the walk it
// was given. Nothing is imported: the body is one SkinnedMesh on a Skeleton of
// Bones, its skin modelled part by part in native-body.mjs, the walk an
// ordinary AnimationClip of joint keys written the way a quick cycle is
// blocked, with no foot solver. This module has no page and no renderer in
// it, so the tests build the same figure.
import {AnimationClip, Bone, Euler, Group, Quaternion, QuaternionKeyframeTrack, Skeleton, SkinnedMesh, Vector3, VectorKeyframeTrack} from 'three';
import {modelCourier, digits} from './native-body.mjs';

const RAD = Math.PI / 180;
/** Keys per cycle and their rate: the clip is 32 keys at 30 a second, and key 32 repeats key 0. */
export const KEYS = 32, FPS = 30;

// Rest pose, in metres: Y up, facing +Z, arms down. Every bone rests unrotated.
const joints = [
  ['Hips', null, 0, .78, 0],
  ['Spine', 'Hips', 0, .9, 0],
  ['Chest', 'Spine', 0, 1.02, 0],
  ['Neck', 'Chest', 0, 1.2, 0],
  ['Head', 'Neck', 0, 1.26, 0],
  ['ScarfA', 'Chest', 0, 1.2, -.09],
  ['ScarfB', 'ScarfA', 0, 1.17, -.19],
  ['ScarfC', 'ScarfB', 0, 1.13, -.28],
  ['Mast', 'Chest', -.085, 1.1, -.19],
];
for (const [side, s] of [['L', 1], ['R', -1]]) {
  joints.push(
    [`UpperArm${side}`, 'Chest', .19 * s, 1.14, 0],
    [`ForeArm${side}`, `UpperArm${side}`, .21 * s, .9, 0],
    [`Hand${side}`, `ForeArm${side}`, .22 * s, .68, .01],
    [`Thigh${side}`, 'Hips', .095 * s, .78, 0],
    [`Shin${side}`, `Thigh${side}`, .095 * s, .43, 0],
    [`Foot${side}`, `Shin${side}`, .095 * s, .085, -.01],
    [`Toe${side}`, `Foot${side}`, .095 * s, .03, .105],
  );
  // Three bones a finger, from the knuckle out.
  for (const [name, [x, y, z], aim, lengths] of digits) {
    const way = new Vector3(aim[0] * s, aim[1], aim[2]).normalize(), from = new Vector3(.22 * s + x * s, .68 + y, .01 + z);
    lengths.forEach((length, i) => {
      joints.push([`${name}${i + 1}${side}`, i ? `${name}${i}${side}` : `Hand${side}`, ...from.toArray()]);
      from.addScaledVector(way, length);
    });
  }
}

/**
 * Builds the Courier.
 * @returns `scene` (a Group holding the Hips bone and the one SkinnedMesh), the `mesh`, and `probes`: for each
 *   foot, left first, the vertex the page measures (`pad`): the middle of the tread block under the toe pad; and
 *   every vertex of the tread that rests on the floor (`under`), which the walk is stood on the floor with
 */
export function createFigure() {
  const scene = new Group(), bones = [], at = new Map(), index = new Map();
  scene.name = 'Courier';
  for (const [name, parent, x, y, z] of joints) {
    const bone = new Bone(), rest = new Vector3(x, y, z);
    bone.name = name;
    bone.position.copy(rest);
    if (parent) bone.position.sub(at.get(parent));
    (parent ? bones[index.get(parent)] : scene).add(bone);
    index.set(name, bones.length);
    at.set(name, rest);
    bones.push(bone);
  }

  const {geometry, materials, ranges} = modelCourier(index, at);
  const mesh = new SkinnedMesh(geometry, materials);
  mesh.name = 'CourierBody';
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  scene.add(mesh);
  scene.updateMatrixWorld(true);
  mesh.bind(new Skeleton(bones));

  // The undersides, read off the finished mesh: the bottom faces of the tread blocks, the only skin at floor
  // level. The pad is the middle of the block under the toe pad, which moves with the toe bone alone.
  const position = geometry.getAttribute('position');
  const probes = ['L', 'R'].map((side, f) => {
    const under = [], x = f ? -.095 : .095;
    let pad = -1, near = Infinity;
    for (const [name, [first, count]] of ranges) {
      if (!name.startsWith(`lug${side}`)) continue;
      for (let i = first; i < first + count; i++) {
        if (position.getY(i) > 1e-6) continue;
        under.push(i);
        const gap = Math.hypot(position.getX(i) - x, position.getZ(i) - .16);
        if (name.startsWith(`lug${side}Toe`) && gap < near) [pad, near] = [i, gap];
      }
    }
    return {pad, under};
  });
  return {scene, mesh, probes};
}

/** A smooth periodic curve through `[phase, value]` keys that never overshoots a key. */
function keyed(keys) {
  const n = keys.length, slope = i => {
    const [p0, v0] = keys[i], [p1, v1] = keys[(i + 1) % n];
    return (v1 - v0) / ((p1 - p0 + 1) % 1 || 1);
  };
  const tangent = keys.map((_, i) => {
    const a = slope((i + n - 1) % n), b = slope(i);
    return a * b <= 0 ? 0 : 2 * a * b / (a + b);
  });
  return u => {
    u -= Math.floor(u);
    let i = n - 1;
    for (let k = 0; k < n; k++) if (keys[k][0] <= u) i = k;
    const j = (i + 1) % n, span = (keys[j][0] - keys[i][0] + 1) % 1 || 1, t = ((u - keys[i][0] + 1) % 1) / span;
    const a = keys[i][1], b = keys[j][1], t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * a + (t3 - 2 * t2 + t) * span * tangent[i] + (3 * t2 - 2 * t3) * b + (t3 - t2) * span * tangent[j];
  };
}

// The leg, in degrees over one cycle that opens as its heel strikes: the thigh
// forward of the trunk, the knee bent, and the foot against the floor (heel up
// is positive). `flat` says where the toe is asked to lie on the floor.
const hip = keyed([[0, 27], [.1, 19], [.3, 3], [.46, -10], [.52, -11], [.6, -4], [.72, 12], [.87, 29]]);
const knee = keyed([[0, 5], [.1, 12], [.25, 10], [.4, 8], [.5, 15], [.6, 40], [.73, 64], [.87, 28], [.96, 5]]);
const pitch = keyed([[0, -20], [.09, 0], [.42, 0], [.5, 17], [.62, 55], [.73, 38], [.87, -2], [.96, -18]]);
const flat = keyed([[0, 0], [.09, 1], [.6, 1], [.68, 0]]);

/**
 * Writes the Courier's walk: an in-place loop of joint keys. The curves above
 * pose the legs in the plane of travel; arms, fingers, trunk, head, scarf and
 * mast are sums of sines. Two things are then keyed from the posed figure itself, as an
 * animator does by eye: the toe is laid flat while its foot rolls off, and the
 * hips are set at the height that rests the lower sole on the floor. No foot
 * is pinned and no speed is assumed: how far a sole travels is whatever these
 * curves happen to give.
 */
export function authorWalk({scene, mesh, probes}) {
  const bone = name => scene.getObjectByName(name), animated = mesh.skeleton.bones, rest = animated.map(b => b.position.clone());
  const hips = bone('Hips'), X = new Vector3(1, 0, 0), q = new Quaternion(), e = new Euler(), v = new Vector3();
  const turn = (name, x, y = 0, z = 0) => bone(name).quaternion.setFromEuler(e.set(x * RAD, y * RAD, z * RAD, 'YXZ'));
  const times = new Float32Array(KEYS + 1), rise = new Float32Array(KEYS);
  const turns = animated.map(() => new Float32Array(4 * (KEYS + 1))), path = new Float32Array(3 * (KEYS + 1));
  const lowest = () => {
    let low = Infinity;
    for (const {under} of probes) for (const i of under) low = Math.min(low, mesh.getVertexPosition(i, v).y);
    return low;
  };

  function pose(k) {
    const u = k / KEYS, a = 2 * Math.PI * u, swing = Math.cos(a), sway = Math.sin(a);
    hips.position.set(.012 * sway, rest[0].y, -.005 * Math.cos(2 * a));
    turn('Hips', 0, -5 * swing, 2.6 * sway);
    turn('Spine', 4, 3 * swing, -1.4 * sway);
    turn('Chest', 2 + 1.2 * Math.cos(2 * a), 6 * swing, -1.2 * sway);
    turn('Neck', -2, -2 * swing);
    turn('Head', -3 + 1.4 * Math.cos(2 * a + .7), -2 * swing);
    for (const [i, name] of ['ScarfA', 'ScarfB', 'ScarfC'].entries())
      turn(name, 9 * Math.sin(2 * a - .9 * i - .4) - 4, 7 * Math.sin(a - .8 * i - .5));
    turn('Mast', 3.5 * Math.sin(2 * a - 1.1), 0, 2.5 * Math.sin(a - .9));
    for (const [side, s, shift] of [['L', 1, 0], ['R', -1, .5]]) {
      const b = a + 2 * Math.PI * shift, back = Math.cos(b - .2);
      turn(`UpperArm${side}`, 24 * back - 3, 0, 6 * s);
      turn(`ForeArm${side}`, -(13 + 11 * (1 - Math.cos(b - .5))));
      turn(`Hand${side}`, 6 * Math.cos(b - .9), 0, -4 * s);
      // The fingers hang half curled towards the palm and close a little as the arm comes forward.
      for (const [name, , , , , curl] of digits) curl.forEach((degrees, i) => turn(`${name}${i + 1}${side}`, 0, 0, -s * degrees * (1 + .22 * Math.cos(b - 1.1))));
      // The trunk turns and tips; the legs stay in the plane of travel.
      const p = u + shift;
      bone(`Thigh${side}`).quaternion.copy(hips.quaternion).invert().multiply(q.setFromAxisAngle(X, -hip(p) * RAD));
      turn(`Shin${side}`, knee(p));
      turn(`Foot${side}`, pitch(p) + hip(p) - knee(p));
      turn(`Toe${side}`, -flat(p) * Math.min(60, Math.max(0, pitch(p))));
    }
    scene.updateMatrixWorld(true);
  }
  // First pass: how far the lower sole is from the floor at each key. A light
  // cyclic average keeps the hips from snapping as the weight changes feet,
  // and leaves the sole within a few millimetres of the floor.
  for (let k = 0; k < KEYS; k++) {
    pose(k);
    rise[k] = lowest();
  }
  for (let k = 0; k <= KEYS; k++) {
    const i = k % KEYS;
    pose(i);
    times[k] = k / FPS;
    path[3 * k] = hips.position.x;
    path[3 * k + 1] = hips.position.y - (rise[(i + KEYS - 1) % KEYS] + 2 * rise[i] + rise[(i + 1) % KEYS]) / 4;
    path[3 * k + 2] = hips.position.z;
    animated.forEach((b, j) => b.quaternion.toArray(turns[j], 4 * k));
  }
  animated.forEach((b, j) => {
    b.quaternion.identity();
    b.position.copy(rest[j]);
  });
  scene.updateMatrixWorld(true);
  const tracks = [new VectorKeyframeTrack('Hips.position', times, path)];
  animated.forEach((b, j) => tracks.push(new QuaternionKeyframeTrack(`${b.name}.quaternion`, times, turns[j])));
  return new AnimationClip('Walk', KEYS / FPS, tracks);
}
