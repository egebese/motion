import assert from 'node:assert/strict';
import test from 'node:test';
import { solve } from '../studies/01-sharing/solver.mjs';

// Each edge u -> v means value[v] - value[u] <= weight. A null weight
// stands for the candidate radius. Initial zeros connect a super-source
// to every vertex, so Bellman–Ford detects a negative cycle anywhere.
function oracle(bands, sourceSpeed) {
  const frames = bands[0].low.length;
  const vertices = 1 + (bands.length + 1) * frames;
  const edges = [];
  function limit(u, v, weight) {
    edges.push({ u, v, weight }, { u: v, v: u, weight });
  }

  // Vertex 0 is the common origin; source samples start at vertex 1.
  let upper = 0;
  for (let t = 0; t < frames; t++) {
    const s = 1 + t;
    if (t) limit(s - 1, s, sourceSpeed);
    for (let i = 0; i < bands.length; i++) {
      const { low, high, speed } = bands[i];
      const x = s + (i + 1) * frames;
      edges.push({ u: 0, v: x, weight: high[t] }, { u: x, v: 0, weight: -low[t] });
      if (t) limit(x - 1, x, speed);
      limit(s, x, null);
      upper = Math.max(upper, Math.abs(low[t]), Math.abs(high[t]));
    }
  }

  const distance = new Float64Array(vertices);
  function feasible(radius) {
    distance.fill(0);
    for (let pass = 0; pass < vertices; pass++) {
      let changed = false;
      for (const { u, v, weight } of edges) {
        const candidate = distance[u] + (weight ?? radius);
        if (candidate < distance[v] - 1e-12) {
          distance[v] = candidate;
          changed = true;
        }
      }
      if (!changed) return true;
    }
    return false;
  }

  // A constant zero source can cover every bounded path at this upper
  // radius. Failure here therefore means an individual rig is impossible.
  if (!feasible(upper)) return null;
  if (feasible(0)) return 0;
  let lower = 0;
  while (upper - lower > 1e-10) {
    const mid = (lower + upper) / 2;
    if (feasible(mid)) upper = mid;
    else lower = mid;
  }
  return upper;
}

const tolerance = 1e-8;
function near(actual, expected, label) {
  assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance,
    `${label}: expected ${expected}, got ${actual}`);
}

function check(bands, sourceSpeed) {
  const expected = oracle(bands, sourceSpeed);
  // Keep the original bounds independent of any in-place tightening.
  const { feasible, radius, source, paths, witness } = solve(structuredClone(bands), sourceSpeed);
  const frames = bands[0].low.length;
  assert.equal(feasible, expected !== null);
  if (feasible) {
    near(radius, expected, 'optimal radius');
    assert.ok(radius >= 0);
    assert.equal(source.length, frames);
    assert.equal(paths.length, bands.length);
    for (let t = 1; t < frames; t++) {
      assert.ok(Math.abs(source[t] - source[t - 1]) <= sourceSpeed + tolerance, `source rate at ${t}`);
    }
    let peak = 0;
    for (let i = 0; i < bands.length; i++) {
      const { low, high, speed } = bands[i];
      const path = paths[i];
      assert.equal(path.length, frames);
      for (let t = 0; t < frames; t++) {
        const x = path[t];
        assert.ok(Number.isFinite(x) && Number.isFinite(source[t]));
        assert.ok(low[t] - tolerance <= x && x <= high[t] + tolerance, `bounds at ${i}:${t}`);
        if (t) assert.ok(Math.abs(x - path[t - 1]) <= speed + tolerance, `rate at ${i}:${t}`);
        peak = Math.max(peak, Math.abs(x - source[t]));
      }
    }
    near(peak, radius, 'realized radius');
    if (expected === 0 && witness === null) return;
  } else {
    assert.equal(radius, null);
    assert.equal(source, null);
    assert.equal(paths, null);
  }

  assert.ok(witness, 'missing conflict witness');
  const { lower, upper, gap } = witness;
  for (const { rig, frame } of [lower, upper]) {
    assert.ok(Number.isInteger(rig) && rig >= 0 && rig < bands.length);
    assert.ok(Number.isInteger(frame) && frame >= 0 && frame < frames);
  }
  const a = bands[lower.rig];
  const b = bands[upper.rig];
  const rate = feasible ? sourceSpeed : a.speed;
  const rawGap = a.low[lower.frame] - b.high[upper.frame] - rate * Math.abs(lower.frame - upper.frame);
  near(gap, rawGap, 'original-bound gap');
  if (!feasible) {
    assert.equal(lower.rig, upper.rig);
    assert.ok(rawGap > 0 && gap > 0, 'witness must prove an individual contradiction');
  } else if (expected > 0) {
    assert.ok(rawGap > 0 && gap > 0);
    near(rawGap, 2 * radius, 'tight witness');
  } else {
    assert.ok(rawGap <= tolerance, 'zero radius cannot have a positive conflict');
  }
}

const band = (speed, low, high = low) => ({ speed, low, high });

test('single-frame overlap, competing pins and an inverted interval', () => {
  check([band(0, [-2], [0]), band(0, [0], [1])], 0);
  check([band(0, [-4]), band(1, [1]), band(0, [3])], 0);
  check([band(0, [1], [0])], 0);
});

test('stationary source, exact rate limits and a faster individual path', () => {
  check([band(0, [-3, -2, -1], [1, 0, -1]), band(1, [-2, -1, 0])], 0);
  check([band(0.25, [0, 0.25, 0.5, 0.25])], 0.25);
  check([band(0.2, [0.1, 0.25, 0.4])], 0.07);
});

test('separated constraints require the original endpoints in either time direction', () => {
  const early = band(1, [4, -5, -5, -5], [5, 5, 5, 5]);
  const late = band(1.5, [-5, -5, -5, -5], [5, 5, 5, 0]);
  check([early, late], 0.5);
  check([band(1, [-5, -5, -5, 4], [5, 5, 5, 5]), band(1.5, [-5, -5, -5, -5], [0, 5, 5, 5])], 0.5);
  check([early, band(1, [4, -5, -5, -5], [5, 5, 5, 0])], 0.5);
  check([band(1, [-5, -5, -5, 4], [0, 5, 5, 5]), late], 0.5);
});

test('seeded small families: shared, individually feasible and impossible paths', () => {
  let seed = 0x5eed1234;
  function int(n) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor(seed * n / 2 ** 32);
  }
  for (let k = 0; k < 180; k++) {
    const frames = 1 + int(7);
    const sourceRate = k % 5 === 0 ? 0 : int(5);
    // Walk in integer eighths so exact boundary cases stay exact.
    function walk(rate) {
      let x = int(33) - 16;
      return Array.from({ length: frames }, () => (x += int(2 * rate + 1) - rate) / 8);
    }
    const shared = k % 3 === 0 ? walk(sourceRate) : null;
    const bands = Array.from({ length: 1 + int(4) }, () => {
      const rate = sourceRate + int(5);
      const path = shared ?? walk(rate);
      return band(rate / 8, path.map(x => x - int(6) / 8), path.map(x => x + int(6) / 8));
    });
    if (k % 3 === 2) {
      const { low, high, speed } = bands[int(bands.length)];
      const last = frames - 1;
      high[last] = low[0] - last * speed - (1 + int(4)) / 8;
      if (last) low[last] = high[last] - int(6) / 8;
    }
    try {
      check(bands, sourceRate / 8);
    } catch (error) {
      error.message = `Seeded case ${k}: ${error.message}`;
      throw error;
    }
  }
});
