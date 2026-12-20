import {AnimationClip,AnimationMixer,Group,LoopOnce,Matrix4,NormalAnimationBlendMode,PropertyBinding,
  Quaternion,QuaternionKeyframeTrack,VectorKeyframeTrack,Vector3} from 'three';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {bindRig} from './rig.mjs';
import {discoverRig,mappedLegs,observeRig} from './anatomy.mjs';
import {ground} from './wasm.mjs';
import {surfaceBake} from './surface.mjs';

const points=[0,3,6,9,13];

// A cloned skeleton has new UUIDs. Bind to unique names instead, so that the
// output works on another clone and can be exported with GLTFExporter. In
// particular, an input '.position' belongs to the source, NOT the new pivot.
function bindClip(source,scene,clip) {
  const nodes=new Map();
  function pair(a,b) {
    if(!b.matrixWorldAutoUpdate || b.isSkinnedMesh && b.skeleton.bones.includes(undefined))
      throw Error('Expected automatic world matrices and a self-contained skeleton');
    nodes.set(a.uuid,b);
    if(a.name) nodes.set(a.name,nodes.has(a.name)?null:b);
    for(let i=0;i<a.children.length;i++) pair(a.children[i],b.children[i]);
  }
  pair(source,scene);
  let serial=0;
  scene.traverse(b=>{
    if(!/[:/\[\]]/.test(b.name)) return;
    const name=PropertyBinding.sanitizeNodeName(b.name);
    if(!name || nodes.has(name)) throw Error(`Ambiguous node: ${b.name}`);
    nodes.set(name,b);b.name=name;
  });
  const seen=new Set();
  const tracks=clip.tracks.map(track=>{
    const {nodeName,objectName,objectIndex,propertyName:key,propertyIndex}=PropertyBinding.parseTrackName(track.name);
    const suffix=`.${key}${propertyIndex===undefined?'':`[${propertyIndex}]`}`;
    const literal=track.name.slice(0,-suffix.length);
    let target=!nodeName || nodeName==='.' ? scene : nodes.get(nodes.has(literal)?literal:nodeName);
    if(objectName==='bones') target=target?.skeleton?.getBoneByName(objectIndex);
    else if(objectName) target=null;
    if(!target) throw Error(`Missing or ambiguous target: ${track.name}`);
    if(key==='morphTargetInfluences' ? !target.morphTargetInfluences :
      !target.matrixAutoUpdate || propertyIndex!==undefined || !['position','quaternion','scale'].includes(key))
      throw Error(`Unsupported animation binding: ${track.name}`);
    if(!target.name) {
      do target.name=`GroundNode${++serial}`; while(nodes.has(target.name));
      nodes.set(target.name,target);
    }
    const name=target.name+suffix;
    if(nodes.get(target.name)!==target || seen.has(name)) throw Error(`Ambiguous animation channel: ${name}`);
    seen.add(name);
    const bound=track.clone();bound.name=name;
    return bound;
  });
  return new AnimationClip(clip.name,clip.duration,tracks);
}

// A cycle repeats the observed pose up to translation. Closing only the
// pelvis isn't enough: e.g. a one-shot kick can have a stationary root.
function closed(rows,width,n,delta,floor,hz) {
  for(let i=0;i<width;i+=32) {
    // Looping here means the support solve can cross the seam, not that
    // unrelated gestures are seamless. A free hand may end in a new pose.
    if(rows[i+16]===2 && Math.min(rows[i+10],rows[i+n*width+10])>floor+.15) continue;
    for(const j of points) {
      const a=i+j,b=a+n*width;
      // Sparse cycles need not have an exact duplicate pose. In particular,
      // an upstream hip may shift even while the shoe lands in the same place.
      const x=rows[b]-rows[a]-delta.x,y=rows[b+1]-rows[a+1]-delta.y,z=rows[b+2]-rows[a+2]-delta.z;
      const gap=Math.hypot(x,y,z);
      if(gap<=.02) continue;
      // Some loops stop just before the duplicate key. Allow at most a
      // 60 Hz tick of missing motion, only if BOTH tangents close the gap.
      if(gap>.04 || n<3) return false;
      const approaching=p=>Math.hypot(x+(rows[p+width]-rows[p])*hz/60,
        y+(rows[p+width+1]-rows[p+1])*hz/60,z+(rows[p+width+2]-rows[p+2])*hz/60)<.02;
      if(!approaching(a) || !approaching(b-width)) return false;
    }
  }
  return true;
}

