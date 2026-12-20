// Three-specific offline contact solve for rigs that cannot be expressed as
// two rigid links with a fixed ankle offset. Everything here is measured on
// the input clone. No asset IDs, take names, timing tables or rig metadata.
import {AnimationClip,AnimationMixer,LoopOnce,Quaternion,QuaternionKeyframeTrack,VectorKeyframeTrack,Vector3} from 'three';
import {identify} from './anatomy.mjs';

const position=node=>new Vector3().setFromMatrixPosition(node.matrixWorld);
const direction=(a,b)=>new Vector3().subVectors(a,b).normalize();
const flat=v=>v.setY(0);
const angle=(a,b)=>new Quaternion().setFromUnitVectors(a,b);
const wrap=(i,n)=>(i%n+n)%n;
const smooth=t=>t*t*(3-2*t);
const median=a=>a.sort((a,b)=>a-b)[a.length>>1];

function stretch(track) {
  if(!track.name.endsWith('.scale')) return false;
  const v=track.values;
  for(let i=0;i<v.length;i+=3) if(Math.max(Math.abs(v[i]-v[i+1]),Math.abs(v[i]-v[i+2]))>1e-4*v[i]) return true;
  return false;
}

// Partition by the skeleton tree, not mesh: a jacket and body can reference
// the same bones, while high and low detail armatures can share one take.
function discover(actor,clip) {
  const meshes=[],groups=new Map(),scales=new Set(clip.tracks.filter(stretch).map(t=>t.name.slice(0,-6)));
  actor.traverse(node=>{
    if(node.isSkinnedMesh) meshes.push(node);
    if(!node.isBone) return;
    const id=identify(node);
    if(!id.side || !['foot','shin'].includes(id.role)) return;
    let tree=node;
    while(tree.parent.isBone) tree=tree.parent;
    if(!groups.has(tree)) groups.set(tree,[[],[]]);
    groups.get(tree)[id.side==='r'?1:0].push({...id,node});
  });
  const pairs=[];
  for(const sides of groups.values()) {
    const pair=[];
    for(const side of sides) {
      const feet=side.filter(b=>b.role==='foot'),shins=side.filter(b=>b.role==='shin');
      if(!feet.length && shins.length===1 && shins[0].token==='leg' && !shins[0].node.children.length) {
        const hip=shins[0].node;
        if(!meshes.some(m=>m.skeleton.bones.includes(hip))) return;
        pair.push({hip,foot:hip,single:true});
        continue;
      }
      if(feet.length!==1) return;
      const foot=feet[0].node;
      const connected=shins.find(b=>b.node===foot.parent && !/^(mch|ik|ctrl)[_-]/i.test(b.node.name));
      const knees=connected?[connected]:shins.filter(b=>['lowerleg','calf','shin','knee'].includes(b.token));
      if(knees.length!==1) return;
      const knee=knees[0].node,hip=knee.parent;
      if(!hip?.isBone || identify(hip).token==='knee') return;
      const detached=!connected;
      if(detached && !clip.tracks.some(t=>t.name===foot.name+'.position')) return;
      // Prefer a deforming ball/toe, not a same-position mechanism helper.
      const tips=foot.children.filter(c=>c.isBone && ['toe','ball'].includes(identify(c).role) && !/^(mch|ik|ctrl)[-_]/i.test(c.name));
      if(tips.length>1 || foot.children.some(c=>identify(c).role==='heel')) return;
      const flexible=[hip,knee,foot,...tips].some(b=>scales.has(b.name));
      if(!detached && !flexible) {
        if(tips.length || !meshes.some(m=>m.skeleton.bones.includes(foot))) return;
        const upper=identify(hip);
        if(upper.role!=='thigh' && !(upper.token==='leg' && connected.token==='lowerleg')) return;
      }
      pair.push({hip,knee,foot,tip:tips[0],detached,flexible});
    }
    const [a,b]=pair;
    if(a.hip===b.hip || a.hip.parent!==b.hip.parent || a.single!==b.single || a.detached!==b.detached || !!a.tip!==!!b.tip) return;
    pairs.push(pair);
  }
  if(!pairs.length || !meshes.length && !pairs[0][0].detached) return;
  return {legs:pairs.flat(),meshes};
}

