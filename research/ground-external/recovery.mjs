// Known-set engineering follow-up. Reads the immutable first journal, never
// edits it and never supplies the scoring intervals to the candidate.
import {readFileSync,writeFileSync} from 'node:fs';
import {join,isAbsolute} from 'node:path';
import {Vector3} from 'three';
import {diameter} from '../../benchmarks/field-score.mjs';
import {review} from '../../ground/review.mjs';
import {adaptTravel} from '../../ground/travel.mjs';
import {readMotion,readModel,transfer,hash} from './motion.mjs';
import {trace,measure,probesFor} from './metrics.mjs';

const local=f=>new URL(f,import.meta.url),read=f=>readFileSync(local(f));
const dir=process.env.GROUND_EXTERNAL_CACHE;
if(!dir || !isAbsolute(dir)) throw Error('Set GROUND_EXTERNAL_CACHE to the verified external cache');
const [mode,extra]=process.argv.slice(2);
if(extra||!['--dev','--write','--replay'].includes(mode)) throw Error('Expected --dev, --write or --replay');
const dev=mode==='--dev';
const manifest=JSON.parse(read(dev?'inputs-development.json':'inputs.json'));
const original=JSON.parse(read('results.json'));
const journal=read('attempts.jsonl');
if(hash(journal)!==original.attemptsSha256) throw Error('First-attempt record changed');
const rows=new Map(journal.toString().trim().split('\n').map(line=>{const row=JSON.parse(line);return [row.motionId,row];}));
function bytes(f) {
  const b=readFileSync(join(dir,f.path));
  if(hash(b)!==f.sha256) throw Error('Wrong asset: '+f.path);
  return b;
}
function steady(path,spans,dt) {
  const stable=[];
  for(const [first,last] of spans) {
    let start=first;
    for(let i=first;i<=last+1;i++) {
      const a=Math.max(0,i-1),b=Math.min(path.length-1,i+1);
      if(i<=last && Math.hypot(path[b].x-path[a].x,path[b].z-path[a].z)<=.30*dt*(b-a)) continue;
      if(i-start>=7) stable.push([start,i-1]);
      start=i+1;
    }
  }
  return stable;
}
const delta=[.12,0];
const round=x=>x==null?null:+x.toFixed(5);
async function condition(actor,ref,scoring,raw,adapt) {
  const baseline=measure(raw,ref,raw);
  const {take,report}=await review(actor.root,actor.clip);
  const checked=measure(trace(take,ref),ref,raw);
  const row={review:report.status,reasons:report.reasons,rawMm:round(baseline.peakMm),reviewMm:round(checked.peakMm),
    reviewJerk:round(checked.rmsJerk),originalJerk:round(baseline.rmsJerk)};
  const {duration,frames}=ref;
  const originalEnd=raw[0].at(-1).clone().sub(raw[0][0]);
  const desired=originalEnd.clone().add(new Vector3(delta[0]*duration,0,delta[1]*duration));
  const playback=trace(adapt,ref),unedited=trace({root:adapt.root,clip:adapt.rawClip},ref);
  const error=path=>1000*path.at(-1).clone().sub(path[0]).distanceTo(desired);
  let height=0;
  for(const j of [1,2]) for(let i=0;i<frames;i++) height=Math.max(height,Math.abs(raw[j][i].y-playback[j][i].y));
  const diffs=(paths,side,first,last)=>diameter(paths[1+side].slice(first,last+1).map((p,i)=>p.clone().sub(raw[1+side][first+i])));
  const residual=paths=>scoring.every(w=>w.length)?Math.max(...scoring.flatMap((list,s)=>list.map(([f,l])=>diffs(paths,s,f,l)))):null;
  const stats=measure(playback,{...ref,windows:scoring},raw);
  const e=residual(playback),travelError=error(playback[0]);
  Object.assign(row,{adapt:adapt.detection.refusal??adapt.detection.method,addedMm:round(residual(unedited)),recoveryMm:round(e),
    absoluteMm:round(stats.peakMm),heightMm:round(height*1000),travelMm:round(travelError),rawTravelMm:round(error(unedited[0])),
    adaptJerk:round(stats.rmsJerk),pass:adapt.changed && e!==null && e<10 && travelError<1});
  if(error(unedited[0])>=1) throw Error('Game control did not reach requested destination');
  return row;
}
function stats(values) {
  const v=values.filter(Number.isFinite).sort((a,b)=>a-b),n=v.length;
  return {n,median:n?round((v[(n-1)>>1]+v[n>>1])/2):null,p95:n?v[Math.ceil(n*.95)-1]:null};
}
function group(rows,key) {
  const a=rows.map(r=>r[key]),n=a.length,measured=a.filter(r=>Number.isFinite(r.reviewMm));
  const counts={attempts:n,reviewed:measured.length,repaired:a.filter(r=>r.review==='repaired').length,
    improved:measured.filter(r=>r.rawMm-r.reviewMm>.1).length,regressed:measured.filter(r=>r.reviewMm-r.rawMm>.1).length,
    jerkIncreased:measured.filter(r=>r.reviewJerk-r.originalJerk>.001).length,
    reviewPass:measured.filter(r=>r.review!=='refused' && r.reviewMm<10 && r.reviewMm<=r.rawMm+.1).length,
    recoveryPass:a.filter(r=>r.pass).length,absolutePass:a.filter(r=>r.pass&&r.absoluteMm<10).length};
  for(const metric of ['addedMm','recoveryMm','absoluteMm','heightMm','travelMm','adaptJerk','originalJerk']) counts[metric]=stats(a.map(r=>r[metric]));
  return counts;
}
const output=[];
for(const f of manifest.models) {
  const model=await readModel(bytes(f));
  for(const file of manifest.clips) {
    const first=rows.get(file.motionId);
    if(!dev&&first.character!==f.id) continue;
    const a=readMotion(bytes(file),file),duration=a.clip.duration,frames=Math.round(duration*60)+1;
    const ref={frames,duration,names:a.anatomy.names};
    const raw=trace(a,ref);
    ref.windows=dev?(await import('./metrics.mjs')).windowsFor(raw,duration).windows:first.windows;
    const scoring=ref.windows.map((w,i)=>steady(raw[1+i],w,duration/(frames-1)));
    const row={id:file.motionId,category:file.category,character:f.id,scoring};
    const sourceTake=await adaptTravel(a.root,a.clip,delta);
    for(const key of ['native','transfer']) {
      if(first?.[key].status==='transfer-error') {row[key]={error:first[key].reason};continue;}
      if(key==='native') row.native=await condition(a,ref,scoring,raw,sourceTake);
      else {
        const b=transfer(a,model);
        const other={...ref,names:b.anatomy.names,probes:first?.transferInput.probes??probesFor(b)};
        b.root.position.y+=first?.transferInput.shiftY??-(await import('./metrics.mjs')).lowHeight(trace(b,other));
        const edit=await adaptTravel(b.root,b.clip,delta,sourceTake.changed?{sourceTake}:{});
        row.transfer=await condition(b,other,scoring,trace(b,other),edit);
      }
    }
    output.push(row);
  }
}
const report={first:original.attemptsSha256,velocityDelta:delta,modules:Object.fromEntries(['recovery.mjs','../../ground/review.mjs','../../ground/travel.mjs'].map(f=>[f,hash(read(f))]))};
for(const cohort of ['gait','control']) {
  const scheduled=output.filter(r=>r.category===cohort);
  report[cohort]={native:group(scheduled,'native'),transfer:group(scheduled,'transfer')};
}
if(!dev && output.length!==rows.size) throw Error('Missing first-attempt records');
const data=output.map(row=>JSON.stringify(row)+'\n').join('');
report.journal=hash(Buffer.from(data));
if(mode==='--write') {
  writeFileSync(local('recovery.jsonl'),data,{flag:'wx'});
  writeFileSync(local('recovery.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
} else if(!dev && (read('recovery.jsonl').toString()!==data || JSON.stringify(report)!==JSON.stringify(JSON.parse(read('recovery.json'))))) throw Error('Recovery replay differs');
console.log(dev?output.map(r=>[r.id,r.native.error??r.native.recoveryMm,r.transfer.error??r.transfer.recoveryMm]):report.gait);
