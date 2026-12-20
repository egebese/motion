// Standalone game example. Needs only the loaded GLB, its labels and the
// distributed package. No gallery, benchmark, controller A or B at runtime.
import {fitRollingClip} from 'motion-stride/three';
import loops from './clips.json' with {type:'json'};

// Inclusive, measured from GAUGE's sole markers, relative to each heel strike.
const grounded = {Patrol:[9,28], Caution:[12,35], March:[7,21]};

// Measured additional full-span budget for this GLB. Recompute after changing
// any pose, rig or mixer interpolation: node benchmarks/escort-subframes.mjs.
export const reserveMm = Object.freeze({Patrol:.07, Caution:.05, March:.14});

// Call on take selection, never in the render loop. Prefer the requested
// animation; on refusal choose the legal alternative closest to natural tempo.
export function escortGuard({scene,animations}, velocity, preferred='Patrol', playback=[.8,1.2]) {
  let best = null;
  for (const {id,frames,stance} of loops) {
    const clip = animations.find(a=>a.name===id);
    const contacts = ['L','R'].map((name,i)=>({name,start:i*frames/2,end:i*frames/2+stance,
      heel:{node:'Heel'+name},ball:{node:'Ball'+name},window:grounded[id]}));
    const {actor} = fitRollingClip({scene,clip,frames,contacts,playback,axis:[0,0,1],
      speed:[0,4],offset:.030,rate:.4,tolerance:(10-reserveMm[id])/2000},velocity);
    if (!actor) continue;
    if (id===preferred) return {id,actor};
    if (!best || Math.abs(actor.playback-1)<Math.abs(best.actor.playback-1)) best = {id,actor};
  }
  return best;
}
