import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {Vector3} from 'three';
import {parseFile} from '../../ground/files.mjs';
import {doctor} from '../../ground/doctor.mjs';
import {replay} from '../../ground/quality.mjs';
import {measureWalk} from '../../studies/12-ground/people.mjs';
import {correct as one} from './one.mjs';
import {correct as two} from './two.mjs';

const read=name=>readFileSync(new URL(name,import.meta.url));
const sha=b=>createHash('sha256').update(b).digest('hex');
const round=x=>+x.toFixed(4);
const results={model:'openai-codex/gpt-6.3-astra:high',prompt:sha(read('task.md')),assets:{},implementations:{},rows:[]};
for(const name of ['one','two']) {
  const text=read(name+'.mjs').toString();
  results.implementations[name]={sha256:sha(text),bytes:Buffer.byteLength(text),lines:text.trim().split('\n').length,
    nonComment:text.split('\n').filter(line=>!/^\s*(\/\/.*)?$/.test(line)).length};
}
results.guard=Object.fromEntries(['doctor.mjs','quality.mjs'].map(name=>[name,sha(read('../../ground/'+name))]));
const speeds=[.5,.6,.7,.8,.9,1,1.1,1.2,1.3,1.4,1.5,1.6];
for(const model of ['hiker','casual']) {
  const asset=read(`../../studies/12-ground/people/${model}.glb`);
  results.assets[model]=sha(asset);
  const {scene,animations}=await parseFile(asset),walk=animations.find(c=>c.name==='walk');
  for(const speed of speeds) {
    const {take,report}=await doctor(scene,walk,{speed,looped:true});
    const stride=new Vector3(0,0,speed*walk.duration);
    const plan={chains:take.detection.chains,looped:true,stride,floor:0,windows:[]};
    const base=replay(take.root,take.rawClip,plan);
    const row={model,speed,development:model==='hiker' && speed===1,decision:report.status};
    for(const [arm,action] of Object.entries({one,two,guarded:()=>take})) {
      try {
        // Isolated actors and unmodified reference for both submissions.
        const source=await parseFile(asset),input=source.animations.find(c=>c.name==='walk');
        const b=await action(source.scene,input,speed);
        if(b.root===source.scene || b.stride.distanceTo(stride)>1e-5 || b.clip.duration!==walk.duration) throw Error('Clock, clone or stride contract');
        const measured=measureWalk(scene,walk,b);
        const {metrics:m}=replay(b.root,b.clip,plan,base);
        if(new Vector3(...m.netTravel).distanceTo(new Vector3(...base.metrics.netTravel))>.001) throw Error('Travel differs by over 1 mm');
        const peak=Math.max(...measured.map(x=>x.fixedMm));
        row.raw=measured.map(x=>round(x.rawMm));
        row[arm]={mm:measured.map(x=>round(x.fixedMm)),pass:peak<10,seamMm:round(m.seamMm),reversedFrames:m.reversedFrames,
          kneePeak:round(m.knee.peakAccel),ankleRms:round(m.ankle.rmsAccel),rmsEditDeg:round(m.rmsPoseEditDeg)};
      } catch(e) {row[arm]={pass:false,error:e.message};}
    }
    results.rows.push(row);
  }
}
for(const key of ['one','two','guarded']) {
  const hidden=results.rows.filter(r=>!r.development).map(r=>r[key]);
  const valid=hidden.filter(r=>!r.error);
  const median=field=>{const values=valid.map(field).sort((a,b)=>a-b);return values.length?round((values[(values.length-1)>>1]+values[values.length>>1])/2):null;};
  const summary={n:hidden.length,errors:hidden.length-valid.length,pass:hidden.filter(r=>r.pass).length,
    medianWorstFootMm:median(r=>Math.max(...r.mm)),medianKneePeak:median(r=>r.kneePeak),medianAnkleRms:median(r=>r.ankleRms)};
  results.implementations[key]={...results.implementations[key],hidden:summary};
}
console.log(JSON.stringify(results.implementations,null,2));
if(process.argv.includes('--write')) writeFileSync(new URL('results.json',import.meta.url),JSON.stringify(results,null,2)+'\n');
