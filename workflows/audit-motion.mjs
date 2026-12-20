// Replay the sampled motion in SI units. Propagate each measured ground wrench
// up its leg; neither the solver's inertia nor its contact search is used.
import {limits} from '../studies/02-load/statics.mjs';
import {resolve, schedule} from '../studies/03-repair/program.mjs';
import {audit} from './audit.mjs';

const sides = ['rear','front'];
const rods = [['ankle','knee','shin',.05],['knee','hip','thigh',.1]];
const failures = new Set(['ankle','liftoff','friction','support','torque']);
const second = (a,b,c) => ((c-b)-(b-a))*60**2;
const upperX = pose => pose.hip[0]+(pose.carriage ?? 0);

// Signed turn from one rod vector to the next, continuous across ±π.
function turn(a,b,c,d) {
  const x = b[0]-a[0], y = b[1]-a[1], u = d[0]-c[0], v = d[1]-c[1];
  return Math.atan2(x*v-y*u,x*u+y*v);
}

function acceleration(a,b,c,d,e,f,i) {
  return second((a[i]+b[i])/2,(c[i]+d[i])/2,(e[i]+f[i])/2);
}

export function auditMotion(result,states) {
  const {repaired:rows,frames,rig} = result;
  if (!Array.isArray(rows) || !Array.isArray(states) || states.length !== frames) {
    throw new Error('Expected a complete repaired path and one moving state per frame.');
  }
  const o = resolve(result.options);
  for (const [key,value] of Object.entries(o.bodies[o.rig])) {
    if (rig[key] !== value) throw new Error(`Wrong selected rig: ${key}`);
  }
  // Every static hold, even one bordering a failed or unknown stencil, must
  // preserve the stance, anatomy, clock, edit and rate constraints.
  audit(result);
  const program = schedule(o,frames);
  const report = {ok:0,unknown:0,failed:0,forceN:0,momentNm:0,torqueNm:0,utilization:0};
  let t = 0;
  function bound(key,value,ceiling = 1e-7) {
    if (!Number.isFinite(value) || value > ceiling) throw new Error(`Frame ${t}, ${key}: ${value} > ${ceiling}`);
  }
  function record(key,value,ceiling) {
    bound(key,value,ceiling);
    report[key] = Math.max(report[key],value);
  }
  function torque(joint,actual,expected) {
    if (!Number.isFinite(actual)) throw new Error(`Frame ${t}, invalid ${joint} torque`);
    record('torqueNm',Math.abs(actual-expected));
    record('utilization',Math.abs(expected)/(limits[joint]*o.strength),1+1e-8);
  }
  for (; t < frames; t++) {
    const {pose,payload,push} = rows[t];
    if (push !== program[t].push || payload !== program[t].payload) throw new Error(`Frame ${t}, wrong load`);
    for (const side of sides) {
      const {target} = pose[side], front = side === 'front';
      if (target[0] !== (front ? o.stride : 0) || target[1] !== (front ? o.rise : 0) || target[2] !== (front ? .1 : -.1)) {
        throw new Error(`Frame ${t}, wrong ${side} stance`);
      }
    }
    const {status,loads} = states[t];
    const unknown = !t || t === frames-1 || payload !== rows[t-1].payload || payload !== rows[t+1].payload;
    if (unknown !== (status === 'unknown')) throw new Error(`Frame ${t}, wrong unknown stencil`);
    if (unknown) { report.unknown++; continue; }
    if (failures.has(status)) { report.failed++; continue; }
    if (status !== 'ok' || !loads) throw new Error(`Frame ${t}, invalid moving state`);

    const prev = rows[t-1].pose, next = rows[t+1].pose;
    const [x,y] = pose.hip;
    const ux = upperX(pose);
    const ax = second(upperX(prev),ux,upperX(next));
    const gy = 9.81 + second(prev.hip[1],y,next.hip[1]);
    const torso = .7*o.mass;
    let required = (torso+payload)*gy;
    let fx = push-(torso+payload)*ax, fy = -required;
    let moment = -(y+.36)*push + torso*((y+.27)*ax-ux*gy) + payload*((y+.24)*ax-(ux+o.offset)*gy);
    for (const side of sides) {
      const {normal,shear,cop,torques} = loads[side];
      if (!Number.isFinite(normal) || normal <= 0 || !Number.isFinite(shear) || !Number.isFinite(cop)) {
        throw new Error(`Frame ${t}, invalid ${side} reaction`);
      }
      bound('frictionExcessN',Math.abs(shear)-o.mu*normal);
      bound('soleExcessMm',1000*Math.max(-o.sole/3-cop,cop-2*o.sole/3));
      let rx = shear, ry = normal, tau = cop*normal;
      torque('ankle',torques.ankle,tau);
      for (const [distal,proximal,length,share] of rods) {
        const a = prev[side][distal], b = prev[side][proximal];
        const c = pose[side][distal], d = pose[side][proximal];
        const e = next[side][distal], f = next[side][proximal];
        const mass = share*o.mass;
        const dx = mass*acceleration(a,b,c,d,e,f,0);
        const dy = mass*(9.81+acceleration(a,b,c,d,e,f,1));
        const alpha = (turn(c,d,e,f)-turn(a,b,c,d))*60**2;
        // Translate the distal wrench to the proximal joint, then subtract
        // the rod's load at its midpoint and its own angular momentum rate.
        tau += (c[0]-d[0])*(ry-dy/2) - (c[1]-d[1])*(rx-dx/2) - mass*rig[length]**2*alpha/12;
        torque(proximal,torques[proximal],tau);
        rx -= dx; ry -= dy; required += dy;
      }
      fx += rx; fy += ry;
      moment += tau + x*ry - y*rx;
    }
    if (!(required > 0)) throw new Error(`Frame ${t}, nonpositive required normal`);
    bound('normalDeficitN',.02*required-Math.min(loads.rear.normal,loads.front.normal));
    record('forceN',Math.hypot(fx,fy));
    record('momentNm',Math.abs(moment));
    report.ok++;
  }
  return report;
}
