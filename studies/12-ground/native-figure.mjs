// The Courier: an original character made here from Three.js primitives, and
// the walk it was given. Nothing is imported: the body is one SkinnedMesh on a
// Skeleton of Bones, the walk an ordinary AnimationClip of joint keys written
// the way a quick cycle is blocked, with no foot solver. This module has no
// page and no renderer in it, so the tests build the same figure.
import {AnimationClip, Bone, BufferAttribute, CapsuleGeometry, Color, CylinderGeometry, Euler, Group, Matrix4, MeshStandardMaterial,
  Quaternion, QuaternionKeyframeTrack, Skeleton, SkinnedMesh, SphereGeometry, TorusGeometry, Vector3, VectorKeyframeTrack} from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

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
for (const [side, s] of [['L', 1], ['R', -1]]) joints.push(
  [`UpperArm${side}`, 'Chest', .19 * s, 1.14, 0],
  [`ForeArm${side}`, `UpperArm${side}`, .21 * s, .9, 0],
  [`Hand${side}`, `ForeArm${side}`, .22 * s, .68, .01],
  [`Thigh${side}`, 'Hips', .095 * s, .78, 0],
  [`Shin${side}`, `Thigh${side}`, .095 * s, .43, 0],
  [`Foot${side}`, `Shin${side}`, .095 * s, .085, -.01],
  [`Toe${side}`, `Foot${side}`, .095 * s, .03, .105],
);

const ink = '#22272b', suit = '#35495c', coat = '#efe6d2', ochre = '#e7a421', hide = '#7a5230', dark = '#5b3c22', sole = '#f7f3e8';

