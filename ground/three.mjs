// Rig adapter for Three. All fixed points live in the space of a real bone;
// a toe can roll independently of the ankle. Rows are in unwrapped world space.
import {Group,Vector3,Quaternion,AnimationMixer} from 'three';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {director} from './pose.mjs';
import {bindRig} from './rig.mjs';

const chains=['Thigh Shin Foot','Thigh Shin Foot','Arm Forearm Hand','Arm Forearm Hand'];
const side=i=>i%2?'R':'L';
const chainKey=(i,name)=>name+'_'+side(i);
const q=()=>new Quaternion(), v=()=>new Vector3();
const position=(b,p=v())=>p.setFromMatrixPosition(b.matrixWorld);
const rotation=b=>q().setFromRotationMatrix(b.matrixWorld).normalize();
const switchNames={heel:'Heel',ball:'Ball',sole:'Sole',palm:'Palm'};

// A skeleton clone shares only immutable geometry and texture data.
export function player(asset) {
  const scene=clone(asset.scene), root=new Group(), bones=new Map();
  root.add(scene);
  scene.traverse(b=>{
    if(b.isBone) bones.set((b.userData.name||b.name).replaceAll('.','_'),b);
    if(b.isSkinnedMesh) { b.frustumCulled=false; b.castShadow=b.receiveShadow=true; }
  });
  root.updateMatrixWorld(true);
  const joints=[...bones.values()], pelvis=bones.get('Pelvis');
  const limbs=chains.map((s,i)=>s.split(' ').map(name=>bones.get(chainKey(i,name))));
  const width=6+4*joints.length;
  // Reusable packed local poses. Position-only submission to a skinned model
  // is not sufficient: record and play actual joint rotations, including hands.
  function capture(target,f) {
    const k=f*width;
    root.position.toArray(target,k); pelvis.position.toArray(target,k+3);
    for (let j=0;j<joints.length;j++) joints[j].quaternion.toArray(target,k+6+4*j);
  }
  const other=q(), p=v();
  function apply(track,frame,lapShift) {
    const i=Math.floor(frame),t=frame-i, k=i*width, next=t===0?k:k+width;
    root.position.fromArray(track,k).lerp(p.fromArray(track,next),t);
    if(lapShift) root.position.add(lapShift);
    pelvis.position.fromArray(track,k+3).lerp(p.fromArray(track,next+3),t);
    for (let j=0;j<joints.length;j++) {
      const a=6+4*j;
      const r=joints[j].quaternion.fromArray(track,k+a).normalize();
      if(t!==0) r.slerp(other.fromArray(track,next+a).normalize(),t);
    }
    root.updateMatrixWorld(true);
  }
  function marker(spec,target=v()) {
    return target.copy(spec.local).applyMatrix4(bones.get(spec.bone).matrixWorld);
  }
  function seek(take,method,seconds) {
    const {move,frames,tracks,poses,stride,segments}=take;
    const cycle=seconds/take.duration;
    const lap=move.loop?Math.floor(cycle):0;
    const phase=Math.min(1,Math.max(0,cycle-lap)),frame=phase*frames;
    const offset=stride.clone().multiplyScalar(lap);
    apply(tracks[method],frame,offset);
    const i=Math.floor(frame),t=frame-i,a=poses[i],b=poses[Math.min(i+1,frames)];
    const travel=a.travel.clone().lerp(b.travel,t).add(offset);
    const contacts=[];
    for (const s of segments) {
      const l=frame<s.first && move.loop ? -1:0, local=frame-l*frames;
      if(local<s.first-1e-8 || local>s.last+1e-8) continue;
      contacts.push({id:s.id,name:s.name,position:marker(s),anchor:s.anchors[method].clone().addScaledVector(stride,lap+l)});
    }
    return {travel,contacts,aim:a.aim.clone().lerp(b.aim,t).normalize(),aimed:a.aimed,fire:a.fire+(b.fire-a.fire)*t};
  }
  return {scene,root,bones,joints,limbs,width,capture,apply,marker,seek,rig:bindRig(root,limbs)};
}

function pointSpec(actor,i,limb) {
  const kind=limb?.lock;
  if(!kind) return null;
  if(!(kind in switchNames)) throw Error('Unknown contact: '+kind);
  const name=chainKey(i,switchNames[kind]);
  if((kind==='heel'||kind==='ball') && !limb.marker) return {name,bone:name,local:v(),i};
  const end=actor.limbs[i][2];
  // Explicit authored offsets are converted ONCE per plant to a material
  // point. They cannot follow a moving target during an evaluated stance.
  let local;
  if(limb.marker) local=v().fromArray(limb.marker).applyQuaternion(rotation(end).invert());
  else if(kind==='palm') local=new Vector3(0,.078,0);
  else {
    const heel=position(actor.bones.get(chainKey(i,'Heel')));
    const ball=position(actor.bones.get(chainKey(i,'Ball')));
    local=heel.lerp(ball,.102/.217).sub(position(end)).applyQuaternion(rotation(end).invert());
  }
  return {name,bone:chainKey(i,i<2?'Foot':'Hand'),local,i};
}

