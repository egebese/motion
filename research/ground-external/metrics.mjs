import {Quaternion,Vector3} from 'three';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {diameter,reference} from '../../benchmarks/field-score.mjs';
import {play} from './motion.mjs';

// A native toe origin and a transferred material point are different
// observables. Never pool their measurements. Select skin on raw FK only.
export function probesFor({root,clip,anatomy}) {
  const windows=anatomy.names.legs.map(leg=>({marker:leg.at(-1),distalOnly:leg.length===3,from:0,to:0}));
  const {actor,probes}=reference(root,clip,anatomy.names.hips,windows);
  actor.stop();
  return probes;
}

const position=b=>new Vector3().setFromMatrixPosition(b.matrixWorld);
const direction=(a,b)=>new Vector3().subVectors(b,a).normalize();
const turn=(a,b)=>new Quaternion().setFromUnitVectors(a,b);

// Analytic two-bone IK with transported pole, frozen pelvis and world shoe
// orientation. Give XZ priority at extension; if even horizontal reach is
// exceeded, project to the rim. No use of Ground targets or IK code.
function pin([upper,lower,shoe],delta) {
  const h=position(upper),k=position(lower),e=position(shoe);
  const a=h.distanceTo(k),b=k.distanceTo(e),max=a+b,min=Math.abs(a-b);
  const to=e.clone().add(delta).sub(h);
  const flat=Math.hypot(to.x,to.z);
  if(flat>max) to.setY(0).setLength(max);
  else if(to.length()>max || to.length()<min) {
    const limit=to.length()>max?max:min;
    to.y=(to.y>0?1:-1)*Math.sqrt(Math.max(0,limit*limit-flat*flat));
  }
  const d=to.length(),axis=to.normalize(),old=direction(h,e);
  const pole=k.clone().sub(h);
  pole.addScaledVector(old,-pole.dot(old));
  if(pole.lengthSq()<1e-14) pole.set(0,0,1).applyQuaternion(shoe.getWorldQuaternion(new Quaternion())).projectOnPlane(old);
  if(!(d>0 && pole.lengthSq()>0 && a>0 && b>0)) throw Error('Unresolved IK pole or link');
  pole.normalize().applyQuaternion(turn(old,axis));
  const along=(a*a-b*b+d*d)/(2*d);
  const knee=h.clone().addScaledVector(axis,along).addScaledVector(pole,Math.sqrt(Math.max(0,a*a-along*along)));
  const ankle=h.clone().addScaledVector(axis,d);
  const thigh=turn(direction(h,k),direction(h,knee)).multiply(upper.getWorldQuaternion(new Quaternion()));
  const shin=turn(direction(k,e),direction(knee,ankle)).multiply(lower.getWorldQuaternion(new Quaternion()));
  const foot=shoe.getWorldQuaternion(new Quaternion());
  upper.quaternion.copy(upper.parent.getWorldQuaternion(new Quaternion()).invert().multiply(thigh)).normalize();
  lower.quaternion.copy(thigh.invert().multiply(shin)).normalize();
  shoe.quaternion.copy(shin.invert().multiply(foot)).normalize();
  upper.updateMatrixWorld(true);
}

function offsets(track,windows) {
  const changes=new Array(track.length);
  for(const [first,last] of windows) {
    const center=new Vector3();
    for(let i=first;i<=last;i++) center.add(track[i]);
    center.divideScalar(last-first+1);
    for(let i=first;i<=last;i++) changes[i]=center.clone().sub(track[i]).setY(0);
  }
  // Extend the boundary correction (not the lock) through swing. If the
  // ramps overlap, interpolate directly between neighboring boundary edits.
  const ramp=6,smooth=t=>t*t*(3-2*t);
  for(let j=0;j<=windows.length;j++) {
    const left=windows[j-1]?.[1],right=windows[j]?.[0];
    for(let i=(left??-1)+1;i<(right??track.length);i++) {
      if(right-left<2*ramp) changes[i]=changes[left].clone().lerp(changes[right],smooth((i-left)/(right-left)));
      else if(i-left<ramp) changes[i]=changes[left].clone().multiplyScalar(smooth(1-(i-left)/ramp));
      else if(right-i<ramp) changes[i]=changes[right].clone().multiplyScalar(smooth(1-(right-i)/ramp));
    }
  }
  return changes;
}

export function trace(take,{frames,names,probes,duration},ik) {
  if(take.clip.duration!==duration) throw Error('Playback duration changed');
  const root=clone(take.root),meshes=[];
  root.traverse(node=>{if(node.isSkinnedMesh) meshes.push(node);});
  const node=name=>{
    const b=root.getObjectByName(name);
    if(!b) throw Error(`Missing playback joint: ${name}`);
    return b;
  };
  const hips=node(names.hips),legs=names.legs.map(chain=>chain.map(node));
  const paths=Array.from({length:7},()=>new Array(frames));
  const saved=ik && [new Quaternion(),new Quaternion(),new Quaternion()];
  play({root,clip:take.clip},frames,i=>{
    paths[0][i]=position(hips);
    for(const [side,leg] of legs.entries()) {
      const correction=ik?.[side][i];
      if(correction) {
        saved.forEach((q,j)=>q.copy(leg[j].quaternion));
        pin(leg,correction);
      }
      const probe=probes?.[side],mesh=probe && meshes[probe.mesh];
      paths[1+side][i]=probe?mesh.getVertexPosition(probe.vertex,new Vector3()).applyMatrix4(mesh.matrixWorld):position(leg.at(-1));
      paths[3+side][i]=position(leg[1]);paths[5+side][i]=position(leg[2]);
      if(correction) saved.forEach((q,j)=>leg[j].quaternion.copy(q));
    }
  });
  for(const path of paths) if(!path.every(p=>Number.isFinite(p.lengthSq()))) throw Error('Nonfinite FK');
  return paths;
}

