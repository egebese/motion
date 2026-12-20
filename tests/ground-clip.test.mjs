import {test} from 'node:test';
import assert from 'node:assert/strict';
import {AnimationClip,AnimationMixer,Bone,Group,LoopOnce,Quaternion,QuaternionKeyframeTrack,Vector3,VectorKeyframeTrack} from 'three';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {autoRepair} from '../ground/clip.mjs';
import {discoverRig} from '../ground/anatomy.mjs';

function joint(parent,name,x,y,z) {
  const b=new Bone();b.name=name;b.position.set(x,y,z);parent.add(b);return b;
}
function actor() {
  const scene=new Group(),hips=joint(scene,'Hips',0,.94,0);
  for(const side of ['Left','Right']) {
    const upper=joint(hips,'mixamorig'+side+'UpLeg',side==='Left'?.1:-.1,0,0);
    const shin=joint(upper,'mixamorig'+side+'Leg',0,-.42,.09);
    const foot=joint(shin,'mixamorig'+side+'Foot',0,-.42,-.09);
    joint(foot,'mixamorig'+side+'ToeBase',0,-.08,.14);
  }
  return scene;
}
const motion=(z,mid=z/2)=>new AnimationClip('take',1,[
  new VectorKeyframeTrack('.position',[0,.5,1],[0,0,0,0,0,mid,0,0,z]),
  new VectorKeyframeTrack('Hips.scale',[0,1],[1,1,1,1,1,1])
]);
function play(root,clip,name) {
  const mix=new AnimationMixer(root),action=mix.clipAction(clip);
  action.setLoop(LoopOnce,1);action.clampWhenFinished=true;action.play();
  const node=root.getObjectByName(name);
  return [0,.5,1].map(t=>{mix.setTime(t);return node.getWorldPosition(new Vector3());});
}

test('automatic repair refuses unknown and ambiguous skeletons',async()=>{
  await assert.rejects(autoRepair(new Group(),motion(1)),/Unsupported rig/);
  const scene=actor();
  joint(scene.getObjectByName('mixamorigLeftLeg'),'otherLeftAnkle',0,-.42,0);
  await assert.rejects(autoRepair(scene,motion(1)),/Ambiguous limb/);
});

test('explicit roles repair unknown names without renaming the rig or allowing cross-leg links',async()=>{
  const scene=actor(),clip=motion(0,.04);
  const legs=['Left','Right'].map((side,i)=>['UpLeg','Leg','Foot','ToeBase'].map((role,j)=>{
    const bone=scene.getObjectByName(`mixamorig${side}${role}`);
    return bone.name=`j${i}${j}`;
  }));
  await assert.rejects(autoRepair(scene,clip),/Unsupported rig/);
  const take=await autoRepair(scene,clip,{legs});
  for(const names of legs) {
    const before=play(clone(take.root),take.rawClip,names[3]);
    const after=play(clone(take.root),take.clip,names[3]);
    assert(before[0].distanceTo(before[1])>.035);
    assert(after[0].distanceTo(after[1])<.001);
  }
  await assert.rejects(autoRepair(scene,clip,{legs:[legs[0],legs[1].with(2,legs[0][2])]}),/direct hip/);
  await assert.rejects(autoRepair(scene,clip,{legs:[legs[0],legs[0]]}),/disjoint/);
});

test('unlabelled feet stop sliding; raw and corrected clips replay independently of the source',async()=>{
  const scene=actor(),source=motion(0,.035),before=source.tracks[0].values.slice();
  const {root,rawClip,clip,detection}=await autoRepair(scene,source);
  assert.deepEqual(detection.spans,[{chain:0,first:0,last:240},{chain:1,first:0,last:240}]);
  assert.equal(detection.travel,'stationary');
  const marker='mixamorigLeftToeBase';
  const raw=play(clone(root),rawClip,marker),fixed=play(root,clip,marker);
  assert.ok(raw[1].distanceTo(raw[0])>.03);
  assert.ok(fixed[1].distanceTo(fixed[0])<1e-5);
  assert.deepEqual(scene.position.toArray(),[0,0,0]);
  assert.equal(scene.name,'');
  assert.equal(scene.parent,null);
  assert.equal(source.tracks[0].name,'.position');
  assert.deepEqual(source.tracks[0].values,before);
  assert.notEqual(root.getObjectByName(marker),scene.getObjectByName(marker));
  const scale=clip.tracks.find(t=>t.name==='Hips.scale');
  assert.deepEqual(scale.values,source.tracks[1].values);
  assert.notEqual(scale.values,source.tracks[1].values);
});

test('travelling loops sample the true last key, without applying root travel twice',async()=>{
  for(const [options,travel,z] of [[{},'authored',1],[{speed:1.5},'provided',1.5]]) {
    const {root,clip,stride,solution,detection}=await autoRepair(actor(),motion(1),{looped:true,hz:60,...options});
    assert.equal(detection.travel,travel);
    assert.ok(Math.abs(stride.z-z)<1e-6);
    assert.ok(Math.abs(solution[60*2*32+2]-solution[2]-z)<1e-6);
    assert.equal(clip.tracks.filter(t=>t.name==='.position').length,1);
    const [first,,last]=play(root,clip,'Hips');
    assert.ok(Math.abs(last.z-first.z-z)<1e-6);
  }
});

