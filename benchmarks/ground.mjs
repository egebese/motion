// Offline real rig benchmark. Run with --write to publish measurements.
import {writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {loadRig} from '../ground/node.mjs';
import {prepare,limits} from '../ground/evaluate.mjs';
import {moves,split} from '../ground/catalog.mjs';
import {gait} from '../ground/legacy.mjs';
const {asset,repair}=await loadRig();
const selected=process.argv.includes('--dev')?moves.filter(m=>split(m.id)==='development'):moves;
const publish=process.argv.includes('--write');
const automatic=process.argv.includes('--auto');
if(publish) assert.equal(selected.length,moves.length);
const summaries={},poses=new Map();
const TAGS=['raw','root','ik','ground'];
const point=(b,out=new Vector3())=>out.setFromMatrixPosition(b.matrixWorld);

// A survey of authored motion, not of names. Exclude speed, translation,
// props, fingers and metadata. Also compare to a left/right reflection.
function fingerprint(take) {
  const {actor,tracks,frames,move}=take;
  const profile=[],mirrored=[];
  for(let i=0;i<=16;i++) {
    actor.apply(tracks.raw,frames*i/16);
    const origin=actor.root.position;
    for(const name of ['Pelvis','Chest','Head','Forearm','Hand','Shin','Foot','Toe']) {
      const both=actor.bones.has(name)?[name]:[name+'_L',name+'_R'];
      const values=both.map(b=>point(actor.bones.get(b)).sub(origin));
      for(const p of values) profile.push(p.x,p.y,p.z);
      for(const p of values.reverse()) mirrored.push(-p.x,p.y,p.z);
    }
  }
  poses.set(move.id,{profile,mirrored});
}
function nearest() {
  let min=Infinity,ids=[];
  for(const [a,source] of poses) for(const [b,target] of poses) if(a<b) {
    for(const points of Object.values(target)) {
      let sum=0;
      for(let j=0;j<points.length;j++) sum+=(points[j]-source.profile[j])**2;
      const rms=Math.sqrt(3*sum/points.length)*1000;
      if(rms<min) {min=rms;ids=[a,b];}
    }
  }
  assert(min>1,`Indistinguishable trajectories: ${ids}`);
  return {rmsMm:min,ids};
}
function audit(take) {
  const {move,actor,frames,tracks,poses,segments,rows}=take;
  const a=new Vector3(),b=new Vector3(),c=new Vector3();
  let maxRootMm=0,maxLengthMm=0,maxStepMm=0;
  const last=actor.limbs.map(()=>new Vector3());
  const labelled=poses.filter(p=>p.points.some(Boolean)).length;
  for(let f=0;f<=frames;f++) {
    actor.apply(tracks.ground,f);
    maxRootMm=Math.max(maxRootMm,1000*actor.root.position.distanceTo(poses[f].travel));
    for(let i=0;i<actor.limbs.length;i++) {
      const [x,y,z]=actor.limbs[i];
      point(x,a);point(y,b);point(z,c);
      if(f) maxStepMm=Math.max(maxStepMm,c.distanceTo(last[i])*1000);
      last[i].copy(c);
      const r=(f*4+i)*32,dx=a.distanceTo(b),dy=b.distanceTo(c);
      a.fromArray(rows,r);b.fromArray(rows,r+3);c.fromArray(rows,r+6);
      maxLengthMm=Math.max(maxLengthMm,1000*Math.abs(dx-a.distanceTo(b)),1000*Math.abs(dy-b.distanceTo(c)));
    }
  }
  assert(maxLengthMm<.01 && maxRootMm<limits.maxRoot*1000+.01,`Rig invariant: ${move.id}`);
  const longestSeconds=Math.max(...segments.map(s=>(s.last-s.first)*move.duration/frames));
  assert(longestSeconds>=.14,`No sustained contact: ${move.id}`);
  return {frames:frames+1,labelled,longestSeconds,maxRootMm,maxLengthMm,maxStepMm};
}
function summary(rows) {
  const output={};
  for(const key of TAGS) {
    const ordered=rows.map(r=>r[key].denseMm).sort((a,b)=>a-b);
    const worst=ordered.at(-1);
    output[key]={count:rows.length,under10:ordered.filter(v=>v<10).length,under1:ordered.filter(v=>v<1).length,
      mean:ordered.reduce((x,y)=>x+y,0)/rows.length,p95:ordered[Math.ceil(.95*rows.length)-1],max:worst,
      worst:rows.find(r=>r[key].denseMm===worst).id,maxHeight:Math.max(...rows.map(r=>r[key].denseHeightMm))};
  }
  const versus={};
  for(const key of TAGS.slice(0,-1)) {
    const deltas=rows.map(r=>r[key].denseMm-r.ground.denseMm);
    versus[key]={wins:deltas.filter(x=>x>.1).length,ties:deltas.filter(x=>Math.abs(x)<=.1).length,losses:deltas.filter(x=>x<-.1).length};
  }
  const report={methods:output,versus};
  if(automatic) {
    const total=k=>rows.reduce((n,r)=>n+r.detection[k],0);
    const tp=total('tp'),fp=total('fp'),fn=total('fn');
    report.detection={tp,fp,fn,precision:tp/(tp+fp||1),recall:tp/(tp+fn||1)};
  }
  return report;
}
assert.equal(new Set(selected.map(x=>x.id)).size,selected.length);
const results={total:selected.length,limits,density:4,subdivisions:2,stressFactor:1.12};
for(const [name,travelFactor] of [['rows',1],['stress',results.stressFactor]]) {
  const rows=[];
  for(const move of selected) {
    const take=prepare(asset,move,repair,{travelFactor,automatic});
    if(name==='rows') fingerprint(take);
    const {id,family,genre}=move;
    rows.push({id,family,genre,split:split(id),...take.metrics,...audit(take),detection:take.detection});
  }
  results[name]=rows;
  const output=summary(rows);
  console.log(name);console.table(output.methods);console.table(output.versus);
  if(automatic) console.log('Detection',output.detection);
  summaries[name]={all:output};
  for(const group of ['development','holdout']) {
    const subset=rows.filter(r=>r.split===group);
    if(subset.length) summaries[name][group]=summary(subset);
  }
  for(const r of rows.filter(r=>r.ground.denseMm>=1||r.ground.denseHeightMm>=5||r.ground.denseMm>r.raw.denseMm+.1)) {
    console.log(r.id,'raw',r.raw.denseMm,'ground',r.ground.denseMm,'height',r.ground.denseHeightMm,'clamped',r.ground.clamped);
  }
}
results.nearest=nearest();console.log('Closest pair',results.nearest);
results.summaries=summaries;
if(publish) {
  assert(moves.length>=150&&moves.length<=200);
  if(automatic) results.automatic=true;
  const file=automatic?'auto-results.json':'results.json';
  writeFileSync(new URL('../studies/12-ground/'+file,import.meta.url),JSON.stringify(results)+'\n');
}
if(publish && !automatic) {
  const extra=[];
  for(const [name,speed] of [['Caution',.68],['Caution',.78],['Patrol',1.28],['March',1.85],['Caution',1.80]]) {
    for(const density of [1,2,4,8]) {
      const move=gait(name,speed);
      const take=prepare(asset,move,repair,{density,subdivisions:32/density});
      extra.push({name,speed,density,replayHz:1920,...take.metrics});
    }
  }
  writeFileSync(new URL('../ground/evidence/refinement.json',import.meta.url),JSON.stringify(extra,null,2)+'\n');
}
