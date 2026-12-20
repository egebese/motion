// Geometric stress tests, NOT new gait recordings. Original loading times
// are fixed before editing and never cross into the solver.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {Group,Vector3} from 'three';
import {score,controlBytes} from './bench.mjs';
import {warp} from './warp.mjs';
import {ground} from '../../ground/wasm.mjs';
import {autoRepair} from '../../ground/clip.mjs';
import {models,loadModel} from '../../benchmarks/field-source.mjs';
import {cases,trials} from '../../benchmarks/field-protocol.mjs';
import {diameter,reference,score as replay} from '../../benchmarks/field-score.mjs';

const repair=await ground(),previous=await ground(controlBytes());
const file=name=>new URL(name,import.meta.url);
const samples=JSON.parse(readFileSync(file('samples.json')));
const mean=values=>values.reduce((a,b)=>a+b,0)/values.length;
const distances=values=>({meanMm:mean(values),maxMm:Math.max(...values),under10:values.filter(x=>x<10).length});


function assess(result,loads,{options:{frames,chains},rows,pathDelta}) {
  let peakHeightMm=0;
  const pairs=[];
  for(let leg=0;leg<chains;leg++) {
    const after=new Float64Array(2*frames),active=new Uint8Array(frames);
    for(let f=0;f<frames;f++) {
      const i=32*(f*chains+leg);
      active[f]=result[i+12];
      // Actual marker change under the original world foot orientation.
      after[f*2]=pathDelta[f*2]+result[i+23]-rows[i+6];
      after[f*2+1]=pathDelta[f*2+1]+result[i+25]-rows[i+8];
      peakHeightMm=Math.max(peakHeightMm,1000*Math.abs(result[i+24]-rows[i+7]));
    }
    if(loads[leg]!==null) pairs.push(...score({before:pathDelta,after,active},loads[leg]).stances.map(s=>s.full));
  }
  return {peakHeightMm,pairs};
}

function evaluate(group,scenario,transfer=false) {
  const series={rc4:[],blind:[],averageVelocity:[],path:[]},records={},excluded={};
  if(scenario==='turn'||scenario==='nominalTurn') series.calibrated=[];
  for(const [id,sample] of Object.entries(group)) {
    if(sample.excluded) {excluded[id]=sample.excluded; continue;}
    const warped=warp(sample,scenario,transfer);
    const {rows,options,pathDelta}=warped;
    const detected=repair.detect(rows,options);
    const estimate=repair.walk(detected,options);
    const oldLabels=previous.detect(rows,options);
    assert.deepEqual(oldLabels,detected);
    const prior=previous.walk(oldLabels,options)??previous(oldLabels,options);
    const T=(options.frames-1)/options.hz;
    const velocityDelta=[pathDelta.at(-2)/T,pathDelta.at(-1)/T];
    const r=records[id]={method:estimate?'drift':'plant'};
    const extra={};
    if(series.calibrated) {
      r.pivotOffset=warped.pivotOffset;
      const result=repair.walk(detected,{...options,pivotOffset:r.pivotOffset});
      assert(result?.every(Number.isFinite),`Calibrated turn rejected: ${id}`);
      extra.calibrated=result;
    }
    for(const [method,output] of Object.entries({rc4:prior,blind:estimate??repair(detected,options),...extra,
      averageVelocity:repair.walk(detected,{...options,velocityDelta}),path:repair.walk(detected,{...options,pathDelta})})) {
      const {pairs,peakHeightMm}=assess(output,sample.loads,warped);
      assert(pairs.length && pairs.every(([a,b])=>Number.isFinite(a+b)));
      series[method].push(...pairs);
      r[method]={...distances(pairs.map(p=>p[1])),peakHeightMm};
      if(method==='blind') r.stancesMm=pairs.map(p=>p[1]);
      if(method==='rc4') r.rc4StancesMm=pairs.map(p=>p[1]);
      if(method==='calibrated') r.calibratedStancesMm=pairs.map(p=>p[1]);
    }
  }
  const summary={stances:series.blind.length,estimated:Object.values(records).filter(r=>r.method==='drift').length,
    raw:distances(series.blind.map(p=>p[0]))};
  for(const [method,values] of Object.entries(series)) summary[method]=distances(values.map(p=>p[1]));
  return {summary,records,excluded};
}

