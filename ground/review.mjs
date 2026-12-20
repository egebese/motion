import {AnimationMixer,LoopOnce,Vector3} from 'three';
import {doctor} from './doctor.mjs';

// Check a channel the planted-point optimizer does not minimize: RMS jerk
// through the whole take, including the knee, toe and both sides of release.
// Reject large changes in low-foot travel even outside the inferred supports.
function sample(root,clip,report) {
  const mixer=new AnimationMixer(root),action=mixer.clipAction(clip);
  action.setLoop(LoopOnce,1);action.clampWhenFinished=true;action.play();
  const n=Math.max(4,Math.round(clip.duration*60));
  const joints=report.detection.chains.slice(0,2).flat().map(name=>root.getObjectByName(name));
  const probes=new Set(report.before.contacts.map(c=>c.probe.landmark));
  const feet=Array.from(probes,name=>root.getObjectByName(name));
  const nodes=[...new Set([...joints,...feet])];
  if(nodes.some(node=>!node)) throw Error('Unmatched follow-through joints');
  const tracks=nodes.map(()=>[]);
  try {
    for(let i=0;i<=n;i++) {
      mixer.setTime(i/n*clip.duration);root.updateMatrixWorld(true);
      for(let j=0;j<nodes.length;j++) tracks[j].push(new Vector3().setFromMatrixPosition(nodes[j].matrixWorld));
    }
  } finally {mixer.stopAllAction();root.updateMatrixWorld(true);}
  const d=new Vector3();
  let sum=0;
  for(const path of tracks) for(let i=3;i<=n;i++) {
    sum+=d.copy(path[i]).addScaledVector(path[i-1],-3).addScaledVector(path[i-2],3).sub(path[i-3]).lengthSq();
  }
  return {jerk:Math.sqrt(sum/((n-2)*nodes.length))*(n/clip.duration)**3,feet:feet.map(f=>tracks[nodes.indexOf(f)])};
}

export function followThrough(raw,root,clip,report) {
  const a=sample(raw.root,raw.rawClip,report),b=sample(root,clip,report);
  const reasons=[];
  let addedLowStepMm=0;
  for(const [j,path] of a.feet.entries()) {
    const edited=b.feet[j];
    const heights=path.map(p=>p.y).sort((x,y)=>x-y);
    const low=heights[Math.floor(.1*path.length)]+.035;
    // Overlapping 100 ms chords: include transitions and contacts for which
    // the detector did not request edits. Avoid averaging opposing errors.
    for(let i=6;i<path.length;i++) {
      if(path[i-6].y>low || path[i].y>low) continue;
      const chord=p=>Math.hypot(p[i].x-p[i-6].x,p[i].z-p[i-6].z);
      addedLowStepMm=Math.max(addedLowStepMm,1000*(chord(edited)-chord(path)));
    }
  }
  if(b.jerk>a.jerk*1.25+10) reasons.push('excess-whole-step-jerk');
  if(addedLowStepMm>5) reasons.push('unprotected-low-motion');
  return {rawJerk:a.jerk,editedJerk:b.jerk,addedLowStepMm,reasons};
}

// Keep the frozen first-attempt estimator reproducible. This later policy is
// conservative and can refuse a successful pin, including a reported one.
export async function review(scene,clip,options={}) {
  const result=await doctor(scene,clip,options);
  const {take,report}=result;
  if(report.status!=='repaired' || report.detection.looped) return result;
  report.followThrough=followThrough(take,take.root,take.clip,report);
  if(report.followThrough.reasons.length) {
    report.status='refused';report.reasons=report.followThrough.reasons;
    report.attempt=report.after;report.after=report.before;
    result.take={...take,clip:take.rawClip,solution:undefined};
  }
  return result;
}
