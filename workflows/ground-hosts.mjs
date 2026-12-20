// Real editor processes, one at a time. Never run this concurrently with a
// benchmark or a second instance of the same Unreal project.
import {execFileSync} from 'node:child_process';
import {appendFileSync,mkdtempSync,readFileSync,writeFileSync,mkdirSync,rmSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {sample} from '../ground/three.mjs';
import {limits,observeTake} from '../ground/evaluate.mjs';
import {loadRig} from '../ground/node.mjs';
import {moves} from '../ground/catalog.mjs';
import {observation} from '../research/ground-force/bench.mjs';
import {warp} from '../research/ground-force/warp.mjs';
import {AnimationMixer,LoopOnce} from 'three';
import {parseGeometry} from '../benchmarks/field-source.mjs';
import {discoverRig,observeRig} from '../ground/anatomy.mjs';
const base=fileURLToPath(new URL('../',import.meta.url));
const scratch=mkdtempSync(join(resolve(process.env.MG_WORK??base),'mg-'));
const env={...process.env,TMPDIR:scratch+'/',MG_PROJECT_PARENT:scratch,MG_BATCH:scratch,
  MG_LIB:process.env.MG_LIB??join(base,'ground/libmotion_ground.dylib'),MG_FIXTURE:join(base,'ground/fixture.json')};
const {asset,repair}=await loadRig(),cases=[],hash=createHash('sha256');
console.log('Batch scratch:',scratch);
const density=4,chains=4;
const roll=process.argv.includes('--walk');
const automatic=roll || process.argv.includes('--auto');
function record({pathDelta,velocityDelta,pivotOffset,...item},slab) {
  // Keep numerical hints in the same f64 stream as the observations.
  // Decimal round trips differ across the editor JSON readers.
  const hint=pathDelta??(velocityDelta ? Float64Array.from(velocityDelta) :
    pivotOffset!==undefined ? Float64Array.of(pivotOffset) : null);
  if(hint) item.hint=pathDelta?'path':velocityDelta?'velocity':'pivot';
  item.file=cases.length+'.bin';
  hash.update(JSON.stringify(item)).update(slab);
  const target=join(scratch,item.file);
  writeFileSync(target,slab);
  if(hint) {
    hash.update(hint);
    appendFileSync(target,hint);
  }
  cases.push(item);
}
function detected(item,raw) {
  const labeled=repair.detect(raw,item);
  const slab=item.preserveRoll || item.velocityDelta || item.pathDelta || item.pivotOffset!==undefined ?
    repair.walk(labeled,item) : repair(labeled,item);
  assert(slab,`Insufficient evidence on ${item.id}`);
  // Editors see only observations, never the predicted or reference mask.
  for(let i=0;i<slab.length;i+=32) slab.set(raw.subarray(i+9,i+17),i+9);
  record(item,slab);
}
if(roll) {
  const samples=JSON.parse(readFileSync(join(base,'research/ground-force/samples.json')));
  for(const [id,{delta,speed}] of Object.entries(samples)) {
    const {rows,options}=observation(delta,speed*1.12);
    const item={id,...options,looped:0};
    detected({...item,preserveRoll:true},rows);
    detected({...item,velocityDelta:[speed*.12,0]},rows);
    const pathDelta=new Float64Array(2*item.frames);
    for(let i=0;i<item.frames;i++) {
      const t=i/item.hz;
      pathDelta[2*i]=.012*speed*t*t;
      pathDelta[2*i+1]=.04*Math.sin(t);
      for(let c=0;c<item.chains;c++) for(const j of [0,3,6,9,13]) {
        const k=32*(i*item.chains+c)+j;
        rows[k]+=pathDelta[2*i]-.12*speed*t;
        rows[k+2]+=pathDelta[2*i+1];
      }
    }
    detected({...item,pathDelta},rows);
    for(const kind of ['ramp','reversal','turn','nominalTurn']) {
      const warped=warp({delta,speed},kind);
      detected({...item,preserveRoll:true},warped.rows);
    }
  }
  const fast=JSON.parse(readFileSync(join(base,'research/ground-force/fast.json')));
  for(const id of ['WBDS15walkT07','WBDS17walkT07']) {
    const {delta,speed}=fast[id];
    for(const factor of [.88,1.12]) {
      const {rows,options}=observation(delta,speed*factor);
      detected({id,...options,looped:0,preserveRoll:true},rows);
    }
  }
  const hard=Object.assign({},...['fast','holdout','replication','final'].map(group=>
    JSON.parse(readFileSync(join(base,`research/ground-force/${group}.json`)))));
  for(const [id,sample] of Object.entries(hard)) {
    if(sample.excluded) continue;
    for(const kind of ['turn','ramp','reversal']) {
      const previouslyMissed=kind==='turn'
        ? ['13walkT07','38walkT05','42walkT05','30walkT02','45walkT05','49walkT05','50walkT02']
        : kind==='ramp'?['27walkT08']:['27walkT08','47walkT05'];
      if(!previouslyMissed.includes(id.slice(4))) continue;
      const {rows,options}=warp(sample,kind);
      detected({id,...options,looped:0,preserveRoll:true},rows);
    }
  }
  const slow=JSON.parse(readFileSync(join(base,'research/ground-force/pivot.json')));
  for(const id of ['WBDS01walkT04','WBDS03walkT04','WBDS09walkT04','WBDS13walkT04','WBDS15walkT04']) {
    const {rows,options,pivotOffset}=warp(slow[id],'turn','pivot');
    detected({id,...options,looped:0,pivotOffset},rows);
    if(id==='WBDS01walkT04') detected({id,...options,looped:0,preserveRoll:true},warp(slow[id],'reversal','pivot').rows);
  }
  // Compare the actual rigid legs, not just marker proxies. Include the
  // sharp brake and the short-legged rig that exposed body lurches.
  for(const [id,file] of [['astronaut','travel.glb'],['knight','travel-knight.glb'],['walker','travel-walker.glb']]) {
    const bytes=readFileSync(join(base,'research/ground-force',file));
    const {scene,animations}=await parseGeometry(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length));
    const rig=discoverRig(scene);
    for(const clip of animations) {
      const mixer=new AnimationMixer(scene),action=mixer.clipAction(clip);
      action.setLoop(LoopOnce,1);action.clampWhenFinished=true;action.play();
      const hz=240,frames=Math.round(clip.duration*hz)+1;
      const rows=new Float64Array(frames*rig.length*32);
      for(let i=0;i<frames;i++) {
        mixer.setTime(i/hz);scene.updateMatrixWorld(true);observeRig(rig,rows,i);
      }
      mixer.stopAllAction();
      const item={id:`${id}-${clip.name}`,frames,chains:rig.length,hz,looped:0,blend:24,
        mode:1,maxRoot:.06,maxLimb:.20};
      detected(item,rows);
      if(id==='astronaut') detected({...item,preserveRoll:true},rows);
    }
  }
  // Also exercise the ordinary ABI and a delta carried through a seam.
  const move=moves.find(m=>m.loop);
  const {actor,tracks,frames:n}=sample(asset,move,{density,travelFactor:1.12});
  const raw=observeTake(actor,tracks.raw,n);
  const item={id:move.id,frames:n+1,chains,looped:1,...limits,blend:limits.blend*density,hz:n/move.duration};
  detected({...item},raw);
  detected({...item,velocityDelta:[0,.12]},raw);
  const pathDelta=new Float64Array(2*(n+1));
  for(let f=0;f<=n;f++) pathDelta[f*2+1]=.08*f/n+.01*Math.sin(2*Math.PI*f/n);
  detected({...item,pathDelta},raw);
} else for(const travelFactor of [1,1.12]) for(const move of moves) {
  const {actor,tracks,rows,frames:n}=sample(asset,move,{density,travelFactor});
  const item={id:move.id,travelFactor,frames:n+1,chains,looped:Number(move.loop),...limits,
    blend:limits.blend*density};
  if(automatic) {
    item.hz=n/move.duration;
    detected(item,observeTake(actor,tracks.raw,n));
  } else record(item,repair(rows,item));
}
const digest=hash.digest('hex');
writeFileSync(join(scratch,'batch.json'),JSON.stringify({digest,cases}));
const report={digest,motions:new Set(cases.map(c=>c.id)).size,cases:cases.length,hosts:{}};
const fixtureReport=join(scratch,'fixture-report.json');
const script=join(base,'benchmarks/ground-host.py');
const unreal=join(base,'integrations/unreal');
for(const dir of ['Content','Saved','DerivedDataCache']) mkdirSync(join(unreal,dir),{recursive:true});
for(const [host,cmd,...args] of [
  ['blender',env.BLENDER??'/Applications/Blender.app/Contents/MacOS/Blender','--background','--threads','2','--factory-startup','--disable-autoexec','--python-exit-code','1','--python',script],
  ['unity','sh','integrations/unity/verify.sh',env.MG_LIB],
  ['unreal',env.UE_EDITOR??'/Users/Shared/Epic Games/UE_5.9/Engine/Binaries/Mac/UnrealEditor-Cmd',join(unreal,'MotionTransfer.uproject'),'-run=pythonscript',`-script=${script}`,'-unattended','-nullrhi','-nosound','-nop4','-nosplash','-NoLiveCoding','-NoShaderCompile','-corelimit=2','-corelimitphysical=2','-DDC=MotionTransfer',`-UserDir=${join(unreal,'Saved/User')}`,`-abslog=${join(scratch,'unreal.log')}`]
]) {
  const path=join(scratch,host+'.json');
  console.log('Starting',host);
  execFileSync(cmd,args,{cwd:base,env:{...env,MG_HOST:host,MG_BATCH_REPORT:path,MG_REPORT:fixtureReport},stdio:'inherit'});
  const r=JSON.parse(readFileSync(path,'utf8'));
  assert.equal(r.digest,digest);assert.equal(r.cases,cases.length);
  assert.equal(r.values,cases.reduce((v,c)=>v+c.frames*c.chains*15,0));
  assert(r.maxError<=1e-8 && r.ok);
  report.hosts[host]=r;
  if(host==='unity' && automatic) {
    const {automaticRawM,automaticFixedM}=JSON.parse(readFileSync(fixtureReport,'utf8'));
    report.unityStance={automaticRawM,automaticFixedM};
  }
}
console.log(report);
writeFileSync(join(base,'ground/evidence',roll?'hosts-walk.json':automatic?'hosts-auto.json':'hosts.json'),JSON.stringify(report,null,2)+'\n');
rmSync(scratch,{force:true,recursive:true});
