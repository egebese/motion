// Audit realized landmarks and reactions directly in world units. This code
// deliberately does not invoke IK, the contact polygon or the path optimizer.
import {limits} from '../studies/02-load/statics.mjs';

const sides = ['rear','front'];
const length = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
const midpoint = (a,b) => (a[0]+b[0])/2;

export function audit(result) {
  const {repaired,baseline,options:o,rig,fps,frames} = result;
  if (!repaired || !baseline || frames !== 121 || fps !== 60 || repaired.length !== frames || baseline.length !== frames) {
    throw new Error('Expected two complete 121-sample paths at 60 Hz.');
  }
  let t = 0;
  const errors = {};
  function bound(key,value,ceiling = 1e-7) {
    if (!Number.isFinite(value) || value > ceiling) throw new Error(`Frame ${t}, ${key}: ${value} > ${ceiling}`);
    errors[key] = Math.max(errors[key] ?? 0,value);
  }
  const L = rig.thigh + rig.shin;
  const carriage = o.objective === 'carriage';
  const heights = [];
  let editSq = 0, accelSq = 0, jerkSq = 0, slide = 0, totalSq = 0;
  for (; t < frames; t++) {
    const {pose,loads,status,push,payload} = repaired[t];
    if (status !== 'ok' || !loads) throw new Error(`Frame ${t}, unsolved hold`);
    let force = o.push, cargo = o.payload;
    for (const e of o.events) if (e.from <= t && e.to >= t) { force += e.push; cargo += e.payload; }
    bound('loadError',Math.max(Math.abs(force-push),Math.abs(cargo-payload)));
    const [x,y,z] = pose.hip;
    const u = carriage ? pose.carriage : 0;
    if (carriage) {
      if (!Number.isFinite(u)) throw new Error(`Frame ${t}, missing or invalid carriage`);
      bound('carriageM',Math.abs(u),.18+1e-7);
      if (t) bound('carriageRateMps',Math.abs(u-repaired[t-1].pose.carriage)*fps,.75+1e-7);
      if (t >= 2) {
        const second = u-2*repaired[t-1].pose.carriage+repaired[t-2].pose.carriage;
        bound('carriageAccelMps2',Math.abs(second)*fps**2,5+1e-7);
      }
    } else if (pose.carriage !== undefined && pose.carriage !== 0) {
      throw new Error(`Frame ${t}, carriage displacement requires the carriage objective`);
    }
    const w = 9.81*o.mass, all = w + cargo*9.81;
    const phase = .5 - .32*Math.cos(Math.PI*t/fps);
    bound('rootXmm',1000*Math.hypot(x-o.stride*phase,z));
    const h = (y-o.rise*phase)/L;
    bound('rootHeightError',Math.abs(h-pose.height));
    bound('edit',Math.abs(h-baseline[t].pose.height),o.budget + 1e-10);
    const dy = y-baseline[t].pose.hip[1];
    editSq += dy*dy;
    if (t) bound('speedExcess',Math.abs(h-heights[t-1])*fps - rig.rate);
    heights.push(h);
    if (t >= 2) accelSq += ((y-2*repaired[t-1].pose.hip[1]+repaired[t-2].pose.hip[1])*fps**2)**2;
    if (t >= 3) jerkSq += ((y-3*repaired[t-1].pose.hip[1]+3*repaired[t-2].pose.hip[1]-repaired[t-3].pose.hip[1])*fps**3)**2;
    let fx = force, fy = -all;
    let moment = -force*(y+.36) - w*.7*(x+u) - cargo*9.81*(x+u+o.offset);
    for (const side of sides) {
      const front = side === 'front';
      const {normal,shear,cop,torques} = loads[side];
      const leg = pose[side];
      const {hip,knee,ankle} = leg;
      const target = front ? [o.stride,o.rise,.1] : [0,0,-.1];
      bound('hipOffsetMm',1000*length(hip,[x,y,target[2]]));
      bound('planeMm',1000*Math.abs(knee[2]-target[2]));
      bound('boneMm',1000*Math.max(Math.abs(length(hip,knee)-rig.thigh),Math.abs(length(knee,ankle)-rig.shin)));
      bound('contactMm',1000*length(ankle,target));
      if (t) slide += Math.abs(ankle[0]-repaired[t-1].pose[side].ankle[0]);
      const thigh = Math.atan2(knee[1]-hip[1],knee[0]-hip[0]);
      const shin = Math.atan2(ankle[1]-knee[1],ankle[0]-knee[0]);
      const flex = Math.atan2(Math.sin(thigh-shin),Math.cos(thigh-shin))*180/Math.PI;
      const tilt = Math.abs(Math.atan2(knee[0]-ankle[0],knee[1]-ankle[1]))*180/Math.PI;
      bound('angleExcessDeg',Math.max(tilt-o.ankleRange,rig.kneeMin-flex,flex-rig.kneeMax));
      bound('normalDeficitN',.02*all-normal);
      bound('frictionExcessN',Math.abs(shear)-o.mu*normal);
      bound('soleExcessMm',1000*Math.max(-o.sole/3-cop,cop-2*o.sole/3));
      const contactX = ankle[0]+cop;
      const sx = midpoint(knee,ankle), tx = midpoint(hip,knee);
      fx += shear; fy += normal;
      moment += normal*contactX-shear*ankle[1] - w*(.05*sx+.1*tx);
      for (const [j,limit] of Object.entries(limits)) {
        const [jx,jy] = leg[j];
        let torque = (contactX-jx)*normal-(ankle[1]-jy)*shear;
        if (j !== 'ankle') torque -= .05*w*(sx-jx);
        if (j === 'hip') torque -= .1*w*(tx-jx);
        bound('torqueResidualNm',Math.abs(torques[j]-torque));
        bound('maxUtilization',Math.abs(torque)/(o.strength*limit),1+1e-8);
        totalSq += (torque/limit)**2;
      }
    }
    bound('forceResidualN',Math.hypot(fx,fy));
    bound('momentResidualNm',Math.abs(moment));
  }
  return {...errors,slideMm:1000*slide,rmsEditMm:1000*Math.sqrt(editSq/frames),
    rmsAccel:Math.sqrt(accelSq/(frames-2)),rmsJerk:Math.sqrt(jerkSq/(frames-3)),rmsEffort:Math.sqrt(totalSq/(6*frames))};
}
