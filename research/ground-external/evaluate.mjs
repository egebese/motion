import {autoRepair} from '../../ground/clip.mjs';
import {contactErrors,ikOnly,lowHeight,measure,probesFor,trace,windowsFor} from './metrics.mjs';
import {transfer} from './motion.mjs';

export const failure=(status,error)=>({status,reason:error.message});
const ratio=(n,d)=>d?n/d:null;
const methods=['untreated','ik','referenceIK','auto','doctor'];
const observed=x=>Number.isFinite(x?.peakMm);
const tally=values=>{
  const counts={};
  for(const value of values) counts[value]=(counts[value]??0)+1;
  return counts;
};

function result(stats,baseline,status) {
  const row={status,...stats,pass:false};
  if(!observed(row)) return row;
  row.deltaMm=row.peakMm-baseline.peakMm;
  row.pass=status!=='refused' && status!=='bypass' && row.peakMm<10 && row.deltaMm<=.1;
  return row;
}

function replay(take,ref,raw,baseline,status,reasons,contacts=contactErrors(take.detection,ref)) {
  const d=take.detection;
  const stats=measure(trace(take,ref),ref,raw);
  return {...result(stats,baseline,status),reasons,method:d.method,refusal:d.refusal,
    looped:d.looped,travel:d.travel,contacts};
}

async function compare(actor,ref,raw,doctor) {
  const base=measure(raw,ref,raw);
  const row={status:observed(base)?'reference-ready':'no-bilateral-reference',untreated:result(base,base,'untreated')};
  function ik(windows) {
    if(!windows) return {status:'no-detector-output'};
    if(!windows.some(w=>w.length)) return result(base,base,'bypass');
    try {return result(measure(ikOnly(actor,{...ref,windows},raw),ref,raw),base,'ik');}
    catch(error) {return failure('ik-error',error);}
  }
  row.referenceIK=ik(ref.windows);
  let predictions;
  try {
    const take=await autoRepair(actor.root,actor.clip);
    const {refusal}=take.detection;
    const contacts=contactErrors(take.detection,ref);
    predictions=contacts?.predicted;
    try {row.auto=replay(take,ref,raw,base,refusal?'bypass':'baked',refusal?[refusal]:[],contacts);}
    catch(error) {row.auto={...failure('replay-error',error),refusal,contacts};}
  } catch(error) {row.auto=failure('auto-error',error);}
  row.ik=ik(predictions);
  if(doctor) {
    try {
      const {take,report}=await doctor(actor.root,actor.clip,{});
      if(!['repaired','unchanged','refused'].includes(report.status)) throw Error('Unknown doctor status');
      try {row.doctor=replay(take,ref,raw,base,report.status,report.reasons);}
      catch(error) {row.doctor={...failure('replay-error',error),reported:report.status,reasons:report.reasons};}
    } catch(error) {row.doctor=failure('doctor-error',error);}
  }
  return row;
}

export async function trial(source,model,doctor) {
  const duration=source.clip.duration,frames=Math.round(60*duration)+1;
  const ref={duration,frames,names:source.anatomy.names};
  const raw=trace(source,ref);
  const {floor,windows}=windowsFor(raw,duration);
  ref.windows=windows;
  const row={duration,frames,floor,windows,cut:source.cut,performance:source.performance};
  // The only stance windows are native. Finish all reference selection,
  // including the material point on the other rig, before either solve.
  let target,transferred,other;
  if(model) {
    try {
      target=transfer(source,model);
      other={duration,frames,windows,names:target.anatomy.names,probes:probesFor(target)};
      const shiftY=-lowHeight(trace(target,other));
      target.root.position.y+=shiftY;
      transferred=trace(target,other);
      row.transferInput={scale:target.scale,shiftY,probes:other.probes};
    } catch(error) {row.transfer=failure('transfer-error',error);}
  } else row.transfer={status:'model-error'};
  row.native=await compare(source,ref,raw,doctor);
  if(transferred) row.transfer=await compare(target,other,transferred,doctor);
  return row;
}

function distribution(values) {
  const x=values.filter(Number.isFinite).sort((a,b)=>a-b),n=x.length;
  return {n,median:n?(x[(n-1)>>1]+x[n>>1])/2:null,p95:n?x[Math.ceil(.95*n)-1]:null};
}

function detection(rows) {
  const matches=rows.map(x=>x?.contacts).filter(Boolean);
  const sum=k=>matches.reduce((v,m)=>v+m[k],0);
  const tp=sum('tp'),fp=sum('fp'),fn=sum('fn');
  return {clips:matches.length,tp,fp,fn,tn:sum('tn'),missed:sum('missed'),extra:sum('extra'),
    precision:ratio(tp,tp+fp),recall:ratio(tp,tp+fn)};
}

