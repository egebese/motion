import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {AnimationMixer,LoopOnce} from 'three';
import {autoRepair} from '../ground/clip.mjs';
import {appendAnimation} from '../ground/export.mjs';
import {parseFile,writeRepairs} from '../ground/files.mjs';
import {measureWalk} from '../studies/12-ground/people.mjs';

const asset=path=>readFileSync(new URL('../'+path,import.meta.url));
const astronaut=asset('studies/12-ground/field/astronaut.glb');
function editDocument(change,bytes=astronaut) {
  const file=appendAnimation(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
  change(file.doc);
  return file.finish();
}
function sections(bytes) {
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),bin=20+view.getUint32(12,true);
  return {doc:JSON.parse(new TextDecoder().decode(bytes.subarray(20,bin))),data:bytes.subarray(bin+8)};
}

// Compare the actual transforms at keyed and off-grid times, not just the
// duration or endpoint. Include an unedited joint and both feet.
function poses(root,clip,names) {
  const nodes=names.map(name=>root.getObjectByName(name));
  const mixer=new AnimationMixer(root),action=mixer.clipAction(clip);
  action.setLoop(LoopOnce,1);action.clampWhenFinished=true;action.play();
  try {
    return [0,.173,.321,.5,.941,1].map(u=>{
      mixer.setTime(u*clip.duration);root.updateMatrixWorld(true);
      return nodes.flatMap(node=>node.matrixWorld.toArray());
    });
  } finally {mixer.stopAllAction();}
}
function checkReplay(model,index,bake) {
  const names=['mixamorigHips','mixamorigLeftFoot','mixamorigRightFoot','mixamorigHead'];
  const live=poses(bake.root,bake.clip,names),saved=poses(model.scene,model.animations[index],names);
  for(const [i,frame] of saved.entries()) assert(frame.every((x,j)=>Math.abs(x-live[i][j])<1e-6),`World pose differs at sample ${i}`);
  return saved;
}

test('Meshopt Hiker keeps the source KTX2, mesh, skin, unrelated actions and measured shoe repair',async()=>{
  const bytes=asset('studies/12-ground/people/hiker.glb');
  const {scene,animations}=await parseFile(bytes),index=animations.findIndex(a=>a.name==='walk');
  const walk=animations[index],bake=await autoRepair(scene,walk,{speed:1,looped:true});
  const live=measureWalk(scene,walk,bake);
  const {root,clip,rawClip,stride}=bake;
  const result=await writeRepairs(bytes,new Map([[index,{root,clip,rawClip,stride}]]));
  const before=sections(bytes),after=sections(result);
  assert(result instanceof Uint8Array);
  assert(bytes.equals(asset('studies/12-ground/people/hiker.glb')));
  assert(before.data.equals(after.data.subarray(0,before.data.length)));
  for(const key of ['asset','materials','textures','images','skins','meshes','extensionsRequired','extensionsUsed'])
    assert.deepEqual(after.doc[key],before.doc[key],key);
  for(const key of ['nodes','accessors','bufferViews','buffers']) {
    const start=key==='buffers'?1:0;
    assert.deepEqual(after.doc[key].slice(start,before.doc[key].length),before.doc[key].slice(start),key);
  }
  for(const [i,action] of before.doc.animations.entries()) if(i!==index) assert.deepEqual(after.doc.animations[i],action);
  const back=await parseFile(result);
  assert.deepEqual(back.animations.map(c=>c.name),animations.map(c=>c.name));
  const saved=measureWalk(scene,walk,{root:back.scene,clip:back.animations[index],stride});
  for(const [i,row] of saved.entries()) {
    assert(row.rawMm>10 && row.fixedMm<10);
    assert(Math.abs(row.fixedMm-live[i].fixedMm)<.001,`${row.side} shoe differs from the live bake`);
  }
});

test('multiple actions by index retain duplicate action names, metadata, sanitized bindings and an untouched take',async()=>{
  const bytes=editDocument(doc=>{
    doc.nodes[doc.scenes[0].nodes[0]].name='MotionGround';
    doc.animations[0].name=doc.animations[1].name;
    doc.animations[1].extras={note:'Keep authored tags'};
    // A non-leg channel shares the key data of an edited joint.
    const action=doc.animations[1];
    const rotation=name=>action.channels.find(c=>c.target.path==='rotation' && doc.nodes[c.target.node].name.endsWith(name));
    rotation('Head').sampler=rotation('LeftFoot').sampler;
  });
  const padded=Buffer.alloc(bytes.length+17,0xff);padded.set(bytes,7);
  const input=padded.subarray(7,7+bytes.length);
  const {scene,animations}=await parseFile(input),changes=new Map();
  for(const i of [1,0]) changes.set(i,await autoRepair(scene,animations[i],{hz:60}));
  const result=await writeRepairs(input,changes),back=await parseFile(result);
  for(const [i,bake] of changes) checkReplay(back,i,bake);
  assert.notEqual(back.scene.children[0].name,'MotionGround');
  assert.deepEqual(back.animations.map(a=>a.name),animations.map(a=>a.name));
  assert.deepEqual(back.animations[1].userData,{note:'Keep authored tags'});
  const names=['mixamorigLeftHand','mixamorigRightHand'];
  assert.deepEqual(poses(back.scene,back.animations[5],names),poses(scene,animations[5],names));
  const {doc}=sections(result),before=sections(input).doc;
  assert.deepEqual(doc.images,before.images);
  assert.deepEqual(doc.nodes.slice(0,before.nodes.length),before.nodes);
  assert.deepEqual(doc.animations[5],before.animations[5]);
});