// A ball bone sits inside a deforming shoe. Estimate the underside of the
// pad from a local neighbourhood, rather than pinning its internal joint.
function toePad(tip,meshes) {
  const center=position(tip),near=[],v=new Vector3();
  for(const mesh of meshes) {
    const id=mesh.skeleton.bones.indexOf(tip);
    if(id<0) continue;
    const {skinIndex:index,skinWeight:weight}=mesh.geometry.attributes;
    for(let i=0;i<index.count;i++) {
      if(index.getX(i)!==id || weight.getX(i)<.5) continue;
      mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld);
      if(v.y>=center.y) continue;
      const d=v.distanceToSquared(center);
      if(near.length===6 && d>=near[5].d) continue;
      near.push({point:v.clone(),d});
      near.sort((a,b)=>a.d-b.d);
      if(near.length>6) near.pop();
    }
  }
  if(!near.length) return;
  return tip.worldToLocal(near.reduce((s,v)=>s.add(v.point),new Vector3()).divideScalar(near.length));
}

// Look for a load-bearing sole in a low pose. Use only rigidly attached
// vertices, and keep the *same* material points throughout the cycle.
function sole(leg,meshes,forward) {
  const {foot,single}=leg,origin=position(foot),sample=new Vector3();
  let low=Infinity;
  const points=[];
  for(const mesh of meshes) {
    const index=mesh.skeleton.bones.indexOf(foot);
    if(index<0) continue;
    const {skinIndex:ids,skinWeight:w}=mesh.geometry.attributes;
    for(let i=0;i<ids.count;i++) {
      let load=0;
      for(let j=0;j<4;j++) if(ids.getComponent(i,j)===index) load+=w.getComponent(i,j);
      if(load<.9) continue;
      mesh.getVertexPosition(i,sample).applyMatrix4(mesh.matrixWorld);
      low=Math.min(low,sample.y);
      points.push(sample.clone());
    }
  }
  const depth=origin.y-low;
  if(!(depth>1e-4)) return false;
  const base=points.filter(p=>p.y<=low+.01*depth);
  const local=p=>foot.worldToLocal(p);
  if(single) {
    // A leg with no knee or ankle rolls as one rigid body. Find the rear
    // edge and the widest forefoot section of its flat sole, in rig space.
    const side=new Vector3(forward.z,0,-forward.x);
    const front=base.filter(p=>p.dot(forward)>origin.dot(forward));
    const back=base.filter(p=>p.dot(forward)<origin.dot(forward));
    if(!front.length || !back.length) return false;
    const rear=Math.min(...back.map(p=>p.dot(forward)));
    const width=Math.max(...front.map(p=>Math.abs(p.dot(side)-origin.dot(side))));
    const center=bank=>local(bank.reduce((p,b)=>p.add(b),new Vector3()).divideScalar(bank.length));
    leg.heel=center(back.filter(p=>p.dot(forward)<rear+.01*depth));
    leg.ball=center(front.filter(p=>Math.abs(p.dot(side)-origin.dot(side))>width-.02*depth));
    leg.length=depth;
  } else {
    const center=base.reduce((p,b)=>p.add(b),new Vector3()).divideScalar(base.length);
    // Large rocker/robot feet use the lowest material point as a third
    // link. Short rigid boots can seat the entire sole at the low attitude.
    if(center.distanceTo(origin)>.33*leg.length) leg.offset=local(center);
    else {
      leg.seat=foot.getWorldQuaternion(new Quaternion());
      leg.clearance=depth;
    }
  }
  return true;
}

