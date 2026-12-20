import {limits} from '../02-load/statics.mjs';
import {inverseDynamics} from '../03-repair/inertia.mjs';
import {railLimit} from './model.mjs';
import {reserve} from './reserve.mjs';

// A down-pointing rod has zero joint angle. The right-handed knee angle is
// negative for the bend branch selected in Study 01. Feet start horizontal.
const angle=(a,b)=>Math.atan2(b[0]-a[0],a[1]-b[1]);
function angles({hip,knee,ankle}) {
  const a=angle(hip,knee), b=angle(knee,ankle);
  return [a,b-a,-b];
}
export function coordinates(pose,rail) {
  const q=[pose.hip[0],pose.hip[1],0];
  if (rail) q.push(pose.carriage);
  return q.concat(angles(pose.rear),angles(pose.front));
}

// Both trials start with the same tangent velocity. Estimate the hip tangent
// from the first three frames. Solve J v = 0 for each contacting foot rather
// than injecting velocity into the soles by independently differencing angles.
function tangent(q,rig,rail) {
  const v=q[0].map((x,i)=>30*(4*q[1][i]-q[2][i]-3*x));
  for (let j=rail?4:3;j<v.length;j+=3) {
    const a=q[0][j], b=a+q[0][j+1];
    const det=Math.sin(b-a);
    const da=(Math.cos(b)*v[1]-Math.sin(b)*v[0])/(rig.thigh*det);
    const db=(Math.sin(a)*v[0]-Math.cos(a)*v[1])/(rig.shin*det);
    v[j]=da; v[j+1]=db-da; v[j+2]=-db;
  }
  return v;
}

function commands(states,q,rows,rail,o,bias) {
  const ff=states.map(({loads},t)=>{
    if (!loads) return null;
    const command=[0,0,0];
    if (rail) {
      const x=i=>q[i][0]+q[i][3]+(bias?bias[i]:0);
      command.push((.7*o.mass+rows[t].payload)*3600*(x(t-1)-2*x(t)+x(t+1))-rows[t].push);
    }
    for (const {torques} of [loads.rear,loads.front]) {
      // Study 03 reports the moment acting on the proximal body. A motor
      // command acts on the distal child, hence the opposite sign.
      command.push(-torques.hip,-torques.knee,-torques.ankle);
    }
    return command;
  });
  // Endpoint inverse dynamics are unknown, not zero. Use zero-order hold
  // on the nearest interior command, and measure the resulting transient.
  ff[0]=ff[1]; ff[ff.length-1]=ff[ff.length-2];
  return ff;
}

export function plan(result,estimate=null) {
  const {options:o,rig,repaired:rows}=result;
  const rail=o.objective==='carriage';
  const margin=rail && !estimate && reserve(rows,o);
  const q=rows.map(({pose})=>coordinates(pose,rail));
  const bias=margin ? margin.candidate.map((s,i)=>s.pose.carriage-q[i][3]) : null;
  const raw=commands(estimate ?? inverseDynamics(rows,o),q,rows,rail,o,null);
  const ff=margin ? commands(margin.states,q,rows,rail,o,bias) : raw;
  const velocity=q.map((p,t)=>p.map((x,j)=>{
    const a=Math.max(0,t-1),b=Math.min(q.length-1,t+1);
    return 60*(q[b][j]-q[a][j])/(b-a);
  }));
  velocity[0]=tangent(q,rig,rail);
  const cap=[0,0,0],kp=[0,0,0],kd=[0,0,0];
  if (rail) { cap.push(railLimit); kp.push(12000); kd.push(600); }
  for (let i=0;i<2;i++) {
    cap.push(limits.hip*o.strength,limits.knee*o.strength,limits.ankle*o.strength);
    kp.push(1440,1140,450); kd.push(66.5,45.5,10.5);
  }
  return {rail,q,velocity,ff,raw,cap,kp,kd,rows,rig,o,bias};
}

const jointNames=['hip','knee','ankle'];
// Cubic Hermite target with a continuous first derivative. Its subframe
// actuator targets are not an intervention in the physics state.
export function drive(path,t,f,q,v,applied,desired,feedforward,transfer) {
  const {rail,q:positions,velocity,ff,cap,kp,kd,rows}=path;
  const next=Math.min(t+1,rows.length-1);
  const a=positions[t],b=positions[next],va=velocity[t],vb=velocity[next];
  const h=f*f*(3-2*f),dh=6*f*(1-f)*60;
  const h0=f*(1-f)**2/60,h1=f*f*(f-1)/60,dh0=1-4*f+3*f*f,dh1=3*f*f-2*f;
  const firstLeg=rail?4:3;
  // Internal vertical force pair (+F, -F) through the same horizontal
  // coordinate. Bias its line of action toward the loaded foot, distributing
  // the compensating moment 3:1. Joint limits still clip the resulting drive.
  const line=path.o.stride*(transfer>0 ? .75 : .25);
  for (let j=0;j<q.length;j++) {
    const delta=b[j]-a[j];
    desired[j]=a[j]+delta*h+h0*va[j]+h1*vb[j];
    if (j<3) continue;
    const speed=dh*delta+dh0*va[j]+dh1*vb[j];
    const feed=feedforward ? (1-f)*ff[t][j]+f*ff[next][j] : 0;
    let command=kp[j]*(desired[j]-q[j])+kd[j]*(speed-v[j])+feed;
    if (feedforward && j===3 && path.bias) {
      const u=path.bias;
      command+=kp[j]*((1-f)*u[t]+f*u[next])+kd[j]*60*(u[next]-u[t]);
    }
    if (transfer && j>=firstLeg) {
      const index=j-firstLeg,front=index>=3;
      const leg=rows[t].pose[front?'front':'rear'];
      command+=(front?-transfer:transfer)*(leg[jointNames[index%3]][0]-line);
    }
    applied[j]=Math.min(cap[j],Math.max(-cap[j],command));
  }
}

// Virtual work of a horizontal load at the actual torso site:
// x_site = x + u cos(pitch) - .36 sin(pitch). No root feedback.
export function applyLoad(applied,q,rail,force) {
  applied[0]=force;
  applied[1]=0;
  applied[2]=-force*(.36*Math.cos(q[2])+(rail?q[3]*Math.sin(q[2]):0));
  if (rail) applied[3]+=force*Math.cos(q[2]);
}
