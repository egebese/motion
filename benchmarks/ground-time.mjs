import {readFileSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {cpus,platform,arch,release} from 'node:os';
import {ground} from '../ground/wasm.mjs';
import {loadRig} from '../ground/node.mjs';
import {autoRepair} from '../ground/clip.mjs';
import fixture from '../ground/fixture.json' with {type:'json'};
const {frames,chains,rows}=fixture;
const data=Float64Array.from(rows, (x,i)=>i%32>=17?0:x);
function report(sorted) {return {medianUs:sorted[20]/1000,p95Us:sorted[38]/1000,samplesNs:sorted};}
const run={cpu:cpus()[0].model,platform:platform()+' '+arch()+' '+release(),node:process.version,
  rustc:execFileSync('rustc',['--version'],{encoding:'utf8'}).trim(),frames,chains,rounds:41,perRound:32,warmup:40};
const native=execFileSync('cargo',['run','--quiet','--offline','--release','--manifest-path','ground/Cargo.toml','--example','time'],{input:data,encoding:'utf8'});
run.nativeKernel=report(JSON.parse(native));
function time(fn) {
  for(let i=0;i<40;i++) fn();
  const values=[];
  for(let j=0;j<41;j++) {
    const start=process.hrtime.bigint();
    for(let i=0;i<32;i++) fn();
    values.push(Number((process.hrtime.bigint()-start)/32n));
  }
  return report(values.sort((a,b)=>a-b));
}
const bytes=readFileSync(new URL('../ground/motion_ground.wasm',import.meta.url));
const {instance:{exports:e}}=await WebAssembly.instantiate(bytes);
const off=e.mg_buffer(frames,chains);
new Float64Array(e.memory.buffer,off,data.length).set(data);
run.wasmKernel=time(()=>{if(e.mg_solve(frames,chains,1,1,7,.055,.16)) throw Error('Wasm solve');});
const solve=await ground(bytes);
run.wasmWithCopies=time(()=>solve(data,fixture));
run.wasmPages=e.memory.buffer.byteLength/65536;
console.table([run.nativeKernel,run.wasmKernel,run.wasmWithCopies].map(({medianUs,p95Us})=>({medianUs,p95Us})));
// Separate the author's tiny two-leg kernel above from a complete character
// bake. Include clone, discovery, stride, sampling, detection and key output.
// Exclude GLB loading, initial Wasm compilation, GPU playback and export.
const {asset}=await loadRig();
const clip=asset.animations.find(c=>c.name==='Caution');
const bake=()=>autoRepair(asset.scene,clip,{repair:solve});
let result;
for(let i=0;i<5;i++) result=await bake();
const elapsed=[];
for(let i=0;i<41;i++) {
  const start=process.hrtime.bigint();
  result=await bake();
  elapsed.push(Number(process.hrtime.bigint()-start));
}
const {detection:d}=result;
if(!d.spans.length || d.travel!=='estimated') throw Error('Expected automatic in-place cycle');
run.automaticBake={clip:clip.name,duration:clip.duration,frames:d.frames,chains:d.chains.length,
  rounds:elapsed.length,perRound:1,warmup:5,...report(elapsed.sort((a,b)=>a-b))};
console.log('Automatic bake (ms)',{median:run.automaticBake.medianUs/1000,p95:run.automaticBake.p95Us/1000});
if(process.argv.includes('--write')) writeFileSync(new URL('../ground/evidence/performance.json',import.meta.url),JSON.stringify(run,null,2)+'\n');
