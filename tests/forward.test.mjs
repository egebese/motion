import test from 'node:test';
import assert from 'node:assert/strict';
import {run} from '../studies/05-forward/study.mjs';
import {auditForward} from '../workflows/audit-forward.mjs';

// Real MuJoCo simulations. No prerecorded poses, no tolerance chosen from
// the particular decimal values of one WASM build.
test('finite tracking is not kinematic playback and a control reserve can prevent slip', async ()=>{
  const r=await run();
  const {baseline,direct,feedback}=r;
  assert.ok(r.reserveMm>0 && r.reserveMm<=7+1e-8);
  assert.ok(baseline.metrics.hipMm>30 && baseline.metrics.lostSteps>0);
  assert.ok(direct.metrics.driftMm>10);
  assert.ok(feedback.metrics.pass && feedback.metrics.driftMm>0);
  assert.ok(feedback.impulse.residualNs<.01);
  assert.ok(feedback.impulse.sensorErrorN<1e-7);
  for (const trial of [baseline,direct,feedback]) {
    assert.equal(trial.metrics.steps,1920);
    assert.equal(trial.frames.length,121);
    assert.deepEqual(trial.frames[0].pose,feedback.frames[0].pose);
    assert.deepEqual(trial.frames[0].comVelocity,feedback.frames[0].comVelocity);
  }
  const repeated=await run();
  assert.ok(JSON.stringify(feedback)===JSON.stringify(repeated.feedback));
});

test('rigid ground-pressure correction restores load without using a rail',async ()=>{
  const r=await run({objective:'motion',rig:0,stride:.32,rise:0,strength:1});
  assert.equal(r.reserveMm,0);
  assert.ok(r.direct.metrics.longestLossMs>10);
  assert.equal(r.direct.metrics.transferN,0);
  assert.ok(r.feedback.metrics.pass && r.feedback.metrics.transferN>0);
  assert.ok(r.feedback.frames.every(row=>row.railN===0));
  auditForward(r);
});

test('no knowledge of a signed disturbance until it physically changes state',async ()=>{
  const a=await run({},{kick:-120}), b=await run({},{kick:120});
  for (const key of ['baseline','direct','feedback']) {
    assert.deepEqual(a[key].frames[45].pose,b[key].frames[45].pose);
    assert.deepEqual(a[key].frames[45].torques,b[key].frames[45].torques);
    assert.ok(Math.abs(a[key].impulse.kick+12)<1e-8 && Math.abs(b[key].impulse.kick-12)<1e-8);
    assert.notEqual(a[key].frames[46].pose.hip[0],b[key].frames[46].pose.hip[0]);
  }
  assert.ok(!b.feedback.metrics.pass && b.feedback.metrics.firstFailure>45);
  assert.ok(b.feedback.metrics.firstFailure<120);
});

test('physical elapsed time, attached mass and applied impulse do not change with refinement',async ()=>{
  const program={rig:0,strength:1.5,push:0,events:[{from:0,to:120,payload:3},{from:6,to:11,push:20}]};
  for (const substeps of [8,32]) {
    const result=await run(program,{substeps});
    auditForward(result);
    const {impulse,metrics}=result.feedback;
    assert.equal(metrics.steps,120*substeps);
    assert.ok(Math.abs(impulse.push-2)<1e-8);
    assert.ok(Math.abs(impulse.mass-78.2)<1e-8);
    assert.ok(Math.abs(impulse.weight+78.2*19.62)<1e-8);
  }
});

test('not executable is distinct from failure after integration',async ()=>{
  for (const [program,reason] of [[{objective:'motion'},'partial'],[{rise:.24},'unavailable'],[{mu:.06},'friction'],
    [{stride:.32,rise:0,sole:0,rig:0,strength:1},'point'],
    [{events:[{from:35,to:75,payload:4}]},'payloadChange']]) {
    const r=await run(program);
    assert.equal(r.reason,reason);
    for (const key of ['baseline','direct','feedback']) assert.equal(r[key],null);
  }
  for (const exp of [{substeps:0},{substeps:16.5},{kick:301},{kick:NaN},{assist:1}]) {
    await assert.rejects(run({},exp),RangeError);
  }
  await assert.rejects(run({rootMotor:true}),RangeError);
  await assert.rejects(run({},[]),TypeError);
});
