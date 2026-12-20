import test from 'node:test';
import assert from 'node:assert/strict';
import {run, demand} from '../studies/02-load/study.mjs';

const near = (x, y, tol = 1e-7) => assert.ok(Math.abs(x-y) <= tol, `${x} != ${y}`);

test('no shared path does not erase the two independently realizable anatomies', () => {
  const settings = {stride:.56, rise:.24, push:0, strength:4, ankleRange:180};
  const family = run(settings);
  for (const body of family.cases) for (const row of body.samples) {
    assert.equal(row.status, 'unavailable');
    assert.equal(row.loads, null);
    assert.equal(demand(row, family.options), null);
  }
  const {cases} = run({...settings,mode:'independent'});
  assert.deepEqual(cases.map(c => c.available), [true, true, false]);
  assert.equal(cases[0].samples[0].status, 'ok');
  assert.equal(cases[1].samples[0].status, 'ok');
  assert.equal(cases[2].samples[0].status, 'unavailable');
});

test('frictionless point supports recover the analytic vertical split without a fictitious ankle moment', () => {
  const result = run({stride:.32, rise:0, sole:0, mu:0, push:0, strength:4});
  const {front,rear} = result.cases[1].samples[30].loads;
  const W = result.options.mass * 9.81;
  near(front.normal, W*result.cases[1].samples[30].com[0]/.32);
  near(rear.normal, W-front.normal);
  for (const foot of [front,rear]) {
    near(foot.shear,0); near(foot.cop,0); near(foot.torques.ankle,0);
  }
  const moved = run({...result.options,push:.01}).cases[1].samples[30];
  assert.equal(moved.status,'friction');
});

test('tangency is feasible, but extra shear cannot be recovered with more torque', () => {
  const settings = {stride:.44, rise:0, mass:80, mu:.1, strength:5};
  for (const sign of [-1,1]) {
    const push = sign * settings.mu * settings.mass * 9.81;
    const on = run({...settings,push}).cases[0].samples[30];
    assert.equal(on.status, 'ok');
    for (const foot of Object.values(on.loads)) near(foot.shear, -sign * settings.mu * foot.normal);
    const off = run({...settings,push:push + sign*.01}).cases[0].samples[30];
    assert.equal(off.status, 'friction');
  }
});

test('scaling mass, applied force and all joint limits preserves the decision and doubles required capacity', () => {
  const a = run({push:-35, strength:1.5, mass:50});
  const b = run({push:-70, strength:3, mass:100});
  for (let i=0; i<a.cases.length; i++) {
    const {samples} = a.cases[i];
    assert.deepEqual(samples.map(s=>s.status), b.cases[i].samples.map(s=>s.status));
    const frame = 30;
    const first = demand(samples[frame],a.options);
    const second = demand(b.cases[i].samples[frame],b.options);
    near(second.scale, 2*first.scale, 4e-6);
  }
});

test('a held posture with zero foot error can still have no static support even on high friction', () => {
  const {options, cases} = run({stride:.32, rise:0, mass:60, mu:1, push:300, strength:10});
  const row = cases[1].samples[60];
  near(row.pose.error,0);
  assert.ok(row.com[0] > 0 && row.com[0] < options.stride);
  assert.equal(row.status,'support');
  assert.equal(demand(row,options),null);
});
