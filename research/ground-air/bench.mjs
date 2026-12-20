// Compare the previous published-to-disk JS/Wasm pair with this checkout.
// This also catches false travel when a detector yields zero spans by chance.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {autoRepair} from '../../ground/clip.mjs';
import {loadModel,models} from '../../benchmarks/field-source.mjs';
import {trials,cases} from '../../benchmarks/field-protocol.mjs';
import {captures} from './source.mjs';
import {diameter,reference,score} from '../../benchmarks/field-score.mjs';
import {Vector3} from 'three';

// After the first blind pass: ankle low bands from unmodified FK only.
// The two nominal game speeds are test settings, not measured speeds.
const robot=[
  {speed:2,ranges:[[.59,.77],[.05,.25]]},
  {speed:1.2,ranges:[[.46,.62],[.96,1.12]]}
];
async function restoration(scene,clip,{carrier,windows,velocity}) {
  const ref=reference(scene,clip,carrier,windows), nominal=[];
  const base=new Vector3(...velocity).multiplyScalar(clip.duration);
  const step=base.clone().multiplyScalar(1.12);
  score(ref,null,base,(i,raw)=>{nominal[i]=raw;});
  const options={travel:u=>step.clone().multiplyScalar(u).toArray(),looped:true};
  const known={velocityDelta:[.12*velocity[0],.12*velocity[2]]};
  const errors={};
  for(const [name,extra] of [['plant',{}],['delta',known]]) {
    const take=await autoRepair(scene,clip,{...options,...extra});
    assert.equal(take.detection.method,name);
    assert(take.stride.distanceTo(step)<1e-6);
    const metrics=score(ref,take,step,(i,raw,fixed)=>{
      for(const [key,path] of [['untreated',raw],[name,fixed]]) {
        assert.equal(path.length,nominal[i].length);
        const residual=path.map((p,f)=>p.clone().sub(nominal[i][f]));
        errors[key]=Math.max(errors[key]??0,diameter(residual));
      }
    });
    errors[`${name}SlideMm`]=metrics.fixedSkinMm;
    errors.untreatedSlideMm=metrics.rawSkinMm;
    errors[`${name}HeightMm`]=metrics.peaks.map(p=>p.fixedHeight);
    errors.untreatedHeightMm=metrics.peaks.map(p=>p.rawHeight);
  }
  ref.actor.stop();
  return {velocity,windows,probes:ref.probes,...errors};
}

const archive=readFileSync(new URL('../../exports/motion-ground-0.3.0-rc.1.tgz',import.meta.url));
const baselineSha256=createHash('sha256').update(archive).digest('hex');
assert.equal(baselineSha256,'4ba55612c46eab7315fffc64bc1d06859720cdb2030f2c6b0403d93887de2ebb');
const dir=mkdtempSync(new URL('./.control-',import.meta.url));
const records=[];
const summary=({detection:d,stride,solution})=>{
  const n=d.frames-1, width=d.chains.length*32;
  let loaded=0, peak=0;
  for(let f=0;f<=n;f++) for(let c=0;c<2;c++) {
    const p=f*width+c*32;
    if(f<n) loaded+=solution[p+12]; // left-endpoint rule, no duplicate seam
    peak=Math.max(peak,Math.hypot(solution[p+23]-solution[p+6],solution[p+24]-solution[p+7],solution[p+25]-solution[p+8]));
  }
  return {travel:d.travel,stride:stride.toArray(),refusal:d.refusal??null,footRanges:d.spans.filter(s=>s.chain<2).length,
    footTimeFraction:loaded/(n*2),peakAnkleEditMm:peak*1000};
};
try {
  execFileSync('tar',['-xzf','-','-C',dir],{input:archive});
  const {autoRepair:baseline}=await import(pathToFileURL(dir+'/package/clip.mjs'));
  const examples=[];
  for(const model of models) {
    const {scene,animations}=await loadModel(model);
    for(const i of trials[model.id].negative) examples.push({id:model.id+'-'+i,scene,clip:animations[i],expected:'flight'});
    for(const row of cases(model).filter(r=>r.condition==='game' && r.velocity.some(Boolean)))
      examples.push({id:row.id,scene,clip:animations[row.clipIndex],expected:'gait',protocol:{...row,carrier:trials[model.id].carrier}});
  }
  let index=0;
  for(const take of await captures()) {
    if(take.expected==='gait') {
      const {speed,ranges}=robot[index++];
      const windows=ranges.map(([from,to],i)=>({from,to,marker:i?'r-foot':'l-foot',distalOnly:true}));
      take.protocol={carrier:'hip',windows,velocity:[0,0,speed]};
    }
    examples.push(take);
  }
  for(const {id,scene,clip,expected,protocol} of examples) {
    const sample=clip.clone();sample.name='';
    const previous=summary(await baseline(scene,sample));
    const current=summary(await autoRepair(scene,sample));
    // Same pose stream, counterfactual actor state. Neither elevated path
    // nor game veto is part of the unassisted measurement above.
    const elevated=summary(await autoRepair(scene,sample,{travel:u=>[0,1.5-u,0],looped:false}));
    const veto=summary(await autoRepair(scene,sample,{grounded:false,speed:0.65}));
    assert.equal(elevated.footRanges,0);
    if(expected==='flight') {
      assert.equal(current.footRanges,0);
      assert.equal(current.peakAnkleEditMm,0);
    } else assert(current.footRanges>0 && current.travel==='estimated',id);
    assert.equal(veto.footRanges,0);
    assert.equal(veto.peakAnkleEditMm,0);
    assert.ok(Math.abs(veto.stride[2]-.65*clip.duration)<1e-6);
    const surface=protocol?await restoration(scene,sample,protocol):undefined;
    if(surface) {
      assert(surface.delta<1 && surface.delta<surface.untreated,`${id}: new speed changed the skinned path`);
      assert(surface.plantSlideMm<10 && surface.plantSlideMm<surface.untreatedSlideMm,`${id}: skin slide`);
    }
    // Keep the original probe audit too. Unlike a toe, an ankle's parent
    // can never be assumed to be part of the boot.
    const parentInclusive=protocol?.windows[0].distalOnly?await restoration(scene,sample,{
      ...protocol,windows:protocol.windows.map(w=>({...w,distalOnly:false}))
    }):undefined;
    records.push({id,expected,duration:clip.duration,previous,current,elevated,veto,surface,parentInclusive});
  }
} finally {rmSync(dir,{recursive:true,force:true});}
console.table(records.map(({id,expected,previous,current,elevated,veto})=>({id,expected,
  old:previous.footRanges,now:current.footRanges,oldStride:Math.hypot(...previous.stride).toFixed(3),
  newStride:Math.hypot(...current.stride).toFixed(3),refusal:current.refusal,elevated:elevated.footRanges,veto:veto.footRanges})));
console.table(records.filter(r=>r.surface).map(({id,surface:s})=>({id,untreated:s.untreated,plant:s.plant,delta:s.delta,rawSlide:s.untreatedSlideMm,plantSlide:s.plantSlideMm})));
if(process.argv.includes('--write')) writeFileSync(new URL('./results.json',import.meta.url),JSON.stringify({baselineSha256,records},null,2)+'\n');
