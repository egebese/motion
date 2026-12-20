// Bake three edits of each walk into a self-contained, uncorrected GLB.
// Reopen it for both solvers. No force channels or path hints in the file.
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {PropertyBinding} from 'three';
import {models,modelBytes,parseGeometry} from '../../benchmarks/field-source.mjs';
import {walkProtocol,path,nominalClip,compareWalk,cycles} from './replay.mjs';
import {appendAnimation} from '../../ground/export.mjs';
import {autoRepair} from '../../ground/clip.mjs';
import {ground} from '../../ground/wasm.mjs';
import {controlBytes} from './bench.mjs';

async function bake(model,trial) {
  const bytes=modelBytes(model);
  const walk=(await parseGeometry(bytes)).animations[trial.clipIndex];
  const period=Math.round(walk.duration*120)/120,duration=cycles*period;
  const edits=[
    {name:'Accelerate',yaw:0,distance:t=>.85*t+.4*t*t/duration},
    {name:'Brake',yaw:0,distance:t=>1.60*t-.70*Math.max(0,t-2.175*period)},
    {name:'Corner',yaw:Math.PI/2,distance:t=>1.55*t}
  ];
  const {doc,accessor,finish}=appendAnimation(bytes);
  const scene=doc.scenes[doc.scene??0];
  if(scene.extras?.attribution) {
    scene.extras.attribution+=' Motion Ground repeated and resampled the walk and added three game trajectories.';
    doc.asset.copyright=scene.extras.attribution;
  }
  const carrier=doc.nodes.push({name:'GameTravel',children:scene.nodes})-1;
  scene.nodes=[carrier];
  const times=Float32Array.from({length:Math.round(duration*120)+1},(_,i)=>i/120);
  const input=accessor(times,1,{min:[0],max:[duration]});
  // Keep the historical astronaut at 30 Hz; sample the other sources
  // at 120 Hz so a non-uniform key grid is not collapsed to 30 Hz.
  const hz=model.id==='astronaut'?30:120;
  const keys=Float32Array.from({length:Math.ceil(duration*hz)+1},(_,i)=>Math.min(duration,i/hz));
  const clock=accessor(keys,1,{min:[0],max:[duration]});
  const channels=[],samplers=[];
  for(const track of walk.tracks) {
    const {nodeName,propertyName}=PropertyBinding.parseTrackName(track.name);
    const node=doc.nodes.findIndex(n=>PropertyBinding.sanitizeNodeName(n.name)===nodeName);
    const path={position:'translation',quaternion:'rotation',scale:'scale'}[propertyName];
    assert(node>=0 && path);
    const width=track.getValueSize(),values=new Float32Array(keys.length*width);
    const sample=track.createInterpolant();
    for(const [f,t] of keys.entries()) values.set(sample.evaluate(t%period),f*width);
    const sampler=samplers.push({input:clock,output:accessor(values,width)})-1;
    channels.push({sampler,target:{node,path}});
  }
  doc.animations=edits.map(({name,yaw,distance})=>{
    const motion=new Float32Array(times.length*3),rotation=new Float32Array(times.length*4);
    for(const [f,t] of times.entries()) {
      motion.set(path(t,yaw,distance(t),duration),3*f);
      const half=yaw*t/(2*duration);
      rotation.set([0,Math.sin(half),0,Math.cos(half)],4*f);
    }
    return {name,channels:[...channels,
      {sampler:samplers.length,target:{node:carrier,path:'translation'}},
      {sampler:samplers.length+1,target:{node:carrier,path:'rotation'}}],
      samplers:[...samplers,{input,output:accessor(motion,3)},{input,output:accessor(rotation,4)}]};
  });
  return {bytes:finish(),period,duration,edits};
}

const previous=await ground(controlBytes()),repair=await ground();
// Restore the matching adapter too: the current adapter can counter-rotate
// boots under the moving parent. Its point-lock output is not the RC4 one.
async function previousAdapter() {
  const dir=mkdtempSync(fileURLToPath(new URL('./.rc4-',import.meta.url)));
  try {
    const tgz=fileURLToPath(new URL('../../exports/motion-ground-0.3.0-rc.4.tgz',import.meta.url));
    execFileSync('tar',['-xzf',tgz,'-C',dir,'package/clip.mjs','package/rig.mjs','package/anatomy.mjs','package/wasm.mjs']);
    return (await import(pathToFileURL(dir+'/package/clip.mjs'))).autoRepair;
  } finally {rmSync(dir,{recursive:true,force:true});}
}
const oldRepair=await previousAdapter();

async function evaluate(model) {
  const trial=walkProtocol(model.id),{speed,windows}=trial;
  const {bytes,period,duration,edits}=await bake(model,trial);
  const {scene,animations}=await parseGeometry(bytes.buffer);
  const report={source:model.source,artist:model.artist,license:model.license,speed,period,duration,windows,results:{}};
  const modes={raw:null,rc4:{repair:previous},auto:{repair},style:{repair,preserveRoll:true},carrier:{repair,sourceSpeed:speed}};
  async function measure(clip,clean) {
    const compare=compareWalk(trial,scene,clean);
    const result=report.results[clip.name]={};
    for(const [mode,opts] of Object.entries(modes)) {
      const solve=mode==='rc4'?oldRepair:autoRepair;
      const play=opts?await solve(scene,clip,opts):{root:scene,clip};
      result[mode]={method:play.detection?.method??'raw',...compare(play)};
      const r=result[mode];
      console.log(model.id,clip.name,mode,r.method,'mean slide, recovery / max / under10:',
        r.surface.meanMm.toFixed(3),r.recovery.meanMm.toFixed(3),r.recovery.worstMm.toFixed(3),r.recovery.under10);
    }
  }
  for(const [i,clip] of animations.entries()) {
    const clean=nominalClip(clip,speed,edits[i].yaw,duration);
    await measure(clip,clean);
    if(edits[i].yaw) {
      clean.name='Unedited corner';
      await measure(clean,clean);
    }
  }
  if(process.argv.includes('--write')) {
    const file=model.id==='astronaut'?'travel.glb':`travel-${model.id}.glb`;
    writeFileSync(new URL(file,import.meta.url),bytes);
  }
  return report;
}

const dev=process.argv.includes('--dev'),report={};
for(const model of models) {
  if(dev && model.id!=='astronaut') continue;
  report[model.id]=await evaluate(model);
}
if(!dev && process.argv.includes('--write'))
  writeFileSync(new URL('styles.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
