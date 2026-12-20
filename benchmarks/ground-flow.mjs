// Replay the baked rotations rather than the solver targets. Include both
// feet, every swing and every landing, even outside the slide score windows.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {isAbsolute,join} from 'node:path';
import {AnimationMixer,LoopOnce,Vector3} from 'three';
import {ground} from '../ground/wasm.mjs';
import {autoRepair} from '../ground/clip.mjs';
import {models,loadModel,parseGeometry} from './field-source.mjs';
import {cases,trials} from './field-protocol.mjs';
import {walkProtocol} from '../research/ground-force/replay.mjs';

const hz=60;
const bytes=name=>readFileSync(new URL('../'+name,import.meta.url));
const sha=data=>createHash('sha256').update(data).digest('hex');
const external=process.argv.includes('--external');
const current=bytes('ground/motion_ground.wasm');
const rc6=await ground(current);
let rc5,report;
if(!external) {
  const archived=bytes('exports/motion-ground-0.3.0-rc.5.tgz');
  assert.equal(sha(archived),'528efe2a03b1c62c4cf9c1c3aab19fecd48adf2f0a9aabca9e7eb219b6a06ab7');
  // Same adapter, only the number cruncher changes.
  const old=execFileSync('tar',['-xOzf','-','package/motion_ground.wasm'],{input:archived});
  rc5=await ground(old);
  report={hz,rc5:sha(old),rc6:sha(current),continuous:[],loops:[]};
}

function sample(take,clip,spec) {
  const {root,stride,detection:{chains,looped}}=take;
  const mixer=new AnimationMixer(root),action=mixer.clipAction(clip);
  action.setLoop(LoopOnce,1);action.clampWhenFinished=true;action.play();
  const names=[spec.carrier??'Bone',...chains.slice(0,2).map(c=>c[1]),...chains.slice(0,2).map(c=>c[2]),...spec.markers];
  const nodes=names.map(name=>{
    if(!name) return null; // a rigid single leg has neither a knee nor an ankle
    const node=root.getObjectByName(name);
    assert(node,`Missing replay node: ${name}`);
    return node;
  });
  const count=Math.floor(clip.duration*hz*(looped?2:1)+1e-5);
  const tracks=nodes.map(()=>[]);
  const meshes=[];
  if(spec.probes) {
    root.traverse(node=>{if(node.isSkinnedMesh) meshes.push(node);});
    for(const probe of spec.probes) tracks.push([]);
  }
  for(let f=0;f<=count;f++) {
    const t=f/hz,lap=looped?Math.floor(t/clip.duration):0;
    action.paused=false;
    mixer.setTime(Math.min(t-lap*clip.duration,clip.duration));
    root.updateMatrixWorld(true);
    for(let i=0;i<nodes.length;i++) if(nodes[i]) tracks[i].push(new Vector3().setFromMatrixPosition(nodes[i].matrixWorld).addScaledVector(stride,lap));
    if(spec.probes) for(const [j,probe] of spec.probes.entries()) {
      const mesh=meshes[probe.mesh];
      const p=typeof probe==='string'?nodes[5+j].getWorldPosition(new Vector3()):
        mesh.getVertexPosition(probe.vertex,new Vector3()).applyMatrix4(mesh.matrixWorld);
      tracks[nodes.length+j].push(p.addScaledVector(stride,lap));
    }
  }
  mixer.stopAllAction();root.updateMatrixWorld(true);
  return tracks;
}

const round=x=>+x.toFixed(4);
function movement(...tracks) {
  const v=new Vector3();
  let frameMm=0,peak=0,t=0,sum=0,n=0;
  for(const path of tracks) for(let f=1;f<path.length;f++) {
    frameMm=Math.max(frameMm,1000*path[f].distanceTo(path[f-1]));
    if(f<2) continue;
    const a=v.addVectors(path[f],path[f-2]).addScaledVector(path[f-1],-2).length()*hz*hz;
    if(a>peak) {peak=a;t=(f-1)/hz;}
    sum+=a*a;n++;
  }
  assert(Number.isFinite(sum) && n>0);
  return {peakFrameMm:round(frameMm),peakAcc:round(peak),peakAt:round(t),rmsAcc:round(Math.sqrt(sum/n))};
}

