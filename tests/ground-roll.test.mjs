import test from 'node:test';
import assert from 'node:assert/strict';
import {AnimationClip,AnimationMixer,Bone,Group,QuaternionKeyframeTrack,VectorKeyframeTrack,Vector3} from 'three';
import {loadModel,models} from '../benchmarks/field-source.mjs';
import {autoRepair} from '../ground/clip.mjs';
import {ground} from '../ground/wasm.mjs';
import {captures} from '../research/ground-air/source.mjs';
import {reference,score} from '../benchmarks/field-score.mjs';

const repair=await ground();
const samePose=({rawClip,clip,solution,detection})=>{
  assert.equal(detection.spans.length,0);
  assert.equal(detection.method,'bypass');
  assert.deepEqual(clip.tracks.map(t=>[t.name,t.times,t.values]),rawClip.tracks.map(t=>[t.name,t.times,t.values]));
  for(let i=0;i<solution.length;i+=32) {
    assert.equal(solution[i+30],0);
    assert.deepEqual(solution.subarray(i+6,i+9),solution.subarray(i+23,i+26));
  }
};

test('short alternating kicks do not invent travel, even when named walk',async()=>{
  const {scene,animations}=await loadModel(models[2]);
  const airborne=animations[4].clone();airborne.name='walk';
  for(const config of [{hz:24},{hz:30},{hz:48},{hz:60},{hz:120},{hz:240},{looped:false}]) {
    const result=await autoRepair(scene,airborne,{repair,...config});
    assert.equal(result.detection.refusal,'ambiguous-stride');
    assert(result.stride.length()<1e-6);
    samePose(result);
  }
  const real=animations[1].clone();real.name='fall';
  const gait=await autoRepair(scene,real,{repair});
  assert.equal(gait.detection.travel,'estimated');
  assert(gait.stride.length()>1 && gait.detection.spans.length>=2);
});

test('identical poses can travel unsupported: preserve the trajectory and the authored keys',async()=>{
  const {scene,animations}=await loadModel(models[0]);
  const walk=animations[75];
  const glide=await autoRepair(scene,walk,{repair,grounded:false,travel:u=>[.5*u,0,.2*u]});
  samePose(glide);
  assert.equal(glide.detection.refusal,'airborne');
  assert.deepEqual(glide.stride.toArray(),[.5,0,.2]);
  const strict=await autoRepair(scene,walk,{repair,preserveRoll:true});
  samePose(strict);
  assert.equal(strict.detection.refusal,'insufficient-walk-evidence');
  await assert.rejects(autoRepair(scene,walk,{repair,grounded:'false'}),/boolean grounded/);
});

test('a small export seam is not world travel; both ankle-only gaits still need stance evidence',async()=>{
  for(const {scene,clip,expected} of await captures()) {
    const result=await autoRepair(scene,clip,{repair});
    if(expected==='flight') {
      assert(result.stride.length()<.005);
      samePose(result);
    } else {
      assert.equal(result.detection.travel,'estimated');
      assert(result.stride.z>.5);
      assert.deepEqual(new Set(result.detection.spans.map(s=>s.chain)),new Set([0,1]));
    }
  }
});

test('an ankle-only robot needs a rigid shoe point, not just a motionless joint',async()=>{
  const [,walk,run]=await captures();
  for(const [{scene,clip},speed,ranges] of [
    [walk,2,[[.59,.77],[.05,.25]]],[run,1.2,[[.46,.62],[.96,1.12]]]
  ]) {
    const windows=ranges.map(([from,to],i)=>({from,to,marker:i?'r-foot':'l-foot',distalOnly:true}));
    const ref=reference(scene,clip,'hip',windows);
    const take=await autoRepair(scene,clip,{repair,speed:speed*1.12});
    const result=score(ref,take,take.stride);
    assert(result.fixedSkinMm<10 && result.fixedSkinMm<result.rawSkinMm/2);
    ref.actor.stop();
  }
});

