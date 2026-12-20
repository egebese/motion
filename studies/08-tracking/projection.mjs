import {geometry,leg,poseAt} from '../01-sharing/study.mjs';
import {Hold} from '../02-load/statics.mjs';
import {sample} from '../02-load/study.mjs';
import {schedule} from '../03-repair/program.mjs';
import {momentum} from '../03-repair/inertia.mjs';
import {offsets,planes,project,railPlanes} from '../03-repair/acceleration.mjs';
import {fit} from '../03-repair/curve.mjs';
import {constrainLegs,separate} from '../03-repair/carriage.mjs';
import {coordinates,plan} from '../05-forward/drive.mjs';

const hz=60, scale=hz*hz;
const clip=(x,l,h)=>Math.max(l,Math.min(x,h));
const second=(a,b,c)=>(a-2*b+c)*scale;

// The command can lean and move inside a narrow tracking tube. Only the motor
// angles are sent to the tracker: no generalized force on x, y or pitch.
function displaced(row,g,x,lean) {
  const {pose}=row, px=pose.hip[0]+x, y=pose.hip[1];
  const rear=leg(g,px,y,g.rear), front=leg(g,px,y,g.front);
  return {pose:{...pose,hip:[px,y,0],rear,front,pitch:-lean*x},payload:row.payload};
}

// The Study 03 momentum routine assumes an upright trunk. Add the change
// from rotating each upper COM and the angular acceleration about its COM.
function rates(prev,row,next,o) {
  const p=prev.pose,q=row.pose,r=next.pose;
  const rate=momentum(prev,row,next,o.mass,o.offset,hz);
  const ax=second(p.hip[0]+(p.carriage??0),q.hip[0]+(q.carriage??0),r.hip[0]+(r.carriage??0));
  const ay=second(p.hip[1],q.hip[1],r.hip[1]);
  const alpha=second(p.pitch,q.pitch,r.pitch);
  const sx=(a,x,y)=>((a.carriage??0)+x)*(Math.cos(a.pitch)-1)-y*Math.sin(a.pitch);
  const sy=(a,x,y)=>((a.carriage??0)+x)*Math.sin(a.pitch)+y*(Math.cos(a.pitch)-1);
  function rotate(m,x,y,inertia) {
    const dx=sx(q,x,y),dy=sy(q,x,y);
    const fx=m*second(sx(p,x,y),dx,sx(r,x,y)),fy=m*second(sy(p,x,y),dy,sy(r,x,y));
    rate.fx+=fx; rate.fy+=fy;
    rate.moment+=(q.hip[0]+(q.carriage??0)+x+dx)*fy-(q.hip[1]+y+dy)*fx+
      m*(dx*(9.81+ay)-dy*ax+inertia*alpha);
  }
  rotate(.7*o.mass,0,.27,(.58**2+.22**2)/12);
  if (row.payload) rotate(row.payload,o.offset,.24,.18**2/6);
  rate.moment+=sy(q,0,.36)*o.push;
  return rate;
}

// For one fixed geometry, perturb both neighbors by the same small distance.
// This changes centered acceleration but not centered velocity. The faces of
// the supporting cone include both torque intervals and both foot polygons.
function linearize(rows,t,g,load,hold,offset,lean) {
  const a=rows[t-1],b=rows[t],c=rows[t+1];
  const rate=rates(a,b,c,load), delta=1e-5;
  const move=s=>displaced(s,g,delta,0);
  const before=move(a), after=move(c);
  before.pose.pitch=a.pose.pitch-lean*delta;
  after.pose.pitch=c.pose.pitch-lean*delta;
  const changed=rates(before,b,after,load);
  hold.prepare(b,load);
  const at=offsets(b,hold,rate), next=offsets(b,hold,changed);
  const slope=(l,h)=>(h-l)/(2*delta*scale);
  const derivative={normal:slope(at.normal,next.normal),shear:slope(at.shear,next.shear),
    shift:at.shift.map((x,j)=>slope(x,next.shift[j]))};
  const acc=second(offset[t-1],offset[t],offset[t+1]);
  const shift=.85+.7*.27*lean;
  const faces=planes(hold,load,at,derivative,acc,shift);
  for (const f of faces) f[3]-=f[4]*offset[t];
  return faces;
}

