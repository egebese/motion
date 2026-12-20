import assert from 'node:assert/strict';
import { test } from 'node:test';
import { measure, overlap, strides } from './bench.mjs';

test('double support uses the same anchors on both sides of the wrap', () => {
  // One-second loop, zero separation at the first overlap and one metre at
  // the wrapped overlap. Relative drift is |1-speed|, not one metre.
  const left = Array(81).fill(0);
  left[0] = 100000;
  const control = overlap({ frames: 150, speed: 1.04,
    L: { x: left }, R: { start: 75, x: Array(76).fill(0) } });
  assert.ok(Math.abs(control.minimum - 0.01) < 1e-12);
  assert.deepEqual(control.range(0.01), [0.96, 1.04]);
  assert.deepEqual(control.range(0), [1, 1]);
});

test('a measured full stance can require a speed change even with unlimited root travel', () => {
  const clip = strides[0];
  const full = measure(clip, true);
  const strict = full.records.find(r => r.mm === 5);
  assert.ok(full.unlimited > 0.005);
  assert.ok(Math.abs(full.optimum - full.unlimited) < 1e-8);
  assert.equal(strict.residual, null);
  assert.ok(strict.native.after[1] < clip.speed);
  assert.ok(strict.native.after[0] < strict.native.after[1]);

  const central = measure(clip, false).records.find(r => r.mm === 5);
  assert.ok(central.residual !== null && central.residual <= 0.005 + 1e-8);
  assert.ok(central.native.after[0] < central.native.before[0]);
  assert.ok(central.native.after[1] > central.native.before[1]);
});
