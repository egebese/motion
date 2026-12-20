import {writeFileSync} from 'node:fs';
import {Vector3} from 'three';
import {autoRepair} from '../ground/clip.mjs';
import {ground} from '../ground/wasm.mjs';
import {models,loadModel} from './field-source.mjs';
import {cases,trials} from './field-protocol.mjs';
import {reference,score} from './field-score.mjs';

const dev=process.argv.includes('--dev'), selected=models.filter(m=>!dev||m.split==='development');
const repair=await ground();
const report={models:selected,rows:[],defaults:[],negatives:[],imports:[]};
for(const model of selected) {
  const {scene,animations}=await loadModel(model);
  // Compatibility is not motion quality. Exercise every source entry, even
  // gestural actions without a defensible ground-truth stance interval.
  for(const [clipIndex,clip] of animations.entries()) {
    const row={model:model.id,clipIndex,clip:clip.name,duration:clip.duration};
    if(clip.duration===0) {
      report.imports.push({...row,status:'static pose'});
      continue;
    }
    const take=await autoRepair(scene,clip,{repair});
    if(take.clip.duration!==clip.duration || !take.solution.every(Number.isFinite) ||
        take.clip.tracks.some(t=>!t.values.every(Number.isFinite)))
      throw Error(`Invalid bake: ${model.id}/${clip.name}`);
    report.imports.push({...row,status:'baked',travel:take.detection.travel,spans:take.detection.spans.length});
  }
  for(const row of cases(model)) {
    const clip=animations[row.clipIndex],step=new Vector3(...row.velocity).multiplyScalar(clip.duration);
    const ref=reference(scene,clip,trials[model.id].carrier,row.windows);
    const label={id:row.id,model:model.id,clip:clip.name};
    const run=async options=>{
      try {return await autoRepair(scene,clip,{repair,...options});}
      catch(e) {if(e.message.startsWith('Unsupported rig:')) return null;throw e;}
    };
    const options={travel:u=>row.velocity.map(v=>v*clip.duration*u),looped:row.looped};
    const result=await run(options);
    if(result && result.stride.distanceTo(step)>1e-6) throw Error(`Changed game travel: ${row.id}`);
    const metrics=score(ref,result,step);
    const controls={};
    if(result) {
      // Same observations, contact detector and motion budgets. Measure how
      // much the root+IK combination buys over the two simpler alternatives.
      for(const [name,mode] of [['rootOnly',0],['ikOnly',2]]) {
        const {fixedMm,fixedSkinMm}=score(ref,await run({...options,mode}),step);
        controls[name]={fixedMm,fixedSkinMm};
      }
    }
    report.rows.push({...row,...label,...metrics,...controls,spans:result?.detection.spans.length??null});
    if(row.condition==='game') {
      const inferred=await run({});
      report.defaults.push({...label,travel:inferred?.detection.travel??'unsupported',stride:inferred?.stride.toArray()??null,
        ...(inferred?score(ref,inferred,inferred.stride):{})});
    }
    ref.actor.stop();
  }
  for(const i of trials[model.id].negative) {
    const clip=animations[i];
    const result=await autoRepair(scene,clip,{repair});
    const {spans,chains,frames}=result.detection;
    // Separate intervention, not a relabelled default result: an airborne
    // game actor descending by one metre but still clear of the floor.
    const flight=await autoRepair(scene,clip,{repair,looped:false,travel:u=>[0,1.5-u,0]});
    report.negatives.push({model:model.id,clip:clip.name,spans:spans.length,frames,chains,intervals:spans,
      inferredStride:result.stride.toArray(),airborneSpans:flight.detection.spans.length});
  }
}
const moving=report.rows.filter(r=>r.velocity.some(Boolean));
function summary(rows) {
  const count=fn=>rows.filter(fn).length;
  const stats=(raw,fixed,ik)=>{
    const mean=f=>rows.reduce((s,r)=>s+r[f],0)/rows.length;
    return {meanRaw:mean(raw),meanFixed:mean(fixed),worstFixed:Math.max(...rows.map(r=>r[fixed])),
      improved:count(r=>r[raw]-r[fixed]>.1),tied:count(r=>Math.abs(r[raw]-r[fixed])<=.1),
      worse:count(r=>r[fixed]-r[raw]>.1),under10:count(r=>r[fixed]<10),
      beatsIK:count(r=>r.ikOnly[ik]-r[fixed]>.1),losesToIK:count(r=>r[fixed]-r.ikOnly[ik]>.1)};
  };
  return {n:rows.length,joint:stats('rawMm','fixedMm','fixedMm'),skin:stats('rawSkinMm','fixedSkinMm','fixedSkinMm')};
}
if(moving.every(r=>r.fixedMm!==null)) {
  report.moving=summary(moving);
  if(!dev) report.heldOut=summary(moving.filter(r=>models.find(m=>m.id===r.model).split==='holdout'));
  console.log({moving:report.moving,heldOut:report.heldOut});
}
const mm=x=>x==null?'—':+x.toFixed(3);
const show=rows=>console.table(rows.map(r=>({id:r.id,travel:r.travel??r.condition,raw:mm(r.rawMm),fixed:mm(r.fixedMm),skin:mm(r.rawSkinMm),after:mm(r.fixedSkinMm),spans:r.spans})));
show(report.rows);show(report.defaults);console.table(report.negatives);
console.log('Import only:',report.imports.length,'entries,',report.imports.filter(r=>r.status==='baked').length,'finite bakes');
if(process.argv.includes('--write')) {
  if(dev || report.rows.some(r=>r.fixedMm===null)) throw Error('A partial report cannot be published');
  writeFileSync(new URL('../studies/12-ground/field.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
}
