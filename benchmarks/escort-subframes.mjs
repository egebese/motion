// Audit the displayed poses between knots. All four players leave phase-space
// FK unchanged, so sample each distinct local pose once, not once per request.
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {gauge} from './escort.mjs';
import {comparePlans} from '../studies/11-escort/engine.mjs';
import {reserveMm as shipped} from '../studies/11-escort/game.mjs';
import results from '../studies/11-escort/results.json' with {type:'json'};

const subdivisions=32, lab=await gauge(), actor=lab.create(), v=new Vector3();
const summary = Object.fromEntries(['raw','ratio','plain','motion','reserved_plain','reserved_motion'].map(k=>[k,
  {bakedPasses:0,densePasses:0,worstPassingSpanMm:0,maxAddedSpanMm:0,velocityProfiles:new Set()}]));
function samples({id,frames}) {
  const points = {Heel_L:[],Heel_R:[],Ball_L:[],Ball_R:[]};
  for (let k=0;k<frames*subdivisions;k++) {
    actor.pose(id,k/(frames*subdivisions),0);
    for (const [marker,z] of Object.entries(points)) z.push(actor.marker(marker,v).z);
  }
  return points;
}
function span(track,points) {
  const {velocity,duration,frames,root,contacts}=track;
  let peak=0;
  for (const {start,end,marker} of contacts) {
    const source=points[marker];
    let lo=Infinity,hi=-Infinity;
    for (let k=start*subdivisions;k<=end*subdivisions;k++) {
      const f=k/subdivisions, i=Math.floor(f)%frames;
      const r=root[i]+(root[i+1]-root[i])*(f%1);
      const world=source[k%source.length]+r+velocity*duration*(f/frames);
      lo=Math.min(lo,world); hi=Math.max(hi,world);
    }
    peak=Math.max(peak,1000*(hi-lo));
  }
  return peak;
}
// Only the bone trajectory is nonlinear between two baked keys. Travel and
// correction interpolate linearly. Reserve the range, not twice the peak,
// of the difference from the chord over every potentially retained segment.
// Fit the reserve from the even substeps (16x); audit all 32, including odds.
function reserveMm(input,points) {
  let worst=0;
  for (const {start,window:[a,b],name,heel} of input.contacts) {
    for (const [marker,first,last] of [['Heel',0,b],['Ball',a,heel.length-1]]) {
      const z=points[`${marker}_${name}`];
      let lo=0,hi=0;
      for (let j=first;j<last;j++) {
        const f=(start+j)*subdivisions;
        const x=z[f%z.length], y=z[(f+subdivisions)%z.length];
        for (let k=2;k<subdivisions;k+=2) {
          const residual=z[(f+k)%z.length]-(x+(y-x)*k/subdivisions);
          lo=Math.min(lo,residual); hi=Math.max(hi,residual);
        }
      }
      worst=Math.max(worst,hi-lo);
    }
  }
  return Math.ceil(worst*100000)/100;
}

for (const clip of lab.clips) {
  const points=samples(clip);
  const buffer=reserveMm(lab.request(clip.id,clip.native),points);
  console.log(clip.id,'reserve (mm):',buffer);
  assert.equal(buffer,shipped[clip.id],`Recalibrate ${clip.id} after a rig/clip change`);
  for (const row of results.rows) {
    if (row.id!==clip.id) continue;
    const input=lab.request(row.id,row.velocity,row.profile);
    const tracks=comparePlans(row.id,input,clip.native);
    const safe=comparePlans(row.id,{...input,tolerance:input.tolerance-buffer/2000},clip.native);
    tracks.reserved_plain=safe.plain;
    tracks.reserved_motion=safe.motion;
    for (const [k,t] of Object.entries(tracks)) {
      const mm=span(t,points), stats=summary[k];
      assert.ok(mm>=t.slipMm-1e-6 && Number.isFinite(mm));
      if (row[k]) assert.equal(row[k].accepted,t.accepted);
      stats.maxAddedSpanMm=Math.max(stats.maxAddedSpanMm,mm-t.slipMm);
      if (!t.accepted) continue;  // never turn a diagnostic into a solution
      stats.bakedPasses++;
      if (!row[k]) assert.ok(mm <= 2000*(input.tolerance+1e-8),`Dense replay outside budget: ${k} ${row.id} ${row.velocity}`);
      stats.worstPassingSpanMm=Math.max(stats.worstPassingSpanMm,mm);
      if (mm <= 2000*(input.tolerance+1e-8)) {
        stats.densePasses++;
        stats.velocityProfiles.add(row.profile+':'+row.velocity);
      }
    }
  }
}
for (const stats of Object.values(summary)) stats.velocityProfiles=stats.velocityProfiles.size;
console.log({requests:results.total,subdivisions});
console.table(summary);
