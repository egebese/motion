// Load the author's hierarchy, mesh, skin and animation in Node. Materials are
// not needed to evaluate vertices and Node has no DOM image decoder.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

export const models=[
  {id:'knight',title:'Knight',file:'./field/knight.glb',artist:'Kay Lousberg',license:'CC0 1.0',split:'development',
    source:'https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0/tree/672074b73ba276876a19e8816ecdc5241817ab47',
    sha256:'60428e3abc09ba83e595d256e3af8c5c976b46cdae599f0802fc82b4a3445168'},
  {id:'walker',title:'Cesium Man',file:'./field/walker.glb',artist:'Cesium',license:'CC BY 4.0',split:'development',
    source:'https://github.com/KhronosGroup/glTF-Sample-Assets/tree/6927e3f720516e33929f0361d564a2c075f4b3d2/Models/CesiumMan',
    sha256:'1711cf3470aecb66f6e76f109a6f6fff6f907147de54c2e89ca498a16dca6358'},
  {id:'astronaut',title:'Astronaut',file:'./field/astronaut.glb',artist:'Vuena',license:'CC0 1.0',split:'holdout',
    source:'https://github.com/Vuena/free-low-poly-characters-cc0/tree/2c7dcbfcbbc7ebd977e2713c8effc4a635acd363',
    sha256:'256666a217a2d66c4ee0e02916bab78ecfe930d38f7fb0c318932a611c662ad2'}
];

export function modelBytes(model) {
  const b=readFileSync(new URL('../studies/12-ground/'+model.file,import.meta.url));
  if(createHash('sha256').update(b).digest('hex')!==model.sha256) throw Error(`File mismatch: ${model.id}`);
  return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);
}

export function parseGeometry(buffer,meshopt) {
  const loader=new GLTFLoader().register(parser=>({name:'geometryOnly',beforeRoot(){
    for(const mesh of parser.json.meshes) for(const primitive of mesh.primitives) delete primitive.material;
  }}));
  if(meshopt) loader.setMeshoptDecoder(meshopt);
  return loader.parseAsync(buffer,'');
}

export async function loadModel(model) {
  return parseGeometry(modelBytes(model));
}
