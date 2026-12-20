import {Hold} from '../02-load/statics.mjs';
import {project,railRange,railPlanes} from './acceleration.mjs';
import {momentum} from './inertia.mjs';
import {fit} from './curve.mjs';

// A separate synthetic anatomy, not extra authority for the original rig.
// The hip is still driven by the original clock and geometry. An ideal
// prismatic waist carries the non-rotating upper body and the payload.
const travel=.18, speed=.75/60, accel=5, scale=60**2;

// Separate the proposed position and acceleration from the contact polytope.
// Eliminate t between opposite shear bounds, then n between opposite normal
// bounds. Keep the two original coefficients in every linear combination.
// A contradiction gives a globally valid supporting line for this leg path.
export function separate(faces,u,a) {
  const pos=[],neg=[];
  let l=-Infinity,h=Infinity,lower,upper,worst=0,cut=null;
  function bound(n,c,d,e) {
    const value=c*a+d+e*u;
    if (Math.abs(n)<1e-12) {
      if (value>1e-11 && value>worst) {worst=value;cut=[e,c,-d];}
      return;
    }
    const q=-value/n;
    if (n>0 && q<h) {h=q;upper=[e/n,c/n,-d/n];}
    if (n<0 && q>l) {l=q;lower=[-e/n,-c/n,d/n];}
  }
  for (const [n,t,c,d,e] of faces) {
    if (Math.abs(t)<1e-12) {
      bound(n,c,d,e);
      continue;
    }
    const w=1/Math.abs(t);
    for (const f of t>0?neg:pos) {
      bound(n*w+f[0],c*w+f[1],d*w+f[2],e*w+f[3]);
    }
    (t>0?pos:neg).push([n*w,c*w,d*w,e*w]);
  }
  if (l>h+1e-11 && l-h>worst) return upper.map((v,i)=>v+lower[i]);
  return cut;
}

function close(bands) {
  const {low,high,speed}=bands;
  for (const dir of [1,-1]) {
    for (let i=dir===1 ? 1 : low.length-2;i>=0 && i<low.length;i+=dir) {
      low[i]=Math.max(low[i],low[i-dir]-speed);
      high[i]=Math.min(high[i],high[i-dir]+speed);
      if (low[i]>high[i]+1e-11) return false;
    }
  }
  return true;
}

export function constrainLegs(result,ctx) {
  const {frames,baseline,options}=result, {g}=ctx;
  const low=new Float64Array(frames),high=new Float64Array(frames);
  for (let i=0;i<frames;i++) {
    const center=baseline[i].pose.height;
    low[i]=Math.max(center-options.budget,g.low[i]);
    high[i]=Math.min(center+options.budget,g.high[i]);
    // Avoid crossing the ankle stop when smoothing, even without a rigid
    // static solution. Only the exact pose check may ultimately accept it.
    const ok=h=>ctx.evaluate(i,h,h).status!=='ankle';
    if (!ok(low[i])) {
      if (!ok(high[i])) return null;
      let lo=low[i],hi=high[i];
      for (let j=0;j<20;j++) {
        const mid=(lo+hi)/2;
        if (ok(mid)) hi=mid; else lo=mid;
      }
      low[i]=hi;
    }
  }
  const bands={low,high,speed:g.speed,scale};
  return close(bands) ? bands : null;
}

function solvePath(heights,ctx,consider,hold) {
  const n=heights.length, rows=[], low=[], high=[],cuts=[],faces=[];
  for (let i=0;i<n;i++) {
    const row=ctx.evaluate(i,heights[i],heights[i-1]);
    if (row.status==='ankle' || row.pose.error>1e-8 || row.pose.rateError>1e-8) return;
    const range=railRange(row,ctx.loads[i],hold,travel);
    if (!range) return;
    const pad=Math.min(2e-6,(range[1]-range[0])*.1);
    low.push(range[0]+pad); high.push(range[1]-pad); rows.push(row);
  }
  const rail={low,high,speed,scale,accel:accel-1e-5,cuts};
  if (!close(rail)) return;
  const target=new Float64Array(n);
  for (let i=1;i<n-1;i++) {
    cuts[i]=[];
    faces[i]=railPlanes(rows,i,ctx.loads[i],hold);
    // Do not spend the acceleration budget chasing a tick that cannot
    // pass even when each inequality chooses its own favorable position.
    const relaxed=faces[i].map(([n,t,c,d,e])=>[n,t,c,d+Math.min(e*low[i],e*high[i])]);
    if (!project(relaxed,accel)) faces[i]=[];
  }
  for (let pass=0;pass<9;pass++) {
    const u=fit(rail,target,null,.00001);
    let changed=false, valid=true;
    for (let t=1;t<n-1;t++) {
      const a=scale*(u[t-1]-2*u[t]+u[t+1]);
      if (Math.abs(a)>accel+1e-8) valid=false;
      const cut=separate(faces[t],u[t],a);
      if (!cut) continue;
      const [x,y,z]=cut, length=Math.hypot(x,y);
      if (length<1e-11) continue;
      const limit=z/length-.00005;
      if (cuts[t].some(c=>Math.abs(c[0]-x/length)<1e-9 && Math.abs(c[1]-y/length)<1e-9 && c[2]<=limit+1e-9)) continue;
      cuts[t].push([x/length,y/length,limit]);
      changed=true;
    }
    if (valid && consider(heights,u)) return;
    if (!changed) break;
  }
}

export function carriage(result,ctx,consider) {
  const bands=constrainLegs(result,ctx);
  if (!bands) return;
  const hold=new Hold();
  const requested=result.baseline.map(s=>s.pose.height);
  const targets=result.options.budget ? [requested,bands.high,bands.low] : [requested];
  for (const target of targets) {
    let success=false;
    solvePath(fit(bands,target),ctx,(h,u)=>success=consider(h,u),hold);
    if (success) return;
  }
}

// When edits are forbidden the leg trajectory is fixed. Eliminate rail
// acceleration via T = sum(m ax) - push and |T| <= mu*N. Bound rail offset
// independently at this tick, ignoring servo limits, torques and the 2% floor.
// A residual gap in Nm therefore rules out even this relaxed moving contact.
export function excludeFixedRail({baseline,options:o,movement}) {
  if (o.objective!=='carriage' || o.budget!==0 || !movement?.statuses) return null;
  for (let t=1;t<baseline.length-1;t++) {
    if (['unknown','ok'].includes(movement.statuses[t])) continue;
    const prev=baseline[t-1],row=baseline[t],next=baseline[t+1];
    const p=momentum(prev,row,next,o.mass,o.offset,60);
    const y=row.pose.hip[1], upper=.7*o.mass, cargo=row.payload;
    const weight=(o.mass+cargo)*9.81, normal=weight+p.fy;
    if (normal<=0) continue;
    const arm=y+(.27*upper+.24*cargo)/(upper+cargo);
    const center=weight*row.com[0]+(y+.36)*row.push+p.moment+arm*(p.fx-row.push);
    const ay=(prev.pose.hip[1]-2*y+next.pose.hip[1])*3600;
    const radius=arm*o.mu*normal+travel*Math.abs((upper+cargo)*(9.81+ay));
    const maxGround=normal*(o.stride+2*o.sole/3+o.rise*o.mu);
    const minGround=-normal*(o.sole/3+o.rise*o.mu);
    const gapNm=Math.max(center-radius-maxGround,minGround-center-radius);
    if (gapNm>1e-6) return {frame:t,reason:'moment',gapNm};
  }
  return null;
}
