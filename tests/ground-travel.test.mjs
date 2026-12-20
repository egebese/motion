import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Vector3,AnimationMixer,LoopOnce,Quaternion} from 'three';
import {parseFile} from '../ground/files.mjs';
import {adaptTravel} from '../ground/travel.mjs';
import {doctor} from '../ground/doctor.mjs';
import {followThrough} from '../ground/review.mjs';

const open=p=>parseFile(readFileSync(new URL(p,import.meta.url)));
function trace(root,clip,name) {
  const mixer=new AnimationMixer(root),action=mixer.clipAction(clip);
  const node=root.getObjectByName(name),path=[];
  action.setLoop(LoopOnce,1);action.clampWhenFinished=true;action.play();
  for(let i=0;i<=240;i++) {
    mixer.setTime(i/240*clip.duration);root.updateMatrixWorld(true);
    path.push(new Vector3().setFromMatrixPosition(node.matrixWorld));
  }
  mixer.stopAllAction();root.updateMatrixWorld(true);
  return path;
}

test('an explicit velocity change reaches the new endpoint exactly once without erasing the old path',async()=>{
  const {scene,animations}=await open('../research/ground-force/travel.glb');
  const brake=animations.find(a=>a.name==='Brake');
  const neutral=await adaptTravel(scene,brake,[0,0]);
  const edit=await adaptTravel(scene,brake,[.12,-.03]);
  assert(edit.changed);
  const hips=edit.root.getObjectByName(edit.detection.chains[0][0]).parent.name;
  const source=trace(scene,brake,hips),still=trace(neutral.root,neutral.clip,hips);
  const control=trace(edit.root,edit.rawClip,hips),baked=trace(edit.root,edit.clip,hips);
  const delta=new Vector3(.12,0,-.03).multiplyScalar(brake.duration);
  for(let i=0;i<source.length;i++) {
    assert(source[i].distanceTo(still[i])<1e-6);
    assert(source[i].clone().addScaledVector(delta,i/240).distanceTo(control[i])<1e-5);
  }
  const prescribed=control.at(-1).clone().sub(control[0]);
  assert(prescribed.distanceTo(baked.at(-1).clone().sub(baked[0]))<.001);
  const ankle=edit.detection.chains[0][2];
  const uncorrected=trace(edit.root,edit.rawClip,ankle),adapted=trace(edit.root,edit.clip,ankle);
  assert(adapted.some((p,i)=>p.distanceTo(uncorrected[i])>.005));
  await assert.rejects(adaptTravel(scene,brake,[Infinity,0]),/deltaX/);
  const other=await open('../research/ground-force/travel.glb');
  for(const chain of edit.detection.chains.slice(0,2))
    other.scene.getObjectByName(chain[1]).position.multiplyScalar(.85);
  const mismatched=brake.clone();
  mismatched.duration+=.1;
  await assert.rejects(adaptTravel(other.scene,mismatched,[.12,-.03],{sourceTake:edit}),/same clock/);
  const transferred=await adaptTravel(other.scene,brake,[.12,-.03],{sourceTake:edit});
  assert.deepEqual(transferred.detection.spans,edit.detection.spans);
});

test('a discontinuity on an unreported knee is visible to the whole-take review',async()=>{
  const {scene,animations}=await open('../studies/12-ground/people/hiker.glb');
  const {take,report}=await doctor(scene,animations.find(a=>a.name==='walk'),{speed:1,inspect:true});
  const damaged=take.rawClip.clone(),knee=damaged.tracks.find(t=>t.name==='calf_R.quaternion');
  const i=4*Math.floor(knee.times.length/2);
  const q=new Quaternion().setFromAxisAngle(new Vector3(1,0,0),.4);
  q.multiply(new Quaternion().fromArray(knee.values,i)).toArray(knee.values,i);
  const clean=followThrough(take,take.root,take.rawClip,report);
  const changed=followThrough(take,take.root,damaged,report);
  assert.deepEqual(clean.reasons,[]);
  assert(changed.reasons.includes('excess-whole-step-jerk'));
  assert(changed.editedJerk>changed.rawJerk);
});
