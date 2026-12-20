// Flat sagittal LIPM. SI units, origin at the ankle, +x towards the toe.
export const defaults = Object.freeze({mass:75, height:.95, sole:.24, torque:90, mu:.55,
  impulse:18, delay:.10, gain:2, rate:200, duration:4});
export const thresholds = Object.freeze({position:.01, speed:.02, dwell:.50});
export const ranges = Object.freeze({mass:[40,120], height:[.6,1.3], sole:[0,.36], torque:[0,300],
  mu:[0,1.2], impulse:[-120,120], delay:[0,1], gain:[.1,4], rate:[25,1000], duration:[1,8]});
const eps = 1e-12;

function resolve(settings) {
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) throw new TypeError('A settings object is required.');
  const o = {...defaults,...settings};
  for (const key of Object.keys(o)) {
    if (!Object.hasOwn(ranges,key)) throw new RangeError(`Unknown setting: ${key}`);
    const [min,max] = ranges[key];
    if (!Number.isFinite(o[key]) || o[key] < min || o[key] > max) throw new RangeError(`${key}: a number in the range ${min}–${max} is required.`);
  }
  if (!Number.isInteger(o.rate)) throw new RangeError('rate: an integer is required.');
  for (const key of ['delay','duration']) {
    const ticks = o[key]*o.rate;
    if (Math.abs(ticks - Math.round(ticks)) > 1e-9) throw new RangeError(`${key} × rate must be an integer.`);
  }
  return o;
}

// Best possible continuous braking after the fixed-CoP delay. At speed v,
// distance d to the edge, max opposing acceleration is ω² min(d, μh).
// Integrate over d to get the squared limiting speed, then invert for |J|.
function limit(edge, delay, model) {
  const {omega,cone,scale} = model;
  if (!cone || !edge) return 0;
  const s = Math.sinh(omega*delay), c = Math.cosh(omega*delay);
  // u = |J|/(mω). Ignoring friction, ξ reaches the edge at u = edge/e^(ωD).
  const upper = edge / (c+s);
  if (upper*c <= cone) return upper*scale;
  let lo = 0, hi = upper;
  for (let i=0; i<52; i++) {
    const u = (lo+hi)/2, x = u*s, d = edge-x, a = Math.min(d,cone);
    if (x <= cone && (u*c)**2 <= a*(2*d-a)) lo = u;
    else hi = u;
  }
  return lo*scale;
}

