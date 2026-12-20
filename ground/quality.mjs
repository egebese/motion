// Measurements operate on playback, never the solver's desired joint positions.
// A probe is chosen only on the untreated actor. Reuse that exact vertex (or
// explicitly labelled joint) on every replay, including the serialized file.
import {AnimationMixer,LoopOnce,Quaternion,Vector3} from 'three';
import {identify} from './anatomy.mjs';

const mm=x=>1000*x;
const degrees=180/Math.PI;
const circular=(a,b)=>new Quaternion().fromArray(a).normalize().angleTo(new Quaternion().fromArray(b).normalize());
function actor(root,clip,chains) {
  const meshes=[],nodes=new Map();
  root.traverse(node=>{
    if(node.isSkinnedMesh) meshes.push(node);
    if(node.name) nodes.set(node.name,nodes.has(node.name)?null:node);
  });
  const get=name=>{
    const node=nodes.get(name);
    if(!node) throw Error('Missing or ambiguous replay joint: '+name);
    return node;
  };
  const legs=chains.slice(0,2).map(c=>c.map(get));
  let body=legs[0][0].parent;
  while(body && !body.getObjectById(legs[1][0].id)) body=body.parent;
  if(!body) throw Error('No common leg carrier');
  const mixer=new AnimationMixer(root),action=mixer.clipAction(clip);
  action.setLoop(LoopOnce,1);action.clampWhenFinished=true;action.play();
  return {legs,meshes,body,get,seek(t){action.paused=false;mixer.setTime(t);root.updateMatrixWorld(true);},
    stop(){mixer.stopAllAction();root.updateMatrixWorld(true);}};
}

// A low point near the indicated landmark, not the lowest point of a moving
// envelope. The latter could transfer between vertices and conceal sliding.
function selectProbe({legs,meshes},leg,marker) {
  const end=legs[leg].at(-1);
  let toe,heel;
  end.traverse(node=>{
    const {role}=identify(node);
    if(role==='toe'||role==='ball') toe??=node;
    if(role==='heel') heel??=node;
  });
  if(marker==='toe'&&!toe || marker==='heel'&&!heel) throw Error('Missing requested '+marker+' landmark on '+end.name);
  const landmark=(marker==='heel'?heel:marker==='ankle'?end:toe??end);
  const ref=new Vector3().setFromMatrixPosition(landmark.matrixWorld),point=new Vector3();
  const candidates=[];
  let lowest=Infinity,best;
  for(const [mesh,m] of meshes.entries()) {
    const {skinIndex,skinWeight}=m.geometry.attributes;
    if(!skinIndex||!skinWeight) continue;
    const valid=m.skeleton.bones.map(b=>b===end||b===landmark);
    if(!valid.includes(true)) continue;
    for(let i=0;i<skinIndex.count;i++) {
      let weight=0;
      for(let j=0;j<4;j++) if(valid[skinIndex.getComponent(i,j)]) weight+=skinWeight.getComponent(i,j);
      if(weight<.5) continue;
      m.getVertexPosition(i,point).applyMatrix4(m.matrixWorld);
      lowest=Math.min(lowest,point.y);
      candidates.push({mesh,vertex:i,y:point.y,d:(point.x-ref.x)**2+(point.z-ref.z)**2});
    }
  }
  for(const p of candidates) if(p.y<=lowest+.015 && (!best||p.d<best.d)) best=p;
  return {landmark:landmark.name,...(best?{type:'skin',mesh:best.mesh,vertex:best.vertex}:{type:'joint'})};
}

function readProbe(a,probe) {
  if(probe.type==='joint') return new Vector3().setFromMatrixPosition(a.get(probe.landmark).matrixWorld);
  const m=a.meshes[probe.mesh];
  if(!m||probe.vertex>=m.geometry.attributes.position.count) throw Error('Mismatched skin topology');
  return m.getVertexPosition(probe.vertex,new Vector3()).applyMatrix4(m.matrixWorld);
}

// Farthest pair in the XZ plane. Eliminate interior points for long holds.
function diameter(points) {
  const turn=(a,b,c)=>(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x);
  const hull=[];
  const add=(p,base)=>{
    while(hull.length>=base+2 && turn(hull.at(-2),hull.at(-1),p)<=0) hull.pop();
    hull.push(p);
  };
  points.sort((a,b)=>a.x-b.x||a.z-b.z);
  for(const p of points) add(p,0);
  const base=hull.length-1;
  for(let i=points.length-2;i>0;i--) add(points[i],base);
  let max=0;
  for(let i=1;i<hull.length;i++) for(let j=0;j<i;j++) {
    const a=hull[i],b=hull[j];
    max=Math.max(max,(a.x-b.x)**2+(a.z-b.z)**2);
  }
  return mm(Math.sqrt(max));
}

