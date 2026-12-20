import {run} from '../studies/04-recovery/study.mjs';

// One change from the reference per condition. A signed sweep matters: the
// heel and toe differ. The zero impulse is a hold control, not a recovery.
const variants = {
  reference:{}, immediate:{delay:0}, late:{delay:.20}, ice:{mu:.03}, frictionless:{mu:0},
  shortSole:{sole:.12}, point:{sole:0}, weak:{torque:45}, strong:{torque:180},
  low:{height:.70}, high:{height:1.2}, heavy:{mass:100}, slow:{gain:.2},
  coarse:{rate:50}, fine:{rate:1000}, shortWindow:{duration:1},
};
const rows = [];
for (const [condition,change] of Object.entries(variants)) {
  for (let impulse=-48; impulse<=48; impulse+=2) {
    const pair = run({...change,impulse});
    const {options,bound} = pair;
    for (const mode of ['fixed','feedback']) {
      const trial = pair[mode];
      if (trial.peakMu>options.mu+1e-9 || trial.peakTorque>options.torque+1e-8) throw new Error('Invalid reaction');
      if (!bound.inside && trial.status==='recovered') throw new Error('Recovery outside continuous bound');
      rows.push({condition,mode,...options,backwardNs:bound.backward,forwardNs:bound.forward,
        insideFeedbackBound:Number(bound.inside),status:trial.status,reason:trial.reason ?? '',
        failureS:trial.failureTime ?? '',recoveryS:trial.recoveryTime ?? '',
        peakSampleM:trial.peakDisplacement,peakTorqueNm:trial.peakTorque,peakMu:trial.peakMu});
    }
  }
}
if (process.argv.includes('--csv')) {
  console.log(Object.keys(rows[0]).join(','));
  for (const row of rows) console.log(Object.values(row).join(','));
} else {
  const summary = [];
  for (const mode of ['fixed','feedback']) {
    const group = rows.filter(r=>r.mode===mode);
    for (const condition of ['all',...Object.keys(variants)]) {
      const part = condition==='all' ? group : group.filter(r=>r.condition===condition);
      const times = part.filter(r=>r.status==='recovered').map(r=>r.recoveryS).sort((a,b)=>a-b);
      const n = times.length;
      summary.push({mode,condition,trials:part.length,recovered:n,
        hold:part.filter(r=>r.status==='hold').length,fail:part.filter(r=>r.status==='fail').length,
        capture:part.filter(r=>r.reason==='capture').length,friction:part.filter(r=>r.reason==='friction').length,
        insideFeedbackBound:part.filter(r=>r.insideFeedbackBound).length,
        medianRecoveryS:n ? (times[(n-1)>>1]+times[n>>1])/2 : null});
    }
  }
  console.table(summary);
  console.table(rows.filter(r=>r.impulse===18 && ['reference','late'].includes(r.condition)));
}
