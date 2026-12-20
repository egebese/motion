import {run} from '../studies/09-landing/study.mjs';

// One row per physical disturbance, never one per successful touchdown.
const csv=process.argv.includes('--csv');
const counts=[],failures={};
let header=true;
function report({engine,options,hold,step}) {
  const {sole,substeps,kick}=options;
  const row={engine,soleM:sole,hz:60*substeps,kickN:kick};
  for (const [arm,trial] of Object.entries({hold,step})) {
    const {impulse,metrics,frames,target}=trial;
    const {landing,...values}=metrics;
    const endS=frames.at(-1).t;
    const expected=kick*Math.max(0,Math.min(endS,options.stop/60)-options.start/60);
    if (Math.abs(impulse.kick-expected)>1e-8 || impulse.sensorErrorN>1e-7 || metrics.peakUtilization>1 ||
        !Number.isFinite(impulse.residualNs)) throw new Error(`Invalid physical ledger: ${arm}, ${kick} N`);
    if (!csv) continue;
    const fields={...values,endS,targetM:target,landingS:landing?.t,landingM:landing?.x,impactMps:landing?.speed,
      kickNs:impulse.kick,groundXNs:impulse.contact[0],groundYNs:impulse.contact[1],
      residualNs:impulse.residualNs,sensorErrorN:impulse.sensorErrorN};
    for (const [key,value] of Object.entries(fields)) row[`${arm}_${key}`]=value;
  }
  if (!csv) return;
  if (header) { console.log(Object.keys(row).join(',')); header=false; }
  console.log(Object.values(row).map(x=>typeof x==='number'?Number(x.toPrecision(10)):x).join(','));
}
for (const sole of [.12,.24]) for (const substeps of [8,16,32]) {
  const row={sole,hz:60*substeps,pairs:0,quiet:0,holdRecovered:0,stepRecovered:0,committed:0,landed:0,
    recoveredAfterStep:0,rescued:0,regressed:0,stepFailed:0};
  for (let kick=-300;kick<=300;kick+=30) {
    const result=await run({sole,substeps,kick});
    report(result);
    const a=result.hold.metrics,b=result.step.metrics;
    const baseline=a.status==='recovered',recovered=b.status==='recovered';
    row.pairs++;
    if (a.status==='hold' && b.status==='hold') row.quiet++;
    if (baseline) row.holdRecovered++;
    if (recovered) row.stepRecovered++;
    if (b.decision!==null) row.committed++;
    if (b.landing) row.landed++;
    if (b.landing && recovered) row.recoveredAfterStep++;
    if (!baseline && recovered) row.rescued++;
    if (baseline && !recovered) row.regressed++;
    if (b.reason) {
      row.stepFailed++;
      failures[b.reason]=(failures[b.reason]??0)+1;
    }
  }
  counts.push(row);
}
if (!csv) {
  console.table(counts);
  console.log('Optional-step failures by first gate:',failures);
}