function simulate(o, model, feedback) {
  const {omega,lo,hi,cone,weight,scale} = model;
  const {impulse,rate,delay,gain,height,duration} = o;
  const last = Math.round(duration*rate), activate = Math.round(delay*rate);
  const dt = 1/rate, c = Math.cosh(omega*dt), s = Math.sinh(omega*dt);
  const growth = Math.exp(omega*dt);
  const samples = [];
  const result = {samples,status:'hold',reason:null,failureTime:null,recoveryTime:null,
    peakDisplacement:0,peakTorque:0,peakMu:0};
  // Divergent and convergent coordinates ξ=x+v/ω, η=x−v/ω. Their exact
  // flows at constant p multiply the offsets from p by exp(±ωΔ).
  const initial = impulse/scale;
  let xi = initial, eta = -xi, cop = null, mode = null, lastOutside = -1;
  function record(t) {
    const x = (xi+eta)/2, v = omega*(xi-eta)/2;
    samples.push({t,x,v,xi,cop,mode});
    result.peakDisplacement = Math.max(result.peakDisplacement,Math.abs(x));
    if (cop !== null) {
      result.peakTorque = Math.max(result.peakTorque,Math.abs(cop)*weight);
      result.peakMu = Math.max(result.peakMu,Math.abs(x-cop)/height);
    }
  }
  function failed(reason,t) {
    result.status = 'fail'; result.reason = reason; result.failureTime = t;
    // No outgoing command or contact witness at the failure event.
    cop = null; mode = null; record(t);
    return result;
  }
  if (xi < lo-eps || xi > hi+eps) return failed('capture',0);
  for (let k=0; k<=last; k++) {
    // At activation a round-off error on the separatrix would grow exponentially.
    if (feedback && k === activate) {
      if (Math.abs(xi-hi) <= 4*Number.EPSILON*hi) xi = hi;
      if (Math.abs(xi-lo) <= -4*Number.EPSILON*lo) xi = lo;
    }
    const x = (xi+eta)/2, v = omega*(xi-eta)/2;
    if (Math.abs(x)>thresholds.position || Math.abs(v)>thresholds.speed) lastOutside = k;
    if (k === last) {
      record(duration); // left-limit command; no extra control period
      break;
    }
    if (feedback && k >= activate) {
      // |x−p| is convex on each constant-p arc. Enforce both endpoints,
      // including x'−p = c(x−p) + s v/ω. Never clamp the resulting force.
      const center = x + s*v/(omega*c);
      const a = Math.max(lo,x-cone,center-cone/c), b = Math.min(hi,x+cone,center+cone/c);
      if (a>b+eps) return failed('friction',k/rate);
      const desired = (1+gain)*xi;
      cop = Math.max(a,Math.min(b,desired));
      mode = cop === desired ? 'feedback' : cop === lo || cop === hi ? 'edge' : 'friction';
    } else {
      cop = 0; mode = 'fixed';
    }
    let nextXi, nextEta;
    if (mode === 'fixed') {
      const stretch = Math.exp(omega*((k+1)/rate));
      nextXi = initial*stretch; nextEta = -initial/stretch;
    } else {
      nextXi = cop + (xi-cop)*growth; nextEta = cop + (eta-cop)/growth;
    }
    const endX = (nextXi+nextEta)/2;
    const outside = nextXi < lo-eps || nextXi > hi+eps;
    // The undriven period always starts at x=0, v=J/m, p=0. Its first
    // friction crossing is analytic. ξ is monotone on every held segment.
    const slip = mode === 'fixed' && Math.abs(endX) > cone+eps;
    if (outside || slip) {
      const edge = nextXi > hi ? hi : lo;
      const captureTime = !outside ? Infinity : xi <= lo || xi >= hi ? k/rate :
        k/rate + Math.log((edge-cop)/(xi-cop))/omega;
      const slipTime = slip ? Math.asinh(cone*scale/Math.abs(impulse))/omega : Infinity;
      const t = Math.max(k/rate,Math.min(captureTime,slipTime));
      if (t > k/rate) record(k/rate);
      const factor = Math.exp(omega*(t-k/rate));
      xi = cop + (xi-cop)*factor; eta = cop + (eta-cop)/factor;
      result.peakMu = Math.max(result.peakMu,Math.abs((xi+eta)/2-cop)/height);
      return failed(slipTime < captureTime ? 'friction' : 'capture',t);
    }
    record(k/rate);
    result.peakMu = Math.max(result.peakMu,Math.abs(endX-cop)/height);
    xi = nextXi; eta = nextEta;
  }
  const first = lastOutside+1;
  if (lastOutside >= 0 && last-first >= thresholds.dwell*rate) {
    result.status = 'recovered'; result.recoveryTime = first/rate;
  }
  return result;
}

export function run(settings = {}) {
  const options = resolve(settings);
  const {height,mass,sole,torque,mu,delay,impulse,rate,duration} = options;
  const omega = Math.sqrt(9.81/height), weight = mass*9.81, arm = torque/weight;
  const model = {omega,weight,scale:mass*omega,cone:mu*height,
    lo:-Math.min(sole/3,arm),hi:Math.min(2*sole/3,arm)};
  const backward = -limit(-model.lo,delay,model), forward = limit(model.hi,delay,model);
  const bound = {backward,forward,inside:impulse >= backward-eps && impulse <= forward+eps};
  return {options,model,bound,frames:Math.round(rate*duration)+1,
    fixed:simulate(options,model,false),feedback:simulate(options,model,true)};
}
