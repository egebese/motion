import test from 'node:test';
import assert from 'node:assert/strict';
import {run,gates} from '../studies/09-landing/study.mjs';
import {limits} from '../studies/02-load/statics.mjs';
import {padRadius} from '../studies/05-forward/model.mjs';

// Independently reconstruct pad gaps, planted ankle displacement and the
// visible part of the final dwell. Physics-rate peaks may exceed these.
function audit({frames,metrics:m,impulse},sole) {
  const initial=frames[0],end=frames.at(-1);
  assert.equal(end.t,3);
  assert.equal(m.status,'recovered');
  assert.ok(m.excursion>.5 && m.excursion<m.decision && m.decision<=m.unweight);
  assert.ok(m.unweight<=m.liftoff && m.liftoff<m.landing.t && m.landing.t<m.recoveryTime);
  assert.ok(m.airMs>=100 && m.stepMm>=80 && m.landing.speed<=.25);
  assert.ok(m.stanceSlipMm<=10 && m.driftMm<=10 && m.penetrationMm<=3 && m.peakUtilization<=1);
  assert.ok(m.dwellMs>=500 && m.recoveryTime<=2.5);
  assert.ok(Math.abs(impulse.mass-75.1)<1e-8 && impulse.sensorErrorN<1e-7 && impulse.residualNs<.01);
  const goal=initial.com[0]+.45*m.landing.x;
  let airborne=false;
  for (const f of frames) {
    assert.equal(f.pose.carriage,0);
    assert.ok(Math.abs(f.pose.rear.ankle[0])*1000<=m.stanceDriftMm+1e-8);
    for (let j=0;j<6;j++) assert.ok(Math.abs(f.torques[j])<=[limits.hip,limits.knee,limits.ankle][j%3]);
    for (const [i,leg] of [f.pose.rear,f.pose.front].entries()) {
      const gap=x=>leg.ankle[1]+Math.sin(leg.foot)*x+padRadius*(Math.cos(leg.foot)-1);
      const low=1000*Math.min(gap(-sole/3),gap(2*sole/3));
      assert.ok(Math.abs(low-f.gapMm[i])<1e-8 && low>=-m.penetrationMm-1e-8);
      if (i===1 && low>gates.clearanceMm) {
        assert.equal(f.normal[1],0);
        assert.ok(f.normal[0]>.5*impulse.mass*9.81);
        airborne=true;
      }
    }
    if (f.t>=2.5) {
      assert.ok(Math.abs(f.com[0]-goal)<=.01 && Math.hypot(...f.comVelocity)<=.02);
      assert.ok(f.normal.every(n=>n>=.02*impulse.mass*9.81));
      assert.ok(Math.abs(f.pose.front.ankle[0]-m.landing.x)<=.01);
    }
  }
  assert.ok(airborne);
}

test('same 12 N·s pulse: roll out of the original base or land and settle across integration rates',async ()=>{
  for (const substeps of [8,16,32]) {
    const {hold,step,options}=await run({kick:120,substeps});
    assert.ok(!hold.metrics.pass && hold.metrics.firstFailure===hold.frames.at(-1).t);
    assert.ok(hold.metrics.driftMm>gates.driftMm);
    assert.ok(Math.abs(hold.impulse.kick-12)<1e-8 && Math.abs(step.impulse.kick-12)<1e-8);
    assert.ok(step.metrics.landing.x>0);
    for (const [i,f] of step.frames.entries()) if (f.t<step.metrics.decision) assert.deepEqual(f,hold.frames[i]);
    audit(step,options.sole);
  }
});

test('no anticipation, no recovery for quiet stance, and no mandatory step',async ()=>{
  const quiet=await run({kick:0}),back=await run({kick:-160}),small=await run({kick:60});
  assert.equal(quiet.step.metrics.status,'hold');
  assert.equal(quiet.step.metrics.decision,null);
  assert.equal(quiet.step.metrics.recoveryTime,null);
  assert.equal(small.step.metrics.status,'recovered');
  assert.equal(small.step.target,null);
  assert.deepEqual(small.hold,small.step);
  const onset=quiet.options.start;
  for (const trial of [back.step,small.step]) {
    assert.deepEqual(trial.frames[onset].pose,quiet.step.frames[onset].pose);
    assert.deepEqual(trial.frames[onset].torques,quiet.step.frames[onset].torques);
    assert.notEqual(trial.frames[onset+1].comVelocity[0],quiet.step.frames[onset+1].comVelocity[0]);
  }
  assert.ok(back.step.metrics.landing.x<0 && Math.abs(back.step.impulse.kick+16)<1e-8);
  audit(back.step,back.options.sole);
});

test('extreme impulses in either direction require an early long step and uninterrupted stance',async ()=>{
  for (const kick of [-300,300]) for (const substeps of [8,16,32]) {
    const {hold,step,options}=await run({kick,substeps});
    assert.equal(hold.metrics.status,'fail');
    assert.equal(hold.metrics.firstFailure,hold.frames.at(-1).t);
    assert.equal(hold.metrics.recoveryTime,null);
    assert.ok(step.metrics.landing.x*Math.sign(kick)>.23);
    assert.ok(step.metrics.landing.t-step.metrics.decision<.27);
    assert.ok(step.metrics.longestLossMs<=gates.lossMs);
    audit(step,options.sole);
  }
});

test('unsupported actuator, support, pulse and integration edits cannot enter a trial',async ()=>{
  for (const settings of [{rootForce:1},{sole:0},{kick:NaN},{kick:301},{substeps:0},{start:0}])
    await assert.rejects(run(settings),RangeError);
});
