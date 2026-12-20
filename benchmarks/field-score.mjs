import {AnimationMixer,LoopOnce,Vector3} from 'three';
import {clone} from 'three/addons/utils/SkeletonUtils.js';

// The untreated branch has its own hierarchy + mixer. It never uses the
// library's rawClip, output skeleton, support flags, or inferred target poses.
function player(root,clip) {
  const mix=new AnimationMixer(root),action=mix.clipAction(clip);
  action.setLoop(LoopOnce,1);action.clampWhenFinished=true;action.play();
  const meshes=[];
  root.traverse(o=>{if(o.isSkinnedMesh) meshes.push(o);});
  function seek(u) {
    // AnimationMixer pauses a LoopOnce at the final key; the next window
    // (or a travelling seam) may seek back to an earlier time.
    action.paused=false;
    mix.setTime(clip.duration*u);root.updateMatrixWorld(true);
  }
  return {root,meshes,seek,duration:clip.duration,stop:()=>mix.stopAllAction()};
}

// Among vertices dominated by this foot, take the nearest to the projected
// marker within 15 mm of the lowest skin. Select on the source ONCE.
function sole(meshes,marker,distalOnly) {
  const ref=marker.getWorldPosition(new Vector3()),p=new Vector3();
  const candidates=[];
  let min=Infinity;
  for(const [index,mesh] of meshes.entries()) {
    const {skinIndex,skinWeight}=mesh.geometry.attributes;
    const bones=mesh.skeleton.bones;
    for(let i=0;i<skinIndex.count;i++) {
      let weight=0;
      for(let j=0;j<4;j++) {
        const bone=bones[skinIndex.getComponent(i,j)];
        // At a toe, the parent is the foot. At an ankle it is the shin.
        if(bone===marker || !distalOnly && bone===marker.parent) weight+=skinWeight.getComponent(i,j);
      }
      if(weight<.5) continue;
      mesh.getVertexPosition(i,p).applyMatrix4(mesh.matrixWorld);
      min=Math.min(min,p.y);
      candidates.push({index,i,y:p.y,d:(p.x-ref.x)**2+(p.z-ref.z)**2});
    }
  }
  let best;
  for(const c of candidates) if(c.y<=min+.015 && (!best || c.d<best.d)) best=c;
  if(!best) throw Error(`No skinned sole for ${marker.name}`);
  return {mesh:best.index,vertex:best.i};
}

export function diameter(points) {
  let peak=0;
  for(let i=0;i<points.length;i++) for(let j=0;j<i;j++) {
    const p=points[i],q=points[j];
    peak=Math.max(peak,(p.x-q.x)**2+(p.z-q.z)**2);
  }
  return 1000*Math.sqrt(peak);
}

function traceSkin(actor,window,probe,step,path,joints) {
  const marker=joints && actor.root.getObjectByName(window.marker),mesh=actor.meshes[probe.mesh];
  const skin=[],offset=new Vector3();
  // Include exact edges and both sides of any wrap, including unequal
  // endpoints. More than one sample per correction interval where possible.
  for(let lap=Math.floor(window.from);lap<window.to;lap++) {
    const a=Math.max(0,window.from-lap),b=Math.min(1,window.to-lap);
    const count=Math.ceil((b-a)*Math.round(actor.duration*240)*2);
    for(let f=0;f<=count;f++) {
      const u=a+(b-a)*f/count;
      actor.seek(u);
      offset.copy(step).multiplyScalar(lap);
      if(path) offset.addScaledVector(path,u);
      if(joints) joints.push(marker.getWorldPosition(new Vector3()).add(offset));
      skin.push(mesh.getVertexPosition(probe.vertex,new Vector3()).applyMatrix4(mesh.matrixWorld).add(offset));
    }
  }
  if(!skin.length || !Number.isFinite(skin[0].y)) throw Error('Empty or nonfinite replay');
  return skin;
}

function measure(actor,window,probe,step,path) {
  const joints=[],skin=traceSkin(actor,window,probe,step,path,joints);
  const ys=skin.map(p=>p.y*1000);
  return {mm:diameter(joints),skinMm:diameter(skin),minY:Math.min(...ys),maxY:Math.max(...ys),skin};
}

export function reference(scene,clip,carrier,windows) {
  const actor=player(clone(scene),clip),hip=actor.root.getObjectByName(carrier);
  const delta=new Vector3();
  actor.seek(0);hip.getWorldPosition(delta).negate();
  actor.seek(1);delta.add(hip.getWorldPosition(new Vector3()));
  const probes=windows.map(w=>{
    actor.seek(((w.from+w.to)/2)%1);
    return sole(actor.meshes,actor.root.getObjectByName(w.marker),w.distalOnly);
  });
  return {actor,windows,delta,probes};
}

// Continuous clips with travel already baked. Sample the original performance
// only once, then measure each candidate independently at those same vertices.
export function compareSkin({actor,windows,probes,delta}) {
  const original=windows.map((w,i)=>traceSkin(actor,w,probes[i],delta));
  actor.stop();
  return ({root,clip})=>{
    if(clip.duration!==actor.duration) throw Error('Expected the same animation clock');
    const play=player(root,clip);
    try {
      return windows.map((w,i)=>{
        const skin=traceSkin(play,w,probes[i],delta);
        const surfaceMm=diameter(skin);
        for(let j=0;j<skin.length;j++) skin[j].sub(original[i][j]);
        const recoveryMm=diameter(skin);
        if(!Number.isFinite(surfaceMm+recoveryMm)) throw Error('Invalid skin comparison');
        return {...probes[i],surfaceMm,recoveryMm};
      });
    } finally {
      play.stop();
      root.updateMatrixWorld(true);
    }
  };
}

export function score(ref,result,step,trace) {
  const path=step.clone().sub(ref.delta);
  const actor=result && player(result.root,result.clip);
  const peaks=ref.windows.map((w,i)=>{
    const probe=ref.probes[i];
    const raw=measure(ref.actor,w,probe,step,path);
    const fixed=actor && measure(actor,w,probe,step,null);
    if(trace) trace(i,raw.skin,fixed?.skin);
    return {...probe,rawMm:raw.mm,rawSkinMm:raw.skinMm,rawHeight:[raw.minY,raw.maxY],
      fixedMm:fixed?.mm??null,fixedSkinMm:fixed?.skinMm??null,fixedHeight:fixed?[fixed.minY,fixed.maxY]:null};
  });
  actor?.stop();
  const fields={};
  for(const k of ['rawMm','rawSkinMm','fixedMm','fixedSkinMm']) {
    fields[k]=peaks[0][k]===null?null:Math.max(...peaks.map(p=>p[k]));
    if(fields[k]!==null && !Number.isFinite(fields[k])) throw Error('Invalid comparison: '+k);
  }
  return {...fields,peaks};
}
