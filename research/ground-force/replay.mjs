// Only the bundled continuous walks have an independent, known reference.
// This module scores finished clips, never supplies inputs to the solver.
import {AnimationClip} from 'three';
import {cases,trials} from '../../benchmarks/field-protocol.mjs';
import {reference,compareSkin} from '../../benchmarks/field-score.mjs';

export const cycles=5.75;

export function walkProtocol(id) {
  const trial=cases({id}).find(c=>c.id===id+'-walk');
  const windows=[];
  for(let lap=0;lap<cycles;lap++) for(const {marker,from,to} of trial.windows) {
    if(lap+to<=cycles) windows.push({marker,from:(lap+from)/cycles,to:(lap+to)/cycles});
  }
  return {clipIndex:trial.clipIndex,speed:trial.velocity[2],carrier:trials[id].carrier,windows};
}

export function path(t,yaw,distance,duration) {
  const angle=yaw*t/duration;
  if(!angle) return [0,0,distance];
  return [distance*(1-Math.cos(angle))/angle,0,distance*Math.sin(angle)/angle];
}

export function nominalClip(clip,speed,yaw,duration) {
  const tracks=clip.tracks.slice();
  const i=tracks.findIndex(t=>t.name==='GameTravel.position');
  const position=tracks[i]=tracks[i].clone();
  for(const [f,t] of position.times.entries()) position.values.set(path(t,yaw,speed*t,duration),3*f);
  return new AnimationClip(clip.name,clip.duration,tracks);
}

export function compareWalk({carrier,windows},scene,clean) {
  const score=compareSkin(reference(scene,clean,carrier,windows));
  const stats=(probes,key)=>{
    let total=0,worstMm=0,under10=0;
    for(const probe of probes) {
      const x=probe[key];
      total+=x;
      worstMm=Math.max(x,worstMm);
      if(x<10) under10++;
    }
    return {meanMm:total/probes.length,worstMm,under10};
  };
  return play=>{
    const probes=score(play);
    return {surface:stats(probes,'surfaceMm'),recovery:stats(probes,'recoveryMm'),probes};
  };
}

// Recover the fixture's constant yaw rate and exact 120 Hz cycle clock,
// not the user's speed field. Re-score both sides, including a bypass.
export function measurePair(id,scene,clip,leftMade,rightMade) {
  const trial=walkProtocol(id);
  const q=clip.tracks.find(t=>t.name==='GameTravel.quaternion').values;
  const yaw=2*Math.atan2(q.at(-3),q.at(-1));
  const duration=cycles*(Math.round(clip.duration*120/cycles)/120);
  const compare=compareWalk(trial,scene,nominalClip(clip,trial.speed,yaw,duration));
  const read=play=>{
    const {surface,recovery}=compare(play);
    return {slide:surface.meanMm,recovery:recovery.meanMm};
  };
  return {left:read(leftMade??{root:scene,clip}),right:read(rightMade),windows:trial.windows.length};
}
