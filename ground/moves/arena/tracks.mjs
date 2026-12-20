import { shoulders } from '../../pose.mjs';

// Scores use hundredths of the take and centimetres in the stage frame. Compile
// monotone Hermite spans once: keep the velocity through breakdowns but never
// overshoot the ground, a held pose, or a reversal in any channel.
function track(keys, loop = false) {
  if (keys.length === 1) return () => keys[0];
  const slopes = keys.map((b, i) => b.map((_, j) => {
    // A travelling cycle ends a stride away. Wrap velocities rather than
    // positions so the body doesn't brake when it crosses the seam.
    if (!loop && (!i || i === keys.length - 1)) return 0;
    const a = keys[i - 1] ?? keys.at(-2), c = keys[i + 1] ?? keys[1];
    const prev = i ? b : keys.at(-1), next = keys[i + 1] ? b : keys[0];
    const incoming = (prev[j] - a[j]) / (prev[0] - a[0]);
    const outgoing = (c[j] - next[j]) / (c[0] - next[0]);
    return incoming * outgoing > 0 ? 2 * incoming * outgoing / (incoming + outgoing) : 0;
  }));
  return t => {
    let i = 0;
    while (i < keys.length && keys[i][0] < t) i++;
    if (!i || i === keys.length) return keys[i ? i - 1 : 0];
    const a = keys[i - 1], b = keys[i];
    const span = b[0] - a[0], u = (t - a[0]) / span;
    const w = u * u * (3 - 2 * u), d = span * u * (1 - u);
    return a.map((v, j) => v + (b[j] - v) * w + d * ((1 - u) * slopes[i - 1][j] - u * slopes[i][j]));
  };
}

const rad = Math.PI / 180;
const { sin, cos } = Math;

// [time, flat ankle x, z, sole clearance, toe-down pitch, toe yaw]. A fixed
// shoe can be written [x,z,yaw]. Roll about the supporting end of the shoe,
// including in flight so the clearance belongs to its lowest point.
function shoe(keys, side) {
  if (!Array.isArray(keys[0])) keys = [[0, ...keys.slice(0, 2), 0, 0, keys[2]]];
  const sample = track(keys.map(([t, x, z, h = 0, pitch = 0, yaw = side * 8]) => [t, x, z, h, pitch, yaw]));
  return (t, ox, oz) => {
    const [, x, z, h, pitch, yaw] = sample(t);
    const a = pitch * rad, b = yaw * rad, hinge = pitch < 0 ? -7.2 : 14.5;
    const lift = 10 * cos(a) + hinge * sin(a);
    const roll = 10 * sin(a) + hinge * (1 - cos(a));
    const knee = b + side * .11;
    return {
      p: [(x - ox + roll * sin(b)) / 100, (h + lift) / 100, (z - oz + roll * cos(b)) / 100],
      rot: [pitch, yaw, 0], pole: [sin(knee), Math.max(0, (h - 23) / 51), cos(knee)],
      lock: h > 0 ? false : pitch < 0 ? 'heel' : pitch > 0 ? 'ball' : 'sole',
    };
  };
}

// [time, outward, up, forward, wrist pitch, curl, wrist roll, yaw offset].
// Distances start at the shoulder and turn with the rib cage, not the pelvis.
// For grips shared by both hands, stage-space XYZ keeps their spacing rigid.
function arm(keys, side, stageGrip) {
  if (!Array.isArray(keys[0])) keys = [[0, ...keys]];
  const sample = track(keys.map(([t, out, up, fwd, pitch, curl = .35, roll = 0, yaw = 0]) =>
    [t, out, up, fwd, pitch, curl, roll, yaw]));
  return (t, [x, y, z], turn, ox, oz) => {
    const [, out, up, fwd, pitch, curl, roll, yaw] = sample(t);
    const a = turn * rad, c = cos(a), s = sin(a);
    const p = stageGrip ? [(out - ox) / 100, up / 100, (fwd - oz) / 100]
      : [x + (side * out * c + fwd * s) / 100, y + up / 100, z + (fwd * c - side * out * s) / 100];
    // Carry the crook of the elbow through each arm swing. Shortest-arc
    // transport from an out-and-forward reach (.6,0,.8) stays perpendicular
    // even as the wrist passes the old pole on a high guard or backswing.
    const dx = p[0] - x, dy = p[1] - y, dz = p[2] - z;
    const lateral = side * (c * dx - s * dz), depth = s * dx + c * dz;
    const length = Math.hypot(lateral, dy, depth);
    const k = (.8 * lateral - dy - .6 * depth) / (length + .6 * lateral + .8 * depth);
    const px = side * (.8 * length - k * (.6 * length + lateral));
    const pz = -.6 * length - k * (.8 * length + depth);
    return {
      p, rot: [pitch, (stageGrip ? 0 : turn) + side * yaw, side * roll], curl, lock: false,
      pole: [px * c + pz * s, -length - k * dy, pz * c - px * s],
    };
  };
}

// Body: [time, pelvis x,y,z, chest pitch,yaw,roll, hip yaw, gaze pitch,yaw].
// Path: [time,x,z] for a changing pivot, [x,z] for a linear stride. The stage
// keys include that travel already. Subtract it exactly once at sampling time.
export function take(genre, id, title, family, duration, description, {
  body, left, right, l, r, path = [0, 0], prop = 'none', aim, loop = false, stageGrip = false,
}) {
  const trunk = track(body, loop), footL = shoe(left, 1), footR = shoe(right, -1);
  const handL = arm(l, 1, stageGrip), handR = arm(r, -1, stageGrip);
  const pivot = Array.isArray(path[0]) ? track(path) : null;
  const direction = aim && track(aim);
  return {
    id, title, genre, family, description, duration, loop, prop,
    sample(u) {
      const t = u * 100;
      const [, ox, oz] = pivot ? pivot(t) : [t, u * path[0], u * path[1]];
      const [, x, y, z, p, a, b, twist, look, turn] = trunk(t);
      const pose = {
        travel: [ox / 100, 0, oz / 100], pelvis: [(x - ox) / 100, y / 100, (z - oz) / 100],
        hip: [.54 * p, twist, .26 * b], chest: [p, a, b], head: [look, turn, .3 * b],
        feet: [footL(t, ox, oz), footR(t, ox, oz)],
      };
      const [sl, sr] = shoulders(pose);
      pose.hands = [handL(t, sl, a, ox, oz), handR(t, sr, a, ox, oz)];
      if (direction) pose.aim = direction(t).slice(1);
      return pose;
    },
  };
}
