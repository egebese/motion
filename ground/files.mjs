// Node file adapter. Never re-export Three's rendering substitutes: the source
// document and BIN chunk, not the decoded scene, own all embedded resources.
import {InterpolateLinear,LoadingManager} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {appendAnimation} from './export.mjs';

function binary(bytes) {
  if(!(bytes instanceof Uint8Array)) throw TypeError('Expected GLB bytes (Uint8Array or Buffer)');
  const {buffer,byteOffset,byteLength}=bytes,view=new DataView(buffer,byteOffset,byteLength);
  const word=i=>view.getUint32(i,true);
  if(byteLength<28 || word(0)!==0x46546c67 || word(4)!==2)
    throw Error('Expected a self-contained binary glTF 2.0 (.glb) file');
  const bin=20+word(12);
  if(word(8)!==byteLength || word(16)!==0x4e4f534a || bin%4 || bin+8>byteLength ||
     word(bin+4)!==0x004e4942 || word(bin)%4 || bin+8+word(bin)!==byteLength)
    throw Error('Malformed or unsupported GLB: expected exactly one JSON and one BIN chunk');
  // A Buffer can be a slice of a much larger pooled allocation.
  return {source:byteOffset===0 && byteLength===buffer.byteLength?buffer:buffer.slice(byteOffset,byteOffset+byteLength),
    length:word(bin)};
}

function checkDocument(doc,length) {
  function resources(value) {
    if(!value || typeof value!=='object') return;
    for(const [key,item] of Object.entries(value)) {
      if(key==='uri' || key==='url') {
        if(typeof item!=='string' || !item.startsWith('data:'))
          throw Error('External resources are not allowed. Embed all buffers and images in one GLB.');
      } else resources(item);
    }
  }
  resources(doc);
  if(doc.asset.version!=='2.0' || doc.scenes?.length!==1 || (doc.scene??0)!==0 || !doc.scenes[0].nodes?.length)
    throw Error('Expected a single nonempty glTF 2.0 scene');
  if(doc.extensionsUsed?.includes('KHR_draco_mesh_compression')) throw Error('Draco compression is not supported');
  const size=doc.buffers?.[0]?.byteLength;
  if(!Number.isInteger(size) || size<=0 || size>length || length-size>3 || doc.buffers[0].uri!==undefined)
    throw Error('Invalid embedded GLB buffer length or URI');
  const meshopt=item=>item.extensions?.EXT_meshopt_compression??item.extensions?.KHR_meshopt_compression;
  for(let i=1;i<doc.buffers.length;i++) {
    const buffer=doc.buffers[i];
    if(buffer.uri!==undefined || !meshopt(buffer)?.fallback) throw Error('Only embedded BIN data and Meshopt fallback buffers are supported');
  }
  for(const view of doc.bufferViews??[]) {
    const data=meshopt(view)??view,offset=data.byteOffset??0;
    if(data.buffer!==0 || !Number.isInteger(offset) || offset<0 || !Number.isInteger(data.byteLength) ||
       data.byteLength<=0 || offset+data.byteLength>size)
      throw Error('Invalid GLB buffer view outside the embedded data');
  }
  // Reject cycles and multiple parents before Three recursively loads nodes.
  const seen=new Set();
  function visit(i) {
    if(!Number.isInteger(i) || !doc.nodes?.[i] || seen.has(i)) throw Error('Invalid GLB node hierarchy');
    seen.add(i);
    for(const child of doc.nodes[i].children??[]) visit(child);
  }
  for(const i of doc.scenes[0].nodes) visit(i);
  for(const action of doc.animations??[]) for(const {target} of action.channels)
    if(target.node!==undefined && !seen.has(target.node)) throw Error('Animation target outside the GLB scene');
}

