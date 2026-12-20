import {cases} from './conditions.mjs';
import {run} from '../studies/03-repair/study.mjs';
import {schedule} from '../studies/03-repair/program.mjs';
import {inverseDynamics} from '../studies/03-repair/inertia.mjs';
import {excludeMoving} from '../studies/03-repair/moving-exclusion.mjs';
import {excludeFixedRail} from '../studies/03-repair/carriage.mjs';
import {audit} from '../workflows/audit.mjs';
import {auditMotion} from '../workflows/audit-motion.mjs';

// Keep one row per request, including refusals. Do not select the better
// anatomy per row. The resolution sweep repeats a program and is not pooled
// with the paired or cross-body counts for a generalization estimate.
const rows=[];
function measure(set,condition,settings) {
  const original=run(settings);
  const {rig,stride,rise,budget,step}=original.options;
  const loads=schedule(original.options,original.frames);
  const count=loads.filter(({payload},i)=>loads[i-1]?.payload===payload && loads[i+1]?.payload===payload).length;
  const entry={set,condition,rig,stride,rise,budget,step,scorable:count};
  const reports={};
  for (const key of ['static','motion','carriage']) {
    const r=key==='static'?original:run({...settings,objective:key});
    const {diagnosis,repaired,movement}=r;
    const qa=repaired && audit(r), states=repaired && inverseDynamics(repaired,r.options);
    const check=states && auditMotion(r,states);
    if (check && check.ok+check.failed!==count) throw new Error('Unscored frames changed');
    if (movement && (movement.previous!==(reports.static?.ok??null) || (reports.static && (!check || check.ok<reports.static.ok)) ||
      states?.some(({status},i)=>status!==movement.statuses[i]))) throw new Error('Regression or replay mismatch');
    reports[key]=check;
    const outcome=diagnosis?.reason ?? (!count?'unscored':check.failed?'partial':'pass');
    if (movement && movement.outcome!==(diagnosis?'refused':outcome==='pass'?'ok':outcome)) {
      throw new Error('Movement verdict does not match replay');
    }
    let bound=null;
    if (key!=='static' && outcome!=='pass') {
      if (['unavailable','friction'].includes(outcome)) bound=diagnosis;
      else if (!repaired) bound=movement.exclusion;
      else bound=key==='motion'?excludeMoving(r):excludeFixedRail(r);
    }
    const cells={Result:outcome,OK:check?.ok,Unknown:check?.unknown,EditMm:qa?.rmsEditMm,PeakL:r.stats.peakEdit,
      Jerk:qa?.rmsJerk,DriftMm:qa?.slideMm,FootMm:qa?.contactMm,SpeedExcess:qa?.speedExcess,AngleExcess:qa?.angleExcessDeg,
      ForceN:check?.forceN,MomentNm:check?.momentNm,TorqueNm:check?.torqueNm,Utilization:check?.utilization};
    if (key!=='static') Object.assign(cells,{Bound:bound?.reason,Frame:bound?.frame,Cells:bound?.cells});
    if (key==='carriage') Object.assign(cells,{TravelM:qa?.carriageM,Rate:qa?.carriageRateMps,Accel:qa?.carriageAccelMps2,GapNm:bound?.gapNm});
    for (const [field,value] of Object.entries(cells)) entry[key+field]=value;
  }
  rows.push(entry);
}
for (const args of cases()) measure(...args);
if (process.argv.includes('--csv')) {
  console.log(Object.keys(rows[0]).join(','));
  for (const r of rows) console.log(Object.values(r).map(x=>typeof x==='number'?Number(x.toPrecision(10)):x).join(','));
} else {
  const counts=[];
  for (const set of new Set(rows.map(r=>r.set))) for (const method of ['static','motion','carriage']) {
    const group=rows.filter(r=>r.set===set), held=group.filter(r=>r[method+'OK']!=null);
    const pass=group.filter(r=>r[method+'Result']==='pass').length;
    const blocked=group.filter(r=>r[method+'Bound']).length;
    const total=key=>held.reduce((n,r)=>n+r[key],0);
    counts.push({set,method,requests:group.length,holds:held.length,pass,blocked,
      unresolved:method==='static'?null:group.length-pass-blocked,ok:total(method+'OK'),scored:total('scorable'),unknown:total(method+'Unknown')});
  }
  console.table(counts);
}
