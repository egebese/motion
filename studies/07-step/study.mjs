import {run as noStep, defaults as baseline, ranges as domain, thresholds} from '../04-recovery/study.mjs';

export {thresholds};
export const defaults = Object.freeze({...baseline,impulse:36,swing:.30,reach:.45});
export const ranges = Object.freeze({...domain,swing:[.05,1],reach:[0,1]});
const eps = 1e-12;

// Work in the direction of the impulse; convert back to world coordinates
// only at the trace boundary. The toe and heel limits must swap on reversal.
function simulate(o,m) {
  const {rate,delay,swing,reach,duration,impulse,height,gain} = o;
  const {omega,cone,weight,scale} = m;
  const sign = Math.sign(impulse), initial = Math.abs(impulse)/scale;
  const front = sign>0 ? m.hi : -m.lo, rear = sign>0 ? -m.lo : m.hi;
  const lift = Math.round(delay*rate), flight = Math.round(swing*rate);
  const land = lift+flight, last = Math.round(duration*rate);
  const c = Math.cosh(omega/rate), s = Math.sinh(omega/rate), growth = Math.exp(omega/rate);
  const samples = [];
  const result = {samples,status:'hold',reason:null,failureTime:null,recoveryTime:null,
    peakDisplacement:0,peakTorque:0,peakMu:0,liftoff:null,landing:null,target:null,required:null,maxLanding:null};
  let xi = initial, eta = -initial, ankle = 0;

  function record(t,phase,p,mode) {
    samples.push({t,x:sign*(xi+eta)/2,v:sign*omega*(xi-eta)/2,xi:sign*xi,
      cop:p===null ? null : sign*p,mode,phase,ankle:sign*ankle,swing:null});
  }
  function fail(reason,t,phase) {
    result.status = 'fail'; result.reason = reason; result.failureTime = t;
    record(t,phase,null,null);
    return result;
  }
  function advance(p,factor) {
    xi = p+(xi-p)*factor;
    eta = p+(eta-p)/factor;
  }
  // Intersect local sole/torque with the friction cone at both ends of
  // the held arc. |x-p| is convex between ticks, including a zero crossing.
  function interval() {
    const x = (xi+eta)/2, center = x+s*(xi-eta)/(2*c);
    const lo = Math.max(ankle-rear,x-cone,center-cone/c);
    const hi = Math.min(ankle+front,x+cone,center+cone/c);
    return lo>hi+eps ? null : {lo,hi};
  }
  // Invert the continuous stopping-energy inequality of Study 04 for
  // ankle translation instead of impulse. This is necessary, not sufficient
  // for sampled feedback and finite-time return to the new ankle.
  function required() {
    const x = (xi+eta)/2, u = (xi-eta)/2;
    const distance = u<=cone ? u : (u*u+cone*cone)/(2*cone);
    return Math.max(0,x+distance-front);
  }

  // No torque response until activation. Leaving the original capture
  // interval is allowed here: a different contact may still rescue it.
  const slip = Math.asinh(cone/initial)/omega;
  for (let k=0;k<lift;k++) {
    if (slip>k/rate) record(k/rate,'fixed',0,'fixed');
    const t = Math.min(slip,(k+1)/rate), factor = Math.exp(omega*t);
    xi = initial*factor; eta = -initial/factor;
    if (slip<(k+1)/rate) return fail('friction',slip,'fixed');
  }
  if (!cone) return fail('friction',delay,'fixed');

  // Preview one open-loop swing from activation. Its massless foot cannot
  // affect the old stance. Keep the exact arcs if accepted; never publish
  // a hypothetical contact, command or peak for a rejected plan.
  const startXi = xi, startEta = eta, immediate = required();
  function reject(reason) {
    samples.length = lift; xi = startXi; eta = startEta;
    return fail(reason,delay,'fixed');
  }
  for (let k=lift;k<land;k++) {
    const range = interval();
    if (!range) return reject('friction');
    const p = range.hi;
    record(k/rate,'swing',p,p===front ? 'edge' : 'friction');
    advance(p,growth);
  }
  const lower = required(), upper = (xi+eta)/2+cone+rear;
  result.required = sign*lower;
  result.maxLanding = sign*Math.min(reach,upper);
  if (immediate>reach+eps) return reject('reach');
  if (lower>reach+eps) return reject('late');
  if (lower>upper+eps) return reject('friction');

  // Aim for the predicted capture point, subject to reach, braking room
  // and a legal pressure at contact. No state reset or impulse at exchange.
  ankle = Math.min(reach,upper,Math.max(lower,xi));
  result.target = sign*ankle;
  result.liftoff = delay;
  result.landing = {t:land/rate,x:result.target};
  for (let k=lift;k<land;k++) {
    const u = (k-lift)/flight;
    samples[k].swing = {x:result.target*u*u*(3-2*u),z:.06*16*u*u*(1-u)*(1-u)};
  }
  const edge = ankle+front, heel = ankle-rear;
  let p, mode;
  for (let k=land;k<last;k++) {
    const range = interval();
    if (!range) return fail('friction',k/rate,'stance');
    const desired = ankle+(1+gain)*(xi-ankle);
    p = Math.max(range.lo,Math.min(range.hi,desired));
    mode = p===desired ? 'feedback' : p===edge || p===heel ? 'edge' : 'friction';
    // At a marginal capture, round-off in the predicted edge must not
    // grow exponentially. Resolve the pressure tie, not the body state.
    if (p===edge && Math.abs(xi-edge)<=eps) p = xi;
    const next = p+(xi-p)*growth;
    if (next>edge+eps || next<heel-eps) {
      const limit = next>edge ? edge : heel;
      const dt = xi>=edge || xi<=heel ? 0 : Math.log((limit-p)/(xi-p))/omega;
      if (dt>0) {
        record(k/rate,'stance',p,mode);
        advance(p,Math.exp(omega*dt));
      }
      return fail('capture',k/rate+dt,'stance');
    }
    record(k/rate,'stance',p,mode);
    xi = next; eta = p+(eta-p)/growth;
  }
  record(duration,'stance',p,mode); // left limit, not a further control period
  return result;
}

