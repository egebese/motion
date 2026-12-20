import {test} from 'node:test';
import assert from 'node:assert/strict';
import {AnimationMixer,LoopOnce,Vector3} from 'three';
import {autoRepair} from '../ground/clip.mjs';
import {readFileSync} from 'node:fs';
import {models,loadModel,parseGeometry} from '../benchmarks/field-source.mjs';
import {measurePair} from '../research/ground-force/replay.mjs';
import {cases,trials} from '../benchmarks/field-protocol.mjs';
import {reference,score} from '../benchmarks/field-score.mjs';

// Ensure the untreated clip the viewer plays actually matches the separate
// no-library branch, even where an importer holds a delayed first key.
for(const model of models) test(`external ${model.id}: game path, skin and raw replay`,async()=>{
  const {scene,animations}=await loadModel(model);
  for(const row of cases(model).filter(r=>r.condition==='stress')) {
    const clip=animations[row.clipIndex],step=new Vector3(...row.velocity).multiplyScalar(clip.duration);
    const ref=reference(scene,clip,trials[model.id].carrier,row.windows);
    const made=await autoRepair(scene,clip,{travel:u=>row.velocity.map(v=>v*clip.duration*u),looped:true});
    const {rawSkinMm,fixedSkinMm,rawMm,fixedMm}=score(ref,made,step);
    const replay=score(ref,{root:made.root,clip:made.rawClip},step);
    assert(Math.abs(replay.fixedSkinMm-rawSkinMm)<.001,`${row.id}: original skin differs`);
    assert(Math.abs(replay.fixedMm-rawMm)<.001,`${row.id}: original joint differs`);
    assert(made.stride.distanceTo(step)<1e-6);
    assert(fixedMm<1 && fixedSkinMm<10 && fixedSkinMm<rawSkinMm,`${row.id}: ${rawSkinMm} → ${fixedSkinMm} mm`);
    assert.equal(made.solution.length,made.detection.frames*made.detection.chains.length*32);
    ref.actor.stop();
  }
});

for(const [id,file,action,speed] of [
  ['astronaut','travel.glb','Corner',1.2],
  ['walker','travel-walker.glb','Accelerate',1],
  ['knight','travel-knight.glb','Brake',1]
]) test(`continuous ${id}: locking and recovering the source are opposite objectives`,async()=>{
  const data=readFileSync(new URL('../research/ground-force/'+file,import.meta.url));
  const {scene,animations}=await parseGeometry(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength));
  const clip=animations.find(t=>t.name===action);
  const pinned=await autoRepair(scene,clip);
  const styled=await autoRepair(scene,clip,{sourceSpeed:speed});
  const blind=await autoRepair(scene,clip,{preserveRoll:true});
  const pair=measurePair(id,scene,clip,pinned,styled);
  const {left:raw,right:strict}=measurePair(id,scene,clip,null,blind);
  assert(pair.left.slide<10 && pair.left.recovery>10);
  assert(pair.right.slide>10 && pair.right.recovery<10);
  assert(raw.slide>10 && raw.recovery>10);
  if(id==='astronaut') {
    assert(strict.recovery<10 && strict.slide>10);
    // A changed hint must not redefine the reference used to score itself.
    const wrong=await autoRepair(scene,clip,{sourceSpeed:1.45});
    assert(measurePair(id,scene,clip,null,wrong).right.recovery>10);
  } else {
    assert.equal(blind.detection.method,'bypass');
    assert(Math.abs(strict.slide-raw.slide)<.001 && Math.abs(strict.recovery-raw.recovery)<.001);
  }
});

// A fixed shoe is not a pass if the character surges forward on release.
// Sample the baked take and the untreated arm at the *same* video clock.
for(const [id,file,speed] of [
  ['knight','travel-knight.glb',1],['walker','travel-walker.glb',1],['astronaut','travel.glb',1.2]
]) test(`braking ${id}: no abrupt body kick or knee pop between scored contacts`,async()=>{
  const data=readFileSync(new URL('../research/ground-force/'+file,import.meta.url));
  const {scene,animations}=await parseGeometry(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength));
  const clip=animations.find(t=>t.name==='Brake');
  for(const settings of [{},{sourceSpeed:speed}]) {
    const fixed=await autoRepair(scene,clip,settings);
    const {root,rawClip,detection:{chains}}=fixed;
    const nodes=[trials[id].carrier,...chains.slice(0,2).flatMap(c=>c.slice(1))].map(name=>root.getObjectByName(name));
    function replay(action) {
      const mixer=new AnimationMixer(root),play=mixer.clipAction(action);
      play.setLoop(LoopOnce,1);play.clampWhenFinished=true;play.play();
      const poses=[];
      for(let f=0;f<=Math.floor(60*clip.duration);f++) {
        mixer.setTime(f/60);root.updateMatrixWorld(true);
        poses.push(nodes.map(b=>new Vector3().setFromMatrixPosition(b.matrixWorld)));
      }
      mixer.stopAllAction();
      return poses;
    }
    const raw=replay(rawClip),out=replay(fixed.clip);
    let last=out[0][0].clone().sub(raw[0][0]);
    for(let i=1;i<raw.length;i++) {
      const edit=out[i][0].clone().sub(raw[i][0]);
      assert(edit.distanceTo(last)<.007,`${id} hip kick at ${i}/60 s`);
      last=edit;
      for(let j=1;j<nodes.length;j++) {
        const a=out[i][j],b=out[i-1][j];
        assert(a.distanceTo(b)<.08,`${id} ${nodes[j].name} jumped at ${i}/60 s`);
        if(i>1) assert(a.clone().add(out[i-2][j]).addScaledVector(b,-2).length()<.053,
          `${id} ${nodes[j].name} reversed abruptly at ${i}/60 s`);
      }
    }
    const {right}=measurePair(id,scene,clip,null,fixed);
    assert((settings.sourceSpeed?right.recovery:right.slide)<10);
  }
});

test('slow in-place cycle with uneven hip endpoints still advances; raised flight stays free',async()=>{
  const [knight]=models,{scene,animations}=await loadModel(knight);
  const clip=animations[75];
  const ref=reference(scene,clip,'hips',cases(knight).find(c=>c.clipIndex===75).windows);
  const result=await autoRepair(scene,clip);
  assert(result.stride.z>.5 && result.stride.z<1.5);
  const {fixedSkinMm,rawSkinMm}=score(ref,result,result.stride);
  assert(fixedSkinMm<10 && rawSkinMm>20);
  ref.actor.stop();
  const jump=await autoRepair(scene,animations[40]);
  assert.equal(jump.detection.spans.length,0);
  const astronaut=await loadModel(models[2]);
  const fall=await autoRepair(astronaut.scene,astronaut.animations[4],{looped:false,travel:u=>[0,1.5-u,0]});
  assert.equal(fall.detection.spans.length,0);
  assert(Math.abs(fall.stride.y+1)<1e-6);
});

test('numbered role discovery refuses an extra leg section instead of rotating the wrong joint',async()=>{
  const {scene,animations}=await loadModel(models[1]);
  const foot=scene.getObjectByName('leg_joint_L_3'),tip=foot.children[0];
  const twist=tip.clone(false);twist.name='leg_joint_L_4';twist.position.multiplyScalar(.25);
  foot.add(twist);twist.add(tip);
  await assert.rejects(autoRepair(scene,animations[0]),/Unsupported rig/);
});