function decode({source,length}) {
  const manager=new LoadingManager().setURLModifier(()=>{throw Error('GLB resource requests are disabled');});
  const loader=new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
  loader.register(({json})=>{
    checkDocument(json,length);
    for(const mesh of json.meshes??[]) for(const primitive of mesh.primitives) delete primitive.material;
    return {name:'geometryOnly'};
  });
  return loader.parseAsync(source,'');
}

/**
 * Decode one self-contained GLB 2.0 scene for autoRepair, without rendering.
 * Meshopt is supported. Images (including KTX2 and data URIs) and materials
 * are not decoded. No sidecars, external URLs, Draco or additional chunks.
 * @param {Uint8Array} bytes
 */
export async function parseFile(bytes) {
  const {scene,animations}=await decode(binary(bytes));
  return {scene,animations};
}

const properties={translation:'position',rotation:'quaternion',scale:'scale'};
const paths=new Map(Object.entries(properties).map(([path,key])=>[key,path]));

// autoRepair clones the hierarchy, including Three's sanitized, uniquified
// names. Match the clone to loader node indices, never to a guessed spelling
// of the original names. Some Three objects (e.g. primitives) have no node.
function bindings({scene,parser},root) {
  const ids=new Map(),names=new Map();
  function pair(source,copy) {
    if(!copy || source.children.length!==copy.children.length || (source.name && source.name!==copy.name))
      throw Error('Bake hierarchy does not match the source GLB');
    const id=parser.associations.get(source)?.nodes;
    if(id!==undefined) ids.set(id,copy.name);
    if(copy.name) names.set(copy.name,names.has(copy.name)?null:id);
    source.children.forEach((child,i)=>pair(child,copy.children[i]));
  }
  if(root?.children?.length!==1) throw Error('Expected the autoRepair root and its source scene');
  pair(scene,root.children[0]);
  return {ids,names};
}

function sameTrack(a,b) {
  const equal=(x,y)=>x===y || (x.length===y.length && x.every((v,i)=>v===y[i]));
  return a===b || (a.ValueTypeName===b.ValueTypeName && a.getInterpolation()===b.getInterpolation() &&
    equal(a.times,b.times) && equal(a.values,b.values));
}

function checkTrack(track,path,duration) {
  const {times,values}=track,rotation=path==='rotation';
  if(track.ValueTypeName!==(rotation?'quaternion':'vector') || track.getInterpolation()!==InterpolateLinear ||
     !(times instanceof Float32Array) || !(values instanceof Float32Array) || !times.length ||
     times[0]<0 || times.at(-1)>duration || !times.every((t,i)=>Number.isFinite(t) && (!i || t>times[i-1])) ||
     values.length!==times.length*(rotation?4:3) || !values.every(Number.isFinite))
    throw Error(`Invalid or unsupported baked animation keys: ${track.name}`);
  if(rotation) for(let i=0;i<values.length;i+=4) {
    if(Math.abs(Math.hypot(values[i],values[i+1],values[i+2],values[i+3])-1)>.001)
      throw Error(`Invalid baked quaternion: ${track.name}`);
  }
}

