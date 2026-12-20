import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {appendFileSync,readFileSync,writeFileSync} from 'node:fs';
import {isAbsolute,relative,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {failure,summarize,trial} from './evaluate.mjs';
import {hash,readModel,readMotion} from './motion.mjs';

const file=path=>new URL(path,import.meta.url);
const json=path=>JSON.parse(readFileSync(file(path)));
const digest=path=>hash(readFileSync(file(path)));
const pins=paths=>Object.fromEntries(paths.map(p=>[p,digest(p)]));
const serialize=data=>JSON.stringify(data,(_,value)=>{
  if(typeof value==='number' && !Number.isFinite(value)) throw Error('Non-finite record');
  return value;
});
function save(path,data) {
  serialize(data);
  writeFileSync(file(path),JSON.stringify(data,null,2)+'\n',{flag:'wx'});
}
const [mode,extra]=process.argv.slice(2);
if(extra || !['--seal','--freeze','--score','--replay','--dev'].includes(mode))
  throw Error('Expected --dev, --seal, --freeze, --score or --replay');
const evaluator=pins(['PROTOCOL.md','bench.mjs','motion.mjs','metrics.mjs','evaluate.mjs','../../benchmarks/field-score.mjs']);
const cache=process.env.GROUND_EXTERNAL_CACHE;
const three=JSON.parse(readFileSync(new URL('../package.json',import.meta.resolve('three')))).version;
assert.equal(three,'0.187.0');

function external(path) {
  if(!isAbsolute(cache??'')) throw Error('Set GROUND_EXTERNAL_CACHE to the absolute external cache directory');
  const project=relative(fileURLToPath(file('../../')),cache);
  const location=resolve(cache,path);
  if(!project.startsWith('..'+sep) || !location.startsWith(resolve(cache)+sep)) throw Error('Expected files in an external cache');
  return readFileSync(location);
}
function bytes(asset) {
  const data=external(asset.path);
  assert.equal(hash(data),asset.sha256,`SHA-256 mismatch: ${asset.path}`);
  return data;
}

function inventory() {
  const {schemaVersion,models,clips,sourcesSha256}=json('inputs.json');
  assert.equal(schemaVersion,1);
  assert.equal(sourcesSha256,digest('sources.json'),'Source manifest mismatch');
  function unique(rows,keys) {
    for(const k of keys) {
      assert.ok(rows.every(r=>typeof r[k]==='string' && r[k].length),`Missing ${k}`);
      assert.equal(new Set(rows.map(r=>r[k])).size,rows.length,`Duplicate ${k}`);
    }
  }
  unique([...models,...clips],['id','path','sha256']);
  unique(models,['characterId','geometrySha256']);
  unique(clips,['motionId','poseFingerprint','member']);
  assert.equal(models.length,64);
  assert.equal(clips.filter(r=>r.category==='gait').length,576);
  assert.equal(clips.filter(r=>r.category==='control').length,117);
  assert.equal(new Set(clips.map(r=>r.style)).size,99);
  assert.ok(models.every(r=>r.id!=='pm-001' && r.path.startsWith('models/') && r.characterId===r.id));
  assert.ok(clips.every(r=>r.style!=='Neutral' && r.path.startsWith('clips/') && r.motionId===r.id &&
    ['gait','control'].includes(r.category) && Number.isInteger(r.startFrame) && Number.isInteger(r.stopFrame)));
  const assignments=models.map(model=>({model,clips:[]}));
  for(const category of ['gait','control']) {
    const sorted=clips.filter(c=>c.category===category).map(c=>[hash(c.id),c]).sort(([a],[b])=>a<b?-1:a>b?1:0);
    sorted.forEach(([,c],i)=>assignments[i%models.length].clips.push(c));
  }
  return assignments;
}

function seal() {
  assert.deepEqual(evaluator,json('protocol.lock.json'),'Protocol or evaluator changed');
  const engine=pins(['doctor.mjs','quality.mjs','continuous.mjs','clip.mjs','surface.mjs','anatomy.mjs','rig.mjs','wasm.mjs','motion_ground.wasm']
    .map(name=>'../../ground/'+name));
  return {protocol:digest('protocol.lock.json'),inputs:digest('inputs.json'),engine,three};
}

async function run(assignments,doctor,freeze) {
  const record=mode==='--score',path=file('attempts.jsonl');
  if(record) writeFileSync(path,'',{flag:'wx'});
  const rows=[],models=[],seen=new Map(),journal=createHash('sha256');
  let valid=true;
  for(const {model,clips} of assignments) {
    const {id,rigFamily}=model;
    let loaded;
    try {
      loaded=await readModel(bytes(model));
      models.push({id,rigFamily,geometry:model.geometrySha256,...loaded.description});
    } catch(error) {
      if(error.code) valid=false;
      models.push({id,rigFamily,...failure('model-error',error)});
    }
    for(const asset of clips) {
      const {motionId,actorId,category,style,movementType,controlType}=asset;
      const row={motionId,actorId,category,style,movementType,controlType,character:id};
      let source;
      try {source=readMotion(bytes(asset),asset);}
      catch(error) {
        if(error.code) valid=false;
        Object.assign(row,failure('import-error',error));
      }
      if(source) {
        const other=seen.get(source.performance);
        if(other) Object.assign(row,{status:'duplicate',duplicateOf:other});
        else {
          seen.set(source.performance,motionId);
          try {Object.assign(row,await trial(source,loaded,doctor));}
          catch(error) {Object.assign(row,failure('reference-error',error),{performance:source.performance,cut:source.cut});}
        }
      }
      const line=serialize(row)+'\n';
      if(record) appendFileSync(path,line);
      journal.update(line);rows.push(row);
    }
    console.log(`${id}: ${rows.length} attempts logged`);
  }
  assert.deepEqual(seal(),freeze,'Candidate changed during run');
  const summary=summarize(rows,models);
  const report={freeze:digest('freeze.json'),attemptsSha256:journal.digest('hex'),valid,...summary};
  if(!valid) report.meetsTargets=false;
  if(record) save('results.json',{node:process.version,...report});
  else {
    const {node,...expected}=json('results.json');
    assert.equal(digest('attempts.jsonl'),expected.attemptsSha256,'Changed journal');
    assert.deepEqual(report,expected,'Replay differs');
  }
  console.log({valid,meetsTargets:report.meetsTargets,...report.population});
  if(!valid) throw Error('Invalid experiment: inspect file integrity errors in results and journal');
  if(record && !report.meetsTargets) process.exitCode=1;
}

if(mode==='--seal') save('protocol.lock.json',evaluator);
else if(mode==='--dev') {
  const {doctor}=await import('../../ground/doctor.mjs');
  const source=readMotion(external('development/Neutral_FW.bvh'),{animationIndex:0,startFrame:327,stopFrame:7445,metresPerUnit:.01});
  const model=await readModel(external('development/001.glb'));
  const row=await trial(source,model,doctor);
  assert.ok(row.windows.every(w=>w.length));
  for(const branch of [row.native,row.transfer]) {
    assert.equal(branch.status,'reference-ready',branch.reason);
    for(const k of ['untreated','ik','referenceIK','auto','doctor']) assert.ok(Number.isFinite(branch[k].peakMm),serialize(branch[k]));
    assert.ok(branch.referenceIK.peakMm<branch.untreated.peakMm);
    const {tp,fp,tn,fn}=branch.auto.contacts;
    assert.equal(tp+fp+tn+fn,2*row.frames);
  }
  console.log('Excluded development case only:',serialize(row));
} else {
  const assignments=inventory();
  const fingerprint=seal();
  if(mode==='--freeze') {
    for(const {model,clips} of assignments) {
      bytes(model);
      for(const clip of clips) bytes(clip);
    }
    save('freeze.json',fingerprint);
    console.log('Frozen; no scoring performed.',digest('freeze.json'));
  } else {
    assert.deepEqual(fingerprint,json('freeze.json'),'Wrong inputs, dependencies, or candidate');
    const {doctor}=await import('../../ground/doctor.mjs');
    await run(assignments,doctor,fingerprint);
  }
}
