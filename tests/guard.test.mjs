import test from 'node:test';
import assert from 'node:assert/strict';
import {run} from '../studies/06-guard/study.mjs';
import {auditGuard} from '../workflows/audit-forward.mjs';
import {cases} from '../benchmarks/conditions.mjs';

test('limiting the rail motor changes actual substep velocity without changing the target',async()=>{
  for (const substeps of [8,16,32]) {
    const r=await run({},{substeps});
    auditGuard(r);
    const f=r.feedback, g=r.guarded;
    assert.deepEqual(f.frames[0].pose,g.frames[0].pose);
    assert.equal(f.frames[0].railVelocity,g.frames[0].railVelocity);
    assert.ok(f.metrics.pass && !f.metrics.strictPass && f.metrics.railAccelMps2>5);
    assert.ok(g.metrics.strictPass && g.metrics.corrections>0);
    assert.ok(g.accel.every(x=>Math.abs(x)<=5));
    assert.ok(g.metrics.peakUtilization<=1 && g.impulse.residualNs<.1);
  }
});

test('the same forward disturbance stays inside the slip gate at all three integration rates',async()=>{
  for (const substeps of [8,16,32]) {
    const r=await run({},{substeps,kick:30});
    auditGuard(r);
    assert.ok(!r.feedback.metrics.pass && r.guarded.metrics.strictPass);
    assert.ok(r.guarded.metrics.driftMm<=10);
  }
});

test('disturbance is not available at onset; observed impulse changes the following drive',async()=>{
  const window={start:32,stop:36};
  const a=await run({},{...window,kick:45}), b=await run({},{...window,kick:-45});
  for (const r of [a,b]) {
    auditGuard(r);
    assert.ok(Math.abs(r.guarded.metrics.forceEstimateN-45)<1);
    assert.ok(Math.abs(r.guarded.impulse.kick-Math.sign(r.experiment.kick)*3)<1e-10);
  }
  assert.deepEqual(a.preflight,b.preflight);
  const x=a.guarded.frames,y=b.guarded.frames;
  assert.deepEqual(x.slice(0,32),y.slice(0,32));
  assert.deepEqual(x[32].pose,y[32].pose);
  assert.deepEqual(x[32].torques,y[32].torques);
  assert.equal(x[32].railN,y[32].railN);
  assert.notDeepEqual(x[33].torques,y[33].torques);
});

test('the forward stance margin keeps contact on previously slipping long-stride bodies',async()=>{
  const bodies=[{thigh:.41,shin:.425,kneeMax:121},{thigh:.475,shin:.49,kneeMax:109},{thigh:.535,shin:.555,kneeMax:90}];
  for (const schedule of [{push:37,mass:72},{push:-28,mass:79,payload:3,offset:.12,events:[{from:16,to:63,push:30},{from:51,to:83,push:-17}]}]) {
    const r=await run({rig:2,stride:.58,rise:.075,strength:1,bodies,...schedule},{kick:30});
    auditGuard(r);
    assert.ok(r.feedback.metrics.driftMm>10);
    assert.ok(r.guarded.metrics.strictPass && r.guarded.metrics.driftMm<10);
  }
});

test('a late reverse pulse on a narrow loaded stance does not cause rearward slip',async()=>{
  const bodies=[{thigh:.40,shin:.455,kneeMax:115},{thigh:.505,shin:.47,kneeMax:104},{thigh:.555,shin:.515,kneeMax:88}];
  const r=await run({rig:2,stride:.36,rise:.018,strength:1,bodies,push:-31,mass:77,payload:4,offset:.10,
    events:[{from:24,to:54,push:49},{from:66,to:77,push:-9}]},{start:73,stop:81,kick:-22.5});
  auditGuard(r);
  assert.ok(r.guarded.metrics.strictPass && r.guarded.metrics.driftMm<=10);
  assert.ok(Math.abs(r.guarded.impulse.kick+3)<1e-10);
});

test('failed dry run withdraws the bias, not the request; rigid bodies have no slider',async()=>{
  const program=[...cases()].find(([set,key,p])=>set==='paired' && key==='weak' && p.stride===.68 && p.rig===0)[2];
  const r=await run(program);
  auditGuard(r);
  assert.equal(r.preflight.strictPass,false);
  assert.ok(!r.guarded.metrics.posture && r.guarded.metrics.strictPass);
  const rigid=await run({objective:'motion',rig:0,strength:1});
  auditGuard(rigid);
  assert.ok(rigid.guarded.accel.every(x=>x===0));
  assert.equal(rigid.guarded.metrics.probes,0);
});

test('an overload stays failed; refusal is not simulation and invalid windows do not run',async()=>{
  const r=await run({},{kick:120});
  assert.ok(!r.guarded.metrics.strictPass && r.guarded.metrics.hipMm>30);
  const rejected=await run({sole:0});
  assert.ok(rejected.reason && !rejected.guarded && !rejected.feedback && !rejected.preflight);
  for (const bad of [{start:-1},{start:51},{stop:45},{stop:121},{start:.5},{start:3,stop:2},{kick:301}]) {
    await assert.rejects(run({},bad),RangeError);
  }
});

test('replay is deterministic and the independent audit detects a forged trace or verdict',async()=>{
  const r=await run({},{kick:30});
  assert.deepEqual(r.guarded, (await run({},{kick:30})).guarded);
  r.guarded.accel[4]+=.2;
  assert.throws(()=>auditGuard(r),/railVelocity/);
  r.guarded.accel[4]-=.2;
  r.feedback.metrics.strictPass=true;
  assert.throws(()=>auditGuard(r),/strictPass/);
});
