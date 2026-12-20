import test from 'node:test';
import assert from 'node:assert/strict';
import {run} from '../studies/05-forward/study.mjs';
import {auditForward} from '../workflows/audit-forward.mjs';

function replay(result) {
  assert.equal(result.reason,null);
  const {linkMm,hipMm,driftMm,torqueExcess} = auditForward(result);
  for (const residual of [linkMm,hipMm,driftMm,torqueExcess]) {
    assert.ok(residual >= 0 && residual < 1e-7);
  }
}

// Change only the selected observation, leaving every trial envelope intact.
function reject(result,name,t,patch,reason) {
  const trial = result[name];
  const frames = trial.frames.with(t,{...trial.frames[t],...patch});
  assert.throws(() => auditForward({...result,[name]:{...trial,frames}}),reason);
}

test('carriage replay checks the complete stance, initial pose and measured errors in all trials', async () => {
  const result = await run({objective:'carriage'});
  replay(result);
  const {reference,feedback,baseline} = result;
  assert.throws(() => auditForward({...result,fps:30}));
  assert.throws(() => auditForward({...result,reference:reference.slice(1)}));
  assert.throws(() => auditForward({...result,baseline:{...baseline,frames:baseline.frames.slice(1)}}),/frames/);
  const ref = reference[60], target = ref.front.target.with(0,result.program.stride+.001);
  assert.throws(() => auditForward({...result,reference:reference.with(60,{...ref,front:{...ref.front,target}})}),/anchor/);
  reject(result,'baseline',0,{torques:baseline.frames[0].torques.with(0,1)},/initial PD command/);
  const start = feedback.frames[0].pose;
  reject(result,'feedback',0,{pose:{...start,carriage:start.carriage+.001}},/initial pose/);
  const pose = baseline.frames[120].pose;
  const knee = pose.rear.knee.with(1,pose.rear.knee[1]+.01);
  reject(result,'baseline',120,{pose:{...pose,rear:{...pose.rear,knee}}},/linkMm/);
  for (const name of ['baseline','direct','feedback']) {
    const trial=result[name];
    const metrics={...trial.metrics,railSampleAccelMps2:trial.metrics.railSampleAccelMps2+1};
    assert.throws(()=>auditForward({...result,[name]:{...trial,metrics}}),/railSampleAccelMps2/);
    const impulse={...trial.impulse,kick:1};
    assert.throws(()=>auditForward({...result,[name]:{...trial,impulse}}),/applied impulse/);
    reject(result,name,120,{comVelocity:[10,5]},/momentum residual/);
    const row = result[name].frames[36];
    for (const key of ['hipMm','driftMm','pitchDeg','railMm','penetrationMm','liftMm']) {
      const altered = row[key]>.001 ? row[key]-.001 : row[key]+.001;
      reject(result,name,36,{[key]:altered},new RegExp(key));
    }
    reject(result,name,36,{railN:-451},/railN/);
    reject(result,name,36,{normal:[NaN,0]},/normal/);
    reject(result,name,36,{torques:row.torques.slice(1)},/torques/);
    reject(result,name,36,{torques:row.torques.with(4,-115*result.program.strength-.01)},/torqueExcess/);
  }
});

test('a disturbed rigid replay audits even failed trials through the terminal frame', async () => {
  const result = await run({objective:'motion',rig:0,strength:1},{kick:120});
  replay(result);
  const names = ['baseline','direct','feedback'];
  const failed = names.find(name => !result[name].metrics.pass);
  assert.ok(failed,'the disturbed comparison must exercise a real tracking failure');
  const trial = result[failed];
  const metrics = {...trial.metrics,firstFailure:null};
  assert.throws(() => auditForward({...result,[failed]:{...trial,metrics}}),/firstFailure/);
  reject(result,failed,120,{jointDeg:Infinity},/jointDeg/);
  for (const name of names) {
    const {frames,metrics} = result[name];
    for (const t of [44,45,50,51,120]) {
      const inside = t>=45 && t<51;
      assert.equal(frames[t].kickN,inside ? 120 : 0);
      reject(result,name,t,{kickN:inside ? -120 : 120},/kickN/);
    }
    reject(result,name,45,{railN:1},/railN/);
    const understated = {...metrics,peakUtilization:0};
    assert.throws(() => auditForward({...result,[name]:{...result[name],metrics:understated}}),/peakUtilization/);
    reject(result,name,20,{transferN:1e4},/transferN/);
    reject(result,name,20,{jointDeg:metrics.jointDeg+1},/jointDeg/);
  }
});
