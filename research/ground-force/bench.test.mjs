import assert from 'node:assert/strict';
import test from 'node:test';
import { score } from './bench.mjs';

test('partial loads and brief pulses affect occupancy only, without shifting the marker clock', () => {
  const active = Uint8Array.from([1, 0, 1, 0, 1, 0, 1, 1]);
  // Edge runs include markers 0, 1 and 7. [5,6) has no marker instant;
  // [7,10) contains just marker 4. Active frames 2 and 6 are false positives.
  const r = score({ active }, [[0, 3], [5, 6], [7, 10], [13, 16]]);
  assert.deepEqual([r.tp, r.fp, r.fn, r.tn], [3, 2, 1, 2]);
  assert.deepEqual([r.edge, r.short, r.stances.length], [2, 2, 0]);
});

test('a missed 60-sample load still scores both diameters at inward-rounded bounds', () => {
  const active = new Uint8Array(35);
  const before = new Float64Array(70), after = new Float64Array(70);
  // [3,63) maps to 2..31, middle to 8..25. Excursion reverses before release.
  before[2 * 1] = 100;
  before[2 * 2] = 9;
  before[2 * 8] = 3;
  before[2 * 25 + 1] = 4;
  before[2 * 31] = -9;
  before[2 * 32] = 100;
  after[2 * 7] = 6;
  after[2 * 26] = -6;
  const r = score({ before, after, active }, [[3, 63]]);
  assert.equal(r.missed, 1);
  assert.equal(r.fn, 30);
  assert.deepEqual(r.stances, [{ middle: [5000, 0], full: [18000, 12000] }]);
});
