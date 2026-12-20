import {getEngine,prepare,simulate} from '../05-forward/study.mjs';
import {modelXML} from '../05-forward/model.mjs';
import {plan} from '../05-forward/drive.mjs';
import {drives} from '../06-guard/study.mjs';
import {candidates,unshifted} from './projection.mjs';
import {drives as overload,highDemand} from './overload.mjs';

export function run(program={},experiment={}) {
  return execute(program,experiment,false);
}

export function compare(program={},experiment={}) {
  return execute(program,experiment,true);
}

async function execute(program,experiment,ablate) {
  const {r,result}=prepare(program,experiment,true);
  const {options,rig}=r,{substeps,kick}=result.experiment;
  result.previousReason=result.reason;
  result.method='refused';
  if (!r.baseline) {
    result.diagnosis=r.diagnosis;
    return result;
  }
  const provisional=!!result.previousReason;
  const mj=await getEngine();
  result.engine=mj.mj_versionString();
  const models=new Map();
  try {
    for (const {payload} of r.baseline) {
      if (!models.has(payload)) models.set(payload,mj.MjModel.from_xml_string(modelXML(rig,{...options,payload},substeps)));
    }
    const model=models.get(r.baseline[0].payload);
    const trial=(p,exp,controller)=>simulate(mj,model,p,exp,'feedback',true,controller,models.size>1?models:null);
    const dry={kick:0,substeps};
    // Freeze both the program and control law without observing the test
    // disturbance. On complete preflight failure expose the first attempt.
    let selected;
    result.previews=0;
    function preview(path,controller,method) {
      const nominal=trial(path,dry,controller);
      result.previews++;
      const accepted=nominal.metrics.strictPass;
      if (!selected || accepted) selected={path,controller,method,nominal};
      return accepted;
    }
    if (!provisional) {
      const path=plan(r);
      if (!(highDemand(path) && preview(path,overload.withReserve,'overload'))) {
        selected=null;
        if (!preview(path,drives.withReserve,'guard')) {
          selected=null;
          preview(path,drives.limiter,'guard');
        }
      }
    } else {
      for (const path of candidates(r)) {
        if (options.sole && preview(path,drives.withReserve,'projection')) break;
        if (preview(path,drives.limiter,'projection')) break;
        // A sustained friction deficit also precludes a static hold.
        if (r.baseline.every(row=>row.status==='friction')) break;
      }
    }
    if (!selected) {
      result.reason=r.diagnosis?.counts?.ankle?'ankle':'support';
      return result;
    }
    const {path,controller,method,nominal}=selected;
    result.preflight=nominal.metrics;
    result.guarded=kick ? trial(path,result.experiment,controller) : nominal;
    result.reason=null;
    result.method=method;
    result.reference=path.rows.map(row=>row.pose);
    result.proposal=path.proposal??null;
    if (ablate && provisional) {
      const neutral=path.proposal.peakMm ? unshifted(r,path) : path;
      result.neutral=neutral===path ? result.guarded : neutral && trial(neutral,result.experiment,controller);
    }
    result.reserveMm=path.bias ? 1000*Math.max(...path.bias.map(Math.abs)) : 0;
    return result;
  } finally {
    for (const m of models.values()) m.delete();
  }
}