test('known velocity change is unwrapped through a seam, without removing source drift',async()=>{
  const {scene,animations}=await loadModel(models[2]);
  const clip=animations[1];
  const base=await autoRepair(scene,clip,{speed:1.2,repair});
  const faster=await autoRepair(scene,clip,{speed:1.344,velocityDelta:[0,.144],repair});
  assert.equal(faster.detection.method,'delta');
  function track(take,animation) {
    const mix=new AnimationMixer(take.root);mix.clipAction(animation).play();
    const toe=take.root.getObjectByName('mixamorigRightToeBase');
    const points=[];
    for(const u of [.93,.97,1.01,1.05]) {
      mix.setTime(u*clip.duration);
      points.push(toe.getWorldPosition(new Vector3()).z+Math.floor(u)*take.stride.z);
    }
    mix.stopAllAction();
    return points.map(p=>p-points[0]);
  }
  const ref=track(base,base.rawClip),actual=track(faster,faster.clip);
  assert(Math.abs(ref.at(-1))>.005);
  assert(Math.max(...ref.map((p,i)=>Math.abs(p-actual[i])))<.001);
  await assert.rejects(autoRepair(scene,clip,{repair,velocityDelta:[NaN,0]}),/velocityDelta/);
});

// A repeating foot pitch proxy plus an independent carrier speed error. No
// detection mask, marker positions or travel are passed to autoRepair.
function steps(speed) {
  const rig=new Group(), tracks=[];
  function bone(parent,name,x,y,z) {
    const b=new Bone();b.name=name;b.position.set(x,y,z);parent.add(b);return b;
  }
  const hip=bone(rig,'Hips',0,.93,0);
  tracks.push(new VectorKeyframeTrack('Hips.position',[0,4],[0,.93,0,0,.93,4*(.8+speed)]));
  for(const [side,offset] of [['Left',0],['Right',.5]]) {
    const upper=bone(hip,side+'UpLeg',.1-.4*offset,0,0);
    const shin=bone(upper,side+'Leg',0,-.4,.16);
    const foot=bone(shin,side+'Foot',0,-.42,-.16);
    bone(foot,side+'ToeBase',0,-.08,.14);
    const times=[],xyz=[];
    for(let i=0;i<=400;i++) {
      const s=(i+offset*100)%100;
      const roll=.018*Math.max(0,1-s/10);
      const z=s<=60?.008*(30-s):-.24+.012*(s-60);
      const lift=s<=60?roll:.14*Math.sin(Math.PI*(s-60)/40);
      times.push(i/100);xyz.push(0,-.42+lift,z-.16+roll);
    }
    tracks.push(new VectorKeyframeTrack(foot.name+'.position',times,xyz));
  }
  return {rig,clip:new AnimationClip('',4,tracks)};
}

test('source and changed game paths preserve toe motion in world space on an incline',async()=>{
  for(const angle of [0,.18,-.18]) {
    const {rig,clip}=steps(0);
    rig.rotation.x=-angle;
    const c=Math.cos(angle),s=Math.sin(angle);
    const floorNormal=[0,c,-s],sourceTravel=u=>[0,s*3.2*u,c*3.2*u];
    const travel=u=>{
      const z=3.2*u+.28*u*u;
      return [.04*Math.sin(2*Math.PI*u),s*z,c*z];
    };
    const options={repair,hz:100,looped:false,floorNormal};
    const original=await autoRepair(rig,clip,{...options,travel:sourceTravel});
    const result=await autoRepair(rig,clip,{...options,travel,sourceTravel});
    assert.equal(result.detection.method,'path');
    assert(result.stride.distanceTo(new Vector3(...travel(1)))<1e-6);
    function positions({root},action) {
      const m=new AnimationMixer(root);m.clipAction(action).play();
      const p=[1.02,1.30,1.55,1.59].map(t=>{
        m.setTime(t);
        return root.getObjectByName('LeftToeBase').getWorldPosition(new Vector3());
      });
      m.stopAllAction();
      return p;
    }
    const before=positions(original,original.rawClip),changed=positions(result,result.rawClip);
    const solved=positions(result,result.clip);
    const error=(points,i)=>points[i].clone().sub(points[0]).sub(before[i]).add(before[0]).length();
    assert(error(changed,3)>.02);
    for(let i=1;i<solved.length;i++) assert(error(solved,i)<.0001);
    const denied=await autoRepair(rig,clip,{...options,travel,sourceTravel,grounded:false});
    samePose(denied);
  }
});

