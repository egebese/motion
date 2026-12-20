import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Vector3,AnimationMixer,LoopOnce} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {prepare} from '../ground/evaluate.mjs';
import {gait} from '../ground/legacy.mjs';
import {moves} from '../ground/catalog.mjs';
import {loadRig} from '../ground/node.mjs';
import {player} from '../ground/three.mjs';
import {exportPair} from '../ground/export.mjs';
import fixture from '../ground/fixture.json' with {type:'json'};
const {asset,repair}=await loadRig();
const sample=(move,opts)=>prepare(asset,move,repair,opts);

test('Caution repairs the original two speeds through rollover and a travelling right stance',()=>{
  const rig=player(asset);
  for(const speed of [.68,.78]) {
    const take=sample(gait('Caution',speed),{subdivisions:8});
    const {raw,ground}=take.metrics;
    assert(raw.denseMm>35 && ground.denseMm<.01 && ground.denseHeightMm<.02);
    const crossing=take.segments.find(s=>s.first<take.frames && s.last>take.frames);
    assert.equal(crossing.name,'Ball_R');
    assert.deepEqual(rig.seek(take,'ground',0).contacts.map(c=>c.name),['Heel_L','Ball_R']);
    const a=rig.seek(take,'ground',take.duration-.01).contacts.find(c=>c.id===crossing.id);
    const b=rig.seek(take,'ground',take.duration+.01).contacts.find(c=>c.id===crossing.id);
    assert(a.anchor.distanceTo(b.anchor)<1e-8 && a.position.distanceTo(b.position)<.00001);
    assert(take.segments.every(s=>s.last>s.first));
  }
});
test('root motion buys missing reach without retiming Patrol; an impossible Caution remains a failure',()=>{
  const patrol=sample(gait('Patrol'),{travelFactor:1.12});
  assert(patrol.metrics.ik.denseMm>10 && patrol.metrics.ground.denseMm<.1);
  assert(Math.abs(patrol.stride.z-1.28*1.12*1.2)<1e-8);
  const impossible=sample(gait('Caution',1.8));
  assert(impossible.metrics.ground.clamped>0 && impossible.metrics.ground.denseMm>100);
});
test('a hand contact in a travelling crawl is a single material point; disabled pins are not corrected',()=>{
  const take=sample(moves.find(m=>m.id==='crawl-diagonal'),{travelFactor:1.12});
  const hand=take.segments.find(s=>s.bone.startsWith('Hand'));
  assert(hand && take.metrics.raw.denseMm>10 && take.metrics.ground.denseMm<1);
  const inactive=take.rows.slice();
  for(let i=12;i<inactive.length;i+=32) inactive[i]=0;
  const solved=repair(inactive,{frames:take.frames+1,chains:4,looped:true});
  for(let i=0;i<inactive.length;i+=32) {
    assert.equal(solved[i+30],0);
    for(let j=0;j<6;j++) assert.equal(solved[i+20+j],inactive[i+3+j]);
  }
});
test('the Wasm ABI round-trips the two-host fixture and rejects inconsistent masks',()=>{
  const input=Float64Array.from(fixture.rows,(x,i)=>i%32<17?x:0),out=repair(input,fixture);
  for(let i=0;i<out.length;i++) assert(Math.abs(out[i]-fixture.rows[i])<=1e-8);
  input[12]=0;assert.throws(()=>repair(input,fixture),/inconsistent loop/);
  input[12]=NaN;assert.throws(()=>repair(input,fixture),/invalid or degenerate/);
  assert.throws(()=>repair(input,{...fixture,blend:-1}),RangeError);
});

test('a pair reopens with matching hands, soles and world travel on the skinned rig',async()=>{
  const bytes=readFileSync(new URL('../studies/11-escort/gauge.glb',import.meta.url));
  const source=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
  for(const id of ['caution','ranger-anchor','ranger-rail','ranger-sentry','drag-oar','creep-spider','prone-compass','prism-screen','sand-pit']) {
    const take=sample(moves.find(m=>m.id===id),{travelFactor:id==='caution'?1:1.12});
    const pair=await new GLTFLoader().parseAsync(exportPair(source,take).buffer,'');
    const rig=player(pair),original=player(asset);
    for(const method of ['raw','ground']) {
      const mix=new AnimationMixer(rig.scene),clip=pair.animations.find(c=>c.name===id+'-'+method);
      const action=mix.clipAction(clip);action.setLoop(LoopOnce,1);action.clampWhenFinished=true;action.play();
      for(let f=0;f<=32;f++) {
        mix.setTime(take.duration*f/32);rig.root.updateMatrixWorld(true);
        original.apply(take.tracks[method],take.frames*f/32);
        for(const [name,node] of original.bones) {
          const p=node.getWorldPosition(new Vector3());
          const delta=rig.bones.get(name).getWorldPosition(new Vector3()).distanceTo(p);
          assert(delta<.00002,`${id} ${method} ${f}: ${name} delta ${delta} m`);
        }
      }
      mix.stopAllAction();
    }
  }
});
