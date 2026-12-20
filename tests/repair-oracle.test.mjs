import assert from 'node:assert/strict';
import test from 'node:test';
import {select} from '../studies/03-repair/path.mjs';

function layer(original, ...heights) {
  return heights.map(h => ({h, edit: h - original}));
}

function score(path) {
  let peak = 0, squares = 0, changes = 0;
  for (const [i, {edit}] of path.entries()) {
    peak = Math.max(peak, Math.abs(edit));
    squares += edit ** 2;
    if (i) changes += (edit - path[i - 1].edit) ** 2;
  }
  return {peak, cost: squares + 4 * changes};
}

// Keep every feasible prefix, even when several end at the same node.
function enumerate(layers, rate) {
  const path = [];
  let best = null, reached = 0;
  function visit() {
    const i = path.length;
    reached = Math.max(reached, i);
    if (i === layers.length) {
      const s = score(path);
      if (!best || s.peak < best.peak || (s.peak === best.peak && s.cost < best.cost)) best = s;
      return;
    }
    for (const node of layers[i]) {
      if (i && Math.abs(node.h - path[i - 1].h) > rate + 1e-11) continue;
      path.push(node);
      visit();
      path.pop();
    }
  }
  visit();
  return best ?? {frame: reached};
}

function check(layers, rate, label) {
  const expected = enumerate(layers, rate);
  const {indices, frame, peak, cost} = select(layers, rate);
  if ('frame' in expected) {
    assert.equal(indices, null, label);
    assert.equal(frame, expected.frame, label);
    return;
  }
  assert.equal(indices?.length, layers.length, label);
  const path = layers.map((nodes, i) => {
    const j = indices[i];
    assert.ok(Number.isInteger(j) && j >= 0 && j < nodes.length, label);
    return nodes[j];
  });
  for (let i = 1; i < path.length; i++) {
    assert.ok(Math.abs(path[i].h - path[i - 1].h) <= rate + 1e-11, label);
  }
  // Compare objectives, not indices: ties are valid. The winning paths use
  // small dyadic edits so both sums are exactly representable.
  assert.deepEqual(score(path), expected, label);
  assert.deepEqual({peak, cost}, expected, label);
}

test('a later bottleneck makes the more expensive low-peak prefix suboptimal', () => {
  // Both prefixes merge at .75. Taking .875 costs less but has a larger
  // peak until the mandatory final edit of .5 equalizes the peaks.
  check([layer(.5, .25, .875), layer(.5, .75), layer(.5, 1)], .5);
});

test('peak has strict priority even below the edge tolerance; exact ties are interchangeable', () => {
  check([layer(.5, 0, 1 + 2 ** -42), layer(.5, 1)], 1);
  check([layer(.5, .25, .75), layer(.5, .25, .75)], 0);
  check([layer(.5, .125, .375, .875)], 0);
});

test('nonuniform moving layers constrain height but penalize changes of edit', () => {
  check([
    layer(.75, .125, .25, .875),
    layer(.25, .125, .375, .5, .75),
    layer(.5, .25, .625),
    layer(.875, .125, .5, .75, .8125, 1)
  ], .25);
  check([layer(.25, .75), layer(.75, .75, 1.25)], .5);
});

test('rate includes the boundary and only the stated numerical slack in both directions', () => {
  for (const direction of [-1, 1]) {
    for (const slack of [0, 2 ** -37, 2 ** -36]) {
      const h = .5 + direction * (.25 + slack);
      check([layer(.5, .5), layer(h, h)], .25);
    }
  }
});

test('refusal identifies the first unreachable layer, not merely an empty layer', () => {
  const start = layer(.25, .25);
  check([[], start], .25);
  check([start, [], start], .25);
  check([start, layer(.5, .25, .75), layer(.75, .875), []], .25);
});

test('seeded short paths match exhaustive enumeration for both objectives and refusals', () => {
  let seed = 0x37a21;
  function draw(n) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor(seed * n / 2 ** 32);
  }
  for (let trial = 0; trial < 400; trial++) {
    const layers = Array.from({length: 1 + draw(6)}, () => {
      let h = draw(5) / 16;
      const heights = Array.from({length: 1 + draw(4)}, () => h += (1 + draw(3)) / 16);
      return layer(draw(17) / 16, ...heights);
    });
    check(layers, draw(9) / 16, `trial ${trial}`);
  }
});
