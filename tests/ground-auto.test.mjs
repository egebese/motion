import {test} from 'node:test';
import assert from 'node:assert/strict';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {readFileSync} from 'node:fs';
import {exportPair} from '../ground/export.mjs';
import {AnimationMixer,LoopOnce,Vector3} from 'three';
import {autoRepair} from '../ground/clip.mjs';
import {loadRig} from '../ground/node.mjs';
import {moves} from '../ground/catalog.mjs';
import {prepare,observeTake} from '../ground/evaluate.mjs';
import {sample} from '../ground/three.mjs';

const {asset,repair}=await loadRig();
const find=id=>moves.find(m=>m.id===id);

// Evaluate on the independent Caution toe window across the next lap, not
// on supports whose start and end came from the detector.
function excursion({root,stride},clip) {
  const mix=new AnimationMixer(root),action=mix.clipAction(clip);
  action.setLoop(LoopOnce,1);action.clampWhenFinished=true;action.play();
  const points=[],toe=root.getObjectByName('BallR');
  let peak=0;
  for(let f=74*8;f<=102*8;f++) {
    const lap=Math.floor(f/720);
    mix.setTime((f%720)/480);
    const p=toe.getWorldPosition(new Vector3()).addScaledVector(stride,lap);
    for(const q of points) peak=Math.max(peak,Math.hypot(p.x-q.x,p.z-q.z));
    points.push(p);
  }
  mix.stopAllAction();
  return peak*1000;
}

test('one call finds the travelling stance on a nameless clip with no contact inputs',async()=>{
  const source=asset.animations.find(c=>c.name==='Caution').clone();
  source.name='';
  for(const options of [undefined,{speed:.68}]) {
    const take=await autoRepair(asset.scene,source,options);
    assert.equal(take.detection.travel,options?'provided':'estimated');
    assert(take.stride.z>1 && take.stride.z<1.5);
    assert(excursion(take,take.rawClip)>10);
    assert(excursion(take,take.clip)<1);
  }
});

test('reopening a repaired GLB and auto-repairing its raw action keeps exactly one stride',async()=>{
  const base=readFileSync(new URL('../studies/11-escort/gauge.glb',import.meta.url));
  const take=prepare(asset,find('caution'),repair,{automatic:true});
  const file=exportPair(base.buffer.slice(base.byteOffset,base.byteOffset+base.byteLength),take);
  const {scene,animations}=await new GLTFLoader().parseAsync(file.buffer,'');
  const again=await autoRepair(scene,animations[0]);
  assert.equal(again.detection.travel,'authored');
  assert(Math.abs(again.stride.z-1.02)<1e-5);
  const reopened={root:scene,stride:again.stride};
  assert(excursion(reopened,animations[0])>80);
  assert(excursion(reopened,animations[1])<.1);
  assert(excursion(again,again.clip)<.1);
});

test('reference masks, point offsets and animation metadata cannot steer the blind solve',()=>{
  const move=find('crawl-diagonal');
  const {actor,tracks,frames,rows}=sample(asset,move,{density:2,travelFactor:1.12});
  const cfg={frames:frames+1,chains:4,hz:frames/move.duration,looped:move.loop};
  const input=observeTake(actor,tracks.raw,frames);
  const result=repair.detect(input,cfg);
  rows.fill(NaN);
  const poisoned=observeTake(actor,tracks.raw,frames);
  for(let i=12;i<poisoned.length;i+=32) poisoned[i]=NaN;
  assert.deepEqual(repair.detect(poisoned,cfg),result);
  const t=prepare(asset,move,repair,{automatic:true,travelFactor:1.12});
  assert(t.detection.recall>.9 && t.detection.precision>.8);
  assert(t.metrics.raw.denseMm>10 && t.metrics.ground.denseMm<1);
  assert(t.inferred.some(s=>s.chain>=2));
});

test('a different leg length changes the observed trajectory without redefining the scoring plane',()=>{
  const move=find('patrol');
  const bones=['ShinL','ShinR','FootL','FootR'];
  const animations=asset.animations.map(source=>{
    const clip=source.clone();
    clip.tracks=clip.tracks.filter(t=>!bones.some(n=>t.name===n+'.position'));
    return clip;
  });
  for(const [scale,aligned] of [[.88,true],[1.08,true],[.88,false]]) {
    const scene=clone(asset.scene);
    for(const n of bones) scene.getObjectByName(n).position.multiplyScalar(scale);
    const resized={...move,sample(u){
      const pose=move.sample(u);
      if(aligned) pose.travel[1]+=.84*(scale-1);
      return pose;
    }};
    const {metrics,detection}=prepare({scene,animations},resized,repair,{automatic:true});
    assert(metrics.raw.denseMm>10);
    assert(detection.recall>.98);
    if(aligned) {
      assert(metrics.ground.denseMm<1);
      assert(metrics.ground.denseHeightMm<1);
    } else {
      // Detection is allowed to compensate for proportions, scoring is not.
      assert(metrics.ground.clamped>0 && metrics.ground.denseHeightMm>10);
    }
  }
});

test('repaired control and automatic mode use identical raw poses and score the same reference points',()=>{
  const move=find('patrol');
  const m=prepare(asset,move,repair,{travelFactor:1.12});
  const a=prepare(asset,move,repair,{travelFactor:1.12,automatic:true});
  for(const k of ['raw','ik','root']) assert.deepEqual(a.metrics[k],m.metrics[k]);
  assert.deepEqual(a.tracks.raw,m.tracks.raw);
  assert.equal(a.metrics.ground.contacts,m.metrics.ground.contacts);
  assert(a.metrics.ik.denseMm>10 && a.metrics.ground.denseMm<1);
});