// Replay the same *skinned* vertices on rigidly tilted versions of the
// original, already-oriented clips. No terrain inference or new animation.
async function slopes() {
  const records=[];
  for(const model of models) {
    const {scene,animations}=await loadModel(model);
    const parent=new Group().add(scene);
    for(const {id,windows,velocity,clipIndex,condition} of cases(model)) {
      if(condition!=='game'||!velocity.some(Boolean)) continue;
      const clip=animations[clipIndex],step=new Vector3(...velocity).multiplyScalar(clip.duration);
      const ref=reference(scene,clip,trials[model.id].carrier,windows),nominal=[];
      replay(ref,null,step,(i,raw)=>{nominal[i]=raw;});
      for(const degrees of [-12,12]) {
        parent.rotation.x=-degrees*Math.PI/180;
        const q=parent.quaternion,level=q.clone().invert();
        const normal=new Vector3(0,1,0).applyQuaternion(q);
        const travel=scale=>u=>step.clone().multiplyScalar(scale*u).applyQuaternion(q).toArray();
        const common={repair,looped:true,travel:travel(1.12)};
        const errors={},methods={};
        for(const [method,opts] of Object.entries({raw:{grounded:false},flat:{},plane:{floorNormal:normal.toArray()},path:{floorNormal:normal.toArray(),sourceTravel:travel(1)}})) {
          const take=await autoRepair(parent,clip,{...common,...opts});
          assert(take.stride.distanceTo(step.clone().multiplyScalar(1.12).applyQuaternion(q))<1e-6);
          methods[method]=take.detection.method;
          const result=replay(ref,take,take.stride,(i,_,fixed)=>{
            assert.equal(fixed.length,nominal[i].length);
            for(const p of fixed) p.applyQuaternion(level);
            const surface=diameter(fixed);
            const residual=diameter(fixed.map((p,f)=>p.sub(nominal[i][f])));
            const stats=errors[method]??={surface:0,recovery:0};
            stats.surface=Math.max(stats.surface,surface);
            stats.recovery=Math.max(stats.recovery,residual);
          });
          assert(Number.isFinite(result.fixedSkinMm));
        }
        records.push({id,degrees,methods,errors});
      }
      ref.actor.stop();
    }
  }
  const summary={};
  for(const key of ['raw','flat','plane','path']) summary[key]={
    bypass:records.filter(r=>r.methods[key]==='bypass').length,
    surface:distances(records.map(r=>r.errors[key].surface)),
    recovery:distances(records.map(r=>r.errors[key].recovery))};
  return {records,summary};
}

const dev=process.argv.includes('--dev');
const report={};
const scenarios=['ramp','reversal','turn','nominalTurn'];
const other=Object.assign({},...['holdout','replication','final','fast'].map(k=>JSON.parse(readFileSync(file(k+'.json')))));
for(const scenario of scenarios) {
  report[scenario]=evaluate(samples,scenario);
  report['other-'+scenario]=evaluate(other,scenario);
}
const transfer=JSON.parse(readFileSync(file('transfer.json')));
for(const scenario of scenarios) report['transfer-'+scenario]=evaluate(transfer,scenario,true);
if(!dev) {
  const pivot=JSON.parse(readFileSync(file('pivot.json')));
  for(const scenario of scenarios) report['pivot-'+scenario]=evaluate(pivot,scenario,'pivot');
  report.slopes=await slopes();
}
for(const [id,r] of Object.entries(report)) {
  console.log(id,r.summary);
  if(dev) for(const [k,v] of Object.entries(r.records)) if(v.blind.maxMm>=10) console.log(k,v.method,v.blind);
}
if(!dev && process.argv.includes('--write')) writeFileSync(file('curves.json'),JSON.stringify(report,null,2)+'\n');
