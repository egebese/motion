import test from 'node:test';
import assert from 'node:assert/strict';
import {fitStride, compilePace} from '../runtime/stride.mjs';
import {pinRoll, fitRoll, fitRollPace} from '../runtime/roll.mjs';
import {auditRoll, auditRollPace} from '../workflows/audit-roll.mjs';
import {AnimationClip, Bone, Group, NumberKeyframeTrack, Vector3} from 'three';
import {fitRollingClip} from '../integrations/three/stride.mjs';

const base = {frames: 10, duration: 1, speed: [-2,3], tolerance: .005, rate: .3, offset: .05};
test('static and moving conflicts agree with enumerating all handoffs on overlapping, wrapping markers', () => {
  let seed = 1202381;
  const rand = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296;
  for (let i = 0; i < 40; i++) {
    const speed = 2*rand() - .5;
    const contacts = Array.from({length: i%2 + 2}, (_,k) => {
      const start = [0,7,4][k];
      const marker = dx => Array.from({length:6}, (_,j) => dx - .1*j*speed + .05*rand());
      return {name:`step${k}`, start, heel:marker(-.1), ball:marker(.1)};
    });
    const input = {...base, contacts};
    let min = Infinity;
    for (let a = 0; a < 4 ** contacts.length; a++) {
      const switches = contacts.map((_,k) => 1 + ((a >> (2*k)) & 3));
      min = Math.min(min, fitStride(pinRoll(input, switches),0,speed).tolerance);
    }
    for (const transport of [true,false]) {
      const fit = fitRoll(input,speed,{transport});
      assert.ok(Math.abs(fit.tolerance - min) < 1e-8);
      auditRoll(input, speed, JSON.parse(JSON.stringify(fit)));
    }
  }
});

test('transported cycle covers several switch choices and rejects missing coverage, fake merit or shifted root', () => {
  const input = {...base, contacts:[0,5].map((start,k) => ({name:`leg${k}`,start,
    heel:[0,-.1,-.2,-.3,-.4,-.5], ball:[.2,.1,.001,-.1,-.2,-.3]}))};
  const fit = fitRoll(input,1.1);
  assert.ok(fit.proof.some(box => box.steps.some(s => s.pivot) && box.hi[0] > box.lo[0]));
  assert.ok(!fit.accepted);
  auditRoll(input,1.1,fit);
  assert.throws(() => auditRoll(input,1.1,{...fit,proof:[]}), /unscreened/);
  assert.throws(() => auditRoll(input,1.1,{...fit,tolerance:fit.tolerance+.001}), /too weak/);
  assert.throws(() => auditRoll(input,1.1,{...fit,root:fit.root.with(3,.2)}));
});

test('extreme marker separations can both miss an interior exact solution', () => {
  const input = {...base, offset:0, contacts:[{name:'roll',start:8,
    heel:[0,0,0,.03,.05], ball:[.1,.05,.02,.02,.02]}]};
  for (const s of [1,3]) assert.ok(fitStride(pinRoll(input,[s]),0,0).tolerance >= .01499);
  const fit = fitRoll(input,0);
  assert.deepEqual(fit.switches,[2]);
  assert.equal(fit.tolerance,0);
  auditRoll(input,0,fit);
});

test('Three player pins both markers at the switch and refuses to play a failed request', () => {
  const scene = new Group();
  const tracks = [];
  for (const [name, values] of [['Heel',[0,-.25,-.5,0,0]],['Ball',[.2,.1,-.25,-.5,.2]]]) {
    const bone = new Bone(); bone.name = name; scene.add(bone);
    tracks.push(new NumberKeyframeTrack(`${name}.position[x]`,[0,.25,.5,.75,1],values));
  }
  const clip = new AnimationClip('roll',1,tracks);
  const options = {...base, frames:4, rate:0, offset:0, scene, clip, contacts:[
    {name:'step',start:0,end:3,heel:{node:'Heel'},ball:{node:'Ball'}}]};
  const {actor,fit,request} = fitRollingClip(options,1);
  assert.deepEqual(fit.switches,[2]);
  auditRoll(request,1,fit);
  for (const t of [0,.25,.5,.75]) {
    actor.seek(t+4);
    for (const [name,x] of [['Heel',4],['Ball',4.25]]) {
      if (name==='Heel' ? t>.5 : t<.5) continue;
      assert.equal(actor.scene.getObjectByName(name).getWorldPosition(new Vector3()).x,x);
    }
  }
  const rejected = fitRollingClip(options,1.4);
  assert.equal(rejected.actor,null);
  assert.ok(rejected.fit.tolerance > .005);
});

