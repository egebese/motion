import assert from 'node:assert/strict';
import test from 'node:test';
import {run as trajectories} from '../studies/01-sharing/study.mjs';
import {demand, run} from '../studies/02-load/study.mjs';

const sides = ['rear', 'front'];
const capacities = {ankle: 90, knee: 115, hip: 140};

// Minimize the last variable by enumerating vertices. Each row has its RHS
// appended. Keep all equalities active and complete each basis with inequalities.
function minimum(equalities, inequalities) {
  const n = equalities[0].length - 1;
  const basis = equalities.slice();
  const matrix = Array.from({length: n}, () => new Float64Array(n + 1));
  const x = new Float64Array(n);
  let best = Infinity;

  function visit() {
    for (let i = 0; i < n; i++) matrix[i].set(basis[i]);
    for (let j = 0; j < n; j++) {
      let pivot = j;
      for (let i = j + 1; i < n; i++) {
        if (Math.abs(matrix[i][j]) > Math.abs(matrix[pivot][j])) pivot = i;
      }
      const p = matrix[pivot];
      if (Math.abs(p[j]) < 1e-12) return;
      matrix[pivot] = matrix[j];
      matrix[j] = p;
      for (let i = j + 1; i < n; i++) {
        const row = matrix[i];
        const factor = row[j] / p[j];
        for (let k = j + 1; k <= n; k++) row[k] -= factor * p[k];
      }
    }
    for (let i = n - 1; i >= 0; i--) {
      const row = matrix[i];
      let value = row[n];
      for (let j = i + 1; j < n; j++) value -= row[j] * x[j];
      x[i] = value / row[i];
    }
    if (x[n - 1] >= best) return;
    for (const row of inequalities) {
      let lhs = 0;
      for (let j = 0; j < n; j++) lhs += row[j] * x[j];
      if (lhs > row[n] + 1e-10) return;
    }
    best = x[n - 1];
  }

  function choose(start, depth) {
    if (depth === n) return visit();
    for (let i = start; i <= inequalities.length - (n - depth); i++) {
      basis[depth] = inequalities[i];
      choose(i + 1, depth + 1);
    }
  }
  choose(0, equalities.length);
  return best;
}

// Heel normal, toe normal and shear for each foot (in body weights), then
// the common strength multiplier. Taking moments about the hip removes the
// torso weight, but not the horizontal force applied 36 cm above it.
function oracle(pose, {mass, push, sole, mu}) {
  const weight = mass * 9.81;
  const moment = [0, 0, 0, 0, 0, 0, 0, .36 * push / weight];
  const constraints = [];
  for (const [i, side] of sides.entries()) {
    const {ankle, knee, hip} = pose[side];
    const heel = ankle[0] - sole / 3, toe = heel + sole;
    const shinX = (ankle[0] + knee[0]) / 2, thighX = (knee[0] + hip[0]) / 2;
    const offset = 3 * i;
    function bound(a, b, c, rhs, scale = 0) {
      const row = [0, 0, 0, 0, 0, 0, scale, rhs];
      row[offset] = a;
      row[offset + 1] = b;
      row[offset + 2] = c;
      constraints.push(row);
    }
    bound(-1, 0, 0, 0);
    bound(0, -1, 0, 0);
    bound(-1, -1, 0, -.02);
    bound(-mu, -mu, 1, 0);
    bound(-mu, -mu, -1, 0);
    for (const [joint, limit] of Object.entries(capacities)) {
      const [x, y] = pose[side][joint];
      let gravity = joint === 'ankle' ? 0 : .05 * (shinX - x);
      if (joint === 'hip') gravity += .10 * (thighX - x);
      const a = heel - x, b = toe - x, c = y - ankle[1];
      if (joint === 'hip') {
        moment[offset] = a;
        moment[offset + 1] = b;
        moment[offset + 2] = c;
        moment[7] += gravity;
      }
      bound(a, b, c, gravity, -limit / weight);
      bound(-a, -b, -c, -gravity, -limit / weight);
    }
  }
  return minimum([
    [1, 1, 0, 1, 1, 0, 0, 1],
    [0, 0, 1, 0, 0, 1, 0, -push / weight],
    moment,
  ], constraints);
}