// For a flat, in-place gait the low foot travels opposite the actor. A
// median rejects short rollovers/impacts. This is not an observed world
// speed: require a swing and consistent estimates from BOTH feet; otherwise
// stay in place. Slides, moving surfaces and turns need explicit travel.
function estimate(rows,width,n,duration,floor) {
  const median=a=>a.slice().sort((x,y)=>x-y)[a.length>>1];
  const feet=[];
  let weak=0;
  for(const start of [0,32]) {
    let low=Infinity,high=-Infinity;
    for(let i=start;i<n*width;i+=width) {
      const y=Math.min(rows[i+10],rows[i+14]);
      low=Math.min(low,y);high=Math.max(high,y);
    }
    const length=Math.hypot(rows[start]-rows[start+3],rows[start+1]-rows[start+4],rows[start+2]-rows[start+5])+
      Math.hypot(rows[start+3]-rows[start+6],rows[start+4]-rows[start+7],rows[start+5]-rows[start+8]);
    if(high-low<.02 || Math.abs(low-floor)>.25*length) return;
    const limit=low+Math.min(.035,(high-low)*.3),x=[],z=[];
    for(let i=start;i<n*width;i+=width) {
      const a=i+(rows[i+10]<=rows[i+14]?9:13),b=a+width;
      if(Math.max(rows[a+1],rows[b+1])>limit) continue;
      x.push((rows[a]-rows[b])*n);z.push((rows[a+2]-rows[b+2])*n);
    }
    if(x.length<Math.max(3,.05*n)) return;
    const step=new Vector3(median(x),0,median(z));
    if(step.length()<Math.max(.1,.1*duration)) return;
    // A pendulum kick can have the same median as an in-place stride.
    // Ask for a substantial backward stroke OR a coherent short shuffle.
    // Integrate positive travel along the candidate, not vertical bob.
    const size=step.length();
    let stroke=0,consistent=0;
    for(let i=0;i<x.length;i++) {
      stroke+=Math.max(0,x[i]*step.x+z[i]*step.z)/(size*n);
      if(Math.hypot(x[i]-step.x,z[i]-step.z)<.25*size) consistent++;
    }
    // A three-out-of-four majority is weak evidence on sparse loops.
    if(stroke<.4*length && consistent<=.75*x.length) weak++;
    feet.push(step);
  }
  if(feet[0].distanceTo(feet[1])>.5*Math.min(feet[0].length(),feet[1].length())) return;
  return {step:feet[0].lerp(feet[1],.5),ambiguous:weak===2};
}

// Work in the rigid tangent frame of one supplied support plane. This
// rotates observations and the answer, never the character or its keys.
function groundFrame(normal,rows,authored,ankles,chains) {
  const v=new Vector3().fromArray(normal);
  if(!Number.isFinite(v.lengthSq()) || !(v.y>0)) throw RangeError('Expected an upward floorNormal');
  const q=new Quaternion().setFromUnitVectors(v.normalize(),new Vector3(0,1,0));
  const rotation=ankles.length && new Quaternion();
  for(let i=0;i<rows.length;i+=32) {
    for(const k of points) v.fromArray(rows,i+k).applyQuaternion(q).toArray(rows,i+k);
    if(ankles.includes((i/32)%chains)) rotation.fromArray(rows,i+18).premultiply(q).toArray(rows,i+18);
  }
  authored.applyQuaternion(q);
  return q;
}

function worldFrame(q,solution,path,stride) {
  q.invert();
  stride.applyQuaternion(q);
  const v=new Vector3();
  for(let i=0;i<path.length;i+=3) v.fromArray(path,i).applyQuaternion(q).toArray(path,i);
  const vectors=[...points,17,20,23,26];
  for(let i=0;i<solution.length;i+=32)
    for(const k of vectors) v.fromArray(solution,i+k).applyQuaternion(q).toArray(solution,i+k);
}