test('in-place strides use matching low-foot velocities, not animation names',async()=>{
  const scene=actor();
  const tracks=['Left','Right'].map((side,i)=>{
    const values=[];
    for(let k=0;k<=4;k++) {
      const phase=(k+2*i)%4;
      values.push(0,phase===3?-.30:-.42,[.01,-.09,-.19,-.09][phase]);
    }
    return new VectorKeyframeTrack(`mixamorig${side}Foot.position`,[0,.25,.5,.75,1],values);
  });
  // A concurrent gesture does not change the gait's seam. The hand never
  // approaches the ground and its keys must survive the inferred stride.
  for(const s of ['Left','Right']) {
    const arm=joint(scene,s+'UpperArm',0,1.3,0);
    joint(joint(arm,s+'Forearm',0,-.3,0),s+'Hand',0,-.25,0);
  }
  tracks.push(new VectorKeyframeTrack('LeftHand.position',[0,1],[0,-.25,0,.03,-.25,.04]));
  const {stride,detection}=await autoRepair(scene,new AnimationClip('',1,tracks),{hz:60});
  assert.equal(detection.travel,'estimated');
  assert.ok(Math.abs(stride.z-.4)<1e-5);
});

test('a split shin retains its keyed motion and the foot keeps its original world orientation',async()=>{
  const scene=actor(),source=motion(0,.035);
  for(const [side,s] of [['Left','L'],['Right','R']]) {
    const knee=scene.getObjectByName(`mixamorig${side}Leg`),foot=knee.children[0];
    knee.name='Knee.'+s;
    const helper=joint(knee,'Shin.'+s,0,-.08,0);
    helper.add(foot);foot.position.y+=.08;
    const q=new Quaternion().setFromAxisAngle(new Vector3(0,1,0),.08);
    source.tracks.push(new QuaternionKeyframeTrack(helper.name+'.quaternion',[0,.5,1],
      [0,0,0,1,...q.toArray(),0,0,0,1]));
  }
  const made=await autoRepair(scene,source);
  assert.equal(made.detection.method,'plant');
  const travel=clip=>clip.tracks.find(track=>track.name==='.position').values;
  assert.deepEqual(travel(made.clip),travel(made.rawClip));
  // Tighten the per-limb budget: a stationary pivot can no longer plant both
  // feet. The default must still use the body before conceding the target.
  const tight=await autoRepair(scene,source,{maxLimb:.005});
  assert.notDeepEqual(travel(tight.clip),travel(tight.rawClip));
  const held=play(clone(tight.root),tight.clip,'mixamorigLeftToeBase');
  assert(held[0].distanceTo(held[1])<.001);
  const fixed=await autoRepair(scene,source,{maxRoot:0,maxLimb:.005});
  assert.deepEqual(travel(fixed.clip),travel(fixed.rawClip));
  const missed=play(clone(fixed.root),fixed.clip,'mixamorigLeftToeBase');
  assert(missed[0].distanceTo(missed[1])>.01);
  const foot='mixamorigLeftFoot';
  const world=(clip)=>{
    const root=clone(made.root),mixer=new AnimationMixer(root);
    mixer.clipAction(clip).play();mixer.setTime(.5);
    return root.getObjectByName(foot).getWorldQuaternion(new Quaternion());
  };
  assert(world(made.rawClip).angleTo(world(made.clip))<1e-5);
  const marker='mixamorigLeftToeBase',p=play(clone(made.root),made.clip,marker);
  assert(p[0].distanceTo(p[1])<.001);
  scene.getObjectByName('Shin.L').position.y=-.3;
  await assert.rejects(autoRepair(scene,source),/Unsupported rig/);
});

test('bilateral leg vocabularies keep sides and reject incomplete pairs',async()=>{
  for(const [left,right] of [
    [['Coxa_E','Canela_E','Pé_E'],['Coxa_D','Canela_D','Pe_D']],
    [['L-Leg','L-LowerLeg','L-RearFoot'],['R-Leg','R-LowerLeg','R-RearFoot']]
  ]) {
    const scene=actor();
    for(const [side,names] of [['Right',right],['Left',left]]) {
      const foot=scene.getObjectByName(`mixamorig${side}Foot`);
      [foot.parent.parent.name,foot.parent.name,foot.name]=names;
    }
    const made=await autoRepair(scene,motion(0,.035));
    assert.deepEqual(made.detection.chains,[left,right]);
    const p=play(clone(made.root),made.clip,'mixamorigLeftToeBase');
    assert(p[0].distanceTo(p[1])<.001);
    scene.getObjectByName(left[2]).name='Unknown';
    await assert.rejects(autoRepair(scene,motion(1)),/Unsupported rig/);
  }
});

test('prefixed, sanitized feet and arms retain their own pivots and side order',()=>{
  const scene=new Group();
  for(const side of ['R','L']) {
    const add=(parent,name)=>joint(parent,'Rig'+name+side,0,.1,0);
    const foot=add(add(add(scene,'Thigh'),'Shin'),'Foot');
    add(foot,'Heel');add(add(foot,'Toe'),'Ball');
    add(add(add(add(scene,'UpperArm'),'LowerArm'),'Hand'),'Middle1');
  }
  const limbs=discoverRig(scene);
  assert.deepEqual(limbs.map(l=>l.primary.name),['RigHeelL','RigHeelR','RigHandL','RigHandR']);
  assert.equal(limbs[0].secondary.name,'RigBallL');
  assert.ok(limbs[2].offset.y>.07 && limbs[2].offset.y<.09);
});
