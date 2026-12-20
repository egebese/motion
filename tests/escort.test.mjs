import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {escort,measure,comparePlans} from '../studies/11-escort/engine.mjs';
import {escortGuard,reserveMm} from '../studies/11-escort/game.mjs';

const bytes = readFileSync(new URL('../studies/11-escort/gauge.glb',import.meta.url));
const asset = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
const lab = escort(asset);
const near = (a,b,eps=1e-6)=>assert.ok(Math.abs(a-b)<eps,`${a} differs from ${b}`);

test('same rendered marker spans, wraparound, grounded transfers and unaltered local poses',()=>{
  const a = lab.create(), b = lab.create();
  for (const {id,speed} of lab.clips) {
    const comparisons = lab.compare(id,speed);
    for (const track of Object.values(comparisons)) {
      let worst = 0;
      for (const lap of [0,7]) for (const {marker,start,end,anchor} of track.contacts) {
        let lo=Infinity,hi=-Infinity;
        for (let frame=start; frame<=end; frame++) {
          const time = track.duration*(lap+frame/track.frames);
          a.seek(track,time);
          const p = a.marker(marker);
          assert.ok(Math.abs(p.y)<.001001,`${marker} raised at ${frame}`);
          const z = p.z-lap*track.duration*track.velocity;
          lo=Math.min(lo,z); hi=Math.max(hi,z);
          assert.ok(Math.abs(z-anchor)<=track.errorMm/1000+1e-6);
        }
        worst = Math.max(worst,1000*(hi-lo));
      }
      near(worst,track.slipMm,.001);
    }
    const {raw,plain,motion} = comparisons;
    assert.ok(motion.accepted && plain.accepted && !raw.accepted);
    for (const f of [.17,.49,.88,1,1.125]) {
      a.seek(raw,raw.duration*f); b.seek(motion,motion.duration*f);
      for (const [name,bone] of a.bones) {
        const other = b.bones.get(name);
        near(bone.position.distanceTo(other.position),0);
        near(1-Math.abs(bone.quaternion.dot(other.quaternion)),0);
      }
    }
  }
});

test('standalone package honors a preferred take, chooses another at 1.7 m/s, refuses 2 m/s without changing the route',()=>{
  for (const {id,speed,native} of lab.clips) {
    const selected = escortGuard(asset,speed,id);
    assert.equal(selected.id,id);
    const input = {...lab.request(id,speed),tolerance:(10-reserveMm[id])/2000};
    const track = comparePlans(id,input,native).motion;
    near(selected.actor.playback,track.playback);
    for (const {marker,start,end} of track.contacts) {
      const sole = selected.actor.scene.getObjectByName(marker.replace('_',''));
      const point = new Vector3();
      let low=Infinity,high=-Infinity;
      for (let k=start*32;k<=end*32;k++) {
        selected.actor.seek(track.duration*k/(track.frames*32));
        const z=sole.getWorldPosition(point).z;
        low=Math.min(low,z); high=Math.max(high,z);
      }
      assert.ok(high-low<=.01000002,`${id} ${marker} slides between keys`);
    }
    const rendered = lab.create();
    for (const t of [0,.45,track.duration,8.35]) {
      rendered.seek(track,t);
      selected.actor.seek(t);
      near(rendered.root.position.z,selected.actor.root.position.z);
      near(rendered.marker('Heel_R').distanceTo(selected.actor.scene.getObjectByName('HeelR').getWorldPosition(new Vector3())),0);
    }
  }
  assert.equal(lab.compare('Patrol',1.7).motion.accepted,false);
  assert.equal(lab.suggest('Patrol',1.7).id,'March');
  assert.equal(escortGuard(asset,1.7).id,'March');
  assert.equal(lab.suggest('Patrol',2),null);
  assert.equal(escortGuard(asset,2),null);
  assert.equal(escortGuard(asset,2,'Patrol',[.65,1.35]).id,'March');
});

test('each phalanx drives actual skin; all ten tips curl and open relative to the wrist',()=>{
  const actor = lab.create();
  actor.grip(0);
  const samples = new Map();
  for (const mesh of actor.scene.getObjectsByProperty('isSkinnedMesh',true)) {
    const {skinIndex,skinWeight} = mesh.geometry.attributes;
    for (let i=0;i<skinIndex.count;i++) {
      const bone = mesh.skeleton.bones[skinIndex.getX(i)];
      const name = bone.userData.name;
      if (!/^(Index|Middle|Ring|Pinky|Thumb)[123]\.[LR]$/.test(name) || skinWeight.getX(i)<.6) continue;
      const wrist = actor.bones.get('Hand_'+name.at(-1));
      const sample = ()=>wrist.worldToLocal(mesh.getVertexPosition(i,new Vector3()).applyMatrix4(mesh.matrixWorld));
      if (!samples.has(name)) samples.set(name,{sample,start:sample(),bone,q:bone.quaternion.clone()});
    }
  }
  assert.equal(samples.size,30);
  actor.grip(.5);
  for (const [name,{sample,start,bone,q}] of samples) {
    assert.ok(q.angleTo(bone.quaternion)>.15,name);
    if (name.includes('3.')) assert.ok(start.distanceTo(sample())>.015,name);
  }
  actor.grip(1);
  for (const {sample,start} of samples.values()) near(start.distanceTo(sample()),0);
});

test('actual boot skin never cuts through the floor by more than 1 mm at a baked pose',()=>{
  const actor=lab.create(),p=new Vector3();
  const shoes=actor.scene.getObjectsByProperty('isSkinnedMesh',true).filter(m=>m.name.startsWith('Safety_boots'));
  for (const {id,frames} of lab.clips) for (let f=0;f<frames;f++) {
    actor.pose(id,f/frames,0);
    let lowest=Infinity;
    for (const mesh of shoes) for (let i=0;i<mesh.geometry.attributes.position.count;i++) {
      mesh.getVertexPosition(i,p).applyMatrix4(mesh.matrixWorld);
      lowest=Math.min(lowest,p.y);
    }
    assert.ok(Math.abs(lowest)<.001,`${id} ${f}: ${lowest}`);
  }
});

test('audit catches fabricated pass, nonperiodic root, excessive speed and post-lift transfer',()=>{
  const input = lab.request('Patrol',1.7);
  const rejected = lab.compare('Patrol',1.7).motion;
  assert.throws(()=>measure('Patrol',input,{...rejected,accepted:true}),/disagrees/);
  assert.throws(()=>measure('Patrol',input,{...rejected,root:rejected.root.with(-1,.001)}),/periodic/);
  assert.throws(()=>measure('Patrol',input,{...rejected,root:rejected.root.with(1,.03)}),/periodic/);
  assert.throws(()=>measure('Patrol',input,{...rejected,switches:[33,33]}),/pivot/);
});
