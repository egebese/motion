import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {AnimationClip, AnimationMixer, Bone, Group, NumberKeyframeTrack, Quaternion,
  QuaternionKeyframeTrack, Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {compileClip} from '../integrations/three/stride.mjs';

const near = (x, y, e = 1e-10) => assert.ok(Math.abs(x - y) <= e, `${x} != ${y}`);
const fixed = {frames:4, speed:[0,6], tolerance:2e-6, offset:0, rate:0};

// A rotating two-link measuring arm, not a gait. Its parent rotates X into
// world Z, doubles it and adds 3 m. At frames 3, 4, 5 we expect 3 + [2L,0,-2L].
function arm(length, angle = Math.PI / 2) {
  const parent = new Group(), scene = new Group(), pivot = new Bone(), tip = new Bone();
  parent.rotation.y = -Math.PI / 2;
  parent.scale.set(2,3,1);
  parent.position.z = 3;
  parent.add(scene);
  scene.add(pivot);
  pivot.add(tip);
  pivot.name = 'Pivot';
  tip.name = 'Tip';
  tip.position.x = length;
  const keys = [angle, Math.PI, Math.PI / 2, 0, angle].flatMap(a =>
    new Quaternion().setFromAxisAngle(new Vector3(0,0,1), a).toArray());
  const clip = new AnimationClip('measure',4,[new QuaternionKeyframeTrack(`${pivot.uuid}.quaternion`,[0,1,2,3,4],keys)]);
  return {scene, clip};
}

test('world projection includes parent, rotated marker offset, endpoint sizes and a genuine intermediate rig', () => {
  const from = arm(.75), to = arm(1.5), mid = arm(1.125);
  const untouched = JSON.stringify(from.scene.parent.toJSON()), track = JSON.stringify(from.clip.toJSON());
  const map = compileClip({...fixed,...from,to,axis:[0,0,7],contacts:[
    {name:'probe',node:'Tip',start:3,end:5,offset:[.25,0,0],toOffset:[.5,0,0]}]});
  for (const [k,p] of [1,0,-1].entries()) {
    near(map.input.contacts[0].x[k],3+2*p,2e-7);
    near(map.input.contacts[0].to[k],3+4*p,2e-7);
  }
  assert.equal(map.player(.5,2),null);
  assert.equal(map.explain(.5,2).reason,'cycle');
  near(map.best(.5,2).tolerance,1,2e-7);
  assert.throws(() => map.player(.5,3),/intermediate/);
  assert.throws(() => map.player(.5,3,arm(1.125,Math.PI / 3)),/probe at frame 4/);
  for (const [b,v,actual] of [[0,2],[.5,3,mid],[1,4]]) {
    const actor = map.player(b,v,actual);
    const marker = actor.scene.getObjectByName('Tip');
    for (const t of [3,4,5,43,44,45,-1,0,1]) {
      actor.seek(t);
      near(actor.root.position.z,v*t);
      near(actor.root.position.x,0);
      const p = marker.localToWorld(new Vector3(.25*(1+b),0,0));
      near(p.z,3+v*4*Math.floor((t+1)/4),2e-6);
    }
  }
  assert.equal(JSON.stringify(from.scene.parent.toJSON()),untouched);
  assert.equal(JSON.stringify(from.clip.toJSON()),track);
});

test('asymmetric seam needs periodic correction, while the animated root keeps its original keys', () => {
  const scene = new Group();
  scene.name = 'Shaft';
  const clip = new AnimationClip('slide',4,[new NumberKeyframeTrack('.position[x]',[0,1,2,3,4],[0,-.8,1,1.3,0])]);
  const map = compileClip({...fixed,scene,clip,tolerance:0,offset:.3,rate:.3,
    contacts:[{name:'catch',node:'Shaft',start:3,end:5}]});
  const actor = map.player(0,1), other = map.player(0,1);
  for (const t of [3,3.5,4,4.5,5,401,399,400,0]) {
    actor.seek(t);
    near(actor.scene.getWorldPosition(new Vector3()).x,4*Math.round(t/4));
    near(actor.root.position.x,actor.solution.position(t));
  }
  actor.seek(3);
  near(actor.root.position.x,2.7,1e-7);
  near(actor.scene.position.x,1.3,1e-7);
  near(other.scene.position.x,0);
  near(scene.position.x,0);
});

test('pace uses the selected body, a retimed pose clock and unscaled world seconds across the seam', () => {
  const map = compileClip({...fixed,...arm(.75),to:arm(1.5),axis:[0,0,1],contacts:[
    {name:'probe',node:'Tip',start:3,end:5,offset:[.25,0,0],toOffset:[.5,0,0]}]});
  const mid = arm(1.125);
  assert.equal(map.player(.5,3.75,mid),null);
  const pace = map.pace({blend:.5,playback:[.8,1.5]});
  assert.equal(pace.player(5,mid),null);
  assert.throws(() => pace.player(3.75),/intermediate/);
  const actor = pace.player(3.75,mid);
  near(actor.playback,1.25,1e-6);
  near(actor.solution.duration,4/actor.playback);
  const tip = actor.scene.getObjectByName('Tip');
  for (const phase of [3,4,5,403,404,405,-1,0,1]) {
    const t = phase/actor.playback;
    actor.seek(t);
    near(actor.root.position.z,3.75*t);
    const p = tip.localToWorld(new Vector3(.375,0,0));
    const repeat = Math.floor((phase-3)/4);
    near(p.z,actor.solution.anchors[0]+repeat*3.75*actor.solution.duration,2e-6+1e-10);
  }
});

test('reject missing or unsafe bindings and invalid windows rather than silently sampling rest pose', () => {
  const source = arm(1), contact = {name:'pin',node:'Tip',start:1,end:5};
  const options = {...fixed,...source,contacts:[contact]};
  for (const override of [{axis:[0,0,0]},{contacts:[{...contact,node:'Missing'}]},
    {contacts:[{...contact,end:6}]},{contacts:[{...contact,end:1}]},
    {contacts:[{...contact,offset:[1,NaN,0]}]},{to:{scene:source.scene,clip:new AnimationClip('longer',5,source.clip.tracks)}}])
    assert.throws(() => compileClip({...options,...override}),/node|window|axis|XYZ|duration/);
  const clip = new AnimationClip('unsafe',4,[new NumberKeyframeTrack('Tip.material.opacity',[0,4],[0,1])]);
  assert.throws(() => compileClip({...options,clip}),/Unsupported/);
  const twin = new Bone();
  twin.name = 'Tip';
  source.scene.add(twin);
  assert.throws(() => compileClip(options),/ambiguous/);
});

async function glb(path, hash) {
  const bytes = readFileSync(path);
  if (hash) assert.equal(createHash('sha256').update(bytes).digest('hex'),hash);
  return new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
}

test('Blender double-support bake: both fixed ankle heads, separate skeletons and unchanged moving pelvis', async () => {
  const {scene,animations:[clip]} = await glb(new URL('../exports/blender/motion.glb',import.meta.url));
  const contacts = ['frontfoot','rearfoot'].map(node => ({name:node,node,start:0,end:120}));
  const map = compileClip({...fixed,scene,clip,contacts,frames:120,speed:[-1,1],tolerance:1e-6});
  const actor = map.player(0,0);
  assert.equal(map.player(0,.01),null);
  const skin = actor.scene.getObjectByProperty('isSkinnedMesh',true);
  assert.ok(skin.skeleton.bones.includes(actor.scene.getObjectByName('pelvis')));
  assert.notEqual(skin.skeleton,scene.getObjectByProperty('isSkinnedMesh',true).skeleton);
  const control = new AnimationMixer(scene);
  control.clipAction(clip).play();
  const p = new Vector3(), q = new Vector3();
  for (let i=0; i<=120; i++) {
    control.setTime(i/60);
    actor.seek(i/60);
    for (const node of ['frontfoot','rearfoot','pelvis']) {
      scene.getObjectByName(node).getWorldPosition(p);
      actor.scene.getObjectByName(node).getWorldPosition(q);
      near(p.distanceTo(q),0);
      if (node !== 'pelvis') {
        const k = contacts.findIndex(c => c.node === node);
        near(p.x,map.input.contacts[k].x[i]);
        near(p.x,actor.solution.anchors[k],1e-6);
      }
    }
  }
});

// Optional, explicitly supplied CC0 motion. No network or third-party assets
// in the repository. See integrations/three/stride.md for the pinned file.
if (process.env.STRIDE_WALK_GLB) test('CC0 Walk_Loop: raw vs corrected ball markers and refusal', async () => {
  const {scene,animations} = await glb(process.env.STRIDE_WALK_GLB,'69591853d817488edaa8fd9bf8fc1d821eaeaf789f8627b3cd23b41c4ed67997');
  const clip = animations.find(a => a.name === 'Walk_Loop'), big = clone(scene);
  big.scale.setScalar(1.2);
  const contacts = [{name:'L',node:'ball_l',start:5,end:20},{name:'R',node:'ball_r',start:25,end:40}];
  const map = compileClip({scene,clip,to:{scene:big},frames:40,contacts,axis:[0,0,1],
    speed:[-1,3],offset:.045,rate:.6,tolerance:.004});
  const speed = 1.04, actor = map.player(0,speed), v = new Vector3();
  const control = new AnimationMixer(scene);
  control.clipAction(clip).play();
  let raw = 0, corrected = 0;
  for (const [k,c] of contacts.entries()) {
    const before = scene.getObjectByName(c.node), after = actor.scene.getObjectByName(c.node);
    for (const cycle of [0,1,10]) {
      let low = Infinity, high = -Infinity;
      for (let i=c.start; i<=c.end; i++) {
        const t = (cycle+i/40)*clip.duration;
        control.setTime(t);
        actor.seek(t);
        const p = before.getWorldPosition(v).z+speed*t;
        low = Math.min(low,p);
        high = Math.max(high,p);
        const z = after.getWorldPosition(v).z;
        corrected = Math.max(corrected,Math.abs(z-actor.solution.anchors[k]-cycle*clip.duration*speed));
        near(z-actor.root.position.z,p-speed*t);
      }
      raw = Math.max(raw,(high-low)/2);
    }
  }
  assert.ok(raw > .015 && corrected <= .004+1e-10);
  assert.equal(map.player(0,1.3),null);
  assert.ok(map.best(0,1.3).tolerance > .057);
  const tempo = map.pace({playback:[.8,1.25]}).player(1.3);
  assert.ok(tempo.playback > 1 && tempo.playback <= 1.25);
  for (const [k,c] of contacts.entries()) {
    const marker = tempo.scene.getObjectByName(c.node);
    for (let i=c.start; i<=c.end; i++) {
      const t = (2+i/40)*tempo.solution.duration;
      tempo.seek(t);
      near(marker.getWorldPosition(v).z,tempo.solution.anchors[k]+2*1.3*tempo.solution.duration,.004+1e-10);
    }
  }
  const medium = clone(big);
  medium.scale.setScalar(1.1);
  assert.ok(map.player(.5,1.14,{scene:medium}));
  assert.ok(map.player(1,1.24));
});
