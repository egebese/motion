import {cpus} from 'node:os';
import {performance} from 'node:perf_hooks';
import {run, demand} from '../studies/02-load/study.mjs';

import {terrains,variants} from './conditions.mjs';

const rows = [];
for (const [stride, rise] of terrains) {
  for (const [condition, change] of Object.entries(variants)) {
    const pair = ['independent','adapted'].map(mode => run({mode, stride, rise, ...change}));
    for (const [method, {options,cases}] of pair.entries()) {
      for (const [i, body] of cases.entries()) {
        const other = pair[1-method].cases[i];
        const counts = {unavailable:0, ankle:0, friction:0, support:0, torque:0, ok:0};
        let wins = 0, firstRejection = '', outside = 0;
        for (const [t, s] of body.samples.entries()) {
          counts[s.status]++;
          if (!body.available) continue;
          if (s.pose.error > 1e-8 || s.pose.rateError > 1e-8) throw new Error('Unrealized trajectory');
          if (s.com[0] < -options.sole/3 || s.com[0] > stride + 2*options.sole/3) outside++;
          if (s.status !== 'ok' && firstRejection === '') firstRejection = t;
          if (other.available && s.status === 'ok' && other.samples[t].status !== 'ok') wins++;
        }
        rows.push({condition, ...options, rig: body.rig.name, ...counts, outside,
          onlyThisPasses: body.available && other.available ? wins : '', firstRejection});
      }
    }
  }
}

if (process.argv.includes('--csv')) {
  console.log(Object.keys(rows[0]).join(','));
  for (const row of rows) console.log(Object.values(row).join(','));
} else {
  const summary = [];
  for (const mode of ['independent','adapted']) {
    const group = rows.filter(r => r.mode === mode);
    for (const condition of ['all', ...Object.keys(variants)]) {
      const part = condition === 'all' ? group : group.filter(r => r.condition === condition);
      const sum = key => part.reduce((total,row) => total + Number(row[key]), 0);
      summary.push({mode,condition,unavailable:sum('unavailable'),ankle:sum('ankle'),friction:sum('friction'),
        support:sum('support'), torque:sum('torque'), ok:sum('ok'), outside:sum('outside'),
        paired:part.filter(r => r.onlyThisPasses !== '').length*121, onlyThisPasses:sum('onlyThisPasses')});
    }
  }
  console.table(summary);
  for (const mode of ['independent','adapted']) {
    const {options, cases} = run({mode});
    console.table(cases.map(({rig, samples}) => {
      const minimum = samples.map(s => demand(s,options)?.scale ?? null);
      const peak = Math.max(...minimum.filter(v => v !== null));
      return {mode,rig:rig.name,ok:samples.filter(s => s.status === 'ok').length,
        noFiniteScale: minimum.filter(v => v === null).length, firstRejection:samples.findIndex(s => s.status !== 'ok'),
        scaleAt60:minimum[60], peakIfAllSolvable:minimum.includes(null) ? null : peak, peakFrame:minimum.includes(null) ? null : minimum.indexOf(peak)};
    }));
  }
  const times = [];
  for (let i=0; i<130; i++) {
    const start = performance.now();
    run();
    if (i>=30) times.push(performance.now()-start);
  }
  times.sort((a,b) => a-b);
  console.log({node:process.version,cpu:cpus()[0].model,os:process.platform,arch:process.arch,
    samples:times.length,p50ms:times[49],p95ms:times[94]});
}
