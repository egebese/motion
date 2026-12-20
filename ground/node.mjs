import {readFileSync} from 'node:fs';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {ground} from './wasm.mjs';
export async function loadRig() {
  const b=readFileSync(new URL('../studies/11-escort/gauge.glb',import.meta.url));
  const asset=await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');
  const repair=await ground(readFileSync(new URL('./motion_ground.wasm',import.meta.url)));
  return {asset,repair};
}
