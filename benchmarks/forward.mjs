import {calibration,challenge} from './forward-cases.mjs';
import {run} from '../studies/05-forward/study.mjs';
import {auditForward} from '../workflows/audit-forward.mjs';

// Both planners receive every request. Ineligible paths remain in the file;
// only the separate sensitivity block uses extra kicks or integrator rates.
const rows=[];
const arms=['baseline','direct','feedback'];
const fields=['pass','hipMm','driftMm','penetrationMm','liftMm','pitchDeg','jointDeg','angleExcessDeg','railMm',
  'minShare','longestLossMs','lostSteps','saturatedSteps','peakUtilization','firstFailure',
  'transferN','railTravelM','railSpeedMps','railAccelMps2','railSampleAccelMps2'];
async function record(set,condition,program,experiment={}) {
  const r=await run(program,experiment);
  const {rig,stride,rise,step,budget,objective}=r.program;
  const report=r.reason ? null : auditForward(r);
  const row={set,condition,rig,stride,rise,step,budget,objective,...r.experiment,engine:r.engine,reason:r.reason,
    reserveMm:r.reserveMm,linkMm:report?.linkMm,hipResidualMm:report?.hipMm,driftResidualMm:report?.driftMm,
    torqueExcess:report?.torqueExcess};
  for (const arm of arms) {
    const trial=r[arm];
    for (const name of fields) row[`${arm}_${name}`]=trial?.metrics[name];
    row[`${arm}_impulseNs`]=trial?.impulse.residualNs;
    row[`${arm}_sensorN`]=trial?.impulse.sensorErrorN;
  }
  rows.push(row);
}
const locked=process.argv.includes('--challenge');
if (locked) await challenge(record);
else await calibration(record);
if (process.argv.includes('--csv')) {
  console.log(Object.keys(rows[0]).join(','));
  for (const row of rows) console.log(Object.values(row).map(x=>typeof x==='number'?Number(x.toPrecision(10)):x).join(','));
} else {
  const summary=[];
  const sets=locked ? ['challenge'] : ['paired','holdout','resolution','sensitivity','transfer'];
  for (const objective of ['motion','carriage']) for (const set of sets) {
    const part=rows.filter(r=>r.objective===objective && r.set===set);
    const stats={objective,set,n:part.length,simulated:part.filter(r=>!r.reason).length};
    for (const arm of arms) stats[arm]=part.filter(r=>r[arm+'_pass']).length;
    summary.push(stats);
  }
  console.table(summary);
}