function dynamics(paths,hz,looped,stride) {
  let peak=0,rms=0,frames=0,step=0,seam=0,seamVelocity=0;
  const delta=new Vector3();
  for(const path of paths) {
    if(looped) {
      seam=Math.max(seam,delta.subVectors(path.at(-1),path[0]).sub(stride).length());
      seamVelocity=Math.max(seamVelocity,delta.subVectors(path.at(-1),path.at(-2)).sub(path[1]).add(path[0]).length()*hz);
    }
    for(let i=1;i<path.length;i++) {
      step=Math.max(step,path[i].distanceTo(path[i-1]));
      if(i<2) continue;
      const a=delta.addVectors(path[i-2],path[i]).addScaledVector(path[i-1],-2).length()*hz*hz;
      peak=Math.max(peak,a);rms+=a*a;frames++;
    }
  }
  return {peakAccel:peak,rmsAccel:Math.sqrt(rms/frames),peakStepMm:mm(step),seamMm:looped?mm(seam):null,
    seamVelocityMps:looped?seamVelocity:null};
}

export function replay(root,clip,plan,baseline) {
  const {chains,looped,windows,stride,floor}=plan;
  const a=actor(root,clip,chains),duration=clip.duration;
  const result={contacts:[],peakSlideMm:null,penetrationMm:null};
  const n=Math.max(2,Math.round(duration*60)),hz=n/duration;
  const joints=a.legs.flat(),knees=a.legs.filter(leg=>leg.length===3).map(leg=>leg[1]);
  const feet=a.legs.map(leg=>leg.at(-1)),body=[],ankle=feet.map(()=>[]),knee=knees.map(()=>[]);
  const angles=[],shifts=[];
  let angle=0,edits=0,vertical=0,opposite=0,maxShift=0;
  try {
    for(const [index,w] of windows.entries()) {
      const leg=w.side==='left'?0:1;
      if(!baseline) a.seek((w.start+w.end)/2%duration);
      const probe=baseline?.metrics.contacts[index].probe??selectProbe(a,leg,w.marker);
      const points=[];
      let penetration=0;
      for(let lap=0;lap<=Number(w.end>duration);lap++) {
        const from=Math.max(w.start-lap*duration,0),to=Math.min(w.end-lap*duration,duration);
        const count=Math.max(1,Math.ceil((to-from)*240));
        for(let f=0;f<=count;f++) {
          a.seek(from+(to-from)*f/count);
          const p=readProbe(a,probe).addScaledVector(stride,lap);
          if(!Number.isFinite(p.lengthSq())) throw Error('Nonfinite foot trajectory');
          penetration=Math.max(penetration,floor-p.y);points.push(p);
        }
      }
      const slideMm=diameter(points);
      const penetrationMm=probe.type==='skin'?mm(penetration):null;
      result.contacts.push({...w,probe,slideMm,penetrationMm});
      result.peakSlideMm=Math.max(result.peakSlideMm??0,slideMm);
      if(penetrationMm!==null) result.penetrationMm=Math.max(result.penetrationMm??0,penetrationMm);
    }
    const probes=new Map();
    for(const {probe} of result.contacts) if(probe.type==='skin')
      probes.set(`${probe.mesh}:${probe.vertex}`,{probe,path:[]});
    const sample=node=>new Vector3().setFromMatrixPosition(node.matrixWorld);
    for(let f=0;f<=n;f++) {
      a.seek(duration*f/n);
      body.push(sample(a.body));
      for(const {probe,path} of probes.values()) path.push(readProbe(a,probe));
      for(const [i,b] of feet.entries()) ankle[i].push(sample(b));
      for(const [i,b] of knees.entries()) knee[i].push(sample(b));
      for(const b of joints) {
        const q=b.quaternion.toArray();
        if(baseline) {
          const d=circular(q,baseline.angles[angles.length]);
          angle=Math.max(angle,d);edits+=d*d;
        }
        angles.push(q);
      }
      const ref=baseline?.body;
      if(ref) {
        const shift=body[f].clone().sub(ref[f]);
        shifts.push(shift);vertical=Math.max(vertical,Math.abs(shift.y));maxShift=Math.max(maxShift,shift.length());
        if(f) {
          const v=ref[f].clone().sub(ref[f-1]);
          if(v.lengthSq()>4e-6 && body[f].clone().sub(body[f-1]).dot(v)<0) opposite++;
        }
      }
    }
    const motion=paths=>dynamics(paths,hz,looped,stride);
    const pelvis=motion([body]);
    if(!Number.isFinite(pelvis.peakAccel+angle+edits)) throw Error('Invalid pose or replay samples');
    const ankleMotion=motion(ankle),kneeMotion=knee.length?motion(knee):null;
    result.sole=probes.size?motion(Array.from(probes.values(),p=>p.path)):null;
    const delta=body.at(-1).clone().sub(body[0]);
    Object.assign(result,{sampleHz:hz,pelvis,ankle:ankleMotion,knee:kneeMotion,
      seamMm:looped?Math.max(pelvis.seamMm,kneeMotion?.seamMm??0,ankleMotion.seamMm):null,
      netTravel:delta.toArray(),peakPelvisEditMm:mm(maxShift),verticalEditMm:mm(vertical),reversedFrames:opposite,
      pelvisEditAccel:shifts.length?dynamics([shifts],hz,false,stride).peakAccel:0,
      peakPoseEditDeg:angle*degrees,rmsPoseEditDeg:Math.sqrt(edits/angles.length)*degrees});
    return {metrics:result,angles,body};
  } finally {a.stop();}
}