function measure(trial,o,m) {
  let lastOutside = -1;
  for (let k=0;k<trial.samples.length;k++) {
    const {x,v,cop,ankle} = trial.samples[k];
    if (Math.abs(x-ankle)>thresholds.position || Math.abs(v)>thresholds.speed) lastOutside = k;
    trial.peakDisplacement = Math.max(trial.peakDisplacement,Math.abs(x));
    if (cop===null) continue;
    trial.peakTorque = Math.max(trial.peakTorque,Math.abs(cop-ankle)*m.weight);
    const end = trial.samples[k+1]?.x ?? x;
    trial.peakMu = Math.max(trial.peakMu,Math.abs(x-cop)/o.height,Math.abs(end-cop)/o.height);
  }
  if (trial.status==='fail' || lastOutside<0) return;
  const first = Math.max(lastOutside+1,Math.round(trial.landing.t*o.rate));
  if (trial.samples.length-1-first>=thresholds.dwell*o.rate) {
    trial.status = 'recovered'; trial.recoveryTime = first/o.rate;
  }
}

export function run(settings = {}) {
  if (!settings || typeof settings!=='object' || Array.isArray(settings)) throw new TypeError('A settings object is required.');
  const {swing,reach,...base} = {...defaults,...settings};
  for (const [key,value] of Object.entries({swing,reach})) {
    const [min,max] = ranges[key];
    if (!Number.isFinite(value) || value<min || value>max) throw new RangeError(`${key}: a number in the range ${min}–${max} is required.`);
  }
  const {options,model,bound,feedback:hold} = noStep(base);
  const ticks = swing*options.rate;
  if (Math.abs(ticks-Math.round(ticks))>1e-9) throw new RangeError('swing × rate must be an integer.');
  if (Math.round(ticks)+Math.round(options.delay*options.rate)>=Math.round(options.duration*options.rate)) {
    throw new RangeError('The step must end before the trial duration.');
  }
  options.swing = swing; options.reach = reach;
  let step;
  if (bound.inside) {
    step = {...hold,liftoff:null,landing:null,target:null,required:null,maxLanding:null,
      samples:hold.samples.map(s=>({...s,ankle:0,swing:null,phase:s.t<options.delay ? 'fixed' : 'stance'}))};
  } else {
    step = simulate(options,model);
    measure(step,options,model);
  }
  return {options,model,bound,hold,step};
}
