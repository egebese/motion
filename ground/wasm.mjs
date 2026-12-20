// Same row format as the C ABI. A caller-owned snapshot survives Wasm growth
// and the next solve. No allocation or Wasm call in the playback loop.
export async function ground(source = new URL('./motion_ground.wasm',import.meta.url)) {
  if (source instanceof URL && source.protocol==='file:' && typeof process!=='undefined' && process.versions?.node) {
    source=await (await import('node:fs/promises')).readFile(source);
  }
  const {instance} = source instanceof URL
    ? await WebAssembly.instantiateStreaming(fetch(source))
    : await WebAssembly.instantiate(source);
  const {memory,mg_version,mg_solve,mg_solve_walk,mg_detect,mg_buffer} = instance.exports;
  if (mg_version() !== 1) throw Error('Unsupported motion-ground ABI');
  function upload(rows,frames,chains,looped) {
    if (!(rows instanceof Float64Array) || rows.length!==frames*chains*32 ||
        !Number.isInteger(frames) || !Number.isInteger(chains) ||
        frames<2 || frames>8192 || chains<1 || chains>8 || ![0,1,false,true].includes(looped)) throw RangeError('Bad repair request');
    const offset=mg_buffer(frames,chains);
    if (!offset) throw RangeError('Invalid motion shape');
    new Float64Array(memory.buffer,offset,rows.length).set(rows);
    return offset;
  }
  function result(offset,length,status) {
    if (status) throw RangeError(`Motion Ground ${status}: ${['','invalid options','invalid or degenerate limb','stale buffer','inconsistent loop'][status]}`);
    return new Float64Array(memory.buffer,offset,length).slice();
  }
  function solve(rows,{frames,chains,looped=false,mode=1,blend=6,maxRoot=.055,maxLimb=.16,hz,velocityDelta,pathDelta,preserveRoll,pivotOffset},walk) {
    if (!Number.isInteger(mode) || !Number.isInteger(blend) || blend<0 || blend>120 || mode<0 || mode>2) throw RangeError('Bad repair request');
    const known=velocityDelta!==undefined;
    if (known && (!walk || velocityDelta?.length!==2 || !Number.isFinite(velocityDelta[0]) || !Number.isFinite(velocityDelta[1])))
      throw RangeError('Expected velocityDelta [vx,vz] on a walking solve');
    const sampled=pathDelta!==undefined;
    const turn=pivotOffset!==undefined;
    if(turn && (!walk || known || sampled || looped || !Number.isFinite(pivotOffset) || Math.abs(pivotOffset)>1))
      throw RangeError('Expected pivotOffset in metres on a continuous turn without other hints');
    if(sampled && (!walk || known || !(pathDelta instanceof Float64Array) || pathDelta.length!==frames*2))
      throw RangeError('Expected one XZ displacement per frame in pathDelta, without velocityDelta');
    if (walk && (looped && !known && !sampled || !Number.isFinite(hz))) throw RangeError('Expected a continuous walk and sample rate');
    const offset=upload(rows,frames,chains,looped);
    if(sampled) {
      const slab=new Float64Array(memory.buffer,offset,rows.length);
      for(let f=0;f<frames;f++) {
        const i=f*chains*32;
        slab[i+18]=pathDelta[f*2];slab[i+19]=pathDelta[f*2+1];
      }
    }
    const flags=(sampled?4:known?1:turn?16:preserveRoll===true?8:0)+2*Number(looped);
    const status=walk ? mg_solve_walk(frames,chains,flags,mode,blend,maxRoot,maxLimb,hz,
      pivotOffset??velocityDelta?.[0]??0,velocityDelta?.[1]??0)
      : mg_solve(frames,chains,Number(looped),mode,blend,maxRoot,maxLimb);
    if(walk && status===5) return null;
    return result(offset,rows.length,status);
  }
  const repair=(rows,options)=>solve(rows,options,false);
  if(mg_solve_walk) repair.walk=(rows,options)=>solve(rows,options,true);
  repair.detect=(rows,{frames,chains,looped=false,hz,floor=0})=>{
    if (!mg_detect) throw Error('Automatic contacts require motion_ground.wasm 0.2 or newer');
    const offset=upload(rows,frames,chains,looped);
    return result(offset,rows.length,mg_detect(frames,chains,Number(looped),hz,floor));
  };
  return repair;
}
