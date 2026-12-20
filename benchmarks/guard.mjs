import {scheduleCases} from './guard-cases.mjs';
import {run} from '../studies/06-guard/study.mjs';
import {auditGuard} from '../workflows/audit-forward.mjs';

const csv=process.argv.includes('--csv'), counts=new Map();
const fields=['pass','strictPass','hipMm','driftMm','penetrationMm','longestLossMs','pitchDeg','jointDeg',
  'angleExcessDeg','railMm','railTravelM','railSpeedMps','railAccelMps2','railSampleAccelMps2','peakUtilization','firstFailure'];
let header=true;
async function record(set,condition,p,experiment) {
  const r=await run(p,experiment);
  const {rig,stride,rise,step,budget,objective}=r.program;
  if (!r.reason) auditGuard(r);
  const f=r.feedback?.metrics, g=r.guarded?.metrics;
  if (csv) {
    const row={set,condition,rig,stride,rise,step,budget,objective,...r.experiment,engine:r.engine,reason:r.reason,
      posture:g?.posture,corrections:g?.corrections,probes:g?.probes,unbracketed:g?.unbracketed,estimateN:g?.forceEstimateN};
    for (const arm of ['feedback','guarded']) {
      const trial=r[arm];
      for (const field of fields) row[`${arm}_${field}`]=trial?.metrics[field];
      row[`${arm}_impulseNs`]=trial?.impulse.residualNs;
      row[`${arm}_sensorN`]=trial?.impulse.sensorErrorN;
    }
    if (header) { console.log(Object.keys(row).join(',')); header=false; }
    console.log(Object.values(row).map(x=>typeof x==='number'?Number(x.toPrecision(10)):x).join(','));
    return;
  }
  const key=objective+set;
  if (!counts.has(key)) counts.set(key,{objective,set,requests:0,simulated:0,oldTracking:0,oldStrict:0,newTracking:0,newStrict:0,strictLost:0});
  const s=counts.get(key);
  s.requests++;
  if (!r.reason) {
    s.simulated++; s.oldTracking+=+f.pass; s.oldStrict+=+f.strictPass;
    s.newTracking+=+g.pass; s.newStrict+=+g.strictPass; s.strictLost+=+(f.strictPass && !g.strictPass);
  }
}
await scheduleCases(record);
if (!csv) console.table([...counts.values()]);
