import {Vector3} from 'three';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {autoRepair} from './clip.mjs';
import {pinMeasured,softenEdits} from './continuous.mjs';
import {ground} from './wasm.mjs';
import {replay} from './quality.mjs';

const sides=['left','right'];
const slideLimit=10;
let kernel;

// Support is a property of the pose sequence, not of the requested gameplay
// velocity. A low stance can fail the world-speed test after a large change.
// Recover *occupancy only* from a corroborated two-foot, in-place source gait.
// Never copy a source position, target or root correction into the new solve.
async function atSpeed(scene,clip,options,repair) {
  if(options.speed===undefined || options.looped===false || options.grounded===false)
    return autoRepair(scene,clip,{...options,repair});
  const native=await autoRepair(scene,clip,{...options,speed:undefined,repair});
  const {travel,looped,method,spans,adapter}=native.detection;
  if(travel!=='estimated' || method!=='plant' || !looped || adapter ||
    ![0,1].every(leg=>spans.some(w=>w.chain===leg && w.last-w.first>=4)))
    return autoRepair(scene,clip,{...options,repair});
  const restored=new Set();
  const guided=Object.assign((rows,params)=>repair(rows,params),{walk:repair.walk,detect(rows,settings){
    const input=repair.detect(rows,settings);
    for(const {chain,first,last} of spans) {
      // Only identical toe/ankle candidates have an unambiguous correspondence;
      // multi-pivot heels/balls must keep their own rolling contact schedule.
      if(chain>1 || ![1,3].includes(rows[chain*32+16])) continue;
      const at=f=>(f*settings.chains+chain)*32+12;
      let covered=false;
      for(let f=first;f<=last;f++) if(input[at(f)]) {covered=true;break;}
      if(covered) continue;
      for(let f=first;f<=last;f++) input[at(f)]=1;
      restored.add(sides[chain]);
    }
    return input;
  }});
  const take=await autoRepair(scene,clip,{...options,repair:guided});
  take.detection.recovered=[...restored];
  return take;
}

function intervals(detection,duration) {
  const windows=[],n=detection.frames-1;
  for(const [leg,side] of sides.entries()) {
    const spans=detection.spans.filter(s=>s.chain===leg);
    if(detection.looped && spans.length>1 && spans[0].first===0 && spans.at(-1).last===n) {
      const tail=spans.pop();
      spans[0]={first:tail.first,last:n+spans[0].last};
    }
    for(const {first,last} of spans) if(last>first) windows.push({side,start:first/n*duration,end:last/n*duration});
  }
  return windows;
}

function validateIssues(issues,duration,looped) {
  if(!Array.isArray(issues)||!issues.length||issues.length>128) throw Error('Expected 1–128 contact intervals');
  const result=[];
  for(const {side,start,end,marker} of issues) {
    if(!sides.includes(side)||marker!==undefined&&!['toe','heel','ankle'].includes(marker) ||
      !Number.isFinite(start)||!Number.isFinite(end)||start<0||start>=duration||end-start<1/120 ||
      end>(looped?start+duration:duration)+1e-8) throw Error('Invalid contact side, marker or interval in seconds');
    for(const w of result) if(w.side===side && [-duration,0,duration].some(shift=>
      start<w.end+shift && end>w.start+shift)) throw Error('Overlapping reports for '+side+' foot');
    result.push({side,start,end,...(marker?{marker}:{})});
  }
  return result;
}

export function veto(before,after) {
  const reasons=[];
  if(!after.contacts.length) return ['no-foot-support'];
  for(const [i,c] of after.contacts.entries()) {
    const original=before.contacts[i];
    if(c.slideMm>=slideLimit) reasons.push(c.side+'-residual-slide');
    if(c.slideMm>original.slideMm+1) reasons.push(c.side+'-contact-regression');
    if(c.penetrationMm>original.penetrationMm+3) reasons.push(c.side+'-increased-penetration');
  }
  if(after.peakSlideMm>=.9*before.peakSlideMm) reasons.push('insufficient-improvement');
  if(after.seamMm>before.seamMm+1) reasons.push('cycle-discontinuity');
  if(new Vector3().fromArray(after.netTravel).distanceTo(new Vector3().fromArray(before.netTravel))>.001) reasons.push('trajectory-change');
  if(after.peakPelvisEditMm>61 || after.verticalEditMm>45 || after.reversedFrames) reasons.push('pelvis-disruption');
  for(const part of ['pelvis','knee','ankle','sole']) {
    const a=before[part],b=after[part];
    if(!a||!b) continue;
    if(b.peakAccel>Math.max(2*a.peakAccel,a.peakAccel+30) || b.rmsAccel>1.6*a.rmsAccel+4) reasons.push(part+'-acceleration');
    // Cutting the same loop at a different phase must not create an outlier.
    // Compare the join against the largest original velocity step anywhere.
    if(b.seamVelocityMps>Math.max(a.seamVelocityMps,a.peakAccel/before.sampleHz)+.5) reasons.push(part+'-seam-velocity');
  }
  if(after.peakPoseEditDeg>60 || after.rmsPoseEditDeg>22) reasons.push('style-change');
  return [...new Set(reasons)];
}