function replace(file,model,index,bake,parent) {
  const {doc,accessor}=file,source=model.animations[index],action=doc.animations[index];
  const {root,clip,rawClip,stride,detection}=bake;
  if(detection?.refusal || !stride?.isVector3 || !Number.isFinite(stride.lengthSq()) ||
     !rawClip || !clip || rawClip.name!==source.name || rawClip.duration!==source.duration || clip.duration!==source.duration)
    throw Error(`Expected a successful autoRepair bake of animation ${index}`);
  const {ids,names}=bindings(model,root),original=new Map(),used=new Set();
  const references=new Uint32Array(action.samplers.length);
  // Only core TRS has a one-to-one channel / track correspondence. In
  // particular Three can silently skip pointers or expand a morph channel.
  for(const [i,channel] of action.channels.entries()) {
    const {node,path,extensions}=channel.target,sampler=action.samplers[channel.sampler];
    if(!Object.hasOwn(properties,path) || !ids.has(node) || doc.nodes[node].matrix || extensions || channel.extensions ||
       !Number.isInteger(channel.sampler) || !sampler || sampler.extensions ||
       !['LINEAR','STEP','CUBICSPLINE'].includes(sampler.interpolation??'LINEAR'))
      throw Error(`Unsupported animation channel in action ${index}: ${path}`);
    references[channel.sampler]++;
    const name=ids.get(node),key=name+'.'+properties[path],raw=rawClip.tracks[i];
    if(!name || names.get(name)!==node || original.has(key)) throw Error(`Ambiguous animation binding: ${key}`);
    if(raw?.name!==key || !source.tracks[i] || !sameTrack(raw,source.tracks[i]))
      throw Error(`Source animation does not match the raw bake: ${key}`);
    original.set(key,{channel,raw});
  }
  if(original.size!==source.tracks.length || rawClip.tracks.length!==original.size+1 || rawClip.tracks.at(-1).name!=='.position')
    throw Error('Raw bake does not match the source animation channels');

  const clocks=new Map();
  for(const track of clip.tracks) {
    const {name,times,values}=track,prior=original.get(name);
    if(used.has(name)) throw Error(`Ambiguous baked animation binding: ${name}`);
    used.add(name);
    if(prior && sameTrack(prior.raw,track)) continue;
    const split=name.lastIndexOf('.'),path=paths.get(name.slice(split+1)),pivot=name==='.position';
    const node=pivot?parent:names.get(name.slice(0,split));
    if(!path || !Number.isInteger(node) || doc.nodes[node].matrix)
      throw Error(`Unsupported or ambiguous baked animation binding: ${name}`);
    checkTrack(track,path,clip.duration);
    if(!clocks.has(times)) clocks.set(times,accessor(times,1,{min:[times[0]],max:[times.at(-1)]}));
    const output=accessor(values,path==='rotation'?4:3);
    const replacement={input:clocks.get(times),output,interpolation:'LINEAR'};
    if(prior) {
      // Shared samplers can still drive untouched channels. Split only those.
      const {channel}=prior,old=channel.sampler;
      if(--references[old]===0) Object.assign(action.samplers[old],replacement);
      else channel.sampler=action.samplers.push({...action.samplers[old],...replacement})-1;
    } else {
      const sampler=action.samplers.push(replacement)-1;
      action.channels.push({sampler,target:{node,path}});
    }
  }
  if(!used.has('.position')) throw Error('Missing baked animation binding: .position');
  for(const name of original.keys()) if(!used.has(name)) throw Error(`Missing baked animation binding: ${name}`);
}

/**
 * Replace only selected animation indices, retaining their names and extras.
 * Supply successful autoRepair results from parseFile(bytes). Editing requires
 * unambiguous TRS channels, not morphs, matrix targets or extension bindings.
 * @param {Uint8Array} bytes
 * @param {Map<number,{root:object,clip:object,rawClip:object,stride:object}>} changes
 * @returns {Promise<Uint8Array>}
 */
export async function writeRepairs(bytes,changes) {
  if(!(changes instanceof Map) || !changes.size) throw TypeError('Expected a nonempty Map of animation repairs');
  const input=binary(bytes),model=await decode(input),file=appendAnimation(input.source);
  const {doc}=file,scene=doc.scenes[0],names=new Set();
  model.scene.traverse(node=>names.add(node.name));
  let name='MotionGround';
  for(let i=2;names.has(name);i++) name=`MotionGround${i}`;
  // The outer .position already contains just the world-space difference
  // from authored travel, plus body correction. Keep all original ancestors
  // (even a previous bake), and never add stride or rawClip a second time.
  const parent=doc.nodes.push({name,children:scene.nodes})-1;
  scene.nodes=[parent];
  for(const [index,bake] of changes) {
    if(!Number.isInteger(index) || index<0 || index>=model.animations.length)
      throw RangeError(`Invalid GLB animation index: ${index}`);
    replace(file,model,index,bake,parent);
  }
  return file.finish();
}
