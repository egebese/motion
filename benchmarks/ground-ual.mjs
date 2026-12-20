// An independent, unmodified GLB and a different skeleton. Not a gallery row.
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {AnimationMixer,Group,Vector3,LoopOnce} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {autoRepair,repairClip} from '../ground/clip.mjs';
import {ground} from '../ground/wasm.mjs';

const path=process.env.STRIDE_WALK_GLB;
if(!path) throw Error('Set STRIDE_WALK_GLB to the CC0 UAL1_Standard.glb file (see ground/README.md)');
const b=readFileSync(path),sha256=createHash('sha256').update(b).digest('hex');
if(sha256!=='69591853d817488edaa8fd9bf8fc1d821eaeaf789f8627b3cd23b41c4ed67997') throw Error('Unexpected UAL1 build');
const {scene,animations}=await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');
const repair=await ground(readFileSync(new URL('../ground/motion_ground.wasm',import.meta.url)));
// Inclusive windows in sixteenths of a cycle from visual inspection of the
// two raw forefoot trajectories. Joint centres, not the skin or sole surface.
const cases=[['Walk_Loop',1.14,[2,9],[10,17]],['Walk_Formal_Loop',.84,[2,9],[10,17]],
  ['Crouch_Fwd_Loop',.64,[0,10],[9,17]],['Jog_Fwd_Loop',5.4,[1,3],[9,11]],
  ['Sprint_Loop',8,[1,3],[10,11]],...['Pistol_Shoot','Pistol_Reload','Punch_Cross','Spell_Simple_Shoot'].map(n=>[n,0,[0,16],[0,16]])];
const chains=['l','r'].map(s=>['thigh_','calf_','foot_'].map(n=>n+s));
function measure(root,clip,spans,travel,raw) {
  const mix=new AnimationMixer(root),a=mix.clipAction(clip);
  a.setLoop(LoopOnce,1);a.clampWhenFinished=true;a.play();
  const n=Math.round(clip.duration*240)*2, points=spans.map(()=>[]),stride=new Vector3().fromArray(travel(1));
  const markers=['ball_l','ball_r'].map(name=>root.getObjectByName(name));
  for(let f=0;f<=n;f++) {
    const u=f/n;
    if(raw) root.position.fromArray(travel(u));
    mix.setTime(clip.duration*u);root.updateMatrixWorld(true);
    spans.forEach(([start,end],i)=>{
      const wrap=16*u<start;
      if((u+Number(wrap))*16>end||wrap && f===0) return;
      const p=markers[i].getWorldPosition(new Vector3());
      if(wrap) p.add(stride);
      points[i].push(p);
    });
  }
  mix.stopAllAction();
  let peak=0;
  for(const set of points) {
    if(set.length<3) throw Error('Insufficient coverage');
    for(let i=1;i<set.length;i++) for(let j=0;j<i;j++) peak=Math.max(peak,(set[i].x-set[j].x)**2+(set[i].z-set[j].z)**2);
  }
  return Math.sqrt(peak)*1000;
}
const rows=[];
for(const [id,speed,...spans] of cases) {
  const clip=animations.find(a=>a.name===id),travel=u=>[0,0,speed*clip.duration*u];
  const support=(rig,u)=>spans.map(([start,end],i)=>{
    const t=speed>0 && u===1 ? 0 : u*16;
    if(t<start ? t+16>end : t>end) return null;
    const point=rig.getObjectByName(i?'ball_r':'ball_l').getWorldPosition(new Vector3());
    return {point,height:point.y}; // isolate horizontal drift, don't guess heel thickness
  });
  const raw=measure(new Group().add(clone(scene)),clip,spans,travel,true);
  const row={id,speed,spans,raw};
  for(const [key,mode] of [['root',0],['ik',2],['ground',1]]) {
    const result=repairClip(repair,scene,clip,{chains,support,travel,mode,hz:240,looped:speed>0});
    row[key]=measure(result.root,result.clip,spans,travel,false);
    if(!Number.isFinite(row[key])) throw Error('Invalid pose');
  }
  // No joint map, contact labels or stance windows are given to the adapter.
  // Compare identical game travel first. Then separately evaluate the fully
  // automatic case on its own deduced travel, not the reference speed.
  const automatic=await autoRepair(scene,clip,{repair,speed,looped:speed>0});
  row.auto=measure(automatic.root,automatic.clip,spans,travel,false);
  row.autoSpans=automatic.detection.spans.length;
  const inferred=await autoRepair(scene,clip);
  const ownTravel=u=>inferred.stride.clone().multiplyScalar(u).toArray();
  row.inferred={travel:inferred.detection.travel,stride:inferred.stride.toArray(),looped:inferred.detection.looped,
    raw:measure(inferred.root,inferred.rawClip,spans,ownTravel,false),
    fixed:measure(inferred.root,inferred.clip,spans,ownTravel,false)};
  if(![row.auto,row.inferred.raw,row.inferred.fixed].every(Number.isFinite)) throw Error('Invalid automatic pose');
  rows.push(row);
}
// Negative controls are not zero-error stances. Their expected result is
// abstention: an unsupported action must not acquire a floor constraint.
const negatives=[];
for(const id of ['Jump_Loop','Swim_Fwd_Loop','Swim_Idle_Loop']) {
  const {detection}=await autoRepair(scene,animations.find(c=>c.name===id));
  negatives.push({id,spans:detection.spans});
}
console.table(rows.map(({spans,...r})=>r));
console.table(negatives.map(({id,spans})=>({id,falseSupports:spans.length})));
if(process.argv.includes('--write')) writeFileSync(new URL('../ground/evidence/external.json',import.meta.url),JSON.stringify({sha256,units:'mm',hz:240,replayHz:480,rows,negatives},null,2)+'\n');
if(negatives.some(r=>r.spans.length)) throw Error('A flight or swim was pinned to the floor');
