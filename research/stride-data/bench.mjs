import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compileStride, contactLimit } from '../../runtime/stride.mjs';

const hz = 150;
const slack = 1e-8;
export const strides = JSON.parse(readFileSync(new URL('strides.json', import.meta.url), 'utf8'));

function contact(name, { start, x, reach }, whole) {
  const trim = whole ? 0 : Math.ceil((x.length - 1) / 5);
  const p = [], to = [];
  for (let i = trim; i < x.length - trim; i++) {
    p.push(x[i] / 100000);
    to.push((x[i] + 0.1 * reach[i]) / 100000);
  }
  return { name, start: start + trim, x: p, to };
}

// With independent anchors, raw feasibility is exactly the intersection of
// pairwise separation bounds within each contact. No solver call here.
function rawRange({ speed, contacts, tolerance }, blend) {
  let [lo, hi] = speed;
  for (const { x, to } of contacts) {
    const p = blend === 0 ? x : to;
    for (let j = 1; j < p.length; j++) {
      for (let i = 0; i < j; i++) {
        const scale = hz / (j - i);
        lo = Math.max(lo, (p[i] - p[j] - 2 * tolerance) * scale);
        hi = Math.min(hi, (p[i] - p[j] + 2 * tolerance) * scale);
        if (hi < lo - slack) return null;
      }
    }
  }
  return [lo, Math.max(lo, hi)];
}

function rawError({ contacts }, speed) {
  let worst = 0;
  for (const { x } of contacts) {
    let min = Infinity, max = -Infinity;
    for (let i = 0; i < x.length; i++) {
      const p = x[i] + speed * i / hz; // start adds the same constant to every point
      min = Math.min(min, p);
      max = Math.max(max, p);
    }
    worst = Math.max(worst, (max - min) / 2);
  }
  return worst;
}

// Independent, post hoc control: allow arbitrary periodic root samples. For
// two contacts shorter than a cycle, only shared phases constrain anchors.
// Here L begins at zero, R later. Group separations by the R wrap count.
export function overlap({ frames, L, R, speed }) {
  const lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
  for (let j = 0; j < R.x.length; j++) {
    const f = R.start + j;
    const i = f % frames;
    if (i >= L.x.length) continue;
    const group = f >= frames ? 1 : 0;
    const d = (L.x[i] - R.x[j]) / 100000;
    lo[group] = Math.min(lo[group], d);
    hi[group] = Math.max(hi[group], d);
  }
  const duration = frames / hz;
  const travel = duration * speed;
  const span = Math.max(hi[0], hi[1] - travel) - Math.min(lo[0], lo[1] - travel);
  return {
    minimum: Math.max(0, span / 4),
    range(tolerance) {
      const limit = 4 * tolerance;
      if (Math.max(hi[0] - lo[0], hi[1] - lo[1]) > limit + slack) return null;
      const low = Math.max(0, (hi[1] - lo[0] - limit) / duration);
      const high = Math.min(3, (lo[1] - hi[0] + limit) / duration);
      return low > high + slack ? null : [low, Math.max(low, high)];
    },
  };
}

function replay(input, result, blend, speed, tolerance) {
  const { root, anchors } = result;
  assert.equal(root.length, input.frames + 1);
  assert.ok(Math.abs(root[0]) <= slack && Math.abs(root[input.frames]) <= slack);
  for (let f = 1; f <= input.frames; f++) {
    assert.ok(Math.abs(root[f]) <= input.offset + slack);
    assert.ok(Math.abs(root[f] - root[f - 1]) <= input.rate / hz + slack);
  }
  let error = 0;
  for (const [k, { start, x, to }] of input.contacts.entries()) {
    for (let j = 0; j < x.length; j++) {
      const f = start + j;
      const shift = result.position(f / hz);
      assert.ok(Math.abs(shift - (speed * f / hz + root[f % input.frames])) <= slack);
      error = Math.max(error, Math.abs(x[j] + blend * (to[j] - x[j]) + shift - anchors[k]));
    }
  }
  assert.ok(error <= tolerance + slack, `Residual ${error} exceeds ${tolerance}`);
  return error;
}

