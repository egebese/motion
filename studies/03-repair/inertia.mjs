// Diagnostic only. Sampled Newton–Euler equations for two uniform rods per
// leg and a non-rotating torso. No simulator, filtering or time warping.
import {Hold} from '../02-load/statics.mjs';

const angle = (a,b) => Math.atan2(b[1]-a[1],b[0]-a[0]);
const wrap = x => Math.atan2(Math.sin(x),Math.cos(x));
export function momentum(prev,row,next,mass,offset,hz) {
  const p = prev.pose, q = row.pose, r = next.pose;
  const accel = (a,b,c,i) => (a[i]-2*b[i]+c[i])*hz*hz;
  const ax = accel(p.hip,q.hip,r.hip,0), ay = accel(p.hip,q.hip,r.hip,1);
  const {payload} = row;
  const [x,y] = q.hip;
  const upper = .70*mass;
  const body = {fx:(upper+payload)*ax,fy:(upper+payload)*ay,
    moment:upper*(x*ay-(y+.27)*ax) + payload*((x+offset)*ay-(y+.24)*ax)};
  if (q.carriage !== undefined) {
    const horizontal=(p.carriage-2*q.carriage+r.carriage)*hz*hz;
    body.fx+=(upper+payload)*horizontal;
    body.moment+=(upper+payload)*q.carriage*ay - (upper*(y+.27)+payload*(y+.24))*horizontal;
  }
  for (const side of ['rear','front']) {
    const leg = q[side], distal = {ankle:0,knee:0,hip:0};
    const add = (a,b,m) => {
      const A = leg[a], B = leg[b];
      const before = angle(p[side][a],p[side][b]), after = angle(r[side][a],r[side][b]);
      const theta = angle(A,B);
      const alpha = (wrap(after-theta) - wrap(theta-before))*hz*hz;
      const centerForce = i => .5*m*(accel(p[side][a],A,r[side][a],i) + accel(p[side][b],B,r[side][b],i));
      const fx = centerForce(0), fy = centerForce(1);
      const spin = m*((B[0]-A[0])**2 + (B[1]-A[1])**2)/12*alpha;
      const moment = .5*((A[0]+B[0])*fy-(A[1]+B[1])*fx) + spin;
      body.fx += fx; body.fy += fy; body.moment += moment;
      distal.hip += moment - x*fy + y*fx;
      if (a === 'knee') distal.knee += moment - A[0]*fy + A[1]*fx;
    };
    add('hip','knee',.1*mass);
    add('knee','ankle',.05*mass);
    body[side] = distal;
  }
  return body;
}

// Endpoints and stencils spanning a mass change have unknown impulse terms.
// durationScale > 1 is a counterfactual slow playback, never part of repair.
export function inverseDynamics(rows, options, durationScale = 1) {
  if (!Number.isFinite(durationScale) || durationScale <= 0) throw new RangeError('Expected positive duration scale');
  const hold = new Hold();
  const hz = 60/durationScale;
  return rows.map((row,t) => {
    const prev = rows[t-1], next = rows[t+1];
    if (!prev || !next || prev.payload !== row.payload || next.payload !== row.payload) return {status:'unknown'};
    if (row.status === 'ankle') return {status:'ankle'};
    const inertia = momentum(prev,row,next,options.mass,options.offset,hz);
    const normal = (options.mass + row.payload)*9.81 + inertia.fy;
    if (normal <= 0) return {status:'liftoff'};
    if (Math.abs(row.push-inertia.fx) > normal*options.mu + 1e-10) return {status:'friction'};
    hold.prepare(row,{...options,push:row.push,payload:row.payload},inertia);
    if (!hold.contact()) return {status:'support'};
    if (!hold.actuate(options.strength)) return {status:'torque'};
    return {status:'ok',inertia,loads:hold.witness(8)};
  });
}

export function dynamicSummary(rows,options,scale = 1) {
  const outcomes = inverseDynamics(rows,options,scale);
  const counts = {ok:0,unknown:0,ankle:0,liftoff:0,friction:0,support:0,torque:0};
  for (const row of outcomes) counts[row.status]++;
  return counts;
}