function contact({tip,foot,offset}) {
  const node=tip??foot;
  return offset?offset.clone().applyMatrix4(node.matrixWorld):position(node);
}

function observe(leg) {
  const {hip,knee,foot,single}=leg;
  const h=position(hip),e=position(foot);
  const p=contact(leg);
  if(single) {
    const rear=leg.heel.clone().applyMatrix4(foot.matrixWorld),front=leg.ball.clone().applyMatrix4(foot.matrixWorld);
    const pivot=rear.y<=front.y?'rear':'front';
    return {h,e,p:pivot==='rear'?rear:front,rear,front,pivot};
  }
  return {h,k:position(knee),e,p};
}

// The pelvis may be yawed at the first key. Fit the major excursion axis
// over the whole cycle instead of applying that yaw to every step.
function heading(legs,forward,n) {
  let xx=0,xz=0,zz=0;
  for(const {poses} of legs) {
    const center=new Vector3();
    for(let i=0;i<n;i++) center.add(poses[i].p);
    center.divideScalar(n);
    for(let i=0;i<n;i++) {
      const x=poses[i].p.x-center.x,z=poses[i].p.z-center.z;
      xx+=x*x;xz+=x*z;zz+=z*z;
    }
  }
  const yaw=.5*Math.atan2(2*xz,zz-xx);
  const axis=new Vector3(Math.sin(yaw),0,Math.cos(yaw));
  return forward.dot(axis)<0?axis.negate():axis;
}

// Fit the low, rearward stroke, not the instantaneous velocity of the hip.
// Both feet must give evidence for the same travel. All intervals are on a
// ring, including a stance that straddles the last/first exported key.
function stroke(leg,forward,authored,n) {
  const {poses,length,single}=leg;
  const heights=poses.map(q=>q.p.y),low=Math.min(...heights),range=Math.max(...heights)-low;
  if(range<.015*length || Math.abs(low)>.3*length) return;
  const limit=low+Math.min((single?.46:leg.seat?.075:.095)*length,range*(single?.42:leg.seat?.26:.22));
  const active=new Uint8Array(n);
  const half=Math.max(1,Math.round(n*.025));
  for(let i=0;i<n;i++) {
    const key=poses[i].pivot??'p';
    const prev=poses[wrap(i-half,n)][key],next=poses[(i+half)%n][key];
    if(heights[i]<=limit && (authored || prev.dot(forward)>next.dot(forward))) active[i]=1;
  }
  // Find the longest coherent support. A second low during forward swing
  // is not a second contact. Refuse a full-cycle slide or a static foot.
  let start=-1,size=0;
  for(let i=0;i<n;i++) if(active[i] && !active[wrap(i-1,n)]) {
    let k=1;
    while(k<n && active[(i+k)%n]) k++;
    if(k>size) {start=i;size=k;}
  }
  if(size<Math.max(3,n*.055) || size>.76*n) return;
  const speeds=[];
  for(let j=0;j<size-1;j++) {
    const i=(start+j)%n,key=poses[i].pivot??'p';
    speeds.push((poses[i].p.dot(forward)-poses[i+1][key].dot(forward))*n);
  }
  leg.start=start;leg.size=size;
  return median(speeds);
}