export function measure(clip, whole) {
  const { speed, frames, origin, L, R } = clip;
  const free = whole ? overlap(clip) : null;
  const contacts = [contact('L', L, whole), contact('R', R, whole)];
  const base = { frames, duration: frames / hz, speed: [0, 3], offset: 0.03, rate: 0.30, contacts };
  const raw = rawError(base, speed);
  const records = [];
  let optimum, gaps;
  for (const mm of [1, 5, 10]) {
    const input = { ...base, tolerance: mm / 1000 };
    const map = compileStride(input);
    const relaxed = contactLimit(input);
    const expected = free ? free.range(input.tolerance) : input.speed;
    const unlimited = relaxed.range(0);
    if (!expected) assert.equal(unlimited, null);
    else assert.ok(unlimited && expected.every((v, i) => Math.abs(unlimited[i] - v) <= slack));
    if (optimum === undefined) {
      const best = map.best(0, speed);
      gaps = relaxed.gaps.length;
      const limit = relaxed.best(0, speed);
      assert.ok(Math.abs(limit.tolerance - (free?.minimum ?? 0)) <= slack);
      replay({ ...input, offset: Infinity, rate: Infinity }, limit, 0, speed, limit.tolerance);
      optimum = best.tolerance;
      assert.ok(optimum >= 0 && optimum <= raw + slack);
      if (free) assert.ok(optimum >= free.minimum - slack);
      assert.ok(Math.abs(replay(input, best, 0, speed, optimum) - optimum) <= slack);
    }
    const result = map.at(0, speed);
    const residual = result && replay(input, result, 0, speed, input.tolerance);
    if (Math.abs(optimum - input.tolerance) > slack) assert.equal(!!result, optimum <= input.tolerance);
    const intervals = [0, 1].map(blend => {
      const before = rawRange(input, blend);
      const after = map.range(blend);
      if (before) assert.ok(after && after[0] <= before[0] + slack && after[1] >= before[1] - slack);
      if (after) {
        const [lo, hi] = after;
        assert.ok(0 <= lo + slack && lo <= hi + slack && hi <= 3 + slack);
        for (const v of [lo, (lo + hi) / 2, hi]) replay(input, map.at(blend, v), blend, v, input.tolerance);
      }
      return { before, after };
    });
    const [native, extended] = intervals;
    if (free) {
      native.unlimited = expected;
      if (native.after) {
        assert.ok(native.unlimited && native.unlimited[0] <= native.after[0] + slack
          && native.unlimited[1] >= native.after[1] - slack);
      }
    }
    records.push({ mm, residual, native, extended });
  }
  return { origin, speed, raw, optimum, gaps, unlimited: free?.minimum, records };
}

const width = interval => interval ? interval[1] - interval[0] : 0;
const average = values => values.reduce((sum, n) => sum + n, 0) / values.length;

function summary(clips) {
  const budgets = clips[0].records.map(({ mm }, index) => {
    const records = clips.map(c => c.records[index]);
    const admitted = records.filter(r => r.residual !== null);
    const counts = { mm, rawPass: clips.filter(c => c.raw <= mm / 1000).length,
      pass: admitted.length, peakMm: admitted.length ? 1000 * Math.max(...admitted.map(r => r.residual)) : null };
    for (const size of ['native', 'extended']) {
      for (const method of ['before', 'after']) {
        const ranges = records.map(r => r[size][method]);
        counts[`${size}_${method}`] = { nonempty: ranges.filter(Boolean).length, meanWidth: average(ranges.map(width)) };
      }
    }
    if (clips[0].unlimited !== undefined) {
      counts.unlimitedPass = clips.filter(c => c.unlimited <= mm / 1000).length;
      counts.unlimitedNonempty = records.filter(r => r.native.unlimited).length;
    }
    return counts;
  });
  return { n: clips.length, gapless: clips.filter(c => !c.gaps).length,
    meanRawMm: 1000 * average(clips.map(c => c.raw)),
    meanBestMm: 1000 * average(clips.map(c => c.optimum)),
    meanUnlimitedMm: clips[0].unlimited === undefined ? undefined : 1000 * average(clips.map(c => c.unlimited)),
    maxGapMm: clips[0].unlimited === undefined ? undefined :
      1000 * Math.max(...clips.map(c => Math.abs(c.optimum - c.unlimited))),
    budgets };
}

if (import.meta.main) {
  const output = {};
  for (const whole of [false, true]) {
    const clips = strides.map(clip => measure(clip, whole));
    output[whole ? 'full' : 'central'] = process.argv.includes('--details') ? clips : summary(clips);
  }
  console.log(JSON.stringify(output, null, 2));
}
