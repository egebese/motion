import {test} from 'node:test';
import assert from 'node:assert/strict';
import {AnimationMixer,LoopOnce,Vector3} from 'three';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {autoRepair,repairClip} from '../ground/clip.mjs';
import {ground} from '../ground/wasm.mjs';
import {measureWalk} from '../studies/12-ground/people.mjs';
import {slowHiker} from '../studies/12-ground/report-example.mjs';
import {readFileSync} from 'node:fs';
import {models,loadModel,parseGeometry} from '../benchmarks/field-source.mjs';
import {measurePair} from '../research/ground-force/replay.mjs';
import {cases,trials} from '../benchmarks/field-protocol.mjs';
import {reference,score} from '../benchmarks/field-score.mjs';

// An unchanged peak alone would miss a shift in timing or an offset of the
// whole shoe. Compare the unreported foot and hips at the same game times.
function checkProtectedMotion(raw,edit,other) {
  const follow=(root,clip)=>{
    const mixer=new AnimationMixer(root),action=mixer.clipAction(clip);
    action.setLoop(LoopOnce,1);action.clampWhenFinished=true;action.play();
    const nodes=['hips','foot_'+other,'toe_'+other].map(name=>root.getObjectByName(name));
    return {mixer,nodes,seek(time){mixer.setTime(time);root.updateMatrixWorld(true);}};
  };
  const a=follow(raw.root,raw.clip),b=follow(edit.root,edit.clip);
  try {
    const frames=Math.ceil(edit.clip.duration*60);
    for(let f=0;f<=frames;f++) {
      const time=Math.min(f/60,edit.clip.duration);
      a.seek(time);b.seek(time);
      for(let i=0;i<a.nodes.length;i++) {
        const basis=b.nodes[i].matrixWorld.elements;
        assert(a.nodes[i].matrixWorld.elements.every((v,j)=>Math.abs(v-basis[j])<1e-6),
          `${a.nodes[i].name} changed at ${time}s`);
      }
    }
  } finally {
    a.mixer.stopAllAction();b.mixer.stopAllAction();
  }
}

async function reportContact(scene,clip,issue,options) {
  const side=issue.side==='Left'?'L':'R';
  const toe=new Vector3();
  return repairClip(await ground(),scene,clip,{
    chains:[['thigh_'+side,'calf_'+side,'foot_'+side]],
    hz:240,maxRoot:0,...options,
    support(root,u) {
      if(u*24<issue.from || u*24>issue.to) return [null];
      root.getObjectByName('toe_'+side).getWorldPosition(toe);
      return [{point:toe,height:toe.y}];
    }
  });
}

// The gallery estimates contacts. A separate control edits just one reported
// foot with the existing manual API; the other shoe must still slide as before.
for(const id of ['hiker','casual']) test(`${id}: distinguish automatic repair from a single reported sliding foot`,async t=>{
  const bytes=readFileSync(new URL(`../studies/12-ground/people/${id}.glb`,import.meta.url));
  const {scene,animations}=await parseGeometry(bytes.buffer,MeshoptDecoder);
  const clip=animations.find(a=>a.name==='walk');
  const speed=1, step=new Vector3(0,0,speed*clip.duration);
  const auto=await autoRepair(scene,clip,{speed,looped:true});
  const report=measureWalk(scene,clip,auto);
  const untreated={root:auto.root,clip:auto.rawClip,stride:auto.stride};
  const control=measureWalk(scene,clip,untreated);
  assert(auto.stride.distanceTo(step)<1e-6);
  for(const [i,foot] of report.entries()) {
    assert(Math.abs(foot.rawMm-control[i].fixedMm)<.001,'the measured control must match the actual untreated playback');
    assert(foot.rawMm>10 && foot.fixedMm<10,`${foot.side}: ${foot.rawMm} → ${foot.fixedMm} mm`);
  }
  for(const [i,issue] of report.entries()) {
    const edit=await reportContact(scene,clip,issue,{looped:true,travel:u=>[0,0,speed*clip.duration*u]});
    assert.equal(edit.clip.duration,clip.duration);
    const measured=measureWalk(scene,clip,edit);
    const other=measured[1-i];
    assert(measured[i].fixedMm<10,`${issue.side} slide: ${measured[i].fixedMm} mm`);
    assert(Math.abs(other.fixedMm-other.rawMm)<.001,'the unreported shoe should be unaffected');
    checkProtectedMotion(untreated,edit,issue.side==='Left'?'R':'L');
    t.diagnostic(`${issue.side} sole (mm): raw ${issue.rawMm.toFixed(2)}, auto ${issue.fixedMm.toFixed(2)}, targeted ${measured[i].fixedMm.toFixed(2)}`);
  }
});

test('single reported sliding foot: preserve the right boot after a missed left plant on a slow Hiker',async t=>{
  const bytes=readFileSync(new URL('../studies/12-ground/people/hiker.glb',import.meta.url));
  const {scene,animations}=await parseGeometry(bytes.buffer,MeshoptDecoder);
  const walk=animations.find(a=>a.name==='walk');
  const {first,patch}=await slowHiker(scene,walk);
  const [left,right]=measureWalk(scene,walk,first);
  assert.equal(patch.stride.length(),0);
  const [after,kept]=measureWalk(scene,walk,{...patch,stride:first.stride});
  assert(left.rawMm>200 && after.fixedMm<10,'the left sole should hold during the reported interval');
  assert(kept.fixedMm<10 && Math.abs(kept.fixedMm-right.fixedMm)<.001);
  checkProtectedMotion(first,patch,'R');
  t.diagnostic(`Left sole at 0.60 m/s (mm): raw ${left.rawMm.toFixed(2)}, auto ${left.fixedMm.toFixed(2)}, patched ${after.fixedMm.toFixed(2)}; right ${right.fixedMm.toFixed(2)} → ${kept.fixedMm.toFixed(2)}`);
  // Replay what a user actually opens. Binding the outer translation twice
  // or losing the first bake's hip track can yield a plausible but wrong GLB.
  const file=readFileSync(new URL('../ground/evidence/hiker-report.glb',import.meta.url));
  const model=await parseGeometry(file.buffer);
  const targets=[[left.rawMm,right.rawMm],[left.fixedMm,right.fixedMm],[after.fixedMm,kept.fixedMm]];
  assert.deepEqual(model.animations.map(a=>a.name),['01 Raw','02 Automatic','03 Left foot report']);
  for(const [i,clip] of model.animations.entries()) {
    assert.equal(clip.duration,walk.duration);
    const rows=measureWalk(scene,walk,{root:model.scene,clip,stride:first.stride});
    for(const [j,row] of rows.entries()) assert(Math.abs(row.fixedMm-targets[i][j])<.01,`${clip.name}: ${row.side} sole differs from live repair`);
    checkProtectedMotion({root:first.root,clip:i===0?first.rawClip:first.clip},{root:model.scene,clip},'R');
  }
});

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