function schedule(leg,n,shift,stride,blend) {
  const {start,size,poses}=leg;
  const lo=new Vector3(Infinity,0,Infinity),hi=new Vector3(-Infinity,0,-Infinity);
  // Unwrap the material trajectory. At a heel/ball handoff, reference
  // the incoming pivot in this pose before continuing on the new one.
  const transfer=new Vector3();
  for(let j=0;j<size;j++) {
    const i=(start+j)%n,q=poses[i];
    const previous=poses[wrap(i-1,n)].pivot;
    if(j && previous && previous!==q.pivot) transfer.add(q.p).sub(q[previous]);
    q.transfer=transfer.clone();
    const p=q.p.clone().sub(transfer).addScaledVector(shift,i/n).addScaledVector(stride,Math.floor((start+j)/n));
    lo.min(p);hi.max(p);
  }
  const anchor=flat(lo.lerp(hi,.5));
  if(leg.offset && !leg.tip) {
    // Intersect horizontal reach discs before spending a long shoe's roll.
    // The nearest midrange anchor alone can force the lever straight and
    // lift the toe well before the end of stance.
    for(let j=0;j<size;j++) {
      const i=(start+j)%n,{h,p,e}=poses[i];
      const radius=h.distanceTo(e)+p.distanceTo(e)-.02*leg.length;
      const span=Math.sqrt(Math.max(0,radius*radius-(h.y-p.y)**2));
      const center=flat(h.clone().addScaledVector(shift,i/n).addScaledVector(stride,Math.floor((start+j)/n)));
      const distance=anchor.distanceTo(center);
      if(distance>span) anchor.lerp(center,1-span/distance);
    }
  }
  const fade=Math.min(leg.offset && !leg.tip?blend*2:blend,(n-size+1)/2);
  for(let i=0;i<=n;i++) {
    const j=wrap(i-start,n),distance=j<size?0:Math.min(j-size+1,n-j);
    const q=poses[i];
    q.plant=!distance;
    q.weight=distance?(distance<fade?smooth(1-distance/fade):0):1;
    const at=start+(j>size-1+(n-size+1)/2?j-n:j);
    const lap=Math.round((at-i)/n);
    const end=j<size?j:at<start?0:size-1;
    const edge=poses[(start+end)%n];
    if(edge.pivot && !q.plant) q.p=q[edge.pivot];
    q.delta=flat(anchor.clone().add(edge.transfer).sub(q.p).addScaledVector(shift,-i/n).addScaledVector(stride,-lap));
    if(distance && q.weight) {
      // Carry only the boundary edit into swing. Extrapolating the plant
      // through the whole fade arrests a fast-moving foot after release.
      const held=flat(anchor.clone().add(edge.transfer).sub(edge.p)
        .addScaledVector(shift,-((start+end)%n)/n).addScaledVector(stride,-Math.floor((start+end)/n)));
      q.delta.lerp(held,smooth(Math.min(1,1.8*distance/fade)));
    }
    q.delta.multiplyScalar(q.weight);
  }
}

// The knee's offset from a straight leg is proportional to the square root
// of spare reach. Abruptly clamping reach therefore makes a visible knee pop.
// Smooth the bend itself around the ring, then recover the necessary vertical
// displacement. Neither the horizontal constraint nor the root path changes.
function softenExtension(leg,n,hz) {
  if(leg.single || leg.offset && !leg.tip) return;
  const {poses}=leg,radius=Math.min(Math.floor(n*.1),Math.round(.075*hz));
  if(radius<2) return;
  const bend=new Float64Array(n);
  for(let i=0;i<n;i++) {
    const {h,k,e,delta,weight}=poses[i];
    const a=h.distanceTo(k),b=k.distanceTo(e);
    const y=leg.seat?e.y+(leg.clearance-e.y)*weight:e.y;
    const d2=(h.x-e.x-delta.x)**2+(h.y-y)**2+(h.z-e.z-delta.z)**2;
    const along=a*a-b*b+d2;
    bend[i]=Math.sqrt(Math.max(0,a*a-along*along/(4*Math.max(d2,1e-12))));
  }
  for(let i=0;i<=n;i++) {
    const q=poses[i],{h,k,e,weight,delta}=q;
    if(!weight) continue;
    const a=h.distanceTo(k),b=k.distanceTo(e);
    const horizontal=(h.x-e.x-delta.x)**2+(h.z-e.z-delta.z)**2;
    const y=leg.seat?e.y+(leg.clearance-e.y)*weight:e.y;
    const d=Math.hypot(h.y-y,Math.sqrt(horizontal));
    const near=smooth(Math.max(0,Math.min(1,(d/(a+b)-.8)/.15)));
    if(!near || y>h.y) continue;
    let sum=0;
    for(let j=1-radius;j<radius;j++) sum+=(radius-Math.abs(j))*bend[wrap(i+j,n)];
    const axis=direction(e,h),pole=k.clone().sub(h);
    const authored=pole.addScaledVector(axis,-pole.dot(axis)).length();
    const flex=Math.min(a,b,authored+(sum/(radius*radius)-authored)*weight);
    const length=Math.sqrt(a*a-flex*flex)+Math.sqrt(b*b-flex*flex);
    const height=h.y-Math.sqrt(Math.max(0,length*length-horizontal));
    q.height=y+(height-y)*near;
  }
}