function trajectory(rows,path,width,n,duration,authored,cyclic,{travel,sourceTravel,sourceSpeed,speed,floor=0,grounded,looped,velocityDelta},plane) {
  if(grounded!==undefined && typeof grounded!=='boolean') throw TypeError('Expected boolean grounded');
  if(travel!==undefined && (typeof travel!=='function' || speed!==undefined) || speed!==undefined && !Number.isFinite(speed))
    throw TypeError('Provide a travel function or a finite speed, not both');
  if(sourceTravel!==undefined && (typeof sourceTravel!=='function' || !travel || velocityDelta!==undefined))
    throw TypeError('Expected sourceTravel with travel, without velocityDelta');
  const pathDelta=sourceTravel && new Float64Array(2*(n+1));
  const provided=travel!==undefined || speed!==undefined;
  const moving=authored.lengthSq()>1e-10;
  // Only ignore export jitter if the two low strokes actually agree on a
  // much longer stride. Otherwise retain all the original carrier motion.
  const bob=Math.hypot(authored.x,authored.z)<.005 && Math.abs(authored.y)<.02;
  const guess=sourceSpeed===undefined && bob && cyclic && grounded!==false && (!provided || grounded===undefined)
    ? estimate(rows,width,n,duration,floor) : null;
  const refusal=grounded===false?'airborne':guess?.ambiguous && grounded!==true?'ambiguous-stride':null;
  const step=looped!==false && !provided && !refusal && guess?.step;
  const stride=authored.clone();
  if(provided || step) {
    const shift=new Vector3(),first=new Vector3();
    const source=sourceTravel && new Vector3();
    for(let f=0;f<=n;f++) {
      const u=f/n;
      if(travel) {
        shift.fromArray(travel(u));
        if(plane) shift.applyQuaternion(plane);
        if(sourceTravel) {
          source.fromArray(sourceTravel(u));
          if(plane) source.applyQuaternion(plane);
          if(!Number.isFinite(source.lengthSq()) || Math.abs(shift.y-source.y)>1e-5)
            throw RangeError('Expected finite sourceTravel with the same height above the plane');
          pathDelta[2*f]=shift.x-source.x;pathDelta[2*f+1]=shift.z-source.z;
        }
      } else if(step) shift.copy(step).multiplyScalar(u);
      else shift.set(0,0,speed*duration*u);
      if(!Number.isFinite(shift.lengthSq())) throw RangeError('Expected finite XYZ travel');
      if(!f) first.copy(shift);
      if(f===n) stride.subVectors(shift,first);
      // Explicit travel sets the net displacement. Leave the authored keys
      // and their fluctuations intact, adding only the difference outside.
      shift.addScaledVector(authored,-u).toArray(path,f*3);
      for(let i=f*width;i<(f+1)*width;i+=32) for(const j of points) {
        rows[i+j]+=shift.x;rows[i+j+1]+=shift.y;rows[i+j+2]+=shift.z;
      }
    }
  }
  return {stride,refusal,pathDelta,travel:provided?'provided':step?'estimated':moving?'authored':'stationary'};
}

// Without a toe or sole node, a stationary ankle still rotates a long shoe
// through the floor. Transport the projection beneath the lowest supported
// ankle as a rigid material point. Do NOT infer floor height from the mesh,
// change detector occupancy, or pull the ankle to the ground.
function projectAnkle(input,chain,width,floor) {
  let low=-1;
  for(let i=chain*32;i<input.length;i+=width)
    if(input[i+12] && (low<0 || input[i+7]<input[low+7])) low=i;
  if(low<0 || input[low+7]<=floor) return;
  const q=new Quaternion().fromArray(input,low+18);
  const local=new Vector3(0,floor-input[low+7],0).applyQuaternion(q.invert());
  const point=new Vector3();
  for(let i=chain*32;i<input.length;i+=width) {
    const p=point.copy(local).applyQuaternion(q.fromArray(input,i+18));
    p.x+=input[i+6];p.y+=input[i+7];p.z+=input[i+8];
    p.toArray(input,i+9);p.toArray(input,i+13);input[i+16]=p.y;
  }
}