function summary(rows,key) {
  const outputs=rows.map(row=>row[key]),n=rows.length;
  const measured=outputs.filter(observed),passed=outputs.filter(x=>x?.pass).length;
  const good=rows.filter(r=>observed(r.untreated) && r.untreated.peakMm<10);
  const missing=good.filter(r=>!observed(r[key])).length;
  const harmed=good.filter(r=>observed(r[key]) && (r[key].deltaMm>.1 || r[key].peakMm>=10)).length;
  const mm=distribution(measured.map(x=>x.peakMm));
  const passRate=ratio(passed,n),harmRate=ratio(harmed+missing,good.length);
  const motion={};
  for(const metric of ['rmsJerk','peakStepMm','peakDeltaVelocity','peakRootEditMm','peakProbeEditMm'])
    motion[metric]=distribution(outputs.map(x=>x?.[metric]));
  const statuses=tally(rows.map(r=>r[key]?.status??r.status));
  const counts={attempts:n,statuses,measured:mm.n,passed,passRate,under10:measured.filter(x=>x.peakMm<10).length,
    improved:measured.filter(x=>x.deltaMm<-.1).length,regressed:measured.filter(x=>x.deltaMm>.1).length,
    initiallyBadRecovered:rows.filter(r=>r.untreated?.peakMm>=10 && r[key]?.pass).length,
    peakMm:mm,damage:{good:good.length,harmed,missing,harmRate,observedRate:ratio(harmed,good.length-missing)},
    ...motion,withReversals:outputs.filter(x=>x?.reversals>0).length,
    increasedJerk:rows.filter(r=>r[key]?.rmsJerk>r.untreated?.rmsJerk).length};
  if(['auto','doctor'].includes(key)) counts.contactProxy=detection(outputs);
  counts.meetsTargets=mm.n>0 && passRate>=.95 && mm.median<2 && mm.p95<10 && good.length>=100 && harmRate<.01;
  return counts;
}

function group(rows,branch) {
  const records=rows.map(row=>row[branch]??row);
  const report={attempts:rows.length,coverage:tally(records.map(r=>r.status))};
  for(const method of methods) report[method]=summary(records,method);
  report.doctorVs={};
  for(const method of methods.slice(0,-1)) {
    const pairs=records.filter(r=>observed(r[method]) && observed(r.doctor));
    const deltas=pairs.map(r=>r.doctor.peakMm-r[method].peakMm);
    report.doctorVs[method]={paired:pairs.length,better:deltas.filter(d=>d<-.1).length,
      worse:deltas.filter(d=>d>.1).length,deltaMm:distribution(deltas)};
  }
  return report;
}

export function summarize(rows,models) {
  const distinct=key=>new Set(rows.map(r=>r[key]).filter(Boolean)).size;
  const imported=models.filter(m=>m.bind);
  const gait=rows.filter(r=>r.category==='gait'),controls=rows.filter(r=>r.category==='control');
  const byModel=models.map(m=>{
    const assigned=gait.filter(r=>r.character===m.id);
    const passed=assigned.filter(r=>r.transfer?.doctor?.pass).length;
    return {...m,gaits:assigned.length,paired:assigned.filter(r=>observed(r.transfer?.doctor)).length,
      passed,allPass:assigned.length>0 && passed===assigned.length};
  });
  const observedGaits=new Set(gait.filter(r=>observed(r.native?.doctor)).map(r=>r.performance));
  const population={selected:rows.length,gaits:gait.length,controls:controls.length,
    motions:distinct('performance'),gaitMotions:new Set(gait.map(r=>r.performance).filter(Boolean)).size,
    measuredNativeGaits:observedGaits.size,
    actors:distinct('actorId'),styles:distinct('style'),movements:tally(rows.map(r=>r.movementType)),
    controlsByType:tally(controls.map(r=>r.controlType)),characters:models.length,imported:imported.length,
    rigFamilies:tally(models.map(m=>m.rigFamily)),bones:tally(imported.map(m=>m.bones)),
    bindFingerprints:new Set(imported.map(m=>m.bind)).size,meshFingerprints:new Set(imported.map(m=>m.geometry)).size,
    charactersPaired:byModel.filter(m=>m.paired>0).length,charactersAllPass:byModel.filter(m=>m.allPass).length};
  const native=group(gait,'native'),transfer=group(gait,'transfer');
  const cohortMet=population.measuredNativeGaits>=500 && population.meshFingerprints>=50 && population.charactersPaired>=50;
  const byType={};
  for(const type of Object.keys(population.controlsByType)) {
    const selected=controls.filter(r=>r.controlType===type);
    byType[type]={native:group(selected,'native'),transfer:group(selected,'transfer')};
  }
  return {population,cohortMet,meetsTargets:cohortMet && native.doctor.meetsTargets && transfer.doctor.meetsTargets,
    gait:{native,transfer},control:{native:group(controls,'native'),transfer:group(controls,'transfer'),byType},byModel};
}
