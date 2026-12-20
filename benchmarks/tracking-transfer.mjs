import {run} from '../studies/08-tracking/study.mjs';
import {run as original} from '../studies/06-guard/study.mjs';
import {auditGuard,auditTracking} from '../workflows/audit-forward.mjs';

// Fixed after the 828-row development sweep. New proportions, timing and
// carried mass. Do not mix this separately paired table into the old score.
const replica=process.argv.includes('--replicate');
const bodies=replica
  ? [{thigh:.385,shin:.452,kneeMax:120},{thigh:.474,shin:.482,kneeMax:103},{thigh:.549,shin:.524,kneeMax:86}]
  : [{thigh:.405,shin:.435,kneeMax:117},{thigh:.495,shin:.465,kneeMax:107},{thigh:.55,shin:.54,kneeMax:89}];
const terrain=replica ? [[.415,.032],[.515,.053],[.585,.082]] : [[.395,.025],[.505,.065],[.565,.095]];
const times=replica ? [29,87] : [34,78], magnitude=replica?39:42;
const arms=[['before',original,auditGuard],['after',run,auditTracking]];
const records=[];
for (const objective of ['motion','carriage']) for (const [stride,rise] of terrain) {
  for (let rig=0;rig<3;rig++) for (const start of times) for (const kick of [-magnitude,magnitude]) {
    const changing=start===times[1];
    const program={objective,stride,rise,rig,bodies,strength:1,mass:73,push:38,payload:2,offset:.11,
      events:changing?[{from:18,to:69,push:-29,payload:5}]:[]};
    const experiment={start,stop:start+5,kick,substeps:16};
    const row={objective,stride,rise,rig,changing,...experiment};
    for (const [key,solve,audit] of arms) {
      const trial=await solve(program,experiment);
      if (!trial.reason) audit(trial);
      const metrics=trial.guarded?.metrics;
      row[`${key}Reason`]=trial.reason;
      row[`${key}Strict`]=metrics?.strictPass;
      row[`${key}HipMm`]=metrics?.hipMm;
      row[`${key}DriftMm`]=metrics?.driftMm;
      row[`${key}LossMs`]=metrics?.longestLossMs;
      row[`${key}RailAccel`]=metrics?.railAccelMps2;
    }
    records.push(row);
  }
}
if (process.argv.includes('--csv')) {
  console.log(Object.keys(records[0]).join(','));
  for (const row of records) console.log(Object.values(row).map(x=>typeof x==='number'?Number(x.toPrecision(10)):x).join(','));
} else {
  for (const [key] of arms) console.log(key,{requests:records.length,simulated:records.filter(r=>!r[`${key}Reason`]).length,
    strict:records.filter(r=>r[`${key}Strict`]).length});
}