// Rotate a link in its parent's metric. This matters for positive animated
// squash and stretch: a world-space angle is not a local angle under shear.
function swing(node,from,to) {
  const parent=node.parent;
  const a=parent.worldToLocal(from.clone()).sub(node.position).normalize();
  const b=parent.worldToLocal(to.clone()).sub(node.position).normalize();
  node.quaternion.premultiply(angle(a,b)).normalize();
  node.updateMatrixWorld(true);
}

// Project an ankle target onto the two-link reach sphere. For a long shoe,
// first pivot about the material contact: choose the nearest feasible foot
// direction on the cone formed by the leg and the distal lever.
function place(leg,q) {
  const {hip,knee,foot,seat,offset,single,detached,flexible}=leg;
  const {h,k,e,p,delta,weight}=q;
  const goal=p.clone().add(delta);
  if(single) {
    const rise=p.distanceToSquared(h)-(goal.x-h.x)**2-(goal.z-h.z)**2;
    goal.y=h.y-Math.sqrt(Math.max(0,rise));
    swing(hip,p,goal);
    return;
  }
  const a=h.distanceTo(k),b=k.distanceTo(e),reach=a+b;
  const desired=foot.getWorldQuaternion(new Quaternion());
  if(seat) desired.slerp(seat,weight);
  const target=e.clone().add(delta);
  if(q.height!==undefined) target.y=q.height;
  else if(seat) target.y+=(leg.clearance-e.y)*weight;
  if(offset && !leg.tip) {
    // Retain the authored knee opening, even where the requested ankle
    // would be reachable with a deeper bend. Otherwise long rocker feet
    // repeatedly pull straight knees into flexion at contact switches.
    const pole=goal.clone().sub(h),d=pole.length(),r=p.distanceTo(e);
    pole.normalize();
    const c=Math.max(-1,Math.min(1,(d*d+r*r-h.distanceToSquared(e))/(2*d*r)));
    const old=direction(p,e),next=old.clone().addScaledVector(pole,-old.dot(pole)).normalize()
      .multiplyScalar(Math.sqrt(1-c*c)).addScaledVector(pole,c);
    target.copy(goal).addScaledVector(next,-r);
    desired.premultiply(angle(old,next));
  }
  const horizontal=(target.x-h.x)**2+(target.z-h.z)**2;
  if(target.distanceTo(h)>reach) target.y=h.y-Math.sqrt(Math.max(0,reach*reach-horizontal));
  const axis=direction(target,h),d=Math.max(1e-8,target.distanceTo(h));
  const along=(a*a-b*b+d*d)/(2*d);
  // Transport the authored pole with the axis. Projecting the old knee
  // straight onto a new axis flips the bend when the ankle crosses it.
  const oldAxis=direction(e,h),bend=k.clone().sub(h);
  bend.addScaledVector(oldAxis,-bend.dot(oldAxis)).normalize().applyQuaternion(angle(oldAxis,axis));
  const mid=h.clone().addScaledVector(axis,along).addScaledVector(bend,Math.sqrt(Math.max(0,a*a-along*along)));
  // Independent IK controllers still have visible upper and lower bones.
  // Swing both, carrying the original shin-to-effector vector with the hip.
  const virtual=detached?hip.worldToLocal(e.clone()):null;
  swing(hip,k,mid);
  swing(knee,detached?hip.localToWorld(virtual):position(foot),target);
  if(detached) foot.position.copy(foot.parent.worldToLocal(target.clone()));
  else foot.quaternion.copy(foot.parent.getWorldQuaternion(new Quaternion()).invert().multiply(desired)).normalize();
  foot.updateMatrixWorld(true);
  if(flexible) {
    // The ball has its own animated scale. Resolve residual XZ in the
    // transformed hip frame, not by overwriting bone lengths or scale keys.
    for(let i=0;i<4;i++) {
      const tip=contact(leg),wanted=tip.clone();
      wanted.x=goal.x;wanted.z=goal.z;
      if(wanted.distanceToSquared(tip)<1e-12) break;
      swing(hip,tip,wanted);
    }
  }
}

