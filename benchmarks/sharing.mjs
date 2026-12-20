import {cpus} from 'node:os';
import {performance} from 'node:perf_hooks';
import {defaults, rigs, run} from '../studies/01-sharing/study.mjs';
import {solve} from '../studies/01-sharing/solver.mjs';

const groups = {
  mixed: rigs,
  commonKnee: rigs.map(r => ({...r, kneeMax: 105})),
  commonLengths: rigs.map(r => ({...r, thigh: 0.48, shin: 0.46})),
};
const peak = (xs, f) => xs.reduce((m, x, t) => Math.max(m, f(x, t)), 0);
const round = x => x === null ? null : Number(x.toFixed(9));
const endpoint = p => `${p.rig}:${p.leg}:${p.frame}`;

function measure(group, options) {
  const {cases, feasible, source, radius, witness, fps} = run(options, groups[group]);
  const maxOver = (mode, f) => peak(cases, c => peak(c[mode], f));
  const miss = p => 1000*p.error;
  const rate = p => p.rateError;
  const edit = p => Math.abs(p.height - defaults.height);
  let separate = null;
  if (feasible) {
    // Keep the exact independent paths fixed. Only their common center may move.
    const fixed = cases.map(c => {
      const h = c.independent.map(p => p.height);
      return {low:h, high:h, speed:c.rig.rate/fps};
    });
    separate = solve(fixed, defaults.sourceRate/fps).radius;
    const locked = maxOver('independent', edit);
    const actualEdit = peak(source, h => Math.abs(h - defaults.height));
    if (Math.abs(actualEdit - Math.max(0, locked - radius)) > 1e-8 ||
        separate === null || separate + 1e-8 < radius || maxOver('adapted', miss) > 1e-5 ||
        maxOver('adapted', rate) > 1e-8 || maxOver('independent', miss) > 1e-5 || maxOver('independent', rate) > 1e-8) {
      throw new Error(`Inconsistent realization: ${group} ${JSON.stringify(options)}`);
    }
  }
  return {group, ...options, result: !feasible ? 'impossible' : radius ? 'adapt' : 'shared',
    impossibleRigs: cases.filter(c => !c.feasible).map(c => c.rig.name).join('+'),
    radius: round(radius), fixedIndependentRadius: round(separate),
    lower: witness ? endpoint(witness.lower) : '', upper: witness ? endpoint(witness.upper) : '',
    nominalMm: round(maxOver('nominal', miss)), greedyMm: round(maxOver('greedy', miss)),
    greedyRateExcess: round(maxOver('greedy', rate)),
    sourceEdit: feasible ? round(peak(source, h => Math.abs(h - defaults.height))) : null,
    independentEdit: feasible ? round(maxOver('independent', edit)) : null,
    adaptedEdit: feasible ? round(maxOver('adapted', edit)) : null,
    adaptedMm: feasible ? round(maxOver('adapted', miss)) : null,
    adaptedRateExcess: feasible ? round(maxOver('adapted', rate)) : null};
}

const rows = [];
for (const group of Object.keys(groups)) {
  for (const reference of ['chord', 'rear']) {
    for (const stride of [.32,.44,.56,.68,.80]) {
      for (const rise of [0,.06,.12,.18,.24,.30]) rows.push(measure(group, {reference, stride, rise}));
    }
  }
}
if (process.argv.includes('--csv')) {
  console.log(Object.keys(rows[0]).join(','));
  for (const row of rows) console.log(Object.values(row).join(','));
} else {
  const summary = [];
  for (const group of Object.keys(groups)) for (const reference of ['chord','rear']) {
    const part = rows.filter(r => r.group === group && r.reference === reference);
    const ok = part.filter(r => r.radius !== null);
    summary.push({group, reference, shared: ok.filter(r => !r.radius).length,
      adapt: ok.filter(r => r.radius > 0).length, impossible: part.length - ok.length,
      smallerSpread: ok.filter(r => r.radius + 1e-8 < r.fixedIndependentRadius).length,
      greedyTooFast: ok.filter(r => r.greedyRateExcess > 1e-8).length,
      maxRadius: peak(ok, r => r.radius)});
  }
  console.table(summary);
  console.log('Default:', measure('mixed', defaults));
  const times = [];
  for (let i = 0; i < 130; i++) {
    const start = performance.now();
    run();
    if (i >= 30) times.push(performance.now() - start);
  }
  times.sort((a,b) => a-b);
  console.log({node: process.version, cpu: cpus()[0].model, os: process.platform, arch: process.arch,
    samples:times.length, p50ms:round(times[49]), p95ms:round(times[94])});
}
