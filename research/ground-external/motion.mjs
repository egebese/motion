import {createHash} from 'node:crypto';
import {AnimationClip,AnimationMixer,Group,LoopOnce,Quaternion,QuaternionKeyframeTrack,Vector3,VectorKeyframeTrack} from 'three';
import {BVHLoader} from 'three/addons/loaders/BVHLoader.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {identify} from '../../ground/anatomy.mjs';

const sides=['Left','Right'];
const pos=node=>new Vector3().setFromMatrixPosition(node.matrixWorld);
const rotation=node=>node.getWorldQuaternion(new Quaternion());
export const hash=data=>createHash('sha256').update(data).digest('hex');

function rig(root,legs) {
  root.updateMatrixWorld(true);
  const hips=legs[0][0]?.parent;
  if(!hips?.parent || hips!==legs[1][0]?.parent) throw Error('Expected a common pelvis');
  const names=new Map();
  root.traverse(node=>names.set(node.name,(names.get(node.name)??0)+1));
  let length=0;
  for(const leg of legs) {
    if(!leg[1] || !leg[2] || leg.some((b,i)=>!b.name || names.get(b.name)!==1 || i && b.parent!==leg[i-1]))
      throw Error('Expected unambiguous direct leg chains');
    length+=pos(leg[0]).distanceTo(pos(leg[1]))+pos(leg[1]).distanceTo(pos(leg[2]));
  }
  if(!hips.name || names.get(hips.name)!==1 || !(length>0 && Number.isFinite(length))) throw Error('Invalid pelvis or leg length');
  return {hips,legs,length:length/2,names:{hips:hips.name,legs:legs.map(leg=>leg.map(b=>b.name))}};
}

// Keep motion channels intact, including non-root position keys. Slice before
// BVHLoader builds its per-joint frame objects, not by clipping playback time.
export function readMotion(bytes,asset) {
  const lines=bytes.toString('utf8').trim().split(/\r?\n/);
  const motion=lines.findIndex(x=>x.trim()==='MOTION');
  const total=Number(/^Frames:\s*(\d+)\s*$/.exec(lines[motion+1]?.trim())?.[1]);
  const dt=Number(/^Frame Time:\s*(\S+)\s*$/.exec(lines[motion+2]?.trim())?.[1]);
  if(motion<1 || total!==lines.length-motion-3 || !(dt>0 && dt<.1)) throw Error('Invalid BVH clock or row count');
  const lo=asset.startFrame??0,hi=asset.stopFrame??total;
  if(!Number.isInteger(lo) || !Number.isInteger(hi) || lo<0 || hi>total || hi-lo<8) throw Error('Invalid source cut');
  const count=Math.min(hi-lo,Math.round(5/dt)+1),first=lo+Math.floor((hi-lo-count)/2);
  const excerpt=lines.slice(motion+3+first,motion+3+first+count);
  const header=lines.slice(0,motion+3);
  header[motion+1]=`Frames: ${count}`;
  const {skeleton,clip}=new BVHLoader().parse(header.concat(excerpt).join('\n'));
  const scale=asset.metresPerUnit;
  if(!(scale>0 && Number.isFinite(scale)) || asset.animationIndex!==0 || !clip.validate()) throw Error('Invalid animated BVH or units');
  for(const bone of skeleton.bones) bone.position.multiplyScalar(scale);
  const fingerprint=createHash('sha256');
  for(const t of clip.tracks) {
    if(!t.values.every(Number.isFinite)) throw Error(`Nonfinite keys: ${t.name}`);
    if(t.name.endsWith('.position')) {
      for(let i=0;i<t.values.length;i++) t.values[i]*=scale;
    } else if(t.name!=='Hips.quaternion') {
      // Count a duplicate performance only once, even under a different
      // world transform, decimal formatting, or new file/clip name.
      fingerprint.update(t.name).update(Int32Array.from(t.values,x=>Math.round(x*1e5)));
    }
  }
  const root=new Group().add(skeleton.bones[0]);
  const anatomy=rig(root,sides.map(side=>['Hip','Knee','Ankle','Toe'].map(k=>root.getObjectByName(side+k))));
  if(!(anatomy.length>.3 && anatomy.length<1.6)) throw Error('Unexpected source leg length in metres');
  return {root,clip,anatomy,cut:{total,first,count,dt},performance:fingerprint.digest('hex')};
}

