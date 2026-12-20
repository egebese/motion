import test from 'node:test';
import assert from 'node:assert/strict';
import {run} from '../studies/08-tracking/study.mjs';
import {run as original} from '../studies/06-guard/study.mjs';
import {auditTracking} from '../workflows/audit-forward.mjs';

const rigid={objective:'motion',rig:0,strength:1};

test('overload resistance preserves the original reference at all three integration rates',async()=>{
  for (const program of [rigid,{}]) {
    const prior=await original(program,{kick:120});
    for (const substeps of [8,16,32]) {
      const r=await run(program,{kick:120,substeps});
      auditTracking(r);
      assert.deepEqual(r.reference,prior.reference);
      assert.deepEqual(r.guarded.frames[0].pose,prior.guarded.frames[0].pose);
      assert.ok(Math.abs(r.guarded.impulse.kick-12)<1e-9);
      assert.ok(r.guarded.metrics.strictPass,`${r.program.objective} at ${substeps*60} Hz`);
    }
  }
});

test('the reserve is chosen before the force is known and survives a reversal',async()=>{
  for (const program of [rigid,{}]) {
    const quiet=await run(program);
    const reverse=await run(program,{kick:-120});
    auditTracking(quiet);
    auditTracking(reverse);
    assert.ok(quiet.guarded.metrics.strictPass && reverse.guarded.metrics.strictPass);
    assert.deepEqual(quiet.preflight,reverse.preflight);
    const t=reverse.experiment.start;
    const a=quiet.guarded.frames,b=reverse.guarded.frames;
    assert.deepEqual(a.slice(0,t),b.slice(0,t));
    assert.deepEqual(a[t].pose,b[t].pose);
    assert.deepEqual(a[t].torques,b[t].torques);
    assert.ok(Math.abs(a[t].railN-b[t].railN)<1e-9);
    assert.notDeepEqual(a[t+1].torques,b[t+1].torques);
  }
});

test('long legs and a shallow carriage need different reserve scales on an early pulse',async()=>{
  const bodies=[{thigh:.405,shin:.435,kneeMax:117},{thigh:.495,shin:.465,kneeMax:107},{thigh:.55,shin:.54,kneeMax:89}];
  for (const [objective,rig] of [['motion',1],['carriage',2]]) {
    const r=await run({objective,rig,bodies,stride:.565,rise:.095,strength:1,mass:73,push:38,payload:2,offset:.11},
      {start:34,stop:39,kick:42});
    auditTracking(r);
    const m=r.guarded.metrics;
    assert.ok(m.strictPass && m.hipMm<=30 && m.driftMm<=10);
  }
});

test('a barely displaced slider tolerates the early pulse without a large posture excursion',async()=>{
  const bodies=[{thigh:.40,shin:.455,kneeMax:115},{thigh:.505,shin:.47,kneeMax:104},{thigh:.555,shin:.515,kneeMax:88}];
  const r=await run({bodies,rig:1,stride:.57,rise:.081,mass:70,push:46,strength:1},{kick:45,start:22,stop:26});
  auditTracking(r);
  assert.ok(r.guarded.metrics.strictPass);
});
