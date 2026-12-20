import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {ground} from '../../ground/wasm.mjs';
import {prepare} from '../../ground/evaluate.mjs';
import {player} from '../../ground/three.mjs';
import {moves} from '../../ground/catalog.mjs';
import {exportPair} from '../../ground/export.mjs';
const source=new URL('../11-escort/gauge.glb',import.meta.url);
let original;
async function loadSource() {
  const response=await fetch(source);
  if(!response.ok) throw Error(`GAUGE: ${response.status}`);
  original=await response.arrayBuffer();
  return new GLTFLoader().parseAsync(original,'');
}

export function downloadPair(take) {
  const bytes=exportPair(original,take);
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([bytes],{type:'model/gltf-binary'}));
  a.download=`gauge-${take.move.id}-${take.travelFactor}x${take.detection?'-auto':''}.glb`;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}

export async function loadLab() {
  const [asset,repair]=await Promise.all([
    loadSource(),ground()
  ]);
  const byId=new Map(moves.map(m=>[m.id,m]));
  return {moves,create:()=>player(asset),open(id,travelFactor=1,automatic=false) {
    const move=byId.get(id);
    if(!move) throw new RangeError(`Unknown movement ${id}`);
    return prepare(asset,move,repair,{travelFactor,automatic});
  }};
}