function segmentList(poses,n,loop) {
  const segments=[];
  for(let i=0;i<4;i++) {
    const at=f=>poses[f].points[i];
    if(loop && at(0)?.name!==at(n)?.name) throw Error(`Unclosed support ${i}`);
    const runs=[];
    for(let f=0;f<=n;f++) {
      const point=at(f),prev=f>0?at(f-1):null;
      if(point && point.name===prev?.name) {runs.at(-1).last=f;continue;}
      if(point && prev) runs.at(-1).last=f;
      if(point) runs.push({...point,first:f,last:f,anchors:{}});
    }
    if(loop && runs.length>1 && at(0)) {
      const head=runs.shift(); runs.at(-1).last=n+head.last;
    }
    for(const run of runs) {
      run.id=`${run.name}:${run.first}`;
      segments.push(run);
      for(let f=run.first;f<=run.last;f++) {
        const tick=f>n?f-n:f;
        if(at(tick)?.name===run.name) poses[tick].points[i]=run;
        if(loop && tick===n && at(0)?.name===run.name) poses[0].points[i]=run;
      }
    }
  }
  return segments;
}

// A material point on the *incoming* edge at a rollover must be evaluated
// at the new pose, not copied from the preceding sample.
export function sample(asset,move,{density=1,travelFactor=1}={}) {
  const actor=player(asset), {duration,loop}=move;
  const keys=move.frames??Math.round(duration*60), frames=keys*density;
  const poses=[], raw=new Float64Array((frames+1)*actor.width);
  let author,mixer,clip;
  if(move.clip) {
    clip=asset.animations.find(c=>c.name===move.clip);
    mixer=new AnimationMixer(actor.scene); mixer.clipAction(clip).play();
  } else author=director(actor.bones);
  for(let f=0;f<=frames;f+=density) {
    const u=f/frames, pose=move.sample(u);
    if(clip) mixer.setTime((u%1)*clip.duration); else author(pose);
    const travel=v().fromArray(pose.travel).multiplyScalar(travelFactor);
    actor.root.position.copy(travel); actor.root.updateMatrixWorld(true);
    actor.capture(raw,f);
    const points=[...pose.feet,pose.hands?.[0],pose.hands?.[1]].map((limb,i)=>pointSpec(actor,i,limb));
    poses[f]={travel,points,aim:v().fromArray(pose.aim??[0,0,1]).normalize(),aimed:!!pose.aim,fire:pose.fire??0};
  }
  // Subdivide the SAME authored local rotations, not the pose generator.
  // A span is supported between two supported keys, never into a free edge.
  const to=new Quaternion();
  for(let f=0;f<frames && density>1;f+=density) {
    const a=poses[f],b=poses[f+density],k=f*actor.width,l=(f+density)*actor.width;
    const points=a.points.map((pt,i)=>b.points[i]?pt:null);
    for(let j=1;j<density;j++) {
      const t=j/density,o=(f+j)*actor.width;
      poses[f+j]={points:points.slice(),travel:a.travel.clone().lerp(b.travel,t),
        aim:a.aim.clone().lerp(b.aim,t),aimed:a.aimed,fire:a.fire+(b.fire-a.fire)*t};
      for(let d=0;d<6;d++) raw[o+d]=(1-t)*raw[k+d]+t*raw[l+d];
      for(let d=6;d<actor.width;d+=4) {
        Quaternion.slerpFlat(raw,o+d,raw,k+d,raw,l+d,t);
        to.fromArray(raw,o+d).normalize().toArray(raw,o+d);
      }
    }
  }
  const stride=poses[frames].travel.clone().sub(poses[0].travel);
  const segments=segmentList(poses,frames,loop);
  const rows=new Float64Array((frames+1)*4*32);
  for(let f=0;f<=frames;f++) {
    actor.apply(raw,f);
    for (let i=0;i<4;i++) {
      const r=(f*4+i)*32;
      actor.rig.pose(rows,r,i);
      const point=poses[f].points[i];
      if(!point) continue;
      const prev=f?poses[f-1].points[i]:loop?poses[frames-1].points[i]:null;
      actor.marker(point).toArray(rows,r+9);rows[r+12]=1;
      actor.marker(prev??point).toArray(rows,r+13);
      // An angled foot cannot put two markers on one plane at transfer
      // without changing its orientation. Split the signed vertical error.
      if(prev && prev!==point) rows[r+16]=(rows[r+10]-rows[r+14])*.5;
    }
  }
  return {actor,move,duration,frames,keys,density,travelFactor,stride,poses,segments,tracks:{raw},rows};
}

// Convert world target directions to local rotations. The distal orientation
// stays fixed in WORLD; the relative toe animation is not rewritten.
export function bake(take,solution) {
  const {actor,tracks,frames}=take, data=new Float64Array(tracks.raw.length);
  for(let f=0;f<=frames;f++) {
    actor.apply(tracks.raw,f);
    actor.rig.apply(solution,f);
    actor.capture(data,f);
  }
  return data;
}
