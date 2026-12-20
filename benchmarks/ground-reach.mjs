// An out-of-catalog structural stress test, not a reskin or a new movement.
import {writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {loadRig} from '../ground/node.mjs';
import {prepare} from '../ground/evaluate.mjs';
import {originals} from '../ground/legacy.mjs';
const {asset,repair}=await loadRig();
const automatic=process.argv.includes('--auto');
const joints=['ShinL','ShinR','FootL','FootR'];
// Blender's GLB includes even constant joint translations; remove just these
// four binding channels so they cannot silently reset the changed lengths.
const animations=asset.animations.map(source=>{
  const clip=source.clone();
  clip.tracks=clip.tracks.filter(t=>!joints.some(n=>t.name===n+'.position'));
  return clip;
});
const rows=[];
for(const move of originals) for(const scale of [.80,.85,.90,.95,1,1.05,1.10]) {
  const scene=clone(asset.scene);
  for(const name of joints) scene.getObjectByName(name).position.multiplyScalar(scale);
  for(const aligned of [false,true]) {
    const restOffsetM=aligned ? .84*(scale-1) : 0;
    const source={...move,sample(u){const p=move.sample(u);p.travel[1]+=restOffsetM;return p;}};
    const take=prepare({scene,animations},source,repair,{automatic});
    const r=take.rows;
    const lengthM=Math.hypot(r[0]-r[3],r[1]-r[4],r[2]-r[5]);
    assert(Math.abs(lengthM-.42*scale)<.00001,'The original length was restored by an animation channel');
    rows.push({id:move.id,scale,lengthM,aligned,restOffsetM,...take.metrics,detection:take.detection});
  }
}
for(const aligned of [false,true]) {
  const selected=rows.filter(r=>r.aligned===aligned);
  console.log(aligned?'Rest height aligned':'Original height');
  for(const method of ['raw','root','ik','ground']) {
    const within=selected.filter(r=>r[method].denseMm<1 && r[method].denseHeightMm<1);
    console.log(method,within.length,'/',selected.length,'under 1 mm on both axes');
  }
}
if(process.argv.includes('--write')) {
  const name=automatic?'reach-auto':'reach';
  writeFileSync(new URL(`../ground/evidence/${name}.json`,import.meta.url),JSON.stringify({rows},null,2)+'\n');
}
