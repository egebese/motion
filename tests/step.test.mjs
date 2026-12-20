import test from 'node:test';
import assert from 'node:assert/strict';
import {run as noStep} from '../studies/04-recovery/study.mjs';
import {run,thresholds} from '../studies/07-step/study.mjs';

const near = (x,y,tol=1e-10)=>assert.ok(Math.abs(x-y)<=tol,`${x} != ${y}`);

// Closed form independent of the tick loop: fixed ankle, constant old edge,
// then (if reachable without clipping) a constant CoP at the new ankle.
function freeLanding(o) {
  const w = Math.sqrt(9.81/o.height), u = o.impulse/(o.mass*w);
  const edge = Math.sign(u)*Math.min(o.torque/(9.81*o.mass),o.sole*(u>0 ? 2 : 1)/3);
  const xi = edge+(u*Math.exp(w*o.delay)-edge)*Math.exp(w*o.swing);
  const eta = edge+(-u*Math.exp(-w*o.delay)-edge)*Math.exp(-w*o.swing);
  return {w,xi,edge,x:(xi+eta)/2,v:w*(xi-eta)/2};
}

test('the no-step branch preserves Study 04 and does not count quiet standing as recovery',()=>{
  for (const impulse of [0,12,-10]) {
    const {options,hold,step} = run({impulse});
    const {swing,reach,...base} = options;
    assert.deepEqual(hold,noStep(base).feedback);
    assert.equal(step.status,impulse===0 ? 'hold' : 'recovered');
    assert.equal(step.recoveryTime,hold.recoveryTime);
    assert.equal(step.landing,null);
    for (const [k,s] of step.samples.entries()) {
      assert.equal(s.ankle,0); assert.equal(s.swing,null);
      near(s.x,hold.samples[k].x); near(s.v,hold.samples[k].v);
    }
  }
});

test('signed capture beyond the old sole follows a finite swing and the new stable manifold',()=>{
  for (const impulse of [-36,36]) {
    const {options:o,step,hold} = run({impulse});
    const {w,x,v,xi,edge} = freeLanding(o);
    assert.equal(hold.reason,'capture'); assert.equal(step.status,'recovered');
    near(step.liftoff,o.delay); near(step.landing.t,o.delay+o.swing);
    near(step.required,xi-edge); near(step.landing.x,xi);
    const start = Math.round(o.delay*o.rate), end = Math.round((o.delay+o.swing)*o.rate);
    const mid = step.samples[(start+end)/2];
    near(mid.swing.x,xi/2); assert.ok(mid.swing.z>0);
    for (const [k,s] of step.samples.entries()) {
      if (k<end) {
        near(s.ankle,0); near(s.cop,k<start ? 0 : edge);
        if (k>=start) {
          assert.equal(s.phase,'swing');
          assert.ok(Math.abs(s.swing.x)<=Math.abs(xi));
          if (k>start) assert.ok(s.swing.z>0);
        }
      } else {
        assert.equal(s.phase,'stance'); assert.equal(s.swing,null);
        near(s.ankle,xi); near(s.cop,xi);
        const decay = Math.exp(-w*(s.t-step.landing.t));
        near(s.x,xi+(x-xi)*decay); near(s.v,v*decay);
      }
    }
    const first = Math.round(step.recoveryTime*o.rate);
    const inside = s=>Math.abs(s.x-xi)<=thresholds.position && Math.abs(s.v)<=thresholds.speed;
    assert.ok(!inside(step.samples[first-1]) && step.samples.slice(first).every(inside));
    assert.ok(o.duration-step.recoveryTime>=thresholds.dwell);
  }
  assert.equal(run({duration:1}).step.status,'hold');
});

test('ankle reach is distinct from sole capture and an edge capture need not return',()=>{
  const {options} = run({impulse:36});
  const {xi,edge} = freeLanding(options), critical = xi-edge;
  const clipped = run({impulse:36,reach:critical+.02}).step;
  assert.equal(clipped.status,'recovered'); near(clipped.landing.x,critical+.02);
  const marginal = run({impulse:36,reach:critical}).step;
  assert.equal(marginal.status,'hold'); near(marginal.samples.at(-1).x,xi,1e-5);
  for (const [reach,reason] of [[critical-.001,'late'],[.05,'reach'],[0,'reach']]) {
    const {step} = run({impulse:36,reach});
    assert.equal(step.reason,reason); near(step.required,critical);
    assert.equal(step.landing,null); assert.equal(step.liftoff,null);
    near(step.failureTime,options.delay); assert.equal(step.samples.at(-1).cop,null);
    near(step.peakTorque,0); // rejected future swing must not count
  }
});

test('friction can stop the delay, invalidate old support, or preclude the new contact',()=>{
  const {options:o,step} = run({impulse:-36,mu:.01});
  const w = Math.sqrt(9.81/o.height);
  const t = Math.asinh(o.mu*o.height*o.mass*w/36)/w;
  assert.equal(step.reason,'friction'); near(step.failureTime,t);
  near(step.samples.at(-1).x,-o.mu*o.height); near(step.peakMu,o.mu);
  assert.equal(step.samples.at(-1).cop,null); assert.equal(step.landing,null);
  const point = {torque:0,impulse:20};
  // Passive x(T) < μh < v(T)/ω: the old contact lasts, but a point
  // contact at ξ would immediately exceed the cone at transfer.
  const bad = run({...point,mu:.16});
  const {x,v} = freeLanding(bad.options);
  assert.ok(x<bad.model.cone && v/w>bad.model.cone);
  assert.equal(bad.step.reason,'friction'); assert.equal(bad.step.landing,null);
  near(bad.step.maxLanding,x+bad.model.cone);
  assert.ok(bad.step.maxLanding<bad.step.required);
  assert.equal(run({...point,mu:.12}).step.reason,'friction');
  const good = run({...point,mu:.22}).step;
  assert.equal(good.status,'recovered'); near(good.peakTorque,0);
  assert.equal(run({delay:0,mu:0}).step.reason,'friction');
});

test('all outgoing arcs, including the last old contact, satisfy force, moment and exact flow',()=>{
  for (const params of [{mu:.09},{reach:.25},{impulse:-36},{delay:0,torque:45,rate:50}]) {
    const {options:o,step} = run(params);
    assert.ok(step.landing);
    const w = Math.sqrt(9.81/o.height);
    let peak = 0;
    for (let k=1;k<step.samples.length;k++) {
      const {x,v,t,ankle,cop:p} = step.samples[k-1], next = step.samples[k];
      assert.notEqual(p,null);
      assert.ok(p-ankle>=-o.sole/3-1e-12 && p-ankle<=2*o.sole/3+1e-12);
      assert.ok(Math.abs(p-ankle)*o.mass*9.81<=o.torque+1e-9);
      for (const fraction of [0,.5,1]) {
        const a = w*(next.t-t)*fraction;
        const arm = (x-p)*Math.cosh(a)+v*Math.sinh(a)/w;
        peak = Math.max(peak,Math.abs(arm)/o.height);
        if (fraction===1) {
          near(next.x,p+arm); near(next.v,w*(x-p)*Math.sinh(a)+v*Math.cosh(a));
        }
      }
    }
    near(step.peakMu,peak); assert.ok(peak<=o.mu+1e-10);
    if (params.mu) near(peak,params.mu);
  }
});

test('a step must have a positive, tick-aligned flight and leave time for stance',()=>{
  for (const settings of [{swing:0},{swing:.303},{reach:-1},{reach:Infinity},
    {delay:.7,swing:.3,duration:1},{impuls:0},null,[]]) assert.throws(()=>run(settings));
});