function modelLegs(scene,parser) {
  const ext=parser.json.extensions;
  const humanoid=ext?.VRMC_vrm?.humanoid?.humanBones??Object.fromEntries(
    (ext?.VRM?.humanoid?.humanBones??[]).map(x=>[x.bone,x]));
  const nodes=new Map(),fallback=new Map();
  scene.traverse(b=>{
    const index=parser.associations.get(b)?.nodes;
    if(index!==undefined) nodes.set(index,b);
    if(!b.isBone) return;
    const {side,role}=identify(b),key=`${side}:${role}`;
    fallback.set(key,fallback.has(key)?null:b);
  });
  return sides.map(side=>{
    const get=(key,role)=>nodes.get(humanoid[side.toLowerCase()+key]?.node)??fallback.get(`${side[0].toLowerCase()}:${role}`);
    const leg=[get('UpperLeg','thigh'),get('LowerLeg','shin'),get('Foot','foot')];
    const toe=get('Toes','toe')??get('Toes','ball');
    if(toe) leg.push(toe);
    return leg;
  });
}

export async function readModel(bytes) {
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).register(parser=>({
    name:'geometryOnly',beforeRoot(){
      if(parser.json.buffers.some(b=>b.uri)) throw Error('External GLB buffer');
      for(const mesh of parser.json.meshes) for(const p of mesh.primitives) delete p.material;
    }
  }));
  const data=bytes.byteOffset===0 && bytes.byteLength===bytes.buffer.byteLength ? bytes.buffer :
    bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
  const {scene,parser}=await loader.parseAsync(data,'');
  const anatomy=rig(scene,modelLegs(scene,parser));
  const bones=[];
  const role=b=>b.name.replace(/^.*mixamorig/i,'');
  scene.traverse(b=>{
    if(b.isBone) bones.push([role(b),b.parent.isBone?role(b.parent):'',...pos(b).toArray().map(x=>Math.round(x*1000))]);
  });
  return {root:scene,anatomy,description:{...anatomy.names,bones:bones.length,legM:anatomy.length,
    bind:hash(JSON.stringify(bones))}};
}

export function play({root,clip},frames,visit) {
  const mixer=new AnimationMixer(root),action=mixer.clipAction(clip);
  action.setLoop(LoopOnce,1);action.clampWhenFinished=true;action.play();
  try {
    for(let i=0;i<frames;i++) {
      mixer.setTime(i/(frames-1)*clip.duration);root.updateMatrixWorld(true);
      visit(i);
    }
  } finally {mixer.stopAllAction();root.updateMatrixWorld(true);}
}

// Lower-body FK transfer, never a retarget IK solve. Rotate the target's
// bind link into the BVH rest direction before applying source world motion.
export function transfer(source,model) {
  const {anatomy:src,clip}=source,{anatomy:dst,root}=model;
  const times=clip.tracks[0].times,n=times.length;
  const scale=dst.length/src.length;
  const link=(a,b)=>pos(b).sub(pos(a)).normalize();
  const across=a=>link(a.legs[0][0],a.legs[1][0]).setY(0).normalize();
  const channels=[];
  const map=(a,b,align,parent)=>{
    const entry={a,b,parent,rest:align.multiply(rotation(b)),world:new Quaternion(),values:new Float32Array(4*n)};
    channels.push(entry);
    return entry;
  };
  const hips=map(src.hips,dst.hips,new Quaternion().setFromUnitVectors(across(dst),across(src)));
  for(const [side,leg] of dst.legs.entries()) {
    const original=src.legs[side];
    let parent=hips,align;
    for(let j=0;j<leg.length;j++) {
      if(j+1<leg.length) align=new Quaternion().setFromUnitVectors(link(leg[j],leg[j+1]),link(original[j],original[j+1]));
      parent=map(original[j],leg[j],align.clone(),parent);
    }
  }
  const positions=new Float32Array(n*3),inv=dst.hips.parent.matrixWorld.clone().invert();
  const base=rotation(dst.hips.parent),local=new Quaternion(),p=new Vector3(),origin=new Vector3();
  play(source,n,i=>{
    p.setFromMatrixPosition(src.hips.matrixWorld);
    if(!i) origin.copy(p).setY(0);
    p.sub(origin).multiplyScalar(scale).applyMatrix4(inv).toArray(positions,3*i);
    for(const c of channels) {
      c.a.getWorldQuaternion(c.world).multiply(c.rest).normalize();
      local.copy(c.parent?.world??base).invert().multiply(c.world).normalize().toArray(c.values,4*i);
    }
  });
  const tracks=channels.map(c=>new QuaternionKeyframeTrack(c.b.name+'.quaternion',times,c.values));
  tracks.push(new VectorKeyframeTrack(dst.hips.name+'.position',times,positions));
  return {root:clone(root),clip:new AnimationClip('Lower body',clip.duration,tracks),anatomy:dst,scale};
}
