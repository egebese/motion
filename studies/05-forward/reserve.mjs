import {Hold} from '../02-load/statics.mjs';
import {sample} from '../02-load/study.mjs';
import {inverseDynamics} from '../03-repair/inertia.mjs';
import {railPlanes} from '../03-repair/acceleration.mjs';
import {separate} from '../03-repair/carriage.mjs';
import {fit} from '../03-repair/curve.mjs';

// A wrench just inside the 2% or motor boundary can fail under arbitrarily
// small contact compliance. Ask the feedforward controller for headroom;
// the plant and the reference against which it is scored do not change.
export function reserve(rows,options) {
  const hold=new Hold();
  const guard={...options,mu:options.mu*.94,strength:options.strength*.98,sole:options.sole*.98};
  const loads=rows.map(({push,payload})=>({...guard,push,payload}));
  const zero=rows.map(({pose,push,payload},i)=>{
    const {carriage,...pelvis}=pose;
    return {...sample(pelvis,true,loads[i],hold),push,payload};
  });
  const target=rows.map(s=>s.pose.carriage), n=rows.length;
  const faces=[],cuts=[];
  for (let t=1;t<n-1;t++) {
    const p=railPlanes(zero,t,loads[t],hold);
    // First two halfspaces bound normal share: ±n against .02 N, .98 N.
    // The total normal N is independent of rail position and acceleration.
    p[0][3]*=.034/.02;
    p[1][3]*=.966/.98;
    faces[t]=p; cuts[t]=[];
  }
  const bands={low:target.map(x=>Math.max(-.18,x-.007)),high:target.map(x=>Math.min(.18,x+.007)),
    speed:.75/60,scale:3600,accel:5,cuts};
  // The actual start is shared. Do not start the motor with an artificial
  // position error. Leave only numerical slack for the interior-point fit.
  bands.low[0]=Math.max(bands.low[0],target[0]-1e-10);
  bands.high[0]=Math.min(bands.high[0],target[0]+1e-10);
  let u=target;
  for (let pass=0;pass<6;pass++) {
    let changed=false;
    for (let t=1;t<n-1;t++) {
      const a=3600*(u[t-1]-2*u[t]+u[t+1]);
      const cut=separate(faces[t],u[t],a);
      if (!cut) continue;
      const [x,y,z]=cut,length=Math.hypot(x,y);
      if (length<1e-10) continue;
      const limit=z/length-.00001;
      if (cuts[t].some(c=>Math.abs(c[0]-x/length)<1e-9 && Math.abs(c[1]-y/length)<1e-9 && c[2]<=limit+1e-9)) continue;
      cuts[t].push([x/length,y/length,limit]);
      changed=true;
    }
    if (!changed) break;
    u=fit(bands,target,null,.007);
  }
  if (u===target) return null;
  for (let t=0;t<n;t++) {
    if (u[t]<bands.low[t]-1e-10 || u[t]>bands.high[t]+1e-10 ||
        (t && Math.abs(u[t]-u[t-1])*60>.75+1e-7) ||
        (t>1 && Math.abs(u[t]-2*u[t-1]+u[t-2])*3600>5+1e-7)) return null;
  }
  const candidate=rows.map(({pose,push,payload},i)=>({
    ...sample({...pose,carriage:u[i]},true,{...options,push,payload},hold),push,payload
  }));
  if (candidate.some(s=>s.status!=='ok')) return null;
  const states=inverseDynamics(candidate,options);
  if (states.some(s=>s.status!=='ok' && s.status!=='unknown')) return null;
  return {candidate,states};
}
