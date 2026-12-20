// Local inverse dynamics in the variables (rear normal, rear shear, height
// acceleration). Contact forces are normalized by *gravity*, not by a variable
// resultant. Projecting the interval for the rear moment leaves 3D halfspaces.
import {Hold,limits} from '../02-load/statics.mjs';
import {momentum} from './inertia.mjs';

// A violated halfspace moves the optimum onto its boundary. Eliminate its
// larger horizontal coefficient; remaining inequalities bound s above/below
// by affine functions of u. Pairing every lower and upper projects s out.
function extreme(faces,lo,hi,maximum) {
  let u = maximum ? hi : lo, n = 0, t = 0;
  const lower = [], upper = [];
  for (let i=0; i<faces.length; i++) {
    const [a,b,c,d] = faces[i];
    if (a*n+b*t+c*u+d <= 1e-12) continue;
    const x = Math.abs(a) >= Math.abs(b), k = x ? a : b;
    const v = (x ? b : a)/k, w = c/k, q = d/k;
    let l = lo, h = hi;
    lower.length = upper.length = 0;
    for (let j=0; j<i; j++) {
      const p = faces[j], r = x ? p[0] : p[1];
      const A = (x ? p[1] : p[0])-r*v, B = p[2]-r*w, C = p[3]-r*q;
      if (Math.abs(A) < 1e-12) {
        if (B>1e-13) h = Math.min(h,-C/B);
        else if (B< -1e-13) l = Math.max(l,-C/B);
        else if (C>1e-11) return null;
      } else (A<0 ? lower : upper).push([-B/A,-C/A]);
    }
    for (const lfn of lower) for (const ufn of upper) {
      const slope = lfn[0]-ufn[0], rhs = ufn[1]-lfn[1];
      if (slope>1e-13) h = Math.min(h,rhs/slope);
      else if (slope< -1e-13) l = Math.max(l,rhs/slope);
      else if (rhs < -1e-11) return null;
    }
    if (l > h+1e-9) return null;
    u = maximum ? h : l;
    let s = 0;
    for (const p of lower) s = Math.max(s,p[0]*u+p[1]);
    for (const p of upper) s = Math.min(s,p[0]*u+p[1]);
    const eliminated = -v*s-w*u-q;
    n = x ? eliminated : s; t = x ? s : eliminated;
  }
  return u;
}

export function project(planes,limit) {
  let lo = -limit, hi = limit;
  const faces = [];
  for (const p of planes) {
    if (Math.abs(p[0])+Math.abs(p[1]) > 1e-12) faces.push(p);
    else if (p[2] > 1e-13) hi = Math.min(hi,-p[3]/p[2]);
    else if (p[2] < -1e-13) lo = Math.max(lo,-p[3]/p[2]);
    else if (p[3] > 1e-11) return null;
  }
  if (lo>hi+1e-9) return null;
  const min = extreme(faces,lo,hi,false);
  if (min===null) return null;
  const max = extreme(faces,lo,hi,true);
  return max===null || min>max+1e-9 ? null : [min,max];
}

const torque = [limits.ankle,limits.knee,limits.hip];
const joints = ['ankle','knee','hip'];
// Add the rates of distal and whole-body momentum to the static moment bounds.
// This also works for an inadmissible linearization point (e.g. negative N).
export function offsets(row,model,rate) {
  const [d,r] = row.pose.front.target;
  const normal = rate.fy/model.weight, shear = rate.fx/model.weight;
  const base = (rate.moment - d*rate.fy + r*rate.fx)/model.weight;
  const shift = [0,base];
  for (const joint of joints) shift.push(rate.rear[joint]/model.weight);
  for (const joint of joints) {
    const [x,y] = row.pose.front[joint];
    shift.push(base + (d-x)*normal + (y-r)*shear - rate.front[joint]/model.weight);
  }
  return {normal,shear,shift};
}

