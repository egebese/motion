// An independent check of the actual skinned tread, not the FK helpers.
import {Vector3} from 'three';
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {loadRig} from '../ground/node.mjs';
import {gait,originals} from '../ground/legacy.mjs';
import {prepare} from '../ground/evaluate.mjs';
import {player} from '../ground/three.mjs';
const {asset,repair}=await loadRig(),rig=player(asset);
const mesh=rig.scene.getObjectByName('Safety_boots_1');
const pos=mesh.geometry.attributes.position;
const vertex=(i,p)=>mesh.applyBoneTransform(i,p.fromBufferAttribute(pos,i)).applyMatrix4(mesh.matrixWorld);
const vertices={};
for(const side of ['L','R']) for(const name of ['Heel','Ball']) {
  const key=name+'_'+side;
  const rest=rig.bones.get(key).getWorldPosition(new Vector3());
  const patch=rig.bones.get((name==='Heel'?'Foot_':'Toe_')+side);
  let nearest=Infinity;
  const p=new Vector3();
  for(let i=0;i<pos.count;i++) {
    const index=mesh.geometry.attributes.skinIndex.getX(i);
    if(mesh.skeleton.bones[index]!==patch) continue;
    const d=vertex(i,p).distanceTo(rest);
    if(d<nearest) {nearest=d;vertices[key]={index:i,restMm:d*1000};}
  }
  assert(nearest<.00001,`${key}: no physical tread at marker (${nearest})`);
}
const rows=[];
for(const move of [...originals,gait('Caution',.78)]) {
  const take=prepare(asset,move,repair),row={name:move.clip,speed:move.speed};
  for(const method of ['raw','ground']) {
    let peak=0,height=0,markerError=0;
    for(const segment of take.segments) {
      const points=[];
      for(let f=segment.first*2;f<=segment.last*2;f++) {
        const tick=f/2,wrap=tick>take.frames;
        rig.apply(take.tracks[method],wrap?tick-take.frames:tick,wrap?take.stride:null);
        const p=vertex(vertices[segment.name].index,new Vector3());
        markerError=Math.max(markerError,rig.marker(segment).distanceTo(p));
        height=Math.max(height,Math.abs(p.y));
        for(const q of points) peak=Math.max(peak,(p.x-q.x)**2+(p.z-q.z)**2);
        points.push(p);
      }
    }
    row[method]={slideMm:Math.sqrt(peak)*1000,heightMm:height*1000,vertexVsMarkerMm:markerError*1000};
    assert(markerError<.00001 && Number.isFinite(peak));
  }
  assert(row.ground.slideMm<1 && row.ground.heightMm<1);
  rows.push(row);
}
console.table(rows.map(r=>({name:r.name,speed:r.speed,raw:r.raw.slideMm,...r.ground})));
if(process.argv.includes('--write')) writeFileSync(new URL('../ground/evidence/boots.json',import.meta.url),JSON.stringify({mesh:mesh.name,vertices,hz:480,rows},null,2)+'\n');
