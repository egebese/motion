import test from 'node:test';
import assert from 'node:assert/strict';
import {run,trace} from '../studies/03-repair/study.mjs';
import {inverseDynamics} from '../studies/03-repair/inertia.mjs';
import {auditMotion} from '../workflows/audit-motion.mjs';
import {project} from '../studies/03-repair/acceleration.mjs';
import {separate,excludeFixedRail} from '../studies/03-repair/carriage.mjs';
import {parse,validated} from '../studies/03-repair/library.mjs';
import {fit} from '../studies/03-repair/curve.mjs';

function replay(result) {
  const states=inverseDynamics(result.repaired,result.options);
  assert.deepEqual(result.movement.statuses,states.map(s=>s.status));
  return auditMotion(result,states);
}

test('projecting a tilted contact pyramid preserves both extrema and a tangent singleton',()=>{
  // 0<=n<=1, |t|<=n, u = n + 2t. Hence -1<=u<=3.
  const faces=[[-1,0,0,0],[1,0,0,-1],[-1,1,0,0],[-1,-1,0,0],[-1,-2,1,0],[1,2,-1,0]];
  assert.deepEqual(project(faces,8),[-1,3]);
  assert.deepEqual(project([...faces,[0,0,-1,3]],8),[3,3]);
  assert.equal(project([...faces,[0,0,-1,3.01]],8),null);
  assert.equal(project([...faces,[1,0,0,.001]],8),null);
});

test('a force separation cut rules out the proposal, not the feasible side',()=>{
  // n<=1; t<=n; u+2a<=t. Includes a coupled shear/normal elimination.
  const faces=[[1,0,0,-1,0],[-1,1,0,0,0],[0,-1,2,0,1]];
  const [x,y,z]=separate(faces,.1,.7);
  assert.ok(.1*x+.7*y>z && .1*x+.45*y<=z+1e-10);
  assert.equal(separate(faces,.1,.44),null);
});

test('a global curvature fit can meet opposing rate bounds and a fixed central stop',()=>{
  const b={low:[0,.3,.6,.3,0],high:[0,.45,.6,.45,0],speed:.35,scale:1};
  const h=fit(b,[0,0,0,0,0]);
  assert.equal(h[2],.6);
  assert.ok(Math.abs(h[1]-.35)<1e-4 && Math.abs(h[3]-.35)<1e-4);
  assert.equal(h[0],0); assert.equal(h[4],0);
});

test('fixed clock, fixed rig: a geometric turn becomes feasible without a rail',()=>{
  const r=run({objective:'motion',rig:0,strength:1});
  const check=replay(r);
  assert.equal(check.ok,119);
  assert.equal(check.unknown,2);
  assert.ok(r.movement.previous<check.ok);
  assert.ok(r.repaired.every(s=>!('carriage' in s.pose)));
  assert.equal(r.fps,60);
  assert.ok(r.stats.peakEdit<=r.options.budget+1e-11);
});

test('an unproven grid rejection can be repaired between two samples',()=>{
  const input={mode:'independent',rig:2,stride:.32,rise:0,push:0,sole:0,strength:3,
    ankleRange:38.55,budget:.005,step:.005,events:[{from:60,to:60,push:-151.9}]};
  assert.equal(run(input).diagnosis.reason,'noCandidate');
  const r=run({...input,objective:'motion'});
  assert.equal(r.diagnosis,null);
  assert.equal(r.movement.previous,null);
  assert.equal(replay(r).unknown,2);
  assert.ok(Math.abs(r.repaired[60].pose.height-.9)<.005);
});

test('same task, separate morphology: a sliding waist solves the rigid counterexample',()=>{
  const fixed=run({objective:'motion'}), rail=run({objective:'carriage'});
  const a=replay(fixed),b=replay(rail);
  assert.ok(a.ok>fixed.movement.previous && a.failed>0);
  assert.equal(trace(fixed).movement.outcome,'partial');
  assert.equal(trace(rail).movement.outcome,'ok');
  assert.equal(b.ok,119); assert.equal(b.failed,0);
  assert.ok(rail.repaired.some(r=>Math.abs(r.pose.carriage)>.001));
  const wire=trace(rail);
  assert.equal(wire.format,'motion.carriage/1');
  assert.equal(wire.frames[60].carriage,rail.repaired[60].pose.carriage);
  const reopened=run(validated(parse(JSON.stringify(wire)).program));
  assert.ok(JSON.stringify(trace(reopened))===JSON.stringify(wire));
  assert.equal(trace(fixed).format,'motion.trace/1');
});

test('unknown stencil is not a pass and a locked leg path may defeat even a rail',()=>{
  const r=run({objective:'carriage',events:[{from:35,to:75,payload:4}]});
  const report=replay(r);
  assert.equal(report.unknown,6); assert.equal(report.ok+report.failed,115);
  const fixed=run({objective:'carriage',budget:0});
  assert.equal(fixed.stats.peakEdit,0);
  assert.ok(replay(fixed).failed>0);
  const proof=excludeFixedRail(fixed);
  assert.ok(proof.gapNm>0 && fixed.movement.statuses[proof.frame]!=='ok');
  assert.equal(excludeFixedRail(r),null);
});

test('an entirely unknown motion is not a vacuous pass',()=>{
  const events=Array.from({length:60},(_,i)=>({from:2*i+1,to:2*i+1,payload:1}));
  for (const objective of ['motion','carriage']) {
    const r=run({objective,stride:.32,rise:0,strength:2,push:0,events});
    assert.equal(replay(r).unknown,121);
    assert.equal(trace(r).movement.outcome,'unscored');
  }
});

test('no hidden change of rig, friction or leg geometry on refusal',()=>{
  for (const objective of ['motion','carriage']) {
    for (const [o,reason] of [[{mu:.06},'friction'],[{rise:.24},'unavailable']]) {
      const r=run({objective,...o});
      assert.equal(r.diagnosis.reason,reason);
      assert.equal(trace(r).movement.outcome,'refused');
      assert.equal(r.movement.statuses,null); assert.equal(trace(r).frames.length,0);
    }
  }
  const r=run({objective:'carriage',sole:0,strength:1});
  assert.equal(r.movement.exclusion.reason,'excluded');
  assert.equal(r.diagnosis.reason,'carriage');
  assert.throws(()=>run({objective:'fast'}),RangeError);
});