// Deliberately narrow mode: level, cyclic locomotion only. Explicit path,
// velocity and contact edits belong to the calibrated Rust solver.
export function surfaceBake(root,clip,options) {
  if(Object.keys(options).some(k=>options[k]!==undefined && !['repair','hz','looped','grounded','preserveRoll','speed'].includes(k)) ||
      options.preserveRoll!==undefined && options.preserveRoll!==false ||
      options.looped!==undefined && options.looped!==true ||
      options.grounded!==undefined && options.grounded!==true ||
      options.speed!==undefined && !Number.isFinite(options.speed)) return;
  const found=discover(root.children[0],clip);
  if(!found) return;
  const {legs,meshes}=found,n=Math.round(clip.duration*(options.hz??240));
  if(!(n>=8 && n<8192) || legs.length>8) return;
  const mixer=new AnimationMixer(root),action=mixer.clipAction(clip);
  action.setLoop(LoopOnce,1);action.clampWhenFinished=true;action.play();
  const seek=i=>{action.paused=false;mixer.setTime(i/n*clip.duration);root.updateMatrixWorld(true);};
  const keys=new Map(),frames=n+1,times=new Float32Array(frames);
  const track=(node,key)=>{
    const name=node.name+'.'+key;
    if(keys.has(name)) throw Error(`Ambiguous joint: ${node.name}`);
    const size=key==='position'?3:4;
    keys.set(name,{node,key,size,initial:node[key].clone(),values:new Float32Array(frames*size)});
  };
  for(const leg of legs) {
    track(leg.hip,'quaternion');
    if(!leg.single) track(leg.knee,'quaternion');
    if(!leg.single) track(leg.foot,leg.detached?'position':'quaternion');
    leg.poses=[];leg.low=Infinity;
  }
  const restore=i=>{for(const {node,key,size,values} of keys.values()) node[key].fromArray(values,i*size);};
  const capture=i=>{for(const {node,key,size,values} of keys.values()) node[key].toArray(values,i*size);};
  const carrier=legs[0].hip.parent;
  try {
    root.updateMatrixWorld(true);
    let forward=flat(position(legs[0].hip).sub(position(legs[1].hip))).cross(new Vector3(0,1,0)).normalize();
    for(const leg of legs) {
      if(leg.single) {if(!sole(leg,meshes,forward)) return;}
      else leg.length=position(leg.knee).distanceTo(position(leg.hip))+position(leg.foot).distanceTo(position(leg.knee));
    }
    seek(0);
    const first=position(carrier);
    for(let i=0;i<=n;i++) {
      seek(i);times[i]=i/n*clip.duration;
      capture(i);
      for(const leg of legs) {
        for(let node=leg.foot;node;node=node.parent) if(!node.matrixAutoUpdate || Math.min(node.scale.x,node.scale.y,node.scale.z)<=0) return;
        const y=(leg.tip??leg.foot).matrixWorld.elements[13];
        if(y<leg.low) {leg.low=y;leg.at=i;}
      }
    }
    const travel=position(carrier).sub(first),authored=travel.length()>.01;
    if(authored) forward.copy(flat(travel.clone())).normalize();
    for(const leg of legs) if(!leg.detached && !leg.single) {
      seek(leg.at);
      if(leg.tip) leg.offset=toePad(leg.tip,meshes);
      else if(!sole(leg,meshes,forward)) return;
    }
    for(let i=0;i<=n;i++) {
      seek(i);
      for(const leg of legs) leg.poses.push(observe(leg));
    }
    if(!authored && !legs[0].single) forward=heading(legs,forward,n);
    const speeds=[];
    for(const leg of legs) {
      const {poses,length}=leg;
      if(poses[n].p.clone().sub(poses[0].p).sub(travel).length()>.05*length) return;
      const speed=stroke(leg,forward,authored,n);
      if(speed===undefined || !authored && speed<.25*length) return;
      speeds.push(speed);
    }
    if(!authored && Math.max(...speeds)>2*Math.min(...speeds)) return;
    const provided=options.speed!==undefined;
    const stride=provided?new Vector3(0,0,options.speed*clip.duration):
      authored?travel:forward.multiplyScalar(speeds.reduce((x,y)=>x+y,0)/speeds.length);
    const shift=stride.clone().sub(travel),path=new Float32Array(frames*3);
    const solution=new Float64Array(frames*legs.length*32),spans=[];
    for(const leg of legs) {
      schedule(leg,n,shift,stride,Math.min(n*.16,.13*n/clip.duration));
      softenExtension(leg,n,n/clip.duration);
    }
    const active=[];
    for(let i=0;i<=n;i++) {
      seek(i);restore(i);root.updateMatrixWorld(true);
      const move=shift.clone().multiplyScalar(i/n);move.toArray(path,3*i);
      for(let chain=0;chain<legs.length;chain++) {
        const leg=legs[chain],q=leg.poses[i],r=(i*legs.length+chain)*32;
        const put=(v,k)=>v.clone().add(move).toArray(solution,r+k);
        put(q.h,0);put(q.k??q.h,3);put(q.e,6);put(q.p,9);put(q.p,13);
        solution[r+12]=+q.plant;solution[r+16]=q.p.y;solution[r+30]=q.weight;
        q.delta.toArray(solution,r+26);
        if(q.plant) {
          if(!active[chain]) spans.push(active[chain]={chain,first:i,last:i});
          else active[chain].last=i;
        } else active[chain]=null;
        const local=leg.single && leg.foot.worldToLocal(q.p.clone());
        if(q.weight) place(leg,q);
        put(position(leg.knee??leg.hip),20);put(position(leg.foot),23);
        const actual=leg.single?local.applyMatrix4(leg.foot.matrixWorld):contact(leg);
        const err=flat(actual.sub(q.p).sub(q.delta)).length();
        solution[r+29]=err;solution[r+31]=+(err>1e-4);
      }
      capture(i);
    }
    const carrierTrack=new VectorKeyframeTrack('.position',times,path);
    const tracks=clip.tracks.filter(t=>!keys.has(t.name));
    tracks.push(carrierTrack);
    for(const [name,{size,values}] of keys) {
      const Track=size===3?VectorKeyframeTrack:QuaternionKeyframeTrack;
      tracks.push(new Track(name,times,values));
    }
    const chains=legs.map(({hip,knee,foot,single})=>single?[hip.name]:[hip.name,knee.name,foot.name]);
    return {root,stride,solution,rawClip:new AnimationClip(clip.name,clip.duration,[...clip.tracks,carrierTrack.clone()]),
      clip:new AnimationClip(clip.name+' / Ground',clip.duration,tracks),
      detection:{chains,frames,looped:true,travel:provided?'provided':authored?'authored':'estimated',spans,method:'plant',adapter:'surface',refusal:null}};
  } finally {
    mixer.stopAllAction();
    for(const {node,key,initial} of keys.values()) node[key].copy(initial);
    root.updateMatrixWorld(true);
  }
}