function spans(rows,chains) {
  const result=[];
  for(let chain=0;chain<chains;chain++) {
    let span;
    for(let i=chain*32,f=0;i<rows.length;i+=chains*32,f++) {
      if(!rows[i+12]) span=null;
      else if(span) span.last=f;
      else result.push(span={chain,first:f,last:f});
    }
  }
  return result;
}

// The cyclic solver expects a translated duplicate of frame zero. When an
// imported clip instead has a distinct last pose, retain BOTH poses at the
// seam so the last planted key can get its own correction. Never add time or
// keys to playback; the extra sample only closes the solver's internal ring.
function closeStance(input,width,n,stride) {
  for(let i=0;i<width;i+=32) {
    if(!input[i+12]) continue;
    const j=i+n*width;
    if(Math.hypot(input[j+9]-input[i+9]-stride.x,input[j+11]-input[i+11]-stride.z)<.00001) continue;
    if(n+2>8192) throw RangeError('Leave one sample for a non-duplicate loop seam; reduce hz');
    const data=new Float64Array(input.length+width);
    data.set(input);
    const end=data.subarray(input.length);
    end.set(input.subarray(0,width));
    for(let k=0;k<width;k+=32) {
      for(const p of points) {
        end[k+p]+=stride.x;end[k+p+1]+=stride.y;end[k+p+2]+=stride.z;
      }
      // The real last frame already handled any incoming pivot change.
      end.copyWithin(k+13,k+9,k+12);
    }
    return data;
  }
  return input;
}

function translationParent(clip,hips) {
  let carrier;
  for(let b=hips;b;b=b.parent)
    if(!b.isBone && b.name && clip.tracks.some(t=>t.name===b.name+'.position')) carrier=b;
  return carrier;
}

// During a turn even a perfectly pinned toe drags a wide sole through
// an arc. Cancel just the parent's change in yaw about the normal. Leave
// authored joint articulation alone; only point repair opts into this.
function pinYaw(input,width,contacts,heading,blend) {
  const turns=new Float64Array(heading.length*2);
  for(const {chain,first,last} of contacts) {
    if(chain>1 || last===first) continue;
    const center=heading[(first+last)>>1];
    let peak=0;
    for(let i=first;i<=last;i++) peak=Math.max(peak,Math.abs(center-heading[i]));
    if(peak>.25) continue;
    for(let i=first;i<=last;i++) {
      const k=i*width+chain*32,angle=center-heading[i];
      turns[2*i+chain]=angle;
      const c=Math.cos(angle),s=Math.sin(angle);
      const x=input[k+9]-input[k+6],z=input[k+11]-input[k+8];
      input[k+9]=input[k+13]=input[k+6]+c*x+s*z;
      input[k+11]=input[k+15]=input[k+8]+c*z-s*x;
    }
  }
  // Fade each edge to the original pose, blending short intervening swings.
  for(let leg=0;leg<2;leg++) {
    const active=f=>input[f*width+leg*32+12];
    for(let i=0;i<heading.length;i++) {
      if(active(i)) continue;
      const first=i;
      while(i+1<heading.length && !active(i+1)) i++;
      const ease=d=>{
        const t=Math.max(0,1-d/(blend+1));
        return t*t*(3-2*t);
      };
      for(let f=first;f<=i;f++) {
        const a=first?ease(f-first+1):0,b=i+1<heading.length?ease(i+1-f):0;
        if(a+b) turns[2*f+leg]=((a?turns[2*(first-1)+leg]*a:0)+(b?turns[2*(i+1)+leg]*b:0))/Math.max(1,a+b);
      }
    }
  }
  return turns;
}

