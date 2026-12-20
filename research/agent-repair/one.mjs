import {
  AnimationMixer, Group, PropertyBinding, Quaternion, QuaternionKeyframeTrack,
  Vector3, VectorKeyframeTrack,
} from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';

const point = node => new Vector3().setFromMatrixPosition(node.matrixWorld);
const delta = (a, b) => new Vector3().subVectors(a, b);
const mix = (a, b, t) => a + (b - a) * t;
const clamp = x => Math.max(0, Math.min(1, x));
function ease(x) {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
}

// Find paired, long, downward chains. Names are hints, not binding conventions.
function legs(actor) {
  const candidates = [];
  actor.traverse(foot => {
    if (foot.isMesh) return;
    const ankle = point(foot);
    let knee = foot.parent;
    for (let i = 0; knee && i < 3; ++i, knee = knee.parent) {
      const shin = delta(point(knee), ankle);
      const namedFoot = /foot|ankle/i.test(foot.name);
      const namedKnee = /calf|knee|shin|lowerleg/i.test(knee.name);
      if (!(namedFoot && namedKnee) && shin.y < 0.5 * shin.length()) continue;
      if (shin.lengthSq() === 0) continue;
      let hip = knee.parent;
      for (let j = 0; hip?.parent && j < 3; ++j, hip = hip.parent) {
        const upper = delta(point(hip), point(knee));
        const namedHip = /thigh|upleg|upperleg/i.test(hip.name);
        if (!namedHip && upper.y < 0.5 * upper.length()) continue;
        const length = upper.length() + shin.length();
        const balance = Math.min(upper.length(), shin.length()) / length;
        const hints = Number(namedFoot) + Number(namedKnee) + Number(namedHip);
        const score = balance * (upper.y + shin.y + hints * length) / (1 + 0.22 * (i + j));
        candidates.push({ hip, knee, foot, length, score });
      }
    }
  });
  let pair, best = 0;
  for (const a of candidates) for (const b of candidates) {
    if (a.hip === b.hip || a.hip.parent !== b.hip.parent) continue;
    const score = Math.min(a.score, b.score);
    if (score > best) {
      best = score;
      pair = [a, b];
    }
  }
  if (!pair) throw new Error('Expected a pair of hip–knee–ankle chains');
  for (const leg of pair) {
    const children = leg.foot.children.filter(c => !c.isMesh);
    leg.toe = children.find(c => /toe|ball/i.test(c.name)) ?? children.find(c => point(c).z > point(leg.foot).z);
  }
  return pair;
}

function sample({ hip, knee, foot, toe }) {
  const h = point(hip), k = point(knee), a = point(foot);
  const chord = delta(a, h).normalize();
  const pole = delta(k, h);
  pole.addScaledVector(chord, -pole.dot(chord));
  return {
    h, k, a, pole, offset: toe ? delta(point(toe), a) : new Vector3(),
    rotations: [hip, knee, foot].map(b => ({
      local: b.quaternion.clone(), parent: b.parent.getWorldQuaternion(new Quaternion()),
    })),
  };
}

// Filter on the circle. This is used for phase detection and the swing handoff,
// not to blur the original rotations or the stationary interior of a plant.
function smooth(values, radius) {
  const n = values.length;
  const weights = Array.from({ length: radius + 1 }, (_, i) => 1 + Math.cos(Math.PI * i / (radius + 1)));
  const total = 2 * weights.reduce((a, b) => a + b) - weights[0];
  return values.map((v, i) => {
    let sum = weights[0] * v;
    for (let j = 1; j <= radius; ++j) sum += weights[j] * (values[(i + n - j) % n] + values[(i + j) % n]);
    return sum / total;
  });
}

// Hysteretic extrema separate rearward support from forward recovery, even
// when a step straddles the seam or the take contains more than one step.
function supports(z) {
  const n = z.length;
  let front = 0, low = z[0];
  for (let i = 1; i < n; ++i) {
    if (z[i] > z[front]) front = i;
    low = Math.min(low, z[i]);
  }
  const threshold = 0.15 * (z[front] - low);
  const spans = [];
  let descending = true, peak = front, extreme = front;
  for (let i = front + 1; i <= front + n; ++i) {
    const change = (z[i % n] - z[extreme % n]) * (descending ? 1 : -1);
    if (change <= 0) extreme = i;
    else if (change > threshold) {
      if (descending) spans.push([peak, extreme]);
      else peak = extreme;
      descending = !descending;
      extreme = i;
    }
  }
  return spans;
}

