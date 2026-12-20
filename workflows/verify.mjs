import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {run, trace} from '../studies/03-repair/study.mjs';
import {dynamicSummary, inverseDynamics} from '../studies/03-repair/inertia.mjs';
import {auditMotion} from './audit-motion.mjs';
import {audit} from './audit.mjs';

// A deterministic evaluator for coding agents. The only allowed proposal here
// is a finer mesh; it may not buy feasibility by weakening a protected request.
const [source, dest] = process.argv.slice(2);
if (!source || !dest || process.argv.length !== 4) throw new Error('Usage: npm run verify -- program.json NEW_DIRECTORY');
const text = readFileSync(source,'utf8');
const digest = data => createHash('sha256').update(data).digest('hex');
const request = JSON.parse(text);
const first = run(request);
const attempts = [];
let winner = null;
function evaluate(result) {
  const {options, stats, diagnosis} = result;
  const qa = result.repaired && audit(result);
  const dynamics = result.repaired && dynamicSummary(result.repaired, options);
  const entry = {step:options.step,stats,diagnosis,qa,dynamics};
  if (options.objective) {
    entry.replay=result.repaired && auditMotion(result,inverseDynamics(result.repaired,options));
    entry.exclusion=result.movement.exclusion;
  }
  attempts.push(entry);
  if (!qa) return;
  if (winner && options.objective && dynamics.ok < winner.dynamics.ok) return;
  if (winner && (!options.objective || dynamics.ok===winner.dynamics.ok)) {
    // At equal peak, reject dominated edits instead of preferring a coarse
    // path that moves farther on average and needs more force discontinuities.
    const delta = stats.peakEdit - winner.stats.peakEdit;
    if (delta > 1e-10 || (delta >= -1e-10 && qa.rmsEditMm >= winner.qa.rmsEditMm)) return;
    if (qa.rmsJerk > winner.qa.rmsJerk || dynamics.ok < winner.dynamics.ok) return;
  }
  winner = {...entry,result};
}
evaluate(first);
if (first.stats.before && first.diagnosis?.reason !== 'friction') {
  for (const step of [.0025,.00125]) if (step < first.options.step) evaluate(run({...first.options,step}));
}
const result = winner?.result ?? first;
const {options,baseline,repaired,diagnosis} = result;
const wire = trace(result);
const cases = options.bodies.map((rig,i) => {
  const other = i === options.rig ? result : run({...options,rig:i});
  const record={rig:rig.name,diagnosis:other.diagnosis,stats:other.stats};
  if (options.objective) {
    record.replay=other.repaired && (other===result ? winner.replay : auditMotion(other,inverseDynamics(other.repaired,other.options)));
  } else if (other.repaired) audit(other);
  return record;
});
let frame = diagnosis?.frame ?? 0;
if (repaired) {
  let peak = -1;
  for (let t=0; t<repaired.length; t++) {
    const edit = Math.abs(repaired[t].pose.height-baseline[t].pose.height);
    if (edit > peak) { frame = t; peak = edit; }
  }
}
if (winner?.replay?.failed) frame=result.movement.statuses.findIndex(s=>s!=='ok' && s!=='unknown');
const url = new URL('http://127.0.0.1:4181/studies/03-repair/');
url.hash = 'program=' + encodeURIComponent(JSON.stringify(options)) + '&frame=' + frame;
const traceData = JSON.stringify(wire) + '\n';
if (JSON.stringify(trace(run(JSON.parse(JSON.stringify(options))))) !== JSON.stringify(wire)) throw new Error('Non-reproducible trace');
const program = JSON.stringify(options,null,2) + '\n';
const manifest = {format:'motion.review/1', status:wire.status,scope:'selected rig, sampled static holds',
  reviewFrame:frame,reviewUrl:url.href,selectedStep:options.step,attempts,cases,
  sha256:{'request.json':digest(text),'program.json':digest(program),'trace.json':digest(traceData)}};
if (options.objective) {
  manifest.status=wire.movement.outcome;
  manifest.scope=`selected rig (${options.objective}), all holds and scorable centered stencils only`;
}
mkdirSync(dest);
for (const [file,data] of Object.entries({'request.json':text,'program.json':program,'trace.json':traceData,
  'review.json':JSON.stringify(manifest,null,2)+'\n'})) writeFileSync(join(dest,file),data,{flag:'wx'});
console.log(JSON.stringify({directory:dest,status:manifest.status,attempts:attempts.length,frame,selectedStep:options.step,
  pass:cases.filter(c=>!c.diagnosis && (!c.replay || c.replay.ok && !c.replay.failed)).map(c=>c.rig),diagnosis}));
if (!winner) process.exitCode = 2;
else if (manifest.status!=='ok') process.exitCode = 3;