function measure([body,left,right,foot,other,toe,tip,soleA,soleB],raw) {
  const result={body:movement(body),knee:left.length?movement(left,right):null,ankle:foot.length?movement(foot,other):null,toe:movement(toe,tip)};
  if(soleA) result.sole=movement(soleA,soleB);
  if(raw) {
    let reversals=0;
    const a=new Vector3(),b=new Vector3();
    for(let f=1;f<body.length;f++) {
      a.subVectors(raw[f],raw[f-1]);b.subVectors(body[f],body[f-1]);
      if(a.lengthSq()>4e-6 && a.dot(b)<0) reversals++;
    }
    result.reversedFrames=reversals;
    result.bodyEdit=movement(body.map((p,f)=>p.sub(raw[f])));
  }
  return result;
}

async function pair(id,scene,clip,options) {
  const spec=trials[id];
  const a=await autoRepair(scene,clip,{repair:rc5,...options});
  const b=await autoRepair(scene,clip,{repair:rc6,...options});
  assert.deepEqual(b.detection,a.detection);
  assert.deepEqual(b.stride,a.stride);
  assert.equal(clip.duration,b.clip.duration);
  const reference=sample(a,a.rawClip,spec);
  const replay=take=>measure(sample(take,take.clip,spec),reference[0]);
  return {model:id,clip:clip.name,method:b.detection.method,raw:measure(reference),rc5:replay(a),rc6:replay(b)};
}

// Apply the same full-step checks to every paired replay, including the
// unedited bypass. Never amend the original blind slide criterion.
async function externalFlow() {
  const dir=process.env.GROUND_BLIND_CACHE;
  assert(dir && isAbsolute(dir),'Set GROUND_BLIND_CACHE to the absolute path of the downloaded GLBs');
  const {MeshoptDecoder}=await import('three/addons/libs/meshopt_decoder.module.js');
  const data=bytes('research/ground-blind/rc8.json');
  const {version,executables,rows}=JSON.parse(data);
  for(const [file,pin] of Object.entries(executables)) assert.equal(sha(bytes(file)),pin,file);
  const {assets}=JSON.parse(bytes('research/ground-blind/inputs.json'));
  const paired=[];
  for(const asset of assets) {
    const clips=rows.filter(r=>r.id===asset.id && r.byFootMm);
    if(!clips.length) continue;
    const b=readFileSync(join(dir,asset.id+'.glb'));
    assert.equal(sha(b),asset.sha256,asset.id);
    const {scene,animations}=await parseGeometry(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),MeshoptDecoder);
    for(const row of clips) {
      const clip=animations.find(a=>a.name===row.clip);
      const take=await autoRepair(scene,clip,{repair:rc6});
      assert.equal(take.detection.method,row.method);
      const spec={...asset,probes:row.probes};
      const reference=sample(take,take.rawClip,spec);
      const raw=measure(reference),fixed=measure(sample(take,take.clip,spec),reference[0]);
      paired.push({id:asset.id,clip:row.clip,method:row.method,looped:take.detection.looped,raw,fixed});
      console.log(asset.id,row.clip,'ankle RMS m/s²',raw.ankle?.rmsAcc??'n/a','→',fixed.ankle?.rmsAcc??'n/a',
        'body mm/frame',raw.body.peakFrameMm,'→',fixed.body.peakFrameMm,'reversals',fixed.reversedFrames);
    }
  }
  assert.equal(paired.length,rows.filter(r=>r.byFootMm).length);
  return {version,hz,followup:sha(data),paired};
}

if(external) report=await externalFlow();
else for(const model of models) {
  const {id}=model;
  const b=bytes('research/ground-force/travel'+(id==='astronaut'?'':'-'+id)+'.glb');
  const travel=await parseGeometry(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength));
  for(const clip of travel.animations) {
    const item=await pair(id,travel.scene,clip,{});
    report.continuous.push(item);
    const change=k=>[item.rc5,item.rc6].map(s=>s[k].peakFrameMm.toFixed(2)).join(' → ');
    console.log(id,clip.name,'peak mm/frame · body edit',change('bodyEdit'),'ankles',change('ankle'));
    report.continuous.push(await pair(id,travel.scene,clip,{sourceSpeed:walkProtocol(id).speed}));
    if(id==='astronaut') report.continuous.push(await pair(id,travel.scene,clip,{preserveRoll:true}));
  }
  const {scene,animations}=await loadModel(model);
  for(const row of cases(model)) {
    const clip=animations[row.clipIndex];
    const play={looped:true,travel:u=>row.velocity.map(v=>v*clip.duration*u)};
    report.loops.push({id:row.id,...await pair(id,scene,clip,play)});
  }
}
const destination=external?'research/ground-blind/flow-rc8.json':'ground/evidence/flow.json';
if(process.argv.includes('--write')) writeFileSync(new URL('../'+destination,import.meta.url),JSON.stringify(report,null,2)+'\n');
else if(external) assert.deepEqual(report,JSON.parse(bytes(destination)));
