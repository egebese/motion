import {readFileSync} from 'node:fs';
import {scheduleCases} from './guard-cases.mjs';
import {compare} from '../studies/08-tracking/study.mjs';
import {auditTracking} from '../workflows/audit-forward.mjs';

// The historical table uses scalar, unquoted fields only. An absent trial
// is not a negative result on the simulated subset and never counts as a pass.
const [header,...prior]=readFileSync(new URL('./guard.csv',import.meta.url),'utf8').trimEnd().split('\n').map(l=>l.split(','));
const csv=process.argv.includes('--csv'), counts=new Map();
const fields=['pass','strictPass','hipMm','driftMm','penetrationMm','longestLossMs','pitchDeg','jointDeg',
  'angleExcessDeg','railMm','railTravelM','railSpeedMps','railAccelMps2','peakUtilization','firstFailure'];
let index=0;
await scheduleCases(async (set,condition,p,experiment)=>{
  const r=await compare(p,experiment);
  const {rig,stride,rise,step,budget,objective}=r.program;
  const keys={set,condition,rig,stride,rise,step,budget,objective,...r.experiment};
  const before=key=>prior[index][header.indexOf(key)];
  for (const [k,v] of Object.entries({...keys,reason:r.previousReason??''})) {
    if (before(k)!==String(v)) throw new Error(`Not paired: ${index} ${k} (${v} vs ${before(k)})`);
  }
  if (!r.reason) auditTracking(r);
  if (r.neutral && r.neutral!==r.guarded) auditTracking({...r,guarded:r.neutral});
  const m=r.guarded?.metrics,log=r.guarded?.impulse;
  const old=before('guarded_strictPass')==='true';
  const row={...keys,engine:r.engine,previousReason:r.previousReason,previousPass:before('guarded_strictPass'),
    method:r.method,reason:r.reason,previews:r.previews,nominalPass:r.preflight?.strictPass,
    posture:m?.posture,postureScale:m?.postureScale,attachment:r.proposal?.attachment,lean:r.proposal?.lean,peakMm:r.proposal?.peakMm,
    projected:r.proposal?.projected,transfers:log?.transfers?.length,residualNs:log?.residualNs,sensorN:log?.sensorErrorN,
    neutralPass:r.neutral?.metrics.strictPass,neutralDriftMm:r.neutral?.metrics.driftMm,neutralHipMm:r.neutral?.metrics.hipMm};
  for (const key of fields) row[key]=m?.[key];
  if (csv) {
    if (!index) console.log(Object.keys(row).join(','));
    console.log(Object.values(row).map(x=>typeof x==='number'?Number(x.toPrecision(10)):x).join(','));
  }
  const key=r.previousReason??'executed';
  if (!counts.has(key)) counts.set(key,{previous:key,requests:0,old:0,simulated:0,strict:0,regressed:0});
  const s=counts.get(key);
  s.requests++; s.old+=+old; s.simulated+=+!!m; s.strict+=+!!m?.strictPass;
  s.regressed+=+(old && !m?.strictPass);
  index++;
});
if (index!==prior.length) throw new Error(`Expected ${prior.length} paired requests, got ${index}`);
if (!csv) console.table([...counts.values()]);
