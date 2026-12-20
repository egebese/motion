import test from 'node:test';
import assert from 'node:assert/strict';
import {geometry, poseAt} from '../studies/01-sharing/study.mjs';
import {Hold} from '../studies/02-load/statics.mjs';
import {sample} from '../studies/02-load/study.mjs';
import {run} from '../studies/03-repair/study.mjs';
import {inverseDynamics} from '../studies/03-repair/inertia.mjs';
import {exclude} from '../studies/03-repair/exclusion.mjs';
import {excludeFrame, excludeMoving} from '../studies/03-repair/moving-exclusion.mjs';

test('all static holds pass but the peak or reversal excludes every moving triple', () => {
  for (const [push,strength,t] of [[65,.8,60],[-65,1,1]]) {
    const r = run({rig:2,stride:.56,rise:.12,push,strength,budget:.06});
    assert.equal(r.stats.after,0);
    const proof = excludeMoving(r);
    assert.equal(proof.reason,'inertia');
    assert.equal(proof.frame,t);
    assert.equal(excludeFrame(r,t).frame,t);
    assert.ok(!['ok','unknown'].includes(inverseDynamics(r.repaired,r.options)[t].status));
  }
});

test('a rejected moving stencil is not a certificate: another admissible triple works', () => {
  const r = run({rig:0,strength:1,stride:.56,rise:.12,push:65});
  const {rig,repaired,options,baseline} = r;
  assert.notEqual(inverseDynamics(repaired,options)[60].status,'ok');
  const spec = {...options,reference:'chord'}, g = geometry(rig,spec);
  const h = repaired[60].pose.height;
  const triple = [59,60,61].map(i => {
    assert.ok(Math.abs(h-baseline[i].pose.height) <= options.budget);
    const pose = poseAt(g,spec,i,h);
    assert.ok(pose.error < 1e-8);
    const row = sample(pose,true,options,new Hold());
    assert.equal(row.status,'ok');
    return {...row,push:options.push,payload:options.payload};
  });
  assert.ok(Math.abs(h-repaired[58].pose.height) <= g.speed);
  assert.ok(Math.abs(h-repaired[62].pose.height) <= g.speed);
  assert.equal(inverseDynamics(triple,options)[1].status,'ok');
  assert.equal(excludeFrame(r,60),null);
});

test('payload jumps and endpoints remain unknown, even without horizontal friction', () => {
  const r = run({stride:.32,rise:0,push:0,mu:0,strength:2,
    events:Array.from({length:60},(_,i) => ({from:2*i+1,to:2*i+1,payload:1}))});
  assert.ok(r.repaired);
  for (const t of [0,1,60,119,120]) assert.equal(excludeFrame(r,t),null);
  assert.equal(excludeMoving(r),null);
});

test('rigid torso certificates never apply to a carriage', () => {
  const refused = run({objective:'carriage',budget:0,strength:.1});
  assert.equal(exclude(refused),null);
  const r = run({objective:'carriage',budget:0,strength:1});
  assert.equal(excludeFrame(r,60),null);
  assert.equal(excludeMoving(r),null);
});
