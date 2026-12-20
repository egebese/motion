import test from 'node:test';
import assert from 'node:assert/strict';
import {run, thresholds} from '../studies/04-recovery/study.mjs';

const near = (x,y,tol=1e-10) => assert.ok(Math.abs(x-y)<=tol,`${x} != ${y}`);

test('impulse and fixed CoP reproduce the passive orbital solution and sub-tick exit', () => {
  for (const rate of [25,200,1000]) for (const impulse of [-7,7]) {
    const {fixed,options:o} = run({rate,impulse,delay:0});
    const w = Math.sqrt(9.81/o.height), v0 = impulse/o.mass;
    const edge = impulse < 0 ? o.sole/3 : o.torque/(o.mass*9.81);
    assert.equal(fixed.reason,'capture');
    near(fixed.failureTime,Math.log(edge*w/Math.abs(v0))/w);
    for (const {x,v,t} of fixed.samples) {
      near(x,v0*Math.sinh(w*t)/w); near(v,v0*Math.cosh(w*t));
      near(v*v-w*w*x*x,v0*v0);
    }
    near(fixed.samples.at(-1).t,fixed.failureTime);
    assert.equal(fixed.samples.at(-1).cop,null);
  }
});

test('toe and heel separatrices: holding at an edge is not returning to target', () => {
  for (const delay of [0,.2]) for (const sign of [-1,1]) {
    const settings = {delay,torque:300,duration:8};
    const {options:o,bound} = run(settings);
    const w = Math.sqrt(9.81/o.height), edge = o.sole*(sign>0 ? 2 : -1)/3;
    const impulse = o.mass*w*edge*Math.exp(-w*delay);
    near(sign>0 ? bound.forward : bound.backward,impulse);
    const boundary = run({...settings,impulse}).feedback;
    assert.equal(boundary.status,'hold'); assert.equal(boundary.recoveryTime,null);
    near(boundary.samples.at(-1).x,edge,1e-8);
    assert.equal(run({...settings,impulse:impulse*.99}).feedback.status,'recovered');
    const outside = run({...settings,impulse:impulse*1.01});
    assert.equal(outside.bound.inside,false);
    assert.equal(outside.feedback.reason,'capture');
    near(outside.feedback.failureTime,Math.max(0,delay-Math.log(1.01)/w));
  }
});

test('friction limits continuous braking even with the initial capture point on the sole', () => {
  const settings = {delay:0,mu:.06,torque:300,rate:400,duration:8};
  const {options:o,model,bound} = run(settings);
  const edge = 2*o.sole/3, a = o.mu*o.height;
  const critical = o.mass*Math.sqrt(9.81/o.height*a*(2*edge-a));
  near(bound.forward,critical);
  const good = run({...settings,impulse:.85*critical});
  assert.equal(good.feedback.samples[0].mode,'friction');
  assert.equal(good.feedback.status,'recovered');
  const bad = run({...settings,impulse:1.02*critical});
  assert.ok(bad.feedback.samples[0].xi < edge);
  assert.equal(bad.feedback.reason,'capture');
  const passive = run({...settings,impulse:.5*critical}).fixed;
  near(passive.failureTime,Math.asinh(a*model.scale/(.5*critical))/model.omega);
  assert.equal(passive.reason,'friction');
});

test('no feasible held command is reported rather than clipping shear or continuing', () => {
  for (const mu of [0,.0001]) {
    const {feedback} = run({rate:25,delay:0,mu,impulse:10});
    assert.equal(feedback.reason,'friction'); assert.equal(feedback.failureTime,0);
    assert.equal(feedback.samples.length,1); assert.equal(feedback.samples[0].cop,null);
  }
  for (const settings of [{sole:0},{torque:0}]) {
    const rest = run({...settings,impulse:0});
    assert.equal(rest.feedback.status,'hold'); assert.equal(rest.fixed.status,'hold');
    assert.equal(rest.feedback.recoveryTime,null);
    const pushed = run({...settings,impulse:.001});
    assert.equal(pushed.feedback.reason,'capture'); assert.equal(pushed.feedback.failureTime,0);
  }
});

test('sampled feedback follows its exact multiplier and approaches the continuous solution', () => {
  const errors = [];
  for (const rate of [25,100,1000]) {
    const {feedback,options:o,model:m} = run({rate,delay:0,impulse:4});
    const multiplier = 1-o.gain*Math.expm1(m.omega/rate);
    const xi0 = o.impulse/m.scale, xi1 = feedback.samples[rate].xi;
    near(xi1,xi0*multiplier**rate);
    const decay = o.gain * m.omega;
    const logError = -Math.log(xi1/xi0) - decay;
    errors.push(logError);
    // log(1-g(exp(ωΔ)-1))/Δ = -gω - g(g+1)ω²Δ/2 + O(Δ²).
    // Compare the leading coefficient, not an arbitrary 2% position target:
    // even the exact sampled controller differs by ~3% at 1 s and 1000 Hz.
    if (rate === 1000) {
      const leading = o.gain*(o.gain+1)*m.omega**2/2;
      assert.ok(Math.abs(logError*rate/leading - 1) < .01);
    }
  }
  assert.ok(errors[0] > errors[1] && errors[1] > errors[2] && errors[2] > 0);
});

test('paired delay counterexample and suffix recovery time are reproducible', () => {
  const {feedback,fixed,options:o} = run();
  assert.equal(fixed.reason,'capture'); assert.equal(feedback.status,'recovered');
  const inside = s => Math.abs(s.x)<=thresholds.position && Math.abs(s.v)<=thresholds.speed;
  const index = Math.round(feedback.recoveryTime*o.rate);
  assert.ok(!inside(feedback.samples[index-1]) && feedback.samples.slice(index).every(inside));
  assert.ok(o.duration-feedback.recoveryTime>=thresholds.dwell);
  const short = run({duration:1});
  assert.equal(short.feedback.status,'hold'); assert.equal(short.feedback.recoveryTime,null);
  const late = run({delay:.2});
  assert.equal(late.bound.inside,false); assert.equal(late.feedback.reason,'capture');
  near(late.feedback.failureTime,fixed.failureTime);
  assert.deepEqual(run().feedback,feedback);
});

test('every held arc respects contact throughout and obeys the constant-CoP flow', () => {
  for (const mu of [.025,.09,.55]) for (const impulse of [-14,6,16,24]) {
    const {feedback,model:m,options:o} = run({impulse,mu,rate:50,delay:.04});
    for (let i=1;i<feedback.samples.length;i++) {
      const {x,v,t,cop:p} = feedback.samples[i-1], next = feedback.samples[i];
      assert.ok(p !== null && p>=-o.sole/3 && p<=2*o.sole/3);
      assert.ok(Math.abs(p*m.weight)<=o.torque+1e-9);
      for (const fraction of [0,.25,.5,.75,1]) {
        const u = (next.t-t)*m.omega*fraction;
        const arm = (x-p)*Math.cosh(u) + v*Math.sinh(u)/m.omega;
        assert.ok(Math.abs(arm)<=mu*o.height+1e-10);
        if (fraction===1) near(arm+p,next.x);
      }
    }
  }
});

test('invalid units, misspelled keys and fractional control ticks are rejected', () => {
  for (const settings of [{mass:0},{mu:-1},{gain:NaN},{delay:.001,rate:25},{rate:50.5},
    {duration:Infinity},{impuls:0},{height:'1'},null,[]]) assert.throws(()=>run(settings));
});