test('reject inconsistent ground orientation, competing edits and missing samples',async()=>{
  const {rig,clip}=steps(0);
  const travel=u=>[0,0,u];
  for(const options of [
    {sourceTravel:travel},{travel,sourceTravel:travel,velocityDelta:[0,.1]},
    {travel,sourceTravel:u=>[0,u,u]},{floorNormal:[0,0,0]},{floorNormal:[0,-1,0]}
  ]) await assert.rejects(autoRepair(rig,clip,{repair,...options}),/sourceTravel|floorNormal/);
  const opts={frames:4,chains:2,hz:100};
  assert.throws(()=>repair.walk(new Float64Array(256),{...opts,pathDelta:new Float64Array(7)}),/pathDelta/);
});

test('an unlabelled baked clip recovers changing speed and curved travel without an original path',async()=>{
  for(const motion of ['ramp','jump','left','right','clean-turn']) {
    const bake=async edited=>{
      const {rig,clip}=steps(0);
      const turn=motion==='right'?-1.35:motion==='left'||motion==='clean-turn'?1.35:0;
      const times=[],points=[],rotations=[];
      for(let f=0;f<=400;f++) {
        const t=f/100,yaw=turn*t/4;
        const extra=motion==='ramp'?.06*t*t-.12*t:motion==='jump'?.1*t-.22*Math.max(t-1.715,0):0;
        const radius=turn?(.8+(edited&&motion!=='clean-turn'?.12:0))*4/turn:0;
        const x=radius*(1-Math.cos(yaw)),z=turn?radius*Math.sin(yaw):.8*t+(edited?extra:0);
        times.push(t);points.push(6+x,.93,-3+z);rotations.push(0,Math.sin(yaw/2),0,Math.cos(yaw/2));
      }
      clip.tracks[0]=new VectorKeyframeTrack('Hips.position',times,points);
      clip.tracks.push(new QuaternionKeyframeTrack('Hips.quaternion',times,rotations));
      return autoRepair(rig,clip,{repair,hz:100,looped:false,preserveRoll:true});
    };
    const original=await bake(false),changed=await bake(true);
    assert.equal(changed.detection.method,'drift',motion);
    function replay(take,action) {
      const mixer=new AnimationMixer(take.root);mixer.clipAction(action).play();
      const p=[.51,.79,1.05,1.51,1.7,1.83,2.06,2.51,2.85,3.05].map(t=>{
        mixer.setTime(t);
        return take.root.getObjectByName('RightToeBase').getWorldPosition(new Vector3());
      });
      mixer.stopAllAction();
      return p;
    }
    const clean=replay(original,original.rawClip);
    const error=points=>{
      const residual=points.map((p,i)=>p.sub(clean[i]));
      return Math.max(...[[0,1],[0,2],[3,4],[3,5],[3,6],[7,8],[7,9]].map(([i,j])=>residual[i].distanceTo(residual[j])));
    };
    if(motion!=='clean-turn') assert(error(replay(changed,changed.rawClip))>.03,motion);
    const e=error(replay(changed,changed.clip));
    assert(e<.001,`${motion}: ${e} m`);
  }
});

test('a known lateral pivot distinguishes identical turns; straight walks refuse the hint',async()=>{
  for(const angle of [1.6,-1.6]) {
    const {rig,clip}=steps(0),time=[],points=[],rotations=[];
    for(let i=0;i<=400;i++) {
      const t=i/100,yaw=angle*t/4,radius=.8*4/angle;
      time.push(t);points.push(radius*(1-Math.cos(yaw)),.93,radius*Math.sin(yaw));
      rotations.push(0,Math.sin(yaw/2),0,Math.cos(yaw/2));
    }
    const settings={repair,hz:100,looped:false};
    samePose(await autoRepair(rig,clip,{...settings,pivotOffset:.1}));
    clip.tracks[0]=new VectorKeyframeTrack('Hips.position',time,points);
    clip.tracks.push(new QuaternionKeyframeTrack('Hips.quaternion',time,rotations));
    for(const pivotOffset of [0,.1,-.1]) {
      const take=await autoRepair(rig,clip,{...settings,pivotOffset});
      assert.equal(take.detection.method,'pivot');
      const edit=i=>{
        const k=i*take.detection.chains.length*32;
        return new Vector3().fromArray(take.solution,k+23).sub(new Vector3().fromArray(take.solution,k+6));
      };
      // In Ground axes facing +Z the positive lateral axis is -X.
      const offset=t=>new Vector3(Math.cos(angle*t/4)-1,0,-Math.sin(angle*t/4)).multiplyScalar(pivotOffset);
      assert(edit(155).sub(edit(105)).distanceTo(offset(1.55).sub(offset(1.05)))<.0001);
    }
    for(const extra of [{velocityDelta:[0,0]},{looped:true},{pivotOffset:Infinity}])
      await assert.rejects(autoRepair(rig,clip,{...settings,pivotOffset:.1,...extra}),/pivotOffset/);
  }
});