// The optional observation is for comparing a second exported GLB, not for
// redetecting its own (potentially easier) contacts or reapplying travel.
export function compareReplay(context,root,clip) {
  if(Math.abs(clip.duration-context.duration)>1e-5) throw Error('Different clip durations');
  return replay(root,clip,context.plan,context.reference).metrics;
}

export async function doctor(scene,clip,options={}) {
  const {issues,speed,looped,floor=0,inspect=false,legs,grounded}=options;
  if(!Number.isFinite(floor)||speed!==undefined&&!Number.isFinite(speed) || looped!==undefined&&typeof looped!=='boolean')
    throw Error('Expected finite speed/floor and boolean looped');
  const action={name:clip.name,duration:clip.duration};
  const repair=options.repair??await (kernel??=ground());
  let take;
  try {
    take=await atSpeed(scene,clip,{speed,looped,floor:floor||undefined,legs,grounded},repair);
  } catch(e) {
    // Unsupported anatomy is a recorded non-result, not a good zero-error clip.
    if(!/Unsupported rig|Missing or ambiguous|Ambiguous limb|Expected automatic|Outside supported clip|Unsupported animation binding|Inconsistent limb|invalid or degenerate limb|inconsistent loop/i.test(e.message)) throw e;
    const detection={method:'unsupported',refusal:e.message,chains:[],spans:[],frames:0,looped:!!looped};
    return {report:{...action,status:'refused',reasons:[e.message],issues:[],before:null,after:null,detection},
      take:{root:clone(scene),clip,rawClip:clip,stride:new Vector3(),detection}};
  }
  const {root,detection,rawClip,stride}=take;
  const windows=issues===undefined?intervals(detection,clip.duration):validateIssues(issues,clip.duration,detection.looped);
  const plan={chains:detection.chains,looped:detection.looped,stride,windows,floor};
  const reference=replay(root,rawClip,plan),before=reference.metrics;
  const context={reference,plan,duration:clip.duration};
  const report={...action,status:'inspected',source:issues?'reported':'automatic',detection,
    stride:stride.toArray(),issues:before.contacts.filter(w=>w.slideMm>=slideLimit).map(({probe,...w})=>({...w,
      first:Math.round(w.start*(detection.frames-1)/clip.duration),last:Math.round(w.end*(detection.frames-1)/clip.duration)})),
    reasons:[],before,after:null};
  const unchanged={...take,clip:rawClip};
  if(!windows.length) report.reasons.push(detection.refusal??'no-foot-support');
  if(inspect) return {report,take:unchanged,context};
  if(!report.issues.length) {
    report.status=windows.length?'unchanged':'refused';
    if(windows.length) report.reasons.push('already-within-tolerance');
    report.after=before;
    return {report,take:unchanged,context};
  }
  // Every proposal uses the same input, support intervals, probes, travel
  // and vetoes. The solver slab is not a valid description of a later
  // material-space edit; return playback, not stale solver diagnostics.
  const attempts=report.attempts=[];
  function accept(candidate,strategy,edited) {
    const after=compareReplay(context,candidate.root,edited??candidate.clip);
    const reasons=veto(before,after);
    attempts.push({strategy,peakSlideMm:after.peakSlideMm,reasons});
    if(reasons.length) {
      report.reasons=reasons;report.attempt=after;
      return false;
    }
    report.status='repaired';report.reasons=[];report.after=after;
    delete report.attempt;
    take=edited?{...candidate,clip:edited,solution:undefined}:candidate;
    return true;
  }
  const {contacts}=before;
  const canPin=!detection.refusal&&!detection.adapter&&detection.chains.slice(0,2).every(c=>c.length===3)
    && sides.every(side=>windows.some(w=>w.side===side));
  function cyclic(candidate,strategy) {
    if(canPin && detection.looped && contacts.every(c=>c.probe.type==='skin') &&
        !windows.some(w=>w.end-w.start>=clip.duration-1e-6)) {
      const refined=pinMeasured({...candidate,rawClip:candidate.clip},contacts,repair);
      if(accept(candidate,strategy+'-skin',refined)) return true;
    }
    return accept(candidate,strategy);
  }
  if(issues) {
    if(accept(take,'reported',pinMeasured(take,contacts,repair))) return {report,take,context};
  } else if(cyclic(take,'standard')) return {report,take,context};
  else if(canPin && detection.looped && detection.method==='plant') {
    const retry=await atSpeed(scene,clip,{speed,looped,legs,grounded,floor:floor||undefined,
      maxRoot:.044,maxLimb:.26,blend:36},repair);
    if(cyclic(retry,'limited-pelvis')) return {report,take,context};
  } else if(canPin && !detection.looped && detection.travel==='authored') {
    const pinned=pinMeasured(take,contacts,repair);
    if(accept(take,'material-pin',pinned)) return {report,take,context};
    if(detection.frames>8) for(const stiffness of [32,81,256]) {
      if(accept(take,`smooth-pin-${stiffness}`,softenEdits(take,pinned,stiffness))) return {report,take,context};
    }
  }
  report.status='refused';report.after=before;
  return {report,take:unchanged,context};
}
