import {autoRepair} from './clip.mjs';
import {ground} from './wasm.mjs';
import {softenEdits} from './continuous.mjs';

// For an already-authored world-space take, not an in-place cyclic asset.
// A known game velocity delta must not cause previously stationary supports
// to disappear from the search. Detect on the original path, not the edit.
let wasm;
export async function adaptTravel(scene,clip,velocityDelta,{floor=0,legs,repair,sourceTake}={}) {
  if(!Array.isArray(velocityDelta)||velocityDelta.length!==2||!velocityDelta.every(Number.isFinite))
    throw TypeError('Expected [deltaX, deltaZ] in m/s');
  const [dx,dz]=velocityDelta;
  const kernel=repair??await (wasm??=ground());
  const settings={looped:false,floor,legs,repair:kernel};
  const original=await autoRepair(scene,clip,{...settings,grounded:false});
  if(!dx && !dz) return {...original,clip:original.rawClip,changed:false};
  // The same take retargeted to a second rig may have no stationary joint at
  // all. Transfer time, not the old leg's positions or the reference labels.
  if(sourceTake && (sourceTake.clip?.duration!==clip.duration ||
    sourceTake.detection?.frames!==original.detection.frames || sourceTake.detection.looped ||
    sourceTake.detection.method!=='delta')) throw Error('Expected the adapted source take on the same clock');
  const target=original.stride.clone();
  target.x+=dx*clip.duration;target.z+=dz*clip.duration;
  const wrapped=Object.assign((rows,options)=>kernel(rows,options),{walk:kernel.walk,
    detect(rows,options) {
      if(sourceTake) {
        const detected=kernel.detect(rows,options);
        for(let f=0;f<options.frames;f++) for(let c=0;c<2;c++) detected[32*(f*options.chains+c)+12]=0;
        for(const {chain,first,last} of sourceTake.detection.spans) if(chain===0||chain===1) {
          if(!Number.isInteger(first)||!Number.isInteger(last)||first<0||first>last||last>=options.frames)
            throw RangeError('Invalid source support');
          for(let f=first;f<=last;f++) detected[32*(f*options.chains+chain)+12]=1;
        }
        return detected;
      }
      const relative=rows.slice();
      function translate(data,sign) {
        for(let f=0;f<options.frames;f++) {
          const t=sign*f/options.hz;
          for(let c=0;c<options.chains;c++) {
            const offset=32*(f*options.chains+c);
            for(const k of [0,3,6,9,13]) {
              data[offset+k]+=dx*t;data[offset+k+2]+=dz*t;
            }
          }
        }
      }
      translate(relative,-1);
      const detected=kernel.detect(relative,options);
      // An anatomical toe may be high inside a thick shoe. The question here
      // is not whether to plant it, only whether to preserve an existing slow
      // stroke through a known carrier change. Use a material-relative height
      // band and a low 3D velocity on the original take, never flatten it.
      const width=32*options.chains;
      for(const leg of [0,1]) {
        const base=32*leg;
        if(relative[base+16]!==1) continue;
        const heights=new Float64Array(options.frames);
        for(let f=0;f<options.frames;f++) heights[f]=relative[base+f*width+10];
        heights.sort();
        const low=heights[Math.floor(.15*options.frames)];
        const reach=(a,b)=>Math.hypot(...[0,1,2].map(k=>relative[base+a+k]-relative[base+b+k]));
        const length=reach(0,3)+reach(3,6);
        if(Math.abs(low-floor)>.35*length) continue;
        let first;
        const minimum=Math.max(2,Math.ceil(options.hz*.06));
        for(let f=0;f<=options.frames;f++) {
          const r=base+width*f;
          const start=Math.max(0,f-2),last=Math.min(options.frames-1,f+2);
          const a=base+width*start+9,b=base+width*last+9;
          if(f<options.frames && relative[r+10]<low+.08*length &&
            Math.hypot(relative[a]-relative[b],relative[a+1]-relative[b+1],relative[a+2]-relative[b+2])
            *options.hz < .65*length*(last-start)) {
            first??=f;
          } else if(first!==undefined) {
            if(f-first>=minimum) for(let j=first;j<f;j++) detected[base+j*width+12]=1;
            first=undefined;
          }
        }
      }
      translate(detected,1);
      return detected;
    }});
  // A prescribed game trajectory owns the origin, including both endpoints.
  const take=await autoRepair(scene,clip,{...settings,grounded:true,maxRoot:0,repair:wrapped,velocityDelta,
    travel:u=>[target.x*u,target.y*u,target.z*u]});
  if(take.detection.refusal) return {...take,changed:false};
  // Penalize curvature of the EDIT, never smooth the performer's source.
  // Weight calibrated on the adapter's 240 Hz edit grid, not the lower
  // frequency playback clock used to measure the result.
  const smooth=softenEdits(take,take.clip,120);
  return {...take,clip:smooth,solution:undefined,changed:true};
}