function steer(rows,g,loads,hold,lean,width) {
  const n=rows.length,target=new Float64Array(n),speed=.20/hz;
  const low=new Float64Array(n), high=new Float64Array(n),cuts=Array.from({length:n},()=>[]);
  for (let t=2;t<n;t++) {
    const [x,y]=rows[t].pose.hip;
    // Avoid the straight-leg singularity when shifting horizontally.
    const back=Math.sqrt(Math.max(0,g.far**2-y*y));
    const front=Math.sqrt(Math.max(0,g.far**2-(y-g.front[1])**2));
    low[t]=Math.min(0,Math.max(-width,g.front[0]-x-front,low[t-1]-speed));
    high[t]=Math.max(0,Math.min(width,back-x,high[t-1]+speed));
  }
  for (let t=n-2;t>=0;t--) {
    low[t]=Math.max(low[t],low[t+1]-speed);
    high[t]=Math.min(high[t],high[t+1]+speed);
  }
  const bands={low,high,speed,scale,accel:3,cuts};
  return refine(bands,target,6,u=>{
    const command=rows.map((r,t)=>state(r,g,loads[t],u[t],lean,hold));
    return t=>{
      const load=loads[t];
      const faces=linearize(command,t,g,{...load,mu:.94*load.mu,sole:.97*load.sole,strength:.975*load.strength},hold,u,lean);
      return margin(faces);
    };
  });
}

// In a new carriage plan the rail is free, unlike the small deviations
// available to a motor tracking a frozen reference. Fit it before the lean.
function centerRail(rows,loads,hold) {
  const target=new Float64Array(rows.length);
  const bands={low:target.map(()=>-.176),high:target.map(()=>.176),scale,speed:.72/hz,accel:4.7,
    cuts:Array.from(target,()=>[])};
  const faces=loads.map((o,t)=>{
    if (!t || t===rows.length-1) return [];
    return margin(railPlanes(rows,t,{...o,strength:.96*o.strength,mu:.94*o.mu,sole:.97*o.sole},hold));
  });
  const u=refine(bands,target,8,()=>t=>faces[t]);
  for (let t=0;t<rows.length;t++) {
    const o=loads[t];
    rows[t].pose.carriage=u[t];
    rows[t].com[0]+=u[t]*(.7*o.mass+o.payload)/(o.mass+o.payload);
  }
}

function margin(faces) {
  if (faces.length) {
    faces[0][3]*=2; faces[0][2]*=2;
    faces[1][3]*=.96/.98; faces[1][2]*=.96/.98;
  }
  return faces;
}

function refine(bands,target,passes,linearization) {
  const {cuts}=bands;
  let u=target;
  for (let pass=0;pass<passes;pass++) {
    const at=linearization(u);
    let added=0;
    for (let t=1;t<target.length-1;t++) {
      const faces=at(t);
      const cut=separate(faces,u[t],second(u[t-1],u[t],u[t+1]));
      if (!cut) continue;
      const [x,y,z]=cut,length=Math.hypot(x,y);
      if (length<1e-10) continue;
      const dir=x/length,acc=y/length,limit=z/length-.00005;
      if (cuts[t].some(c=>Math.abs(c[0]-dir)<1e-6 && Math.abs(c[1]-acc)<1e-6 && c[2]<=limit+1e-7)) continue;
      cuts[t].push([dir,acc,limit]); added++;
    }
    if (!added) break;
    u=fit(bands,target,null,.00001);
  }
  return u;
}

function state(row,g,o,x,lean,hold) {
  const {pose}=displaced(row,g,x,lean);
  return {...sample(pose,false,o,hold,false),payload:o.payload,push:o.push};
}