// At fixed h and velocity, take the local derivative of the actual centered
// finite differences, not a resampled or smoothed estimate of acceleration.
export function accelerationWindow(ctx,rows,t,hold = new Hold()) {
  const prev = rows[t-1], row = rows[t], next = rows[t+1];
  const {rate,loads,at,g} = ctx, load = loads[t];
  const limit = 2*g.speed*rate**2;
  if (prev.payload!==row.payload || row.payload!==next.payload) return [-limit,limit];
  hold.prepare(row,load);
  const h = row.pose.height;
  const current = (prev.pose.height+next.pose.height-2*h)*rate**2;
  const evalRate = (a,b) => offsets(row,hold,momentum(a,row,b,load.mass,load.offset,rate));
  const p = evalRate(prev,next);
  const du = .000002;
  function perturb(s,j) {
    const height = s.pose.height;
    const delta = height+du < g.high[j] ? du : -du;
    return [{pose:at(j,height+delta)},delta];
  }
  const [left,dl] = perturb(prev,t-1), [right,dr] = perturb(next,t+1);
  const before = evalRate(left,next), after = evalRate(prev,right);
  const slope = (x,y,z) => ((x-y)/dl + (z-y)/dr)/ (2*rate**2);
  const derivative = {
    normal:slope(before.normal,p.normal,after.normal),
    shear:slope(before.shear,p.shear,after.shear),
    shift:p.shift.map((v,i)=>slope(before.shift[i],v,after.shift[i])),
  };
  return project(planes(hold,load,p,derivative,current),limit);
}

// Each row means a*n + b*t + c*acceleration + d + e*rail_position <= 0.
// The last term is zero for a rigid torso. A carriage changes the whole-body
// moment, never a leg's distal inertia or a joint limit.
export function planes(hold,load,p,derivative,current,position=0) {
  const N = 1+p.normal, T = p.shear - hold.p, mu = load.mu;
  const {normal:dN,shear:dT,shift:velocity} = derivative;
  // Use acceleration *change* for the local linear model, then shift the
  // intercept back to absolute acceleration in normalized leg lengths/s².
  const faces = [];
  const cut = (a,b,c,d,e=0) => faces.push([a,b,c,d-current*c,e]);
  cut(-1,0,.02*dN,.02*N); cut(1,0,-.98*dN,-.98*N);
  for (const sign of [-1,1]) {
    cut(-mu,sign,0,0);
    cut(mu,-sign,sign*dT-mu*dN,sign*T-mu*N);
  }
  const heel = load.sole/3;
  const low = [], high = [];
  for (let i=0;i<8;i++) {
    const half = i<2 ? 0 : load.strength*torque[(i-2)%3]/hold.weight;
    const a = hold.lower[i], b = hold.upper[i];
    low.push([a[0],a[1],velocity[i]-(i===1?2*heel*dN:0),a[2]+p.shift[i]-(i===1?2*heel*p.normal:0)-half]);
    high.push([b[0],b[1],velocity[i]+(i===1?heel*dN:0),b[2]+p.shift[i]+(i===1?heel*p.normal:0)+half]);
  }
  for (let i=0;i<8;i++) for (let j=0;j<8;j++) if (i!==j) {
    const a=low[i], b=high[j];
    const front = k => k===1 || k>=5 ? 1 : 0;
    cut(a[0]-b[0],a[1]-b[1],a[2]-b[2],a[3]-b[3],position*(front(i)-front(j)));
  }
  return faces;
}

const zero={normal:0,shear:0,shift:[0,0,0,0,0,0,0,0]};

// With a prismatic waist and prescribed leg trajectory the problem is affine
// in both offset and acceleration. No small-angle approximation is involved.
export function railRange(row,load,hold,travel) {
  hold.prepare(row,load);
  const k=(.7*load.mass+load.payload)/(load.mass+load.payload);
  const offset={normal:0,shear:0,shift:[0,k,0,0,0,k,k,k]};
  return project(planes(hold,load,zero,offset,0),travel);
}

export function railPlanes(rows,t,load,hold) {
  const p=rows[t-1], row=rows[t], q=rows[t+1];
  if (p.payload!==row.payload || row.payload!==q.payload) return [];
  hold.prepare(row,load);
  const rate=momentum(p,row,q,load.mass,load.offset,60);
  const y=row.pose.hip[1], ay=(p.pose.hip[1]-2*y+q.pose.hip[1])*3600;
  const upper=.7*load.mass, moving=upper+load.payload;
  const position=moving*(9.81+ay)/hold.weight;
  const gain=offsets(row,hold,{fx:moving,fy:0,
    moment:-upper*(y+.27)-load.payload*(y+.24),rear:zeroJoints,front:zeroJoints});
  return planes(hold,load,offsets(row,hold,rate),gain,0,position);
}
const zeroJoints={ankle:0,knee:0,hip:0};
