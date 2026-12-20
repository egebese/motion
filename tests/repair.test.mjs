import test from 'node:test';
import assert from 'node:assert/strict';
import {run, trace} from '../studies/03-repair/study.mjs';
import {audit} from '../workflows/audit.mjs';

// The original kinematic track reaches the plates but fails statics at 0.80×.
test('counterexample: restore all 11 missed holds without exceeding the independent edit or moving feet', () => {
  const r = run({rig:2,stride:.56,rise:.12,push:65,strength:.8,budget:.06,mode:'adapted'});
  assert.deepEqual(r.baseline.flatMap((s,i) => s.status === 'ok' ? [] : [i]),Array.from({length:11},(_,i) => 55+i));
  assert.equal(r.stats.independent,0);
  const control = Math.max(...r.independent.map((s,t)=>Math.abs(s.pose.height-r.baseline[t].pose.height)));
  assert.ok(r.stats.peakEdit > 0 && r.stats.peakEdit <= control + 1e-11);
  const check = audit(r);
  assert.ok(check.maxUtilization <= 1+1e-8 && check.slideMm < 1e-7);
  assert.equal(r.stats.after,0);
  assert.equal(r.diagnosis,null);
  assert.deepEqual(trace(run(JSON.parse(JSON.stringify(r.options)))),trace(r));
});

test('feasible movement remains unchanged, even with no editing allowed', () => {
  const r = run({strength:1,budget:0});
  assert.equal(audit(r).rmsEditMm,0);
  assert.equal(r.stats.peakEdit,0);
});

test('zero budget, impossible geometry and gross friction produce separate typed refusals with no baked motion', () => {
  for (const [options,reason] of [[{strength:.80,budget:0},'noCandidate'],[{rise:.24},'unavailable'],
      [{push:0,events:[{from:30,to:30,push:100}],mu:.1},'friction']]) {
    const r = run(options);
    assert.equal(r.diagnosis.reason,reason);
    assert.equal(r.repaired,null);
    assert.equal(r.stats.after,null);
    const wire = trace(r);
    assert.equal(wire.status,'refused');
    assert.deepEqual(wire.frames,[]);
    if (reason === 'friction') assert.equal(wire.diagnosis.frame,30);
  }
});

test('additive inclusive event windows affect torso, not leg weight; the checker rejects altered loads', () => {
  const r = run({mass:70,push:0,payload:3,offset:-.2,strength:2,events:[
    {from:30,to:45,payload:7,push:40},{from:45,to:60,push:-55,payload:1}]});
  assert.deepEqual([29,30,44,45,46,60,61].map(i=>[r.repaired[i].push,r.repaired[i].payload]),
    [[0,3],[40,10],[40,10],[-15,11],[-55,4],[-55,4],[0,3]]);
  assert.ok(audit(r).momentResidualNm < 1e-7);
  const foot = r.repaired[45].loads.rear;
  foot.normal += 15;
  assert.throws(()=>audit(r),/Frame 45/);
});

test('a carried mass changes tipping even when total weight, force and foot geometry agree', () => {
  const settings = {rig:2,stride:.32,rise:0,strength:3,mass:40,payload:40,push:0,sole:0,budget:0};
  const centered = run({...settings,offset:0});
  assert.ok(centered.repaired);
  const loaded = run({...settings,offset:.4});
  assert.equal(loaded.baseline[60].status,'support');
  assert.equal(loaded.repaired,null);
});

test('anatomy and environmental edits cannot override the protected speed, role, clock or load contract', () => {
  for (const settings of [{step:0},{rig:4},{fps:30},{bodies:[{}, {}, {rate:20}]},{bodies:[{}, {}, {kneeMax:190}]},
    {events:[{from:120,to:119}]},{events:[{from:1,to:4,payload:-1}]},
    {events:[{from:0,to:10,push:300},{from:10,to:30,push:100}]},{push:NaN}, {budget:.5}, {bodies:[]}]) {
    assert.throws(()=>run(settings),RangeError);
  }
  const r = run({mode:'independent',rig:1,rise:.24,strength:2});
  assert.ok(r.repaired);
  assert.equal(r.stats.extraFromSource,null);
  const wire = trace(r);
  assert.equal(wire.format,'motion.trace/1');
  assert.equal(wire.frames[120].index,120);
  assert.deepEqual(wire.frames[120].contacts,['rear','front']);
  assert.ok(wire.frames[30].rear.hip[2] < wire.frames[30].front.hip[2]);
  assert.ok(audit(r).contactMm < 1e-7);
});
