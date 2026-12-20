import test from 'node:test';
import assert from 'node:assert/strict';
import {run} from '../studies/03-repair/study.mjs';
import {inverseDynamics} from '../studies/03-repair/inertia.mjs';
import {audit} from '../workflows/audit.mjs';
import {auditMotion} from '../workflows/audit-motion.mjs';

function carry() {
  const result = run({strength:2,payload:5,events:[{from:40,to:65,payload:2},{from:50,to:55,push:-30}]});
  return {result,states:inverseDynamics(result.repaired,result.options)};
}

test('moving replay reconstructs both legs and offset cargo without reported inertia', () => {
  const {result,states} = carry();
  for (const state of states) delete state.inertia;
  const qa = auditMotion(result,states);
  assert.equal(qa.unknown,6);
  assert.equal(qa.ok,states.filter(s => s.status === 'ok').length);
  assert.ok(qa.ok > 90);
  assert.equal(qa.ok+qa.failed+qa.unknown,121);
  assert.ok(qa.forceN < 1e-7 && qa.momentNm < 1e-7 && qa.torqueNm < 1e-7);
  assert.ok(qa.utilization > 0 && qa.utilization <= 1+1e-8);
  const slow = inverseDynamics(result.repaired,result.options,2);
  assert.throws(() => auditMotion(result,slow));
});

test('failed moving frames stay in the denominator even when every static hold succeeds', () => {
  const result = run({stride:.32,rise:0,push:0,mu:0,strength:2});
  const states = inverseDynamics(result.repaired,result.options);
  const qa = auditMotion(result,states);
  assert.ok(qa.failed > 0);
  assert.equal(qa.failed,states.filter(s => s.status === 'friction').length);
  assert.equal(qa.ok+qa.failed,119);
  assert.equal(qa.unknown,2);
});

test('replay rejects changed stencil membership, clock, stance and incomplete paths', () => {
  const {result,states} = carry();
  for (const t of [0,39,40,65,66,120]) {
    assert.throws(() => auditMotion(result,states.with(t,{status:'friction'})),/unknown stencil/);
  }
  assert.throws(() => auditMotion(result,states.with(50,{status:'unknown'})),/unknown stencil/);
  assert.throws(() => auditMotion(result,states.with(50,{status:'skipped'})),/moving state/);
  assert.throws(() => auditMotion(result,states.slice(1)));
  assert.throws(() => auditMotion({...result,fps:30},states));
  result.repaired[0].pose.front.target = [0,0,-.1];
  assert.throws(() => auditMotion(result,states),/stance/);
});

test('consistent distal torques cannot hide an unbalanced body force or couple', () => {
  const {result,states} = carry();
  const t = states.findIndex(s => s.status === 'ok');
  const {loads} = states[t], {rear} = loads;
  const leg = result.repaired[t].pose.rear;
  function change(force,couple) {
    // Recompute the incremental moment about every joint so the test isolates
    // the whole-body equations rather than failing on a stale joint torque.
    const torques = {};
    for (const joint of ['ankle','knee','hip']) {
      torques[joint] = rear.torques[joint] + couple + (leg.ankle[0]+rear.cop-leg[joint][0])*force;
    }
    const normal = rear.normal+force;
    const foot = {...rear,normal,cop:rear.cop+couple/normal,torques};
    return states.with(t,{...states[t],loads:{...loads,rear:foot}});
  }
  assert.throws(() => auditMotion(result,change(.0001,0)),/forceN/);
  assert.throws(() => auditMotion(result,change(0,rear.cop > 0 ? -.0001 : .0001)),/momentNm/);
});

// Prescribe a small rail trajectory independently of the optimizer. Moving both
// pressure centers by the whole-body COM shift preserves the static balance.
function railPath(at) {
  const result = run({stride:.32,rise:0,push:0,strength:2,payload:5});
  const {mass,payload} = result.options;
  result.options.objective = 'carriage';
  for (const [t,row] of result.repaired.entries()) {
    const u = row.pose.carriage = at(t);
    const shift = u*(.7*mass+payload)/(mass+payload);
    row.com[0] += shift;
    for (const foot of [row.loads.front,row.loads.rear]) {
      foot.cop += shift;
      for (const joint of ['ankle','knee','hip']) foot.torques[joint] += shift*foot.normal;
    }
  }
  return result;
}

test('constant rail shifts gravity, moving rail adds only upper-body and payload acceleration', () => {
  const constant = railPath(() => .001);
  const moving = railPath(t => .001*Math.cos(t*Math.PI/30));
  const still = audit(constant), active = audit(moving);
  assert.equal(still.carriageM,.001);
  assert.equal(still.carriageRateMps,0);
  assert.equal(still.carriageAccelMps2,0);
  assert.equal(active.carriageM,.001);
  assert.ok(active.carriageRateMps > 0 && active.carriageAccelMps2 > 0);
  const a = inverseDynamics(constant.repaired,constant.options);
  const b = inverseDynamics(moving.repaired,moving.options);
  assert.ok(auditMotion(constant,a).ok > 100);
  assert.ok(auditMotion(moving,b).ok > 100);
  const t = a.findIndex((s,i) => s.status === 'ok' && b[i].status === 'ok');
  const u = i => moving.repaired[i].pose.carriage;
  const shear = s => s.loads.front.shear+s.loads.rear.shear;
  const {mass,payload} = moving.options;
  const expected = (.7*mass+payload)*(u(t-1)-2*u(t)+u(t+1))*3600;
  assert.ok(Math.abs(shear(b[t])-shear(a[t])-expected) < 1e-7);
  assert.throws(() => auditMotion(moving,a));
  constant.repaired[0].pose.carriage = .0009;
  assert.throws(() => audit(constant),/momentResidualNm/);
});

test('rail limits apply even at endpoints and mass changes, and only the carriage objective permits travel', () => {
  const {result,states} = carry();
  assert.ok(!('carriageM' in audit(result)));
  result.repaired[0].pose.carriage = .001;
  assert.throws(() => audit(result),/carriage/);
  result.options.objective = 'motion';
  assert.throws(() => audit(result),/carriage/);
  delete result.repaired[0].pose.carriage;
  result.options.objective = 'carriage';
  assert.throws(() => audit(result),/invalid carriage/);
  for (const {pose} of result.repaired) pose.carriage = 0;
  assert.equal(auditMotion(result,states).unknown,6);
  for (const [t,u,reason] of [[0,.181,/carriageM/],[1,.013,/carriageRateMps/],
    [40,.002,/carriageAccelMps2/],[65,NaN,/invalid carriage/]]) {
    result.repaired[t].pose.carriage = u;
    assert.throws(() => auditMotion(result,states),reason);
    result.repaired[t].pose.carriage = 0;
  }
});

test('corrupt reactions, center of pressure or signed torques invalidate a moving witness', () => {
  const {result,states} = carry();
  const t = states.findIndex(s => s.status === 'ok');
  for (const side of ['front','rear']) {
    const load = states[t].loads[side];
    const reject = patch => {
      const loads = {...states[t].loads,[side]:{...load,...patch}};
      assert.throws(() => auditMotion(result,states.with(t,{...states[t],loads})),/Frame /);
    };
    reject({normal:load.normal+1});
    reject({shear:load.normal*result.options.mu+1});
    reject({cop:result.options.sole});
    reject({normal:NaN});
    for (const joint of ['ankle','knee','hip']) {
      reject({torques:{...load.torques,[joint]:load.torques[joint]+.001}});
    }
  }
});