function targets(frames, dt, speed, length) {
  const n = frames.length;
  const advance = speed * dt;
  const radius = Math.min(Math.floor(n / 4), Math.ceil(0.036 / dt));
  const byHeight = frames.slice().sort((a, b) => a.a.y - b.a.y);
  const flat = new Vector3();
  const count = Math.ceil(n * 0.2);
  for (let i = 0; i < count; ++i) flat.add(byHeight[i].offset);
  flat.divideScalar(count);

  // Transfer the plant from the ankle to the ball as the heel rises. Keeping
  // the world foot rotation lets this roll happen without dragging the toe.
  const contact = frames.map(({ a, offset }) => {
    const heel = ease((flat.y - offset.y) / (0.01 * length));
    return a.clone().addScaledVector(delta(offset, flat), heel);
  });
  const spans = supports(smooth(contact.map(p => p.z), radius));
  if (!spans.length) return frames.map(f => f.a);
  const x = new Array(n), z = new Array(n);
  for (const [start, end] of spans) {
    // Fit a single world anchor, biasing toward poses where the knee has
    // less leverage. Intersect the horizontal reach intervals when possible.
    let sx = 0, sz = 0, weight = 0, lower = -Infinity, upper = Infinity;
    for (let j = start; j <= end; ++j) {
      const i = j % n, { h, a, pole } = frames[i], p = contact[i];
      const w = 1 / (0.07 + pole.length() / length);
      sx += w * p.x;
      sz += w * (p.z + j * advance);
      weight += w;
      const reach = Math.sqrt(Math.max(0, length ** 2 - (h.y - a.y) ** 2 - (h.x - a.x) ** 2));
      const center = h.z + p.z - a.z + j * advance;
      lower = Math.max(lower, center - reach);
      upper = Math.min(upper, center + reach);
    }
    const anchor = lower > upper ? (lower + upper) / 2 : Math.min(upper, Math.max(lower, sz / weight));
    for (let j = start; j <= end; ++j) {
      x[j % n] = sx / weight;
      z[j % n] = anchor - j * advance;
    }
  }
  for (let s = 0; s < spans.length; ++s) {
    const [start, end] = spans[s];
    const next = spans[s + 1]?.[0] ?? spans[0][0] + n;
    const a = end % n, b = next % n;
    const native = Math.max(0, (contact[start % n].z - contact[a].z) / (end - start));
    const travel = contact[b].z - contact[a].z + native * (next - end);
    for (let j = end + 1; j < next; ++j) {
      const i = j % n, t = (j - end) / (next - end);
      const inside = ease(4 * Math.min(t, 1 - t));
      const progress = travel > 0 ? clamp((contact[i].z - contact[a].z + native * (j - end)) / travel) : ease(t);
      const u = mix(ease(t), progress, 0.8 * inside);
      z[i] = mix(z[a], z[b] + (next - end) * advance, u) - (j - end) * advance;
      x[i] = mix(x[a], x[b], ease(t)) + inside * (contact[i].x - mix(contact[a].x, contact[b].x, t));
    }
  }
  const xs = smooth(x, radius), zs = smooth(z, radius);
  // Remove sub-key height ripple on a flat plant. Use a soft transition to
  // the sampled lift; never force a high step or heel roll onto the floor.
  const floor = byHeight[Math.floor(n * 0.12)].a.y;
  const heights = smooth(frames.map(f => f.a.y), radius);
  return frames.map(({ a, h, k }, i) => {
    const dy = heights[i] - floor;
    const y = floor + dy * ease((Math.abs(dy) / length - 0.002) / 0.007);
    const reachable = Math.max(y, h.y - h.distanceTo(k) - k.distanceTo(a));
    return new Vector3(xs[i] + a.x - contact[i].x, reachable, zs[i] + a.z - contact[i].z);
  });
}

function align(from, to) {
  return new Quaternion().setFromUnitVectors(from.normalize(), to.normalize());
}