// A game may know the nominal stride speed but have only the *changed*
// path baked onto a parent. Do not normalize pelvis bob or guess the
// heading of a stationary sample. Work in the same tangent frame as IK.
function sampledCarrier(carrier,options,hz) {
  const {sourceSpeed,speed,travel,sourceTravel,velocityDelta,floorNormal}=options;
  if(!(sourceSpeed>0 && Number.isFinite(sourceSpeed)) ||
     [speed,travel,sourceTravel,velocityDelta].some(x=>x!==undefined))
    throw TypeError('Expected positive sourceSpeed on a baked carrier without other travel hints');
  if(!carrier) throw Error('sourceSpeed requires a separate animated translation parent');
  const normal=new Vector3().fromArray(floorNormal??[0,1,0]).normalize();
  if(!Number.isFinite(normal.lengthSq()) || !(normal.y>0)) throw RangeError('Expected an upward floorNormal');
  const level=new Quaternion().setFromUnitVectors(normal,new Vector3(0,1,0));
  const prev=new Vector3(),p=new Vector3(),edge=new Vector3();
  return (delta,f)=>{
    p.setFromMatrixPosition(carrier.matrixWorld);
    if(f) {
      edge.subVectors(p,prev).applyQuaternion(level);
      const d=Math.hypot(edge.x,edge.z);
      if(!(d>1e-8)) throw RangeError('sourceSpeed requires a moving carrier throughout');
      const scale=1-sourceSpeed/(hz*d);
      delta[2*f]=delta[2*f-2]+edge.x*scale;
      delta[2*f+1]=delta[2*f-1]+edge.z*scale;
    }
    prev.copy(p);
  };
}

