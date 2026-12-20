import {run} from '../studies/07-step/study.mjs';

// One change per block. Keep the two policies on exactly the same impulse.
const variants = {
  reference:{}, early:{delay:0}, delayed:{delay:.20}, fast:{swing:.15}, slow:{swing:.60},
  short:{reach:.10}, long:{reach:.75}, ice:{mu:.09}, weak:{torque:45}, point:{sole:0},
};
const csv = process.argv.includes('--csv');
const counts = [];
let header = true;
for (const [condition,change] of Object.entries(variants)) {
  const row = {condition,pairs:0,holdRecovered:0,stepRecovered:0,rescued:0,landed:0,
    hold:0,capture:0,friction:0,reach:0,late:0};
  for (let impulse=-60;impulse<=60;impulse+=2) {
    const {options,hold,step,bound} = run({...change,impulse});
    const baseline = hold.status==='recovered', recovered = step.status==='recovered';
    if (step.peakMu>options.mu+1e-9 || step.peakTorque>options.torque+1e-8 ||
        Math.abs(step.landing?.x ?? 0)>options.reach+1e-12) throw new Error('Invalid contact');
    row.pairs++;
    if (baseline) row.holdRecovered++;
    if (recovered) row.stepRecovered++;
    if (!baseline && recovered) row.rescued++;
    if (step.landing) row.landed++;
    if (!recovered) row[step.reason ?? 'hold']++;
    if (csv) {
      const trial = {condition,...options,insideNoStepBound:Number(bound.inside),
        holdStatus:hold.status,holdReason:hold.reason ?? '',holdRecoveryS:hold.recoveryTime ?? '',
        stepStatus:step.status,stepReason:step.reason ?? '',requiredM:step.required ?? '',
        landingM:step.landing?.x ?? '',landingS:step.landing?.t ?? '',failureS:step.failureTime ?? '',
        recoveryS:step.recoveryTime ?? '',peakTorqueNm:step.peakTorque,peakMu:step.peakMu};
      if (header) { console.log(Object.keys(trial).join(',')); header = false; }
      console.log(Object.values(trial).join(','));
    }
  }
  counts.push(row);
}
if (!csv) console.table(counts);
