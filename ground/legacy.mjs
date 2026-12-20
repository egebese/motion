// The exact GAUGE animations from Study 11, including the original preset
// speeds. New treatments get no retiming, but may now change joint angles.
import labels from '../studies/11-escort/clips.json' with {type:'json'};
const speeds={Caution:.68,Patrol:1.28,March:1.85};
export function gait(name,speed=speeds[name]) {
  const {frames,stance}=labels.find(c=>c.id===name),duration=frames/60;
  return {id:name.toLowerCase(),title:name,genre:'Stealth',family:'Escort',prop:'none',
    description:`Original Study 11 take at ${speed.toFixed(2)} m/s. Unchanged tempo, alternating heel and forefoot supports.`,
    clip:name,frames,duration,speed,loop:true,
    sample(u) {
      const feet=[0,frames/2].map(phase=>{
        const f=(Math.round(u*frames)+phase)%frames;
        return {lock:f>stance?false:f<Math.round(stance/2)?'heel':'ball'};
      });
      return {travel:[0,0,u*duration*speed],feet};
    }};
}
export const originals=Object.keys(speeds).map(k=>gait(k));