function bake(repair,root,clip,limbs,options,anatomy) {
  const {hz=anatomy?240:120,blend=Math.min(120,Math.round(.1*hz)),maxRoot=.06,maxLimb=.20,mode=1}=options;
  const n=Math.round(clip.duration*hz),frames=n+1,chains=limbs.length,width=chains*32;
  if(n<1||frames>8192||!Number.isFinite(n)) throw RangeError('Outside supported clip length');
  const rig=bindRig(root,limbs),joints=limbs.flat();
  const mixer=new AnimationMixer(root),action=mixer.clipAction(clip);
  action.setLoop(LoopOnce,1);action.clampWhenFinished=true;action.play();
  const times=new Float32Array(frames),rows=new Float64Array(frames*width);
  const initial=joints.map(b=>b.quaternion.clone());
  const rotations=joints.map(()=>new Float32Array(frames*4));
  const path=new Float32Array(frames*3),authored=new Vector3();
  let carrier=limbs[0][0].parent;
  const bases=new Set();
  const ankles=[];
  if(anatomy) {
    while(!carrier.getObjectById(limbs[1][0].id)) carrier=carrier.parent;
    for(let i=0;i<2;i++) if(anatomy[i].kind===3) ankles.push(i);
    for(const limb of limbs) for(let b=limb[2];b && !bases.has(b);b=b.parent) bases.add(b);
  }
  const orientation=ankles.length && new Quaternion(),basis=ankles.length && new Matrix4();
  const parent=anatomy && translationParent(clip,carrier);
  const sampleCarrier=anatomy && options.sourceSpeed!==undefined && sampledCarrier(parent,options,n/clip.duration);
  const carrierDelta=sampleCarrier && new Float64Array(2*frames);
  const yawCandidate=parent && mode!==0 && !sampleCarrier && options.preserveRoll!==true && !options.looped &&
    anatomy[0].kind===1 && anatomy[1].kind===1 && clip.tracks.some(t=>t.name===parent.name+'.quaternion');
  const heading=yawCandidate && new Float64Array(frames);
  const up=heading && new Vector3().fromArray(options.floorNormal??[0,1,0]).normalize();
  const prior=heading && new Quaternion(),rotation=heading && new Quaternion();
  let turns;
  for(let f=0;f<=n;f++) {
    const u=f/n,t=u*clip.duration;
    times[f]=t;
    if(!anatomy && options.travel) root.position.fromArray(options.travel(u)).toArray(path,3*f);
    // LoopOnce is deliberate: frame N is the true authored endpoint, not 0.
    mixer.setTime(t);root.updateMatrixWorld(true);
    if(anatomy) {
      // The rotation-only IK assumes rigid axes. A uniform FBX units
      // conversion is fine; nonuniform scale or shear is not.
      for(const b of bases) {
        const {x,y,z}=b.scale;
        if(!b.matrixAutoUpdate || !(x>0 && Math.max(Math.abs(x-y),Math.abs(x-z))<=x*.0001))
          throw Error(`Expected automatic transforms and positive uniform scale at ${b.name}`);
      }
      if(!f) authored.setFromMatrixPosition(carrier.matrixWorld).negate();
      if(f===n) authored.add(new Vector3().setFromMatrixPosition(carrier.matrixWorld));
      observeRig(anatomy,rows,f);
      if(sampleCarrier) sampleCarrier(carrierDelta,f);
      if(heading) {
        parent.getWorldQuaternion(rotation);
        if(f) {
          prior.invert().premultiply(rotation);
          const twist=prior.x*up.x+prior.y*up.y+prior.z*up.z;
          heading[f]=heading[f-1]+2*Math.atan2(prior.w<0?-twist:twist,Math.abs(prior.w));
        }
        prior.copy(rotation);
      }
      // Unused observation slots survive detection and are overwritten at solve.
      for(const i of ankles) orientation.setFromRotationMatrix(basis.extractRotation(limbs[i][2].matrixWorld)).normalize().toArray(rows,f*width+i*32+18);
    } else {
      if(!f) authored.copy(root.position).negate();
      if(f===n) authored.add(root.position);
      rig.capture(rows,f,options.support(root,u));
    }
    for(let i=0;i<joints.length;i++) joints[i].quaternion.toArray(rotations[i],4*f);
  }
  const plane=anatomy && options.floorNormal!==undefined
    ? groundFrame(options.floorNormal,rows,authored,ankles,chains) : null;
  const cyclic=!!anatomy && (options.looped || closed(rows,width,n,authored,options.floor??0,n/clip.duration));
  const looped=options.looped??cyclic;
  const result={root};
  let input=rows;
  const settings={frames,chains,looped,blend,maxRoot,maxLimb,mode,hz:n/clip.duration};
  let solution;
  if(anatomy) {
    if(options.preserveRoll!==undefined && typeof options.preserveRoll!=='boolean') throw TypeError('Expected boolean preserveRoll');
    const route=trajectory(rows,path,width,n,clip.duration,authored,cyclic,options,plane);
    const {travel,stride,refusal}=route;
    const pathDelta=carrierDelta || route.pathDelta;
    input=repair.detect(rows,{...settings,floor:options.floor??0});
    const calibrated=options.pivotOffset!==undefined;
    const known=calibrated || options.velocityDelta!==undefined || pathDelta!==undefined;
    if(known && (options.preserveRoll===false || !repair.walk)) throw TypeError('A supplied path change requires the rolling walk solver');
    const canRoll=!looped && anatomy[0].kind===1 && anatomy[1].kind===1 && repair.walk;
    let reason=refusal;
    if(!reason && known) solution=repair.walk(input,{...settings,velocityDelta:options.velocityDelta,pathDelta,pivotOffset:options.pivotOffset});
    else if(!reason && canRoll && options.preserveRoll!==false)
      solution=repair.walk(input,{...settings,preserveRoll:options.preserveRoll});
    if(!solution && !reason && (calibrated || options.preserveRoll===true)) reason='insufficient-walk-evidence';
    if(reason) {
      for(let i=0;i<input.length;i+=32) input[i+12]=0;
    } else if(!solution) {
      for(const i of ankles) projectAnkle(input,i,width,options.floor??0);
    }
    result.stride=stride;
    const contacts=spans(input,chains);
    if(!contacts.length) reason??='no-support';
    else if(!solution && !looped && heading && heading.some(x=>Math.abs(x)>1e-5))
      turns=pinYaw(input,width,contacts,heading,blend);
    const method=sampleCarrier?'carrier':pathDelta?'path':calibrated?'pivot':known?'delta':solution?'drift':'plant';
    result.detection={chains:limbs.map(c=>c.map(b=>b.name)),frames,looped,travel,spans:contacts,
      method:reason?'bypass':method,refusal:reason};
  } else result.stride=authored;
  const slab=!solution && anatomy && looped ? closeStance(input,width,n,result.stride) : input;
  const solveOptions={...settings,frames:slab.length/width};
  // A split shin changes effective length as the intermediate joint bends.
  // The rigid-link swing planner can't smooth that chain. Keep authored
  // body travel if IK can reach every target; spend the normal body budget
  // only if the ABI reports a clamped edit. Explicit budgets take priority.
  if(!solution && anatomy && mode===1 && options.maxRoot===undefined && !result.detection.refusal &&
      limbs.some(([,lower,end])=>end.parent!==lower)) {
    solution=repair(slab,{...solveOptions,maxRoot:0});
    for(let i=31;i<solution.length;i+=32) {
      if(solution[i]) {solution=null;break;}
    }
  }
  solution??=repair(slab,solveOptions);
  if(slab!==input) solution=solution.subarray(0,input.length);
  if(plane) worldFrame(plane,solution,path,result.stride);
  if(anatomy) result.rawClip=new AnimationClip(clip.name,clip.duration,[...clip.tracks,new VectorKeyframeTrack('.position',times,path.slice())]);
  result.solution=solution;
  if(result.detection?.refusal) {
    mixer.stopAllAction();
    root.updateMatrixWorld(true);
    result.clip=result.rawClip.clone();
    result.clip.name=clip.name+' / Ground';
    return result;
  }
  action.reset().play();
  for(let f=0;f<=n;f++) {
    root.position.fromArray(path,3*f);
    mixer.setTime(f/n*clip.duration);
    // AnimationMixer may skip constant channels. Restore them explicitly:
    // no correction from a preceding sample may feed into the next one.
    for(let i=0;i<joints.length;i++) joints[i].quaternion.fromArray(rotations[i],4*f).normalize();
    root.updateMatrixWorld(true);
    if(turns) for(let leg=0;leg<2;leg++) {
      const yaw=turns[2*f+leg];
      if(!yaw) continue;
      const ankle=limbs[leg][2];
      ankle.parent.getWorldQuaternion(prior);
      rotation.setFromAxisAngle(up,yaw).multiply(prior);
      ankle.quaternion.premultiply(prior.invert().multiply(rotation)).normalize();
      ankle.updateMatrixWorld(true);
    }
    rig.apply(solution,f);
    root.position.toArray(path,3*f);
    for(let i=0;i<joints.length;i++) joints[i].quaternion.toArray(rotations[i],4*f);
  }
  mixer.stopAllAction();root.position.set(0,0,0);
  joints.forEach((b,i)=>b.quaternion.copy(initial[i]));
  root.updateMatrixWorld(true);
  const names=joints.map(b=>b.name+'.quaternion');
  const tracks=clip.tracks.filter(t=>!names.includes(t.name));
  tracks.push(new VectorKeyframeTrack('.position',times,path));
  rotations.forEach((r,i)=>tracks.push(new QuaternionKeyframeTrack(names[i],times,r)));
  result.clip=new AnimationClip(clip.name+' / Ground',clip.duration,tracks);
  return result;
}