// Missing inverse solutions are never used as a certificate. Project the
// estimated horizontal acceleration into the contact polytope to get a motor
// proposal. Only the original capped motors and real contacts can pass it.
function estimate(rows,t,load,hold) {
  if (!t || t===rows.length-1) return {};
  const row=rows[t], rate=rates(rows[t-1],row,rows[t+1],load);
  const gravity=9.81*(load.mass+load.payload);
  function solve(r) {
    if (gravity+r.fy<=0) return null;
    hold.prepare(row,load,r);
    if (!hold.contact() || !hold.actuate(load.strength)) return null;
    return hold.witness(8);
  }
  const exact=solve(rate);
  if (exact) return {loads:exact};
  hold.prepare(row,load);
  const unit=load.mass+load.payload,arm=row.pose.hip[1]+.27;
  const still={hip:0,knee:0,ankle:0};
  const derivative=offsets(row,hold,{fx:unit,fy:0,moment:-unit*arm,rear:still,front:still});
  const p=offsets(row,hold,rate);
  const interval=project(planes(hold,load,p,derivative,0),12);
  if (interval) {
    const [l,h]=interval, pad=Math.min(.01,(h-l)/2),force=unit*clip(0,l+pad,h-pad);
    const loads=solve({...rate,fx:rate.fx+force,moment:rate.moment-force*arm});
    if (loads) return {loads,projected:true};
  }
  // Even the relaxed acceleration may have no solution (e.g. negative
  // normal). Use gravity compensation as a request, never invent a reaction.
  const resting={...load,push:0};
  hold.prepare(row,resting);
  if (!hold.contact()) return {};
  if (hold.actuate(load.strength)) return {loads:hold.witness(8),projected:true};
  hold.prepare(row,resting);
  hold.contact();
  return {loads:hold.witness(2),projected:true};
}

function reference(r,attachment) {
  const {rig,options:o,frames}=r;
  const g=geometry(rig,{...o,reference:'chord'}),loads=schedule(o,frames),hold=new Hold();
  if (attachment) {
    const evaluate=(t,h,prev)=>{
      const pose=poseAt(g,{...o,reference:'chord'},t,h,prev);
      if (o.objective==='carriage') pose.carriage=0;
      return {...sample(pose,true,loads[t],hold,false),payload:loads[t].payload,push:loads[t].push};
    };
    const bands=constrainLegs(r,{g,evaluate});
    if (!bands) return null;
    const h=fit(bands,bands.high,null,attachment);
    r.repaired=Array.from(h,(y,t)=>evaluate(t,y,h[t-1]));
    if (o.objective==='carriage') centerRail(r.repaired,loads,hold);
  }
  return {g,loads,hold};
}

// Only for programs rejected before Study 06 could simulate them. The
// height planner must remain inside the original per-frame edit budget.
export function* candidates(result) {
  const r={...result};
  const attempts=r.repaired ? [0,.00002,.0001] : [.00002,.0001];
  for (const attachment of attempts) {
    const ctx=reference(r,attachment);
    if (!ctx) return;
    for (const [lean,width] of [[3.5,.022],[6,.013],[0,0]]) {
      const path=projection(r,ctx,lean,width);
      if (!path) continue;
      path.proposal.attachment=attachment;
      yield path;
    }
  }
}

// Post-selection control: keep the exact reference curve chosen without
// a kick, but remove both the horizontal and pitch command adjustments.
export function unshifted(r,path) {
  const frozen={...r,repaired:path.rows};
  return projection(frozen,reference(frozen,0),0,0);
}

function projection(r,ctx,lean,width) {
  const {repaired:rows,frames}=r,{g,loads,hold}=ctx;
  const u=width ? steer(rows,g,loads,hold,lean,width) : new Float64Array(frames);
  const command=rows.map((row,t)=>state(row,g,loads[t],u[t],lean,hold));
  const states=command.map((_,t)=>estimate(command,t,loads[t],hold));
  if (states.slice(1,-1).some(s=>!s.loads)) return null;
  const path=plan(r,states);
  path.proposal={projected:states.filter(s=>s.projected).length,lean,width,peakMm:1000*Math.max(...u.map(Math.abs))};
  if (!width) return path;
  const offset=command.map(({pose},t)=>{
    const q=coordinates(pose,path.rail);
    const j=path.rail?4:3;
    q[j]-=pose.pitch; q[j+3]-=pose.pitch;
    return q.map((x,k)=>x-path.q[t][k]);
  });
  // Endpoint commands in plan() alias the nearest interior one.
  path.ff[0]=path.ff[0].slice();
  path.ff[frames-1]=path.ff[frames-1].slice();
  for (let t=0;t<frames;t++) {
    const a=Math.max(0,t-1),b=Math.min(frames-1,t+1);
    for (let j=path.rail?4:3;j<path.q[t].length;j++) {
      path.ff[t][j]+=path.kp[j]*offset[t][j]+path.kd[j]*hz*(offset[b][j]-offset[a][j])/(b-a);
    }
  }
  return path;
}