test('nearest tempo cannot be inferred by filling a hole between two pivot schedules', () => {
  const input = {...base, frames:4, rate:0, offset:0, tolerance:.02,
    contacts:[{name:'leg', start:0, heel:[0,-.25,-.435,-.8], ball:[.4,.315,0,-.25]}]};
  const playback = [.8,1.3];
  const fit = fitRollPace(input,1,playback);
  assert.ok(fit.accepted && Math.abs(fit.playback - .25/.275) < 1e-10);
  assert.deepEqual(fit.switches,[1]);
  auditRollPace(input,1,playback,fit);
  const gap = fitRollPace(input,1,[.95,1.05]);
  assert.equal(gap.accepted,false);
  auditRollPace(input,1,[.95,1.05],gap);
  assert.throws(() => auditRollPace(input,1,playback,{...fit,exclusions:[]}),/nearest/);
  const fake = JSON.parse(JSON.stringify(fit));
  fake.exclusions[0].lo = .81;
  assert.throws(() => auditRollPace(input,1,playback,fake),/too weak/);
  const higher = fitRollPace(input,1,[1.05,1.2]);
  assert.deepEqual(higher.switches,[2]);
  assert.ok(higher.accepted && Math.abs(higher.playback-.25/.225) < 1e-10);
});

test('continuous playback and pivot choice match the union of all individual clock projections', () => {
  let seed = 7;
  const rand = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296;
  for (let i=0; i<96; i++) {
    const speed = i%7 ? rand()*1.8-.6 : 0;
    const playback = [[.65,1.35],[.7,.98],[1.02,1.4]][i%3];
    const contacts = [0,6].map((start,k) => {
      const marker = dx => Array.from({length:6},(_,j) => dx - .1*j*speed + .04*rand());
      return {name:`step${k}`,start,heel:marker(-.1),ball:marker(.1)};
    });
    const input = {...base,contacts,offset:rand()*.02,rate:rand()*.25,tolerance:rand()*.021};
    let nearest = Infinity;
    for (let a=1; a<=4; a++) for (let b=1; b<=4; b++) {
      const choice = compilePace(pinRoll(input,[a,b]),{playback}).at(speed);
      if (choice) nearest = Math.min(nearest, Math.abs(1-choice.playback));
    }
    const fit = fitRollPace(input,speed,playback);
    assert.equal(fit.accepted, Number.isFinite(nearest), `case ${i}`);
    if (fit.accepted) assert.ok(Math.abs(Math.abs(fit.playback-1)-nearest)<1e-7,`case ${i}`);
    auditRollPace(input,speed,playback,JSON.parse(JSON.stringify(fit)));
  }
});

test('a mandatory overlap exposes two contradictory phases independently of any root or playback', () => {
  const playback = [.1,20];
  const input = {...base,offset:10,rate:100,contacts:[
    {name:'A',start:0,window:[1,3],heel:[0,.024,0,0,0],ball:[.1,.1,.1,.1,.1]},
    {name:'B',start:7,window:[1,3],heel:[0,0,0,0,0],ball:[.1,.1,.1,.1,.1]}]};
  const fit = fitRollPace(input,.5,playback);
  assert.equal(fit.accepted,false);
  assert.ok(Math.abs(fit.overlapFloor-.006)<1e-10);
  auditRollPace(input,.5,playback,fit);
  assert.throws(() => auditRollPace(input,.5,playback,{...fit,overlapFloor:.008}), /too weak/);
});

test('a joint solution changes the Three pose clock but not requested world speed', () => {
  const scene = new Group();
  const bone = new Bone(); bone.name = 'Foot'; scene.add(bone);
  const clip = new AnimationClip('foot',1,[new NumberKeyframeTrack('Foot.position[x]',[0,.25,.5,.75,1],[0,-.25,-.5,-.75,0])]);
  const playback = [.8,1.25];
  const options = {...base, scene, clip, frames:4, playback, tolerance:0, offset:0, contacts:[
    {name:'step',start:0,end:3,heel:{node:'Foot'},ball:{node:'Foot',offset:[.125,0,0]}}]};
  const {actor,fit,request} = fitRollingClip(options,1.25);
  auditRollPace(request,1.25,playback,fit);
  assert.equal(actor.playback,1.25);
  actor.seek(2.2);
  assert.ok(Math.abs(actor.root.position.x-2.75)<1e-8);
  assert.ok(Math.abs(actor.scene.getObjectByName('Foot').getWorldPosition(new Vector3()).x-2)<1e-8);
  assert.equal(fitRollingClip(options,1.26).actor,null);
});
