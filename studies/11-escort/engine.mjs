// The rendered bodies and all four controllers share a single imported asset.
import {AnimationMixer, Group, Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {plan as plain} from './plain.mjs';
import {plan as motion} from './motion.mjs';
import clips from './clips.json' with {type:'json'};

const presets = {
  Patrol:  {label:'Devriye', speed:1.28},
  Caution: {label:'Temkinli', speed:.68},
  March:   {label:'Hızlı adım', speed:1.85},
};
export const profiles = Object.freeze({locked:.02, standard:.20, wide:.35});
const margin = 1e-8;

// A and B have separate animation state and skeletons. Neither modifies
// bind geometry, materials, key buffers, the game clock or the cart.
function body(asset) {
  const scene = clone(asset.scene), root = new Group();
  root.add(scene);
  const bones = new Map(), mixer = new AnimationMixer(scene);
  scene.traverse(node => {
    if (node.isBone) bones.set((node.userData.name || node.name).replaceAll('.', '_'),node);
    if (node.isSkinnedMesh) {
      node.frustumCulled = false;
      node.castShadow = node.receiveShadow = true;
    }
  });
  const actions = new Map(asset.animations.map(clip => [clip.name, mixer.clipAction(clip)]));
  let current;
  function pose(id,phase,position) {
    const action = actions.get(id);
    if (action !== current) {
      current?.stop();
      current = action.reset().play();
    }
    root.position.z = position;
    mixer.setTime(phase * action.getClip().duration);
    root.updateMatrixWorld(true);
  }
  function seek(track,seconds) {
    const cycles = seconds / track.duration;
    const phase = cycles - Math.floor(cycles);
    const f = phase * track.frames, i = Math.min(Math.floor(f),track.frames-1);
    const r = track.root[i] + (f-i) * (track.root[i+1]-track.root[i]);
    pose(track.id,phase,track.velocity*seconds+r);
  }
  function marker(name,target = new Vector3()) {
    return target.setFromMatrixPosition(bones.get(name).matrixWorld);
  }
  function grip(phase) { pose('Grip',phase - Math.floor(phase),0); }
  return {root,scene,seek,pose,grip,marker,bones};
}

// Sample unmodified forward kinematics, including the second foot's wrapped tail.
function measurements(actor,clip,{frames,stance,id}) {
  const point = new Vector3();
  const wide = [], grounded = [];
  for (const [k,name] of ['L','R'].entries()) {
    const start = k*frames/2, heel = [], ball = [];
    const window = Object.freeze([Math.ceil(.2*stance),Math.floor(.8*stance)]);
    let [lo,hi] = window;
    for (let j=0; j<=stance; j++) {
      actor.pose(id,((start+j)%frames)/frames,0);
      heel.push(actor.marker('Heel_'+name,point).z);
      if (Math.abs(point.y) > .001) hi = Math.min(hi,j-1);
      ball.push(actor.marker('Ball_'+name,point).z);
      if (Math.abs(point.y) > .001) lo = Math.max(lo,j+1);
    }
    if (lo>hi) throw new Error(`${id} ${name}: no grounded transfer`);
    const c = Object.freeze({name,start,heel:Object.freeze(heel),ball:Object.freeze(ball),window});
    wide.push(c);
    grounded.push(Object.freeze({...c,window:Object.freeze([lo,hi])}));
  }
  const limits = {frames,duration:clip.duration,speed:Object.freeze([0,4]),offset:.030,rate:.40,tolerance:.005};
  return {grounded:{...limits,contacts:Object.freeze(grounded)},wide:{...limits,contacts:Object.freeze(wide)}};
}

function conventional(request,playback) {
  const [min,max] = request.playback;
  return {playback:Math.max(min,Math.min(max,playback)),root:new Array(request.frames+1).fill(0),
    switches:request.contacts.map(c=>Math.max(c.window[0],Math.min(c.window[1],Math.round((c.heel.length-1)/2))))};
}

// Do not accept any implementation's self-reported score. Account for the
// entire stance including BOTH points at the switch and both sides of the seam.
export function measure(id,request,answer) {
  const {velocity,frames,offset,rate,tolerance} = request;
  const {playback,root,switches} = answer;
  const duration = request.duration / playback, dt = duration / frames;
  if (!(playback >= request.playback[0]-margin && playback <= request.playback[1]+margin) ||
      root.length !== frames+1 || Math.abs(root[0]) > margin || Math.abs(root[frames]) > margin ||
      root.some((x,i) => !Number.isFinite(x) || Math.abs(x) > offset+margin || (i && Math.abs(x-root[i-1]) > rate*dt+margin))) {
    throw new Error('Invalid playback or periodic root correction');
  }
  const contacts = [];
  let slipMm = 0;
  for (const [k,c] of request.contacts.entries()) {
    const s = switches[k];
    if (!Number.isInteger(s) || s < c.window[0] || s > c.window[1]) throw new Error('Invalid pivot');
    function segment(marker,points,a,b) {
      let low = Infinity, high = -Infinity;
      for (let j=a; j<=b; j++) {
        const f = c.start+j;
        const z = points[j] + root[f%frames] + velocity*f*dt;
        low = Math.min(low,z);
        high = Math.max(high,z);
      }
      slipMm = Math.max(slipMm,1000*(high-low));
      contacts.push({marker:marker+'_'+c.name,start:c.start+a,end:c.start+b,anchor:(low+high)/2});
    }
    segment('Heel',c.heel,0,s);
    segment('Ball',c.ball,s,c.ball.length-1);
  }
  const accepted = slipMm <= 2000*(tolerance+margin);
  if (answer.accepted !== undefined && answer.accepted !== accepted) throw new Error('Playback verdict disagrees with marker positions');
  return {id,velocity,frames,playback,duration,root,switches,contacts,accepted,slipMm,errorMm:slipMm/2,toleranceMm:1000*tolerance};
}

export function comparePlans(id,input,native) {
  return {
    raw:measure(id,input,conventional(input,1)),
    ratio:measure(id,input,conventional(input,input.velocity/native)),
    plain:measure(id,input,plain(input)),
    motion:measure(id,input,motion(input)),
  };
}

export function escort(asset) {
  const reference = body(asset);
  const sources = new Map(asset.animations.map(clip => [clip.name,clip]));
  const samples = new Map(clips.map(c => [c.id,measurements(reference,sources.get(c.id),c)]));
  const options = clips.map(c=>({...c,...presets[c.id],min:.65,max:2}));
  function request(id,velocity,profile='standard',support='grounded') {
    const limit = profiles[profile];
    if (!samples.has(id) || !(velocity > 0 && velocity < 4) || !Number.isFinite(limit)) throw new RangeError('Bad escort request');
    return Object.freeze({...samples.get(id)[support],velocity,playback:Object.freeze([1-limit,1+limit])});
  }
  function compare(id,velocity,profile,support) {
    const native = options.find(c=>c.id===id).native;
    return comparePlans(id,request(id,velocity,profile,support),native);
  }
  function suggest(id,velocity,profile) {
    let best = null;
    for (const clip of options) {
      if (clip.id===id) continue;
      const input = request(clip.id,velocity,profile);
      const track = measure(clip.id,input,motion(input));
      if (track.accepted && (!best || Math.abs(track.playback-1)<Math.abs(best.playback-1))) {
        best = {id:clip.id,label:clip.label,playback:track.playback};
      }
    }
    return best;
  }
  const digits = [...reference.bones.keys()].filter(name=>/^(Thumb|Index|Middle|Ring|Pinky)[123]_[LR]$/.test(name)).length;
  return {clips:options,defaultId:'Patrol',create:()=>body(asset),compare,suggest,request,
    inspectClip:sources.get('Grip').duration,rig:{bones:reference.bones.size,digits}};
}

export async function loadEscort() {
  return escort(await new GLTFLoader().loadAsync(new URL('./gauge.glb',import.meta.url).href));
}
