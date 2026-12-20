import {Vector3} from 'three';
import {sample,bake} from './three.mjs';
import {discoverRig,observeRig} from './anatomy.mjs';

// Exact horizontal diameter; compute the convex hull before testing vertex
// pairs, so a long straight plant does not require a quadratic distance scan.
function diameter(points) {
  const orient=(a,b,c)=>(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x);
  const sorted=points.slice().sort((a,b)=>a.x-b.x||a.z-b.z);
  const hull=[];
  for(let direction=0;direction<2;direction++) {
    const begin=hull.length;
    for (const p of sorted) {
      while(hull.length>begin+1 && orient(hull.at(-2),hull.at(-1),p)<=0) hull.pop();
      hull.push(p);
    }
    hull.pop();sorted.reverse();
  }
  let d=0;
  for(let i=1;i<hull.length;i++) for(let j=0;j<i;j++) {
    d=Math.max(d,(hull[i].x-hull[j].x)**2+(hull[i].z-hull[j].z)**2);
  }
  return Math.sqrt(d)*1000;
}

// No target values from the solver enter the measurement. Evaluate the
// actual local tracks with Three's quaternion interpolation and forward FK.
export function inspect(take,method,subdivisions=4) {
  const {actor,tracks,segments,stride,frames}=take;
  if(!segments.length) throw Error(`Missing support: ${take.move.id}`);
  let slipMm=0,heightMm=0,denseMm=0,denseHeightMm=0;
  const sets=segments.map(()=>[]);
  const n=frames*subdivisions;
  for(let t=0;t<=n;t++) {
    const f=t/subdivisions;
    actor.apply(tracks[method],f);
    for(let i=0;i<segments.length;i++) {
      const s=segments[i];
      const wrap=f<s.first && take.move.loop;
      const index=wrap?f+frames:f;
      if(index<s.first || index>s.last || (wrap && t===0)) continue;
      const p=actor.marker(s);
      if(wrap) p.add(stride);
      sets[i].push(p);
      denseHeightMm=Math.max(denseHeightMm,Math.abs(p.y)*1000);
      if(t%subdivisions===0) heightMm=Math.max(heightMm,Math.abs(p.y)*1000);
    }
  }
  for(const [i,s] of segments.entries()) {
    const set=sets[i];
    const count=(s.last-s.first)*subdivisions+1;
    if(count!==set.length) throw Error(`${take.move.id}: ${s.id} sample count ${set.length} not ${count}`);
    // Wrapping sets above are visited in clock order, not contact order.
    if(s.last>frames) set.push(...set.splice(0,(s.last-frames)*subdivisions));
    const keys=set.filter((_,k)=>k%subdivisions===0);
    const sum=new Vector3();
    for(const point of keys) sum.add(point);
    const center=sum.multiplyScalar(1/keys.length);
    center.y=0;s.anchors[method]=center;
    slipMm=Math.max(slipMm,diameter(keys));denseMm=Math.max(denseMm,diameter(set));
  }
  if(!Number.isFinite(slipMm+heightMm+denseMm+denseHeightMm)) throw Error('Nonfinite pose in '+take.move.id);
  return {slipMm,heightMm,denseMm,denseHeightMm,contacts:segments.length,clamped:0};
}

export const modes={root:0,ik:2,ground:1};
export const limits={blend:6,maxRoot:.06,maxLimb:.20};
// Only FK of the raw pose stream crosses this boundary. In particular, never
// copy a solver slab: even the coordinates in an inactive row can leak a tag.
export function observeTake(actor,raw,frames) {
  const rig=discoverRig(actor.root);
  if(rig.length!==actor.limbs.length || rig.some((r,i)=>r.joints[2]!==actor.limbs[i][2])) throw Error('Unexpected GAUGE chain order');
  const observations=new Float64Array((frames+1)*rig.length*32);
  for(let f=0;f<=frames;f++) {
    actor.apply(raw,f);
    observeRig(rig,observations,f);
  }
  return observations;
}

// Compare the independent detector to every reference sample, not the
// intersection. Report occupancy, not correctness of a particular pivot.
function score(take,detected) {
  let tp=0,fp=0,fn=0;
  const inferred=[];
  const count=take.frames+Number(!take.move.loop);
  for(let i=0;i<4;i++) {
    let first=null;
    for(let f=0;f<=count;f++) {
      const k=(f*4+i)*32+12;
      if(f===count || !detected[k]) {
        if(first!==null) inferred.push({chain:i,first,last:f-1});
        first=null;
        if(f<count) fn+=take.rows[k];
      } else {
        first??=f;
        if(take.rows[k]) tp++; else fp++;
      }
    }
  }
  take.inferred=inferred;
  take.detection={tp,fp,fn,precision:tp/(tp+fp||1),recall:tp/(tp+fn||1),spans:inferred.length};
}

export function prepare(asset,move,repair,{subdivisions=2,density=4,travelFactor=1,automatic=false,...budgets}={}) {
  const take=sample(asset,move,{density,travelFactor});
  take.metrics={raw:inspect(take,'raw',subdivisions)};
  const opts={frames:take.frames+1,chains:4,looped:move.loop,...limits,blend:limits.blend*density,...budgets};
  for(const [key,mode] of Object.entries(modes)) {
    let input=take.rows;
    if(automatic && key==='ground') {
      input=repair.detect(observeTake(take.actor,take.tracks.raw,take.frames),{...opts,hz:take.frames/take.duration});
      score(take,input);
    }
    const output=repair(input,{...opts,mode});
    take.tracks[key]=bake(take,output);
    const metric=inspect(take,key,subdivisions);
    for(let k=0;k<output.length;k+=32) {
      if(output[k+12]===1) metric.clamped+=output[k+31];
    }
    take.metrics[key]=metric;
  }
  return take;
}