function solve({ h, k, a, pole, rotations }, target, nearbyPole) {
  const l1 = h.distanceTo(k), l2 = k.distanceTo(a), length = l1 + l2;
  const chord = delta(target, h);
  // Soften extension on the horizontal plane, never changing the lift curve.
  const limit = Math.max(0, length ** 2 - chord.y ** 2);
  const r2 = chord.x ** 2 + chord.z ** 2;
  const soft = Math.min(0.034 * length ** 2, limit / 2);
  if (r2 > limit - soft) {
    // Join the exact solve with matching slope and curvature. The remaining
    // squared reach decays toward zero without a hard straight-knee stop.
    const excess = soft ? (r2 - limit + soft) / soft : 0;
    const slack = soft * Math.exp(-excess - 0.5 * excess * excess);
    const scale = Math.sqrt((limit - slack) / r2);
    chord.x *= scale;
    chord.z *= scale;
  }
  const d = chord.length();
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const radius = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  const axis = chord.clone().normalize();
  // A nearly straight source leg carries very little information about its
  // bend plane. Borrow it from adjacent frames rather than flipping the knee.
  const bend = nearbyPole.lerp(pole, ease(pole.length() / (0.09 * length)));
  const forward = 0.02 * length;
  bend.z += forward * (1 - ease(Math.max(0, bend.z) / forward));
  bend.addScaledVector(axis, -axis.dot(bend)).setLength(radius);
  const upper = axis.multiplyScalar(along).add(bend);
  const thighTurn = align(delta(k, h), upper.clone());
  const shinTurn = align(delta(a, k), chord.sub(upper));
  // Cancel each parent's world adjustment in its child's local basis.
  const changes = [thighTurn, thighTurn.clone().invert().multiply(shinTurn), shinTurn.invert()];
  return rotations.map(({ local, parent }, i) => parent.clone().invert().multiply(changes[i]).multiply(parent).multiply(local).normalize());
}

export async function correct(scene, clip, speed) {
  const actor = clone(scene), root = new Group();
  root.add(actor);
  const result = clip.clone();
  const duration = clip.duration, stride = new Vector3(0, 0, speed * duration);
  // Root-relative bindings still belong to the actor inside the travel group.
  const originals = [], copies = new Map();
  scene.traverse(node => originals.push(node.uuid));
  let index = 0;
  actor.traverse(node => copies.set(originals[index++], node.uuid));
  for (const track of result.tracks) {
    const { nodeName } = PropertyBinding.parseTrackName(track.name);
    if (!nodeName) track.name = actor.uuid + track.name;
    else if (copies.has(nodeName)) track.name = track.name.replace(nodeName, copies.get(nodeName));
  }
  const mixer = new AnimationMixer(root);
  mixer.clipAction(result).play();
  const n = Math.max(96, Math.ceil(duration * 180)), dt = duration / n;
  const times = new Float32Array(n + 1);
  mixer.update(0);
  root.updateMatrixWorld(true);
  const chains = legs(actor);
  for (const leg of chains) leg.frames = [];
  for (let i = 0; i < n; ++i) {
    times[i] = i * dt;
    mixer.setTime(times[i]);
    root.updateMatrixWorld(true);
    for (const leg of chains) leg.frames.push(sample(leg));
  }
  mixer.stopAllAction();
  times[n] = duration;
  const tracks = new Map();
  for (const { hip, knee, foot, frames, length } of chains) {
    const goals = targets(frames, dt, speed, length);
    const neighborhood = Math.min(Math.floor(n / 4), Math.ceil(0.085 / dt));
    const pole = ['x', 'y', 'z'].map(axis => smooth(frames.map(f => f.pole[axis]), neighborhood));
    const keys = [hip, knee, foot].map(bone => {
      const values = new Float32Array(4 * (n + 1));
      tracks.set(bone, values);
      return values;
    });
    for (let i = 0; i < n; ++i) {
      const q = solve(frames[i], goals[i], new Vector3(pole[0][i], pole[1][i], pole[2][i]));
      for (let j = 0; j < keys.length; ++j) q[j].toArray(keys[j], i * 4);
    }
    for (const values of keys) values.copyWithin(4 * n, 0, 4);
  }
  result.tracks = result.tracks.map(track => {
    const binding = PropertyBinding.parseTrackName(track.name);
    if (binding.propertyName !== 'quaternion') return track;
    let node = PropertyBinding.findNode(root, binding.nodeName);
    if (binding.objectName === 'bones') node = node.skeleton.getBoneByName(binding.objectIndex);
    const values = tracks.get(node);
    if (!values) return track;
    tracks.delete(node);
    return new QuaternionKeyframeTrack(track.name, times, values);
  });
  for (const [node, values] of tracks) result.tracks.push(new QuaternionKeyframeTrack(`${node.uuid}.quaternion`, times, values));
  result.tracks.push(new VectorKeyframeTrack('.position', [0, duration], [0, 0, 0, ...stride]));
  root.updateMatrixWorld(true);
  return { root, clip: result, stride };
}