// Named manual chains and support callbacks; travel is additive as before.
export function repairClip(repair,scene,clip,options) {
  const actor=clone(scene),root=new Group().add(actor);
  const limbs=options.chains.map(names=>names.map(name=>{
    const node=actor.getObjectByName(name);
    if(!node) throw Error(`Missing joint: ${name}`);
    return node;
  }));
  return bake(repair,root,bindClip(scene,actor,clip),limbs,options);
}

// One call on a clean, Y-up rest scene in metres. Only FK observations are
// passed to detection. Neither labels nor asset or animation IDs are used.
export async function autoRepair(scene,clip,options={}) {
  if(!scene?.isObject3D || !(clip?.duration>0) || !clip.tracks?.length || clip.blendMode!==NormalAnimationBlendMode)
    throw TypeError('Expected a scene and a nonempty absolute animation clip');
  const actor=clone(scene),root=new Group().add(actor);
  if(!actor.children.length) throw Error('Unsupported rig: expected a skeleton');
  const bound=bindClip(scene,actor,clip);
  const surface=surfaceBake(root,bound,options);
  if(surface) return surface;
  const anatomy=options.legs===undefined?discoverRig(actor):mappedLegs(actor,options.legs);
  const repair=options.repair??await ground();
  return bake(repair,root,bound,anatomy.map(l=>l.joints),options,anatomy);
}
