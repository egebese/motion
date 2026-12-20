// A specific animator's correction, not another automatic detector. The
// supplied left-toe interval lies inside this cycle, away from its seam.
import {AnimationClip,Vector3} from 'three';
import {autoRepair,repairClip} from '../../ground/clip.mjs';
import {ground} from '../../ground/wasm.mjs';
import {createExporter,readGlb} from './glb.mjs';

export async function slowHiker(scene,walk) {
  const first=await autoRepair(scene,walk,{speed:.60,looped:true});
  const toe=new Vector3();
  const patch=repairClip(await ground(),first.root,first.clip,{
    chains:[['thigh_L','calf_L','foot_L']],
    hz:240,looped:false,maxRoot:0,
    support(root,u) {
      if(24*u<3 || 24*u>11) return [null];
      root.getObjectByName('toe_L').getWorldPosition(toe);
      return [{point:toe,height:toe.y}];
    }
  });
  return {first,patch};
}

// Run in the browser to retain the embedded textures. Use one skeleton and
// one travelling parent. The extra pivot of a maxRoot:0 patch never moves.
export async function exportHikerReport() {
  const response=await fetch(new URL('./people/hiker.glb',import.meta.url));
  if(!response.ok) throw Error(`Hiker: HTTP ${response.status}`);
  const {scene,clips}=await readGlb(await response.arrayBuffer());
  const walk=clips.find(a=>a.name==='walk');
  const {first,patch}=await slowHiker(scene,walk);
  const {root,rawClip,clip}=first;
  root.name='MotionGround';
  rawClip.name='01 Raw';
  clip.name='02 Automatic';
  // Only these local rotations change. Keep the automatic clip's root track
  // (including the original body shift) and every other channel verbatim.
  const edits=new Map(patch.clip.tracks.map(t=>[t.name,t]));
  const corrected=new AnimationClip('03 Left foot report',walk.duration,clip.tracks.map(t=>
    /^(thigh|calf|foot)_L\.quaternion$/.test(t.name)?edits.get(t.name):t));
  const exporter=createExporter(scene.userData.attribution);
  return exporter.parseAsync(root,{binary:true,animations:[rawClip,clip,corrected],onlyVisible:false});
}