test('under a turning parent, a wide boot stays planted across its width',async()=>{
  const {rig,clip}=steps(0);
  rig.name='Turn';
  clip.tracks[0].values[5]=0;
  const time=[],points=[],rotations=[];
  for(let i=0;i<=400;i++) {
    const t=i/100,yaw=.4*t;
    time.push(t);points.push(2*(1-Math.cos(yaw)),0,2*Math.sin(yaw));
    rotations.push(0,Math.sin(yaw/2),0,Math.cos(yaw/2));
  }
  clip.tracks.push(new VectorKeyframeTrack('Turn.position',time,points),new QuaternionKeyframeTrack('Turn.quaternion',time,rotations));
  const take=await autoRepair(rig,clip,{repair,hz:100,looped:false,preserveRoll:false});
  const mixer=new AnimationMixer(take.root);mixer.clipAction(take.clip).play();
  const boot=take.root.getObjectByName('LeftToeBase');
  const edge=(t,x)=>{mixer.setTime(t);return boot.localToWorld(new Vector3(x,0,0));};
  for(const x of [-.12,.12]) assert(edge(1.12,x).distanceTo(edge(1.52,x))<.0001);
  mixer.stopAllAction();
});

test('a single speed prior uses the baked parent, never pelvic bob or clip names',async()=>{
  const {rig,clip}=steps(0);
  rig.name='MovingPlatform';
  clip.tracks[0].values[5]=0;
  clip.tracks.push(new VectorKeyframeTrack('MovingPlatform.position',[0,2,4],[5,0,-6,5,0,-4,5,0,-2.8]));
  const options={repair,looped:false,hz:100,sourceSpeed:.8};
  const fixed=await autoRepair(rig,clip,options);
  assert.equal(fixed.detection.method,'carrier');
  assert(fixed.stride.distanceTo(new Vector3(0,0,3.2))<1e-6);
  const mixer=new AnimationMixer(fixed.root);
  mixer.clipAction(fixed.clip).play();
  const toe=fixed.root.getObjectByName('LeftToeBase');
  const z=t=>{mixer.setTime(t);return toe.getWorldPosition(new Vector3()).z;};
  for(const t of [1,2]) {
    assert(Math.abs(z(t)-z(t+.3)-.018)<.0001);
    assert(Math.abs(z(t+.1)-z(t+.5))<.0001);
  }
  mixer.stopAllAction();
  for(const extra of [{speed:1},{travel:u=>[0,0,u]},{velocityDelta:[0,0]},{sourceSpeed:NaN},{sourceSpeed:-.5}])
    await assert.rejects(autoRepair(rig,clip,{...options,...extra}),/sourceSpeed/);
  const move=clip.tracks.at(-1);
  move.values[8]=move.values[5];
  await assert.rejects(autoRepair(rig,clip,options),/moving carrier/);
  clip.tracks.pop();
  await assert.rejects(autoRepair(rig,clip,options),/separate animated translation/);
});

test('Three.js preserves forefoot roll through sampling and local rotation replay',async()=>{
  const {rig,clip}=steps(.1);
  const take=await autoRepair(rig,clip,{repair,hz:100,looped:false});
  assert.equal(take.detection.method,'drift');
  const mixer=new AnimationMixer(take.root);mixer.clipAction(take.clip).play();
  const toe=take.root.getObjectByName('LeftToeBase');
  const z=t=>{mixer.setTime(t);return toe.getWorldPosition(new Vector3()).z;};
  const flat=z(1.3);
  assert(Math.abs(z(1)-flat-.018)<.0001);
  assert(Math.abs(z(1.55)-flat)<.0001);
  const lock=await autoRepair(rig,clip,{repair,hz:100,looped:false,preserveRoll:false});
  assert.equal(lock.detection.method,'plant');
  assert.throws(()=>repair.walk(lock.solution,{frames:401,chains:2,looped:true,hz:100}),/continuous/);
});
