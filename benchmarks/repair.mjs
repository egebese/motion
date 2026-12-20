import {performance} from 'node:perf_hooks';
import {cpus} from 'node:os';
import {run} from '../studies/03-repair/study.mjs';
import {dynamicSummary} from '../studies/03-repair/inertia.mjs';
import {audit} from '../workflows/audit.mjs';
import {cases} from './conditions.mjs';

const rows = [];
function measure(set,condition,settings) {
  const r = run(settings);
  const {rig,stride,rise,budget,step} = r.options;
  const {before,independent,peakEdit,extraFromSource,visited} = r.stats;
  if ((before === 0 || independent === 0 && before !== null) && !r.repaired) throw new Error('Dropped a known path');
  const qa = r.repaired && audit(r);
  const dynamics = r.repaired && dynamicSummary(r.repaired,r.options);
  const controlDynamics = independent === 0 && before !== null && dynamicSummary(r.independent,r.options);
  const control = r.baseline && independent === 0 ? Math.max(...r.independent.map((s,i)=>Math.abs(s.pose.height-r.baseline[i].pose.height))) : null;
  if (control !== null && peakEdit > control + 1e-10) throw new Error('Suboptimal peak edit');
  const pre = r.baseline && Math.max(...r.baseline.map((s,i) => Math.abs(r.baseline[i].pose.height-r.independent[i].pose.height)));
  rows.push({set,condition,rig,stride,rise,budget,step,before,independent,independentEdit:pre,
    result:r.diagnosis?.reason ?? (before ? 'repaired' : 'unchanged'),frame:r.diagnosis?.frame,
    peakEdit,extraFromSource,visited,rmsEditMm:qa?.rmsEditMm,peakFootMm:qa?.contactMm,slideMm:qa?.slideMm,
    speedExcess:qa?.speedExcess,angleExcess:qa?.angleExcessDeg,utilization:qa?.maxUtilization,
    forceN:qa?.forceResidualN,momentNm:qa?.momentResidualNm,rmsAccel:qa?.rmsAccel,rmsJerk:qa?.rmsJerk,
    dynamicOK:dynamics?.ok,dynamicUnknown:dynamics?.unknown,controlDynamicOK:controlDynamics?.ok});
}
for (const args of cases()) measure(...args);
if (process.argv.includes('--csv')) {
  console.log(Object.keys(rows[0]).join(','));
  for (const r of rows) console.log(Object.values(r).map(x=>typeof x==='number'?Number(x.toPrecision(10)):x).join(','));
} else {
  const counts = [];
  for (const set of ['paired','holdout','resolution']) {
    const all = rows.filter(r=>r.set===set);
    for (const condition of ['all',...new Set(all.map(r=>r.condition))]) {
      const part = condition==='all'?all:all.filter(r=>r.condition===condition);
      const count = key => part.filter(r=>r.result===key).length;
      const ok = part.filter(r=>r.peakEdit!==null);
      counts.push({set,condition,n:part.length,unavailable:count('unavailable'),unchanged:count('unchanged'),
        independent:part.filter(r=>r.before!==null && !r.independent).length,repaired:count('repaired'),
        beyondControl:ok.filter(r=>r.independent>0).length,totalOK:ok.length,friction:count('friction'),grid:count('noCandidate'),rate:count('rate')});
    }
  }
  console.table(counts);
  console.table(rows.filter(r=>r.set==='resolution').map(({budget,step,result,peakEdit,rmsEditMm,rmsJerk})=>({budget,step,result,peakEdit,rmsEditMm,rmsJerk})));
  const times = [];
  for (let i=0;i<60;i++) {
    const start = performance.now();
    run();
    if (i>=10) times.push(performance.now()-start);
  }
  times.sort((a,b)=>a-b);
  console.log({node:process.version,cpu:cpus()[0].model,arch:process.arch,samples:times.length,
    p50:times[24],p95:times[47],p99:times[49],peakProcessMiB:process.resourceUsage().maxRSS/1024});
}
