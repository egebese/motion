import {Hold} from '../02-load/statics.mjs';
import {sample} from '../02-load/study.mjs';
import {inverseDynamics} from './inertia.mjs';
import {accelerationWindow} from './acceleration.mjs';
import {fit} from './curve.mjs';
import {exclude,excludeRail} from './exclusion.mjs';
import {carriage} from './carriage.mjs';

// Probe outwards from a certified static path and bisect the first rejected
// bracket. Non-convex pockets may remain inside; never accept on bounds alone.
function corridor(result,ctx) {
  const {baseline,repaired,options,frames} = result;
  const {g,at,loads,rate} = ctx, hold = new Hold();
  const low = new Float64Array(frames), high = new Float64Array(frames);
  function scan(t,edge) {
    const h = repaired[t].pose.height;
    function valid(y) {
      const p=at(t,y);
      return p.error<1e-8 && sample(p,true,loads[t],hold,false).status==='ok';
    }
    if (valid(edge)) return edge;
    let pass = h, fail = edge;
    for (let k=0;k<19;k++) {
      const mid = (pass+fail)/2;
      if (valid(mid)) pass=mid;
      else fail=mid;
    }
    return pass;
  }
  for (let i=0;i<frames;i++) {
    const center=baseline[i].pose.height;
    low[i]=scan(i,Math.max(center-options.budget,g.low[i]));
    high[i]=scan(i,Math.min(center+options.budget,g.high[i]));
  }
  for (const dir of [1,-1]) {
    for (let i=dir===1 ? 1 : frames-2;i>=0 && i<frames;i+=dir) {
      low[i]=Math.max(low[i],low[i-dir]-g.speed);
      high[i]=Math.min(high[i],high[i-dir]+g.speed);
    }
  }
  return {low,high,speed:g.speed,scale:rate**2};
}

function assess(rows,options,baseline) {
  const states=inverseDynamics(rows,options);
  let missed=0,jerk=0,edit=0;
  for (let i=0;i<rows.length;i++) {
    if (states[i].status!=='ok' && states[i].status!=='unknown') missed++;
    const y=rows[i].pose.hip[1];
    if (i>=3) jerk+=(y-3*rows[i-1].pose.hip[1]+3*rows[i-2].pose.hip[1]-rows[i-3].pose.hip[1])**2;
    edit+=(y-baseline[i].pose.hip[1])**2;
  }
  return {rows,states,missed,jerk,edit};
}

function preferable(a,b) {
  return a.missed<b.missed || (a.missed===b.missed && (a.jerk<b.jerk || a.jerk===b.jerk && a.edit<b.edit));
}

export function improve(result,ctx) {
  const {options,frames,baseline} = result;
  const old = result.repaired;
  const movement = result.movement = {previous:null,statuses:null,exclusion:null};
  if (options.objective==='carriage') {
    if (!result.baseline || result.diagnosis?.reason==='friction') return;
    let best=null;
    function consider(h,u) {
      const rows=[];
      for (let t=0;t<frames;t++) {
        const row=ctx.evaluate(t,h[t],h[t-1],u[t]);
        if (row.status!=='ok') return false;
        rows.push(row);
      }
      const path=assess(rows,options,baseline);
      if (!best || preferable(path,best)) best=path;
      return !best.missed;
    }
    if (old) {
      consider(old.map(s=>s.pose.height),new Float64Array(frames));
      movement.previous=best.states.filter(s=>s.status==='ok').length;
    }
    if (!best || best.missed) carriage(result,ctx,consider);
    if (!best) {
      result.diagnosis={...result.diagnosis,reason:'carriage'};
      movement.exclusion=excludeRail(result);
      return;
    }
    result.diagnosis=null;
    result.repaired=best.rows;
    movement.statuses=best.states.map(s=>s.status);
    return;
  }
  if (!old) {
    movement.exclusion=exclude(result);
    if (movement.exclusion || !['rate','noCandidate'].includes(result.diagnosis.reason)) return;
    // The static grid can miss a narrow gap or a bridge between layers.
    for (let step=options.step/2;step>=.0003125;step/=2) {
      ctx.refine(step);
      if (result.repaired) break;
    }
    if (!result.repaired) return;
  }
  let best=assess(result.repaired,options,baseline);
  if (old) movement.previous=best.states.filter(s=>s.status==='ok').length;
  if (best.missed && options.budget) {
    const hold=new Hold();
    const bands=corridor(result,ctx);
    function candidate(h) {
      const rows=[];
      for (let t=0;t<frames;t++) {
        const row=ctx.evaluate(t,h[t],h[t-1]);
        if (row.status!=='ok' || row.pose.error>1e-8 || row.pose.rateError>1e-8) return null;
        rows.push(row);
      }
      const sample=assess(rows,options,baseline);
      if (preferable(sample,best)) best=sample;
      return sample;
    }
    if (result.stats.independent===0) candidate(result.independent.map(s=>s.pose.height));
    const seeds = [[result.repaired.map(s=>s.pose.height),2e-6],[bands.high,.005],[bands.high,2e-6],
      [bands.low,2e-6]];
    for (const [target,attachment] of seeds) {
      if (!best.missed) break;
      let plan = candidate(fit(bands,target,null,attachment));
      if (!plan) continue;
      const windows = new Array(frames);
      for (let pass=0;pass<6 && best.missed;pass++) {
        const {rows}=plan;
        for (let t=1;t<frames-1;t++) {
          const span=accelerationWindow(ctx,rows,t,hold);
          if (!span) { windows[t]=null; continue; }
          const [a,b]=span;
          const pad=Math.min(.05,(b-a)*.15);
          const acc=(rows[t-1].pose.height+rows[t+1].pose.height-2*rows[t].pose.height)*bands.scale;
          const violation=Math.max(0,acc-b,a-acc);
          windows[t]={lo:a+pad,hi:b-pad,weight:pass<2 ? 400 : 800/(1+(violation/.08)**2)};
        }
        plan=candidate(fit(bands,target,windows,attachment));
        if (!plan) break;
      }
    }
  }
  result.repaired=best.rows;
  movement.statuses=best.states.map(s=>s.status);
}
