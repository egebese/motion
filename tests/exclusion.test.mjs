import test from 'node:test';
import assert from 'node:assert/strict';
import {run} from '../studies/03-repair/study.mjs';
import {exclude} from '../studies/03-repair/exclusion.mjs';

// With point soles, a backward pulse requires a lower hip to avoid tipping;
// the ankle limit rules out lowering it too far. Keep the clock and loads fixed.
const point = {mode:'independent',rig:2,stride:.32,rise:0,push:0,sole:0,strength:3,
  ankleRange:38.55,budget:.005,step:.005};
const pulse = (from,push) => ({from,to:from,push});

test('a narrow feasible gap between rejected heights is not an exclusion', () => {
  const options = {...point,events:[pulse(60,-151.9)]};
  const coarse = run(options);
  assert.equal(coarse.diagnosis.reason,'noCandidate');
  const fine = run({...options,step:.0025});
  assert.ok(Math.abs(fine.repaired[60].pose.height-.8975) < 1e-12);
  assert.equal(exclude(coarse),null);
  assert.equal(exclude(fine),null);
});

test('slightly more force closes the gap: ankle and tipping together exclude the whole band', () => {
  const r = run({...point,events:[pulse(60,-152.2)]});
  const proof = exclude(r);
  assert.equal(proof.reason,'excluded');
  assert.equal(proof.frame,60);
  assert.ok(proof.low <= .895 && proof.high >= .905);
  assert.equal(r.repaired,null);
  assert.equal(r.diagnosis.reason,'noCandidate');
});

test('loss of sampled connectivity is not evidence; a later impossible hold is', () => {
  // The coarse step exceeds one frame of permitted change. At 59 only the
  // higher samples pass; at 60 only the lowest. A half-step bridges the gap.
  const events = [pulse(59,18.15),pulse(60,-151.9)];
  const options = {...point,ankleRange:40,events};
  const lost = run(options);
  assert.equal(lost.diagnosis.reason,'rate');
  assert.equal(exclude(lost),null);
  assert.ok(run({...options,step:.0025}).repaired);
  const blocked = run({...options,events:[...events,pulse(61,-180)]});
  assert.equal(blocked.diagnosis.reason,'rate');
  assert.equal(exclude(blocked).frame,61);
});

test('joint capacity can exclude a height interval or a singleton even with contact', () => {
  for (const options of [{rig:1,strength:.65},{strength:.8,budget:0}]) {
    const r = run(options);
    const proof = exclude(r);
    assert.equal(proof.reason,'excluded');
    assert.equal(r.baseline[proof.frame].status,'torque');
    assert.equal(proof.high === proof.low,options.budget === 0);
  }
});

test('missing geometry and gross friction stay separate from height exclusion', () => {
  assert.equal(exclude(run({rise:.24})),null);
  assert.equal(exclude(run({mu:.06})),null);
});