export function ikOnly(actor,ref,raw) {
  const edits=ref.windows.map((windows,i)=>offsets(raw[i+1],windows));
  return trace(actor,ref,edits);
}

// No horizontal velocity or displacement test. Ground's support flags,
// estimates and output clips never enter reference construction.
export function lowHeight(paths) {
  const heights=paths.slice(1,3).flatMap(path=>path.map(p=>p.y)).sort((a,b)=>a-b);
  return heights[Math.ceil(.05*heights.length)-1];
}

export function windowsFor(paths,duration) {
  const frames=paths[0].length,dt=duration/(frames-1),floor=lowHeight(paths);
  const windows=paths.slice(1,3).map(path=>{
    const spans=[];
    let first;
    for(let i=0;i<=frames;i++) {
      const a=Math.max(0,i-2),b=Math.min(frames-1,i+2);
      if(i<frames && path[i].y<=floor+.025 && Math.abs(path[b].y-path[a].y)<=.25*(b-a)*dt) {
        first??=i;
      } else if(first!==undefined) {
        if(i-first>=7) spans.push([first,i-1]);
        first=undefined;
      }
    }
    return spans;
  });
  return {floor,windows};
}

export function contactErrors(detection,{windows,frames,names}) {
  if(!detection) return null;
  const {spans,chains,frames:n}=detection;
  if(!(n>=2 && Array.isArray(spans) && Array.isArray(chains))) return null;
  let tp=0,fp=0,tn=0,fn=0,missed=0,extra=0;
  const predicted=[[],[]];
  for(const [side,ref] of windows.entries()) {
    const index=chains.findIndex(chain=>chain.includes(names.legs[side][2]));
    if(index<0) return null;
    const predictions=spans.filter(s=>s.chain===index);
    const active=new Uint8Array(frames),truth=new Uint8Array(frames);
    for(const [first,last] of ref) truth.fill(1,first,last+1);
    const hits=new Set();
    for(let i=0;i<frames;i++) {
      const frame=Math.round(i*(n-1)/(frames-1));
      const span=predictions.find(s=>frame>=s.first && frame<=s.last);
      if(span) {
        active[i]=1;
        if(!active[i-1]) predicted[side].push([i,i]);
        else predicted[side].at(-1)[1]=i;
        if(truth[i]) {tp++;hits.add(span);} else fp++;
      } else if(truth[i]) fn++; else tn++;
    }
    extra+=predictions.length-hits.size;
    missed+=ref.filter(([a,b])=>!active.subarray(a,b+1).some(Boolean)).length;
  }
  return {tp,fp,tn,fn,missed,extra,predicted};
}

function flow(paths,hz) {
  let jerk=0,step=0,dv=0;
  const v=new Vector3(),a=new Vector3(),lastV=new Vector3(),lastA=new Vector3();
  for(const p of paths) {
    for(let i=1;i<p.length;i++) {
      v.subVectors(p[i],p[i-1]);
      step=Math.max(step,v.lengthSq());
      if(i>=2) {
        a.subVectors(v,lastV);
        dv=Math.max(dv,a.lengthSq());
        if(i>=3) jerk+=a.distanceToSquared(lastA);
        lastA.copy(a);
      }
      lastV.copy(v);
    }
  }
  return {rmsJerk:Math.sqrt(jerk/(paths.length*(paths[0].length-3)))*hz**3,
    peakStepMm:1000*Math.sqrt(step),peakDeltaVelocity:hz*Math.sqrt(dv)};
}

export function measure(paths,ref,raw) {
  const {frames,duration,windows}=ref;
  const mm=windows.map((list,side)=>list.map(([a,b])=>diameter(paths[1+side].slice(a,b+1))));
  const peakMm=mm.every(w=>w.length)?Math.max(...mm.flat()):null;
  let peakRootEdit=0,peakProbeEdit=0,reversals=0;
  if(raw!==paths) {
    const old=new Vector3(),now=new Vector3();
    for(let i=0;i<frames;i++) {
      peakRootEdit=Math.max(peakRootEdit,paths[0][i].distanceTo(raw[0][i]));
      for(let j=1;j<=2;j++) peakProbeEdit=Math.max(peakProbeEdit,paths[j][i].distanceTo(raw[j][i]));
      if(i===0) continue;
      old.subVectors(raw[0][i],raw[0][i-1]).setY(0);
      now.subVectors(paths[0][i],paths[0][i-1]).setY(0);
      if(old.length()>.002 && now.dot(old)<0) reversals++;
    }
  }
  return {mm,peakMm,...flow(paths,(frames-1)/duration),peakRootEditMm:1000*peakRootEdit,
    peakProbeEditMm:1000*peakProbeEdit,reversals};
}