/**
 * Builds the Courier.
 * @returns `scene` (a Group holding the Hips bone and the one SkinnedMesh), the `mesh`, and `probes`: for each
 *   foot, left first, the vertex under the toe pad that the page measures (`pad`), and every vertex of the
 *   underside of both feet (`under`), which the walk is stood on the floor with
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

  // Each part is placed in the rest pose and given to one bone, or to a blend where a `weigh` says so.
  const parts = [], ranges = new Map(), point = new Vector3(), tint = new Color();
  let total = 0;
  function add(name, made, colour, bone, [x, y, z], {turn = [0, 0, 0], scale = [1, 1, 1], weigh, shade} = {}) {
    const geometry = made.index ? made.toNonIndexed() : made;
    geometry.deleteAttribute('uv');
    geometry.applyMatrix4(new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(...turn)), new Vector3(...scale)));
    const position = geometry.getAttribute('position'), n = position.count;
    const colours = new Float32Array(3 * n), skinIndex = new Uint16Array(4 * n), skinWeight = new Float32Array(4 * n);
    for (let i = 0; i < n; i++) {
      point.fromBufferAttribute(position, i);
      tint.set(shade ? shade(point) : colour).toArray(colours, 3 * i);
      const pairs = weigh ? weigh(point) : [[bone, 1]];
      pairs.forEach(([who, weight], k) => {
        skinIndex[4 * i + k] = index.get(who);
        skinWeight[4 * i + k] = weight;
      });
    }
    geometry.setAttribute('color', new BufferAttribute(colours, 3));
    geometry.setAttribute('skinIndex', new BufferAttribute(skinIndex, 4));
    geometry.setAttribute('skinWeight', new BufferAttribute(skinWeight, 4));
    ranges.set(name, [total, n]);
    total += n;
    parts.push(geometry);
  }
  const ball = (r, w = 20, h = 14) => new SphereGeometry(r, w, h);
  const box = (w, h, d, r) => new RoundedBoxGeometry(w, h, d, 2, r);
  // A capsule from one rest point to another.
  function limb(name, colour, bone, a, b, radius, options) {
    const from = new Vector3(...a), to = new Vector3(...b), axis = to.clone().sub(from), length = axis.length();
    const turn = new Euler().setFromQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), axis.normalize()));
    add(name, new CapsuleGeometry(radius, length, 6, 16), colour, bone, from.add(to).multiplyScalar(.5).toArray(), {turn: [turn.x, turn.y, turn.z], ...options});
  }

  // Trunk: one coat that bends through hips, spine and chest.
  const fade = (y, low, high) => Math.min(1, Math.max(0, (y - low) / (high - low)));
  add('coat', new CapsuleGeometry(.132, .19, 8, 24), coat, null, [0, 1, 0], {
    scale: [1.1, 1, .84],
    weigh({y}) {
      const upper = fade(y, .94, 1.04), middle = fade(y, .84, .93);
      return upper > 0 ? [['Chest', upper], ['Spine', 1 - upper]] : [['Spine', middle], ['Hips', 1 - middle]];
    },
    shade: ({y}) => y < .885 ? suit : coat,
  });
  add('pelvis', ball(.14), suit, 'Hips', [0, .79, 0], {scale: [1.06, .72, .86]});
  add('belt', new TorusGeometry(.146, .017, 8, 28), dark, 'Hips', [0, .888, 0], {turn: [Math.PI / 2, 0, 0], scale: [1.1, 1, .84]});
  add('buckle', box(.05, .04, .016, .006), ochre, 'Hips', [0, .888, .128]);
  add('neck', new CylinderGeometry(.045, .052, .09, 14), suit, 'Neck', [0, 1.23, 0]);
  add('scarf', new TorusGeometry(.078, .04, 10, 24), ochre, 'Chest', [0, 1.205, .004], {turn: [Math.PI / 2, 0, 0], scale: [1.12, 1.05, .8]});
  limb('scarfA', ochre, 'ScarfA', [0, 1.2, -.085], [0, 1.172, -.185], .03, {scale: [1.5, 1, .45]});
  limb('scarfB', ochre, 'ScarfB', [0, 1.17, -.19], [0, 1.132, -.275], .03, {scale: [1.5, 1, .45]});
  limb('scarfC', '#c98a12', 'ScarfC', [0, 1.13, -.28], [0, 1.088, -.36], .03, {scale: [1.5, 1, .45]});

  // Head: a hood, a visor and two ear pucks. No face, so nothing reads as a likeness.
  add('hood', ball(.158, 28, 20), coat, 'Head', [0, 1.39, 0], {scale: [1, .97, 1]});
  add('visor', ball(.15, 28, 18), ink, 'Head', [0, 1.385, .048], {scale: [1.02, .46, .9]});
  add('glint', ball(.02, 10, 8), '#ffffff', 'Head', [.06, 1.41, .163], {scale: [1.6, .5, .45], turn: [0, .42, 0]});
  add('knob', ball(.03, 12, 10), ochre, 'Head', [0, 1.548, -.012]);
  for (const s of [1, -1]) add(`ear${s}`, new CylinderGeometry(.044, .044, .03, 18), ochre, 'Head', [.156 * s, 1.385, 0], {turn: [0, 0, Math.PI / 2]});

  // Pack: a satchel on the back, a bedroll under it, and a signal mast that sways.
  add('pack', box(.23, .25, .12, .03), hide, 'Chest', [0, 1.045, -.168]);
  add('flap', box(.236, .1, .126, .03), dark, 'Chest', [0, 1.125, -.168]);
  add('clasp', box(.04, .05, .012, .005), ochre, 'Chest', [0, 1.075, -.232]);
  add('roll', new CapsuleGeometry(.05, .2, 6, 16), coat, 'Chest', [0, .885, -.178], {turn: [0, 0, Math.PI / 2]});
  for (const s of [1, -1]) add(`strap${s}`, new TorusGeometry(.052, .009, 6, 18), dark, 'Chest', [.07 * s, .885, -.178], {turn: [0, Math.PI / 2, 0]});
  add('mast', new CylinderGeometry(.006, .008, .44, 8), ink, 'Mast', [-.085, 1.32, -.19]);
  add('lamp', ball(.026, 14, 10), sole, 'Mast', [-.085, 1.55, -.19]);
  add('pennant', box(.006, .06, .1, .003), suit, 'Mast', [-.085, 1.47, -.245]);

  for (const [side, s] of [['L', 1], ['R', -1]]) {
    const x = .095 * s, cuff = s > 0 ? coat : ochre;
    add(`shoulder${side}`, ball(.062), coat, 'Chest', [.178 * s, 1.14, 0]);
    limb(`upperArm${side}`, coat, `UpperArm${side}`, [.19 * s, 1.13, 0], [.21 * s, .91, 0], .047);
    limb(`foreArm${side}`, coat, `ForeArm${side}`, [.21 * s, .9, 0], [.22 * s, .72, .008], .042);
    add(`sleeve${side}`, new CylinderGeometry(.05, .052, .045, 16), suit, `ForeArm${side}`, [.219 * s, .715, .008]);
    add(`hand${side}`, ball(.05, 16, 12), ink, `Hand${side}`, [.222 * s, .64, .014], {scale: [.78, 1.15, 1]});

    limb(`thigh${side}`, suit, `Thigh${side}`, [x, .77, 0], [x, .445, 0], .074);
    add(`knee${side}`, ball(.06, 16, 12), coat, `Shin${side}`, [x, .43, .045], {scale: [1.05, 1.2, .66]});
    limb(`shin${side}`, suit, `Shin${side}`, [x, .42, 0], [x, .27, -.004], .058);
    add(`shaft${side}`, new CylinderGeometry(.07, .064, .2, 18), ink, `Shin${side}`, [x, .175, -.008]);
    add(`cuff${side}`, new CylinderGeometry(.079, .079, .042, 20), cuff, `Shin${side}`, [x, .272, -.008]);
    // The boot breaks at the ball of the foot: the rear belongs to the foot, the cap to the toe.
    add(`boot${side}`, box(.124, .1, .17, .034), ink, `Foot${side}`, [x, .076, .022]);
    add(`rearSole${side}`, box(.136, .03, .178, .012), sole, `Foot${side}`, [x, .015, .018]);
    add(`cap${side}`, box(.124, .078, .104, .034), ink, `Toe${side}`, [x, .066, .15]);
    add(`toeSole${side}`, box(.136, .03, .1, .012), sole, `Toe${side}`, [x, .015, .154]);
  }

  const geometry = mergeGeometries(parts);
  const mesh = new SkinnedMesh(geometry, new MeshStandardMaterial({vertexColors: true, roughness: .74, metalness: 0}));
  mesh.name = 'CourierBody';
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  scene.add(mesh);
  scene.updateMatrixWorld(true);
  mesh.bind(new Skeleton(bones));

  // The undersides, read off the finished mesh.
  const position = geometry.getAttribute('position');
  const probes = ['L', 'R'].map((side, f) => {
    const under = [], x = f ? -.095 : .095;
    let pad = -1, near = Infinity;
    for (const name of [`rearSole${side}`, `toeSole${side}`]) {
      const [first, count] = ranges.get(name);
      for (let i = first; i < first + count; i++) {
        if (position.getY(i) > 1e-6) continue;
        under.push(i);
        const gap = Math.hypot(position.getX(i) - x, position.getZ(i) - .16);
        if (name.startsWith('toe') && gap < near) [pad, near] = [i, gap];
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
 * pose the legs in the plane of travel; arms, trunk, head, scarf and mast are
 * sums of sines. Two things are then keyed from the posed figure itself, as an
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
