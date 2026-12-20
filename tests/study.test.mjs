import assert from 'node:assert/strict';
import test from 'node:test';
import {rigs, run} from '../studies/01-sharing/study.mjs';
import {solve} from '../studies/01-sharing/solver.mjs';

const distance = (a,b) => Math.hypot(...a.map((x,i) => x-b[i]));
const near = (x,y) => assert.ok(Math.abs(x-y) < 1e-8, `${x} != ${y}`);

test('a short reach and a stiff knee can each work but need different heights', () => {
  const result = run();
  const {cases, source, radius, witness, options} = result;
  assert.ok(radius > 0);
  assert.notEqual(witness.lower.rig, witness.upper.rig);
  assert.ok(cases.some(c => c.nominal.some(p => p.error > 0.01)));
  let realized = 0;
  for (const c of cases) {
    const r = c.rig;
    for (const [t,p] of c.adapted.entries()) {
      realized = Math.max(realized, Math.abs(source[t] - p.height));
      for (const leg of [p.front, p.rear]) {
        near(distance(leg.hip, leg.knee), r.thigh);
        near(distance(leg.knee, leg.ankle), r.shin);
        const offset = leg === p.front ? [options.stride, options.rise, .1] : [0, 0, -.1];
        near(distance(leg.ankle, offset), 0);
        const dot = leg.knee.reduce((s,k,i) => s + (k-leg.hip[i])*(leg.ankle[i]-k), 0);
        const angle = Math.acos(dot / (r.thigh*r.shin)) * 180 / Math.PI;
        assert.ok(angle >= r.kneeMin - 1e-8 && angle <= r.kneeMax + 1e-8);
      }
    }
  }
  near(realized,radius);
});

test('level narrow support needs no exceptions; reversing input order cannot change the bound', () => {
  const flat = run({stride:.32, rise:0});
  near(flat.radius,0);
  for (const c of flat.cases) for (const [t,p] of c.adapted.entries()) near(p.height,flat.source[t]);
  near(run().radius,run({},rigs.toReversed()).radius);
});

test('scaling the entire sagittal scene preserves dimensionless decisions but not misses in metres', () => {
  const a = run({reference:'rear'});
  const k = 0.9;
  const b = run({reference:'rear', stride:a.options.stride*k, rise:a.options.rise*k},
    rigs.map(r => ({...r, thigh:r.thigh*k, shin:r.shin*k})));
  assert.ok(a.feasible && b.feasible);
  near(a.radius,b.radius);
  for (const [t,h] of a.source.entries()) {
    near(h,b.source[t]);
    near(k*a.cases[0].nominal[t].error,b.cases[0].nominal[t].error);
  }
});

test('a horizontal overreach is refused without stretching or inventing a trajectory', () => {
  const tiny = {...rigs[0], thigh:.30, shin:.30};
  const result = run({stride:.85, rise:.36},[tiny]);
  assert.equal(result.feasible,false);
  assert.equal(result.radius,null);
  assert.equal(result.cases[0].adapted,null);
  const p = result.cases[0].greedy[0];
  assert.ok(p.error > 0.05 && Number.isFinite(p.error));
  near(distance(p.front.knee,p.front.ankle),.30);
});

test('zero-rate source is constant, unsupported faster source is rejected', () => {
  const {source} = run({sourceRate:0});
  for (const h of source) near(h,source[0]);
  assert.throws(() => solve([{low:[.5],high:[1],speed:.1}],.2),RangeError);
});
