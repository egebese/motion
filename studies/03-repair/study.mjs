import {geometry, poseAt, run as transfer} from '../01-sharing/study.mjs';
import {Hold} from '../02-load/statics.mjs';
import {sample} from '../02-load/study.mjs';
import {select} from './path.mjs';
import {improve} from './moving.mjs';
import {resolve, schedule} from './program.mjs';
export {defaults} from './program.mjs';

const failed = rows => rows ? rows.reduce((n,r) => n + (r.status !== 'ok'),0) : null;
const clip = (h, target, delta) => Math.max(target-delta,Math.min(target+delta,h));

// Keep the full set of feasible samples, not its convex hull. In particular,
// the independent baseline is an explicit path through the same candidate set.
function search(result, g, loads, at, hold, step = result.options.step) {
  const {baseline, independent, stats, options} = result;
  const {budget} = options;
  const reject = (reason, frame, counts) => { result.diagnosis = {reason,frame,counts}; };
  for (let t = 0; t < loads.length; t++) {
    const {push, mu, mass, payload} = loads[t];
    if (Math.abs(push) > mu * 9.81 * (mass + payload) + 1e-10) return reject('friction',t,{friction:1});
  }
  const layers = [], blocked = [];
  for (let t = 0; t < baseline.length; t++) {
    const base = baseline[t].pose.height, other = independent[t].pose.height;
    const lo = Math.max(g.low[t],base-budget), hi = Math.min(g.high[t],base+budget);
    const heights = new Set([base,other,lo,hi]);
    const n = Math.floor(budget/step);
    for (let k = -n; k <= n; k++) {
      const h = base + k*step;
      if (h > lo && h < hi) heights.add(h);
    }
    const layer = [], counts = {};
    for (const h of heights) {
      stats.visited++;
      let verdict;
      if (h === base) verdict = baseline[t].status;
      else if (h === other) verdict = independent[t].status;
      else {
        const pose = at(t,h);
        verdict = pose.error > 1e-8 ? 'reach' : sample(pose,true,loads[t],hold,false).status;
      }
      if (verdict === 'ok') layer.push({h, edit:h-base});
      else counts[verdict] = (counts[verdict] ?? 0) + 1;
    }
    layers.push(layer.sort((a,b) => a.h-b.h));
    blocked.push(counts);
    if (!layer.length) break;
  }
  const {indices,frame} = select(layers,g.speed);
  if (!indices) return reject(layers[frame].length ? 'rate' : 'noCandidate',frame,blocked[frame]);
  const path = indices.map((j,t) => layers[t][j].h);
  result.diagnosis = null;
  result.repaired = path.map((h,t) => evaluate(at(t,h,path[t-1]), loads[t], hold));
}

function evaluate(pose, load, hold) {
  const row = sample(pose,true,load,hold);
  row.push = load.push;
  row.payload = load.payload;
  return row;
}

export function run(settings = {}) {
  const options = resolve(settings);
  const {rig:index, bodies, mode, budget, stride, rise} = options;
  const motion = transfer({stride, rise},bodies);
  const {frames,fps,source} = motion;
  const c = motion.cases[index], rig = c.rig;
  const g = geometry(rig,motion.options);
  const at = (t,h,prev) => poseAt(g,motion.options,t,h,prev);
  const loads = schedule(options,frames);
  const hold = new Hold();
  const baseline = c[mode]?.map((p,t) => evaluate(p,loads[t],hold)) ?? null;
  let independent = null;
  if (mode === 'independent' || budget === 0 && baseline) independent = baseline;
  else if (c.independent) {
    const h = c.independent.map((p,t) => baseline ? clip(p.height,baseline[t].pose.height,budget) : p.height);
    independent = h.map((y,t) => baseline && y === baseline[t].pose.height && (!t || h[t-1] === baseline[t-1].pose.height)
      ? baseline[t] : evaluate(at(t,y,h[t-1]),loads[t],hold));
  }
  const stats = {before:failed(baseline), independent:failed(independent), after:null,peakEdit:null,
    rmsEdit:null,peakSpeed:null,peakFootMm:null,extraFromSource:null,visited:0};
  const result = {options,rig,fps,frames,baseline,independent,repaired:null,diagnosis:null,stats};
  if (!baseline) {
    const blocked = motion.cases.find(b => !b.feasible);
    const t = blocked.low.findIndex((v,i) => v > blocked.high[i] + 1e-11);
    const frame = t < 0 ? motion.witness.lower.frame : t;
    result.diagnosis = {reason:'unavailable',frame,counts:{},rig:blocked.rig.name};
  } else if (!stats.before) result.repaired = baseline;
  else search(result,g,loads,at,hold);
  if (options.objective) {
    improve(result,{at,g,loads,rate:fps,
      evaluate:(t,h,prev,carriage)=>{
        const pose=at(t,h,prev);
        if (carriage !== undefined) pose.carriage=carriage;
        return evaluate(pose,loads[t],hold);
      },
      refine:step=>search(result,g,loads,at,hold,step)});
    const {statuses}=result.movement;
    result.movement.outcome=!statuses ? 'refused' : statuses.every(s=>s==='unknown') ? 'unscored'
      : statuses.some(s=>s!=='ok' && s!=='unknown') ? 'partial' : 'ok';
  }
  const rows = result.repaired;
  if (rows) {
    let sum = 0, peak = 0, speed = 0, foot = 0, divergence = 0;
    for (let t = 0; t < frames; t++) {
      const {pose,status} = rows[t];
      const edit = pose.height - baseline[t].pose.height;
      if (status !== 'ok' || pose.rateError > 1e-8 || pose.error > 1e-8 || Math.abs(edit) > budget+1e-11) {
        throw new Error(`Kare ${t}: onarım doğrulaması başarısız.`);
      }
      sum += edit*edit;
      peak = Math.max(peak,Math.abs(edit));
      if (source) divergence = Math.max(divergence,Math.abs(pose.height-source[t]));
      if (t) speed = Math.max(speed,fps*Math.abs(pose.height-rows[t-1].pose.height));
      foot = Math.max(foot,pose.error);
    }
    Object.assign(stats,{after:0,peakEdit:peak,rmsEdit:Math.sqrt(sum/frames),peakSpeed:speed,
      peakFootMm:1000*foot,extraFromSource:source ? divergence : null});
  }
  return result;
}

export function trace({options,rig,fps,diagnosis,repaired,movement}) {
  const pointSet = ({hip,knee,ankle}) => ({hip,knee,ankle});
  const rail=options.objective==='carriage';
  return {format:rail?'motion.carriage/1':'motion.trace/1',units:'m',basis:'X-forward Y-up Z-right',fps,rig,program:options,
    status:repaired ? 'ok' : 'refused',diagnosis,...(movement ? {movement} : {}),
    frames:repaired ? repaired.map(({pose},index) => ({index,hip:pose.hip,rear:pointSet(pose.rear),
      front:pointSet(pose.front),contacts:['rear','front'],...(rail?{carriage:pose.carriage}:{})})) : []};
}