function near(actual, expected, tolerance, label) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${label}: ${actual} != ${expected}`);
}

// A minimizing split need not be unique. Check the returned witness in
// physical units, this time balancing moments about the world origin.
function checkLoads(loads, pose, options, scale, label) {
  const weight = options.mass * 9.81;
  let vertical = -weight, horizontal = options.push;
  let moment = -.70 * weight * pose.hip[0] - options.push * (pose.hip[1] + .36);
  for (const side of sides) {
    const {normal, shear, cop, torques} = loads[side];
    const {ankle, knee, hip} = pose[side];
    assert.ok(normal >= .02 * weight - 1e-5, `${label}: ${side} normal`);
    assert.ok(Math.abs(shear) <= options.mu * normal + 1e-5, `${label}: ${side} friction`);
    assert.ok(cop >= -options.sole / 3 - 1e-7 && cop <= 2 * options.sole / 3 + 1e-7,
      `${label}: ${side} CoP`);
    const x = ankle[0] + cop;
    const shank = .05 * weight, thigh = .10 * weight;
    const sx = (ankle[0] + knee[0]) / 2, tx = (knee[0] + hip[0]) / 2;
    vertical += normal;
    horizontal += shear;
    moment += x * normal - ankle[1] * shear - sx * shank - tx * thigh;
    for (const [joint, limit] of Object.entries(capacities)) {
      const [jx, jy] = pose[side][joint];
      let torque = (x - jx) * normal - (ankle[1] - jy) * shear;
      if (joint !== 'ankle') torque -= (sx - jx) * shank;
      if (joint === 'hip') torque -= (tx - jx) * thigh;
      near(torques[joint], torque, 1e-5, `${label}: ${side} ${joint}`);
      assert.ok(Math.abs(torque) <= scale * limit + 1e-5, `${label}: ${side} ${joint} limit`);
    }
  }
  near(vertical, 0, 1e-5, `${label}: vertical force`);
  near(horizontal, 0, 1e-5, `${label}: horizontal force`);
  near(moment, 0, 1e-5, `${label}: net moment`);
}

test('heel/toe LP distinguishes contact loss from insufficient strength across frozen poses', () => {
  const flat = {stride: .32, rise: 0, mass: 55, mu: .55, sole: .18};
  const scenarios = [
    [{push: 65, strength: 1}, [[0, 0], [1, 23], [2, 45], [0, 60]]],
    [{push: -75, strength: .35, mass: 95}, [[2, 12], [0, 30], [1, 57]]],
    [{stride: .42, rise: .16, mode: 'independent', push: -45, strength: 1.4},
      [[0, 15], [1, 39], [2, 60]]],
    [{...flat, push: -135}, [[0, 0], [2, 60]]],
    [{...flat, push: 135}, [[1, 0], [2, 60]]],
    [{...flat, push: -135, mu: .2}, [[1, 0]]],
    [{...flat, push: 135, mu: .2, ankleRange: 10}, [[1, 60]]],
  ];
  const seen = new Set();
  for (const [settings, probes] of scenarios) {
    const {options, cases} = run(settings);
    const paths = trajectories({stride: options.stride, rise: options.rise}).cases;
    for (const [i, t] of probes) {
      const label = `${JSON.stringify(settings)} rig ${i} frame ${t}`;
      const pose = paths[i][options.mode][t];
      const sample = cases[i].samples[t];
      const outside = sides.some(side => {
        const {knee, ankle} = pose[side];
        const angle = Math.atan2(knee[0] - ankle[0], knee[1] - ankle[1]) * 180 / Math.PI;
        return Math.abs(angle) > options.ankleRange;
      });
      const scale = oracle(pose, options);
      const status = outside ? 'ankle' : Math.abs(options.push) > options.mu * options.mass * 9.81
        ? 'friction' : scale === Infinity ? 'support' : scale > options.strength ? 'torque' : 'ok';
      seen.add(status);
      assert.equal(sample.status, status, label);
      if (status === 'ok') checkLoads(sample.loads, pose, options, options.strength, label);
      else assert.equal(sample.loads, null, label);
      const required = demand(sample, options);
      if (status === 'ok' || status === 'torque') {
        near(required.scale, scale, 1e-4, `${label}: minimum strength`);
        checkLoads(required.loads, pose, options, required.scale, `${label}: boundary`);
      } else assert.equal(required, null, label);
    }
  }
  assert.deepEqual(seen, new Set(['ok', 'torque', 'support', 'friction', 'ankle']));
});

test('the hold decision changes on opposite sides of the independent strength optimum', () => {
  const settings = {stride: .56, rise: .12, mass: 95, push: -75, sole: .24, mu: .55};
  const pose = trajectories(settings).cases[0].adapted[30];
  const scale = oracle(pose, settings);
  assert.ok(Number.isFinite(scale) && scale > .01);
  for (const delta of [-.001, .001]) {
    const {cases, options} = run({...settings, strength: scale + delta});
    const sample = cases[0].samples[30];
    assert.equal(sample.status, delta < 0 ? 'torque' : 'ok');
    near(demand(sample, options).scale, scale, 1e-4, 'capacity-independent demand');
  }
});
