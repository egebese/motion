import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {parseFile} from '../ground/files.mjs';
import {doctor} from '../ground/doctor.mjs';
import {execute} from '../ground/commands.mjs';
import {measureWalk} from '../studies/12-ground/people.mjs';

const path=p=>fileURLToPath(new URL(p,import.meta.url));
const person=name=>path(`../studies/12-ground/people/${name}.glb`);
const input=person('hiker');
const cli=(...args)=>JSON.parse(execFileSync(process.execPath,[path('../ground/cli.mjs'),...args],{encoding:'utf8'}));
function scratch(t) {
  const dir=mkdtempSync(join(tmpdir(),'motion-doctor-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  return name=>join(dir,name);
}

for(const name of ['hiker','casual']) test(name+': find slow plants without side, marker or time labels',async()=>{
  const {scene,animations}=await parseFile(readFileSync(person(name)));
  const walk=animations.find(c=>c.name==='walk');
  for(const speed of [.6,1]) {
    const {report,take}=await doctor(scene,walk,{speed});
    assert.equal(report.status,'repaired',report.reasons.join(', '));
    const feet=measureWalk(scene,walk,take); // independent annotations, not solver spans
    for(const foot of feet) assert(foot.rawMm>100 && foot.fixedMm<2,JSON.stringify(foot));
    assert.deepEqual(report.issues.map(c=>c.side),['left','right']);
    assert(report.before.contacts.every(c=>c.probe.type==='skin'));
    assert(report.after.peakSlideMm<10 && report.after.seamMm<.01);
    assert.equal(report.after.reversedFrames,0);
    assert(report.after.knee.peakAccel<report.before.knee.peakAccel);
    assert(report.after.rmsPoseEditDeg>0);
  }
});

test('retry an over-budget walk without changing the selected interval or game speed',async t=>{
  const file=scratch(t),asset=file('avatar.glb');
  writeFileSync(asset,readFileSync(input));
  const r=cli('fix',asset,'--speed','1.6','--clip','walk').clips[0];
  assert.equal(r.status,'repaired');
  assert(r.attempts[0].reasons.includes('pelvis-disruption'));
  assert(r.after.verticalEditMm<45 && r.after.peakSlideMm<10);
  assert.deepEqual(r.after.contacts.map(c=>c.probe),r.before.contacts.map(c=>c.probe));
  assert(r.after.sole.rmsAccel>0 && r.after.sole.seamVelocityMps>=0);
  assert.equal(cli('compare',asset,file('avatar.ground.glb'),'--speed','1.6','--clip','walk').clips[0].after.peakSlideMm,r.after.peakSlideMm);
});
test('diagnose → edit a compressed multi-action file → measure the actual imported copy',t=>{
  const file=scratch(t),out=file('walk.glb'),report=file('repair.json');
  const flags=['--speed','0.6','--clip','walk'];
  const inspect=cli('inspect',input,...flags).clips[0];
  const fix=cli('fix',input,...flags,'--report',report,'-o',out);
  assert.deepEqual(fix,JSON.parse(readFileSync(report)));
  assert.deepEqual(fix.edited,[inspect.index]);
  const edit=fix.clips[0];
  const compare=cli('compare',input,out,...flags).clips[0];
  assert.deepEqual(inspect.before,compare.before);
  assert.deepEqual(compare.after,edit.after);
  assert(compare.before.peakSlideMm>200 && compare.after.peakSlideMm<10);
  assert(Math.abs(compare.after.netTravel[2]-.6*edit.duration)<.0001);
  assert.equal(compare.after.contacts.length,2);
  assert(compare.after.contacts.some(c=>c.end>edit.duration),'seam-crossing support remains one window');
});

test('a report edits only the named leg and preserves the untreated right boot',async t=>{
  const file=scratch(t),out=file('left.glb'),issueFile=file('issues.json');
  const {scene,animations}=await parseFile(readFileSync(input));
  const walk=animations.find(c=>c.name==='walk');
  writeFileSync(issueFile,JSON.stringify([{side:'left',marker:'toe',start:walk.duration*3/24,end:walk.duration*11/24}]));
  const r=cli('fix',input,'--speed','0.6','--clip','walk','--issues',issueFile,'-o',out).clips[0];
  assert.equal(r.status,'repaired');
  assert(r.after.peakSlideMm<4 && r.after.peakPelvisEditMm<.001);
  const edited=await parseFile(readFileSync(out));
  const {Vector3}=await import('three');
  const feet=measureWalk(scene,walk,{root:edited.scene,clip:edited.animations[r.index],stride:new Vector3(...r.stride)});
  assert(feet[0].fixedMm<4 && Math.abs(feet[1].fixedMm-feet[1].rawMm)<.001);
});

test('unreachable travel and an already steady idle both preserve source bytes',async t=>{
  const file=scratch(t);
  for(const [clip,speed,status] of [['walk',2.25,'refused'],['idle',undefined,'unchanged']]) {
    const output=file(clip+'.glb');
    const result=await execute({command:'fix',input,output,clip,speed});
    const [r]=result.clips;
    assert.equal(r.status,status);assert.deepEqual(r.after,r.before);
    if(status==='refused') assert(r.attempt.peakSlideMm>10);
    assert.deepEqual(readFileSync(output),readFileSync(input));
    await assert.rejects(execute({command:'fix',input,output,clip,speed}),{code:'EEXIST'});
  }
});

test('no implicit report fanout, wrong interval, mismatched skin or silent action fallback',async()=>{
  const issue={side:'left',start:.1,end:.3},opts={command:'inspect',input};
  await assert.rejects(execute({...opts,issues:[issue]}),/one clip/);
  await assert.rejects(execute({...opts,clip:'walk',issues:[issue,issue]}),/Overlapping/);
  await assert.rejects(execute({...opts,clip:10000}),/exactly one/);
  await assert.rejects(execute({command:'compare',input,other:person('casual')}),/geometry/);
});
