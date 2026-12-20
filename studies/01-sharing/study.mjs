import {solve} from './solver.mjs';

export const defaults = {stride: 0.56, rise: 0.12, height: 0.90, reference: 'chord', sourceRate: 0.18};
export const rigs = [
  {name: 'Short', thigh: 0.36, shin: 0.44, kneeMin: 8, kneeMax: 125, rate: 0.36},
  {name: 'Medium', thigh: 0.48, shin: 0.46, kneeMin: 8, kneeMax: 105, rate: 0.32},
  {name: 'Tall', thigh: 0.58, shin: 0.50, kneeMin: 8, kneeMax: 78, rate: 0.28},
];
const fps = 60, frames = 2 * fps + 1;
const phase = Array.from({length: frames}, (_, t) => 0.5 - 0.32 * Math.cos(Math.PI * t / fps));
const rad = Math.PI / 180;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

function reach(rig, flexion) {
  const {thigh: a, shin: b} = rig;
  return Math.sqrt(a*a + b*b + 2*a*b*Math.cos(flexion * rad));
}

export function geometry(rig, options) {
  const {stride, rise, reference} = options;
  const length = rig.thigh + rig.shin;
  const near = reach(rig, rig.kneeMax), far = reach(rig, rig.kneeMin);
  const rear = [0, 0, -0.1], front = [stride, rise, 0.1];
  const low = [], high = [], lower = [], upper = [];
  for (const p of phase) {
    const base = reference === 'chord' ? p * rise : 0;
    const x = p * stride;
    const minY = (dx, y) => y + Math.sqrt(Math.max(0, near*near - dx*dx));
    const maxY = (dx, y) => dx > far ? -Infinity : y + Math.sqrt(Math.max(0, far*far - dx*dx));
    const a = minY(x, 0), b = minY(stride - x, rise);
    const c = maxY(x, 0), d = maxY(stride - x, rise);
    low.push((Math.max(a, b) - base) / length);
    high.push((Math.min(c, d) - base) / length);
    lower.push(a >= b ? 'rear' : 'front');
    upper.push(c <= d ? 'rear' : 'front');
  }
  return {rig, length, near, far, rear, front, low, high, lower, upper, speed: rig.rate / fps};
}

// Radially project an unreachable point, then perform a two-link planar solve.
// Errors are measured from the endpoint reconstructed by forward kinematics.
export function leg(g, x, y, target) {
  const [tx, ty, z] = target;
  const {thigh: a, shin: b} = g.rig;
  const d = clamp(Math.hypot(tx - x, ty - y), g.near, g.far);
  const flex = Math.acos(clamp((d*d - a*a - b*b) / (2*a*b), -1, 1));
  const alpha = Math.atan2(ty - y, tx - x) + Math.atan2(b*Math.sin(flex), a + b*Math.cos(flex));
  const kx = x + a*Math.cos(alpha), ky = y + a*Math.sin(alpha);
  const ax = kx + b*Math.cos(alpha - flex), ay = ky + b*Math.sin(alpha - flex);
  return {hip: [x,y,z], knee: [kx,ky,z], ankle: [ax,ay,z], target,
    angle: flex / rad, error: Math.hypot(ax - tx, ay - ty)};
}

export function poseAt(g, options, t, height, previous = height) {
  const x = phase[t] * options.stride;
  const y = height * g.length + (options.reference === 'chord' ? phase[t] * options.rise : 0);
  const rear = leg(g, x, y, g.rear), front = leg(g, x, y, g.front);
  const rateError = Math.max(0, Math.abs(height - previous)*fps - g.rig.rate);
  return {hip: [x,y,0], rear, front, height, error: Math.max(rear.error, front.error), rateError};
}

function poses(g, heights, options) {
  if (!heights) return null;
  return heights.map((height, t) => poseAt(g, options, t, height, heights[t-1]));
}

// Baseline: lock the current targets whenever possible, respecting slew only
// if the current geometry allows it. Never fabricate a solution on empty frames.
function greedy(g, preferred) {
  let h = preferred;
  return g.low.map((lo, t) => {
    const hi = g.high[t];
    if (lo <= hi) h = clamp(clamp(preferred, h - g.speed, h + g.speed), lo, hi);
    return h;
  });
}

export function run(settings = {}, bodies = rigs) {
  const options = {...defaults, ...settings};
  const bands = bodies.map(rig => geometry(rig, options));
  const {feasible, radius, source, paths, independent, witness} = solve(bands, options.sourceRate / fps, options.height);
  const nominal = phase.map(() => options.height);
  const cases = bands.map((g, i) => ({
    rig: g.rig, feasible: independent[i] !== null, low: g.low, high: g.high,
    nominal: poses(g, nominal, options), greedy: poses(g, greedy(g, options.height), options),
    independent: poses(g, independent[i], options), adapted: poses(g, paths?.[i], options),
  }));
  if (witness) {
    for (const side of ['lower', 'upper']) {
      const point = witness[side];
      point.leg = bands[point.rig][side][point.frame];
    }
  }
  return {frames, fps, options, feasible, radius, source,
    witness: Number.isFinite(witness?.gap) ? witness : null, cases};
}
