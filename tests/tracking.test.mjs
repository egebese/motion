import test from 'node:test';
import assert from 'node:assert/strict';
import {run,compare} from '../studies/08-tracking/study.mjs';
import {auditTracking} from '../workflows/audit-forward.mjs';
import {run as repair} from '../studies/03-repair/study.mjs';

const bodies=[{thigh:.41,shin:.425,kneeMax:121},{thigh:.475,shin:.49,kneeMax:109},{thigh:.535,shin:.555,kneeMax:90}];
const moving={bodies,rig:2,stride:.58,rise:.075,strength:1,push:37,mass:72,objective:'motion'};

test('inexact inverse plan tracks the same anchors and clock without previewing the disturbance',async()=>{
  const a=await run(moving,{kick:30}),b=await run(moving,{kick:-30});
  const original=repair(moving);
  for (const r of [a,b]) {
    auditTracking(r);
    assert.equal(r.previousReason,'partial');
    assert.ok(r.guarded.metrics.strictPass && r.guarded.metrics.driftMm<=10);
    assert.ok(r.guarded.impulse.residualNs<.01);
    assert.deepEqual(r.reference,original.repaired.map(row=>row.pose));
  }
  assert.deepEqual(a.preflight,b.preflight);
  const x=a.guarded.frames,y=b.guarded.frames;
  assert.deepEqual(x.slice(0,45),y.slice(0,45));
  assert.deepEqual(x[45].torques,y[45].torques);
  assert.notDeepEqual(x[46].torques,y[46].torques);
});

test('programs with no inverse witness can use a bounded, independently audited new curve',async()=>{
  const r=await run({...moving,rig:0,push:-28,mass:79,payload:3,offset:.12,
    events:[{from:16,to:63,push:30},{from:51,to:83,push:-17}]});
  auditTracking(r);
  assert.ok(r.proposal.attachment>0 && r.guarded.metrics.strictPass);
  const i=30,pose=r.reference[i],L=r.rig.thigh+r.rig.shin;
  pose.height+=.15; pose.hip[1]+=.15*L;
  assert.throws(()=>auditTracking(r),/height budget/);
});

test('on a short stance with one pad per foot, the motor correction prevents slip and unloading',async()=>{
  const r=await compare({rig:0,stride:.32,rise:0,sole:0,strength:1});
  auditTracking(r);
  auditTracking({...r,guarded:r.neutral});
  assert.equal(r.previousReason,'point');
  assert.ok(r.guarded.metrics.strictPass && r.guarded.metrics.railAccelMps2<=5);
  assert.ok(r.guarded.frames.at(-1).normal.every(n=>n>15));
  assert.deepEqual(r.neutral.frames[0].pose,r.guarded.frames[0].pose);
  assert.ok(!r.neutral.metrics.strictPass && r.neutral.metrics.driftMm>10 && r.neutral.metrics.longestLossMs>10);
});

test('replanning the carriage suffices on the longer stance even without leaning',async()=>{
  const r=await compare({rig:0,sole:0,strength:1,stride:.56,rise:.12});
  auditTracking(r);
  auditTracking({...r,guarded:r.neutral});
  assert.ok(r.guarded.metrics.strictPass && r.guarded.metrics.railTravelM<=.18);
  assert.ok(r.neutral.metrics.strictPass && r.neutral.metrics.driftMm<=10);
  assert.ok(r.proposal.attachment>0 && r.reference.some(p=>Math.abs(p.carriage)>.10));
});

test('mass joins and leaves at local velocity, including an attachment on the last sample',async()=>{
  const p={rig:0,stride:.38,rise:.04,push:0,bodies:[{thigh:.42,shin:.40,kneeMax:118},{thigh:.46,shin:.51,kneeMax:100},{thigh:.56,shin:.53,kneeMax:85}],
    events:[{from:28,to:66,push:80,payload:8},{from:58,to:92,push:-55},{from:120,to:120,payload:3}]};
  const r=await run(p);
  auditTracking(r);
  const {metrics,impulse}=r.guarded;
  assert.equal(r.previousReason,'payloadChange');
  assert.ok(metrics.strictPass && impulse.residualNs<.01);
  assert.deepEqual(impulse.transfers.map(x=>[x.t,x.delta]),[[28,8],[67,-8],[120,3]]);
  assert.ok(Math.abs(impulse.weight+9.81*(2*75.2+39*8/60))<1e-7);
  assert.ok(Math.abs(impulse.finalMass-78.2)<1e-8);
  impulse.transfers[0].vx+=.01;
  assert.throws(()=>auditTracking(r),/mass flux/);
});

test('family and joint conflicts stay distinct from physical failure on slippery ground',async()=>{
  for (const [p,why] of [[{rise:.24},'unavailable'],[{ankleRange:35},'ankle']]) {
    const r=await run({...p,rig:0,objective:'motion',strength:1});
    assert.equal(r.reason,why);
    assert.equal(r.guarded,null);
  }
  const r=await run({rig:0,stride:.32,rise:0,strength:1,mu:.06,objective:'motion'});
  auditTracking(r);
  assert.equal(r.previousReason,'friction');
  assert.ok(r.guarded.metrics.driftMm>10 && !r.guarded.metrics.strictPass);
});

test('the high-demand controller keeps the 12 N·s moving task on its fixed supports',async()=>{
  for (const p of [{objective:'motion',rig:0,strength:1},{objective:'carriage'}]) {
    const r=await run(p,{kick:120});
    auditTracking(r);
    assert.equal(r.method,'overload');
    assert.ok(r.guarded.metrics.strictPass && Math.abs(r.guarded.impulse.kick-12)<1e-8);
    assert.deepEqual(r.reference,repair(p).repaired.map(x=>x.pose));
  }
});
