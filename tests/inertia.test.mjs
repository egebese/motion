import test from 'node:test';
import assert from 'node:assert/strict';
import {run} from '../studies/03-repair/study.mjs';
import {inverseDynamics} from '../studies/03-repair/inertia.mjs';

const near = (a,b) => assert.ok(Math.abs(a-b) < 1e-6, `${a} vs ${b}`);

test('constant frame recovers the static solution, endpoints and load changes stay unscored', () => {
  const {options, repaired} = run({strength:2, payload:5, events:[{from:40,to:65,payload:2}]});
  const row = repaired[45];
  const still = inverseDynamics([row,row,row],options);
  assert.deepEqual(still.map(r => r.status),['unknown','ok','unknown']);
  for (const side of ['front','rear']) {
    near(still[1].loads[side].normal,row.loads[side].normal);
    near(still[1].loads[side].torques.hip,row.loads[side].torques.hip);
  }
  const states = inverseDynamics(repaired,options);
  assert.deepEqual(states.flatMap((s,t)=>s.status==='unknown'?[t]:[]),[0,39,40,65,66,120]);
});

test('inertial forces match COM second differences and quarter at twice the duration', () => {
  const {options, repaired} = run({stride:.32,rise:0,strength:2,push:0,payload:4});
  const a = inverseDynamics(repaired,options), b = inverseDynamics(repaired,options,2);
  let count = 0;
  for (let t=1;t<120;t++) {
    if (a[t].status !== 'ok' || b[t].status !== 'ok') continue;
    const dd = i => (repaired[t-1].com[i]-2*repaired[t].com[i]+repaired[t+1].com[i])*3600;
    const {front,rear} = a[t].loads;
    const mass = options.mass+options.payload;
    near(front.shear+rear.shear,mass*dd(0));
    near(front.normal+rear.normal,mass*(9.81+dd(1)));
    near(front.torques.hip+rear.torques.hip,
      options.payload*9.81*options.offset + (.7*options.mass*.27+options.payload*.24)*(-3600)*
      (repaired[t-1].pose.hip[0]-2*repaired[t].pose.hip[0]+repaired[t+1].pose.hip[0]) +
      options.payload*options.offset*3600*(repaired[t-1].pose.hip[1]-2*repaired[t].pose.hip[1]+repaired[t+1].pose.hip[1]));
    near(a[t].inertia.moment,4*b[t].inertia.moment);
    count++;
  }
  assert.ok(count>100);
});

test('a statically feasible stance on frictionless ground cannot accelerate horizontally', () => {
  const {options,repaired} = run({stride:.32,rise:0,push:0,mu:0,strength:2});
  assert.equal(repaired[60].status,'ok');
  assert.equal(inverseDynamics(repaired,options)[60].status,'friction');
});