test('already travelling parent is retained once across a second import and speed change',async()=>{
  let bytes=asset('research/ground-force/travel.glb'),model=await parseFile(bytes);
  for(const speed of [undefined,.7]) {
    const bake=await autoRepair(model.scene,model.animations[0],{speed,hz:60});
    const authored=model.animations[0].tracks.find(t=>t.name==='GameTravel.position');
    bytes=await writeRepairs(bytes,new Map([[0,bake]]));
    model=await parseFile(bytes);
    assert.deepEqual(model.animations[0].tracks.find(t=>t.name==='GameTravel.position').values,authored.values);
    const frames=checkReplay(model,0,bake);
    const travel=frames.at(-1)[14]-frames[0][14];
    assert(Math.abs(travel-(speed===undefined?7.1875:speed*bake.clip.duration))<.01,`Wrong net travel: ${travel}`);
  }
});

test('unsupported animation extensions survive on an unselected take but cannot be silently dropped on an edit',async()=>{
  const bytes=editDocument(doc=>{
    doc.animations[0].channels.push({sampler:0,target:{path:'pointer',extensions:{KHR_animation_pointer:{pointer:'/nodes/0/translation'}}}});
    doc.extensionsUsed=['KHR_animation_pointer'];
  });
  const {scene,animations}=await parseFile(bytes);
  const walk=await autoRepair(scene,animations[1],{hz:60});
  const saved=await writeRepairs(bytes,new Map([[1,walk]]));
  assert.deepEqual(sections(saved).doc.animations[0],sections(bytes).doc.animations[0]);
  const idle=await autoRepair(scene,animations[0],{hz:60});
  await assert.rejects(writeRepairs(bytes,new Map([[0,idle]])),/Unsupported animation channel/);
});

test('reject sidecars even on unused resources, invalid containers, detached targets and invalid hierarchies',async()=>{
  for(const change of [
    doc=>{doc.images[0].uri='https://example.invalid/private.png';},
    doc=>{doc.images.push({uri:'../texture.png'});},
    doc=>{doc.buffers[0].uri='file:///private.bin';},
    doc=>{doc.extensions={custom:{uri:'//example.invalid/resource'}};}
  ]) {
    const bytes=editDocument(change);
    await assert.rejects(parseFile(bytes),/External resources/);
    await assert.rejects(writeRepairs(bytes,new Map([[0,null]])),/External resources/);
  }
  await assert.rejects(parseFile(astronaut.subarray(0,-1)),/Malformed/);
  await assert.rejects(parseFile(new Uint8Array(28)),/binary glTF/);
  await assert.rejects(parseFile(astronaut.buffer),/Uint8Array/);
  await assert.rejects(parseFile(editDocument(doc=>doc.scenes.push({nodes:[]}))),/single nonempty/);
  await assert.rejects(parseFile(editDocument(doc=>{doc.extensionsUsed=['KHR_draco_mesh_compression'];})),/Draco/);
  await assert.rejects(parseFile(editDocument(doc=>{doc.animations[0].channels[0].target.node=999;})),/outside the GLB scene/);
  await assert.rejects(parseFile(editDocument(doc=>{doc.bufferViews[0].byteOffset=astronaut.length;})),/buffer view/);
  await assert.rejects(parseFile(editDocument(doc=>{const i=doc.scenes[0].nodes[0];doc.nodes[i].children=[i];})),/hierarchy/);
});

test('reject ambiguous, foreign, missing or corrupt edits instead of producing partial output',async()=>{
  const {scene,animations}=await parseFile(astronaut),bake=await autoRepair(scene,animations[1],{hz:60});
  const save=(value,index=1)=>writeRepairs(astronaut,new Map([[index,value]]));
  await assert.rejects(save(bake,-1),/animation index/);
  await assert.rejects(save(bake,0),/successful autoRepair/);
  await assert.rejects(save({...bake,detection:{refusal:'no-support'}}),/successful autoRepair/);
  const duplicate=bake.clip.clone();duplicate.tracks.push(duplicate.tracks[0]);
  await assert.rejects(save({...bake,clip:duplicate}),/Ambiguous/);
  const missing=bake.clip.clone();missing.tracks=missing.tracks.filter(t=>t.name!=='.position');
  await assert.rejects(save({...bake,clip:missing}),/Missing/);
  const corrupt=bake.clip.clone(),path=corrupt.tracks.find(t=>t.name==='.position');
  path.values[0]=NaN;
  await assert.rejects(save({...bake,clip:corrupt}),/animation keys/);
  const foreign=bake.rawClip.clone();foreign.tracks[0].values[0]+=1;
  await assert.rejects(save({...bake,rawClip:foreign}),/does not match/);
  const ambiguous=editDocument(doc=>{const a=doc.animations[1];a.channels.push(a.channels[0]);});
  await assert.rejects(writeRepairs(ambiguous,new Map([[1,bake]])),/Ambiguous/);
  const matrix=editDocument(doc=>{
    const node=doc.nodes[doc.animations[1].channels[0].target.node];
    node.matrix=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
  });
  await assert.rejects(writeRepairs(matrix,new Map([[1,bake]])),/Unsupported animation channel/);
});
