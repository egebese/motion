import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {cpus} from 'node:os';
import {isDeepStrictEqual} from 'node:util';
import {AnimationMixer,Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {fitRollPace} from 'motion-stride/roll';
import {auditRollPace} from '../workflows/audit-roll.mjs';
import {comparePlans,escort,profiles} from '../studies/11-escort/engine.mjs';
import {escortGuard,reserveMm} from '../studies/11-escort/game.mjs';
import {plan as A} from '../studies/11-escort/plain.mjs';
import {plan as B} from '../studies/11-escort/motion.mjs';

const path = name=>new URL('../studies/11-escort/'+name,import.meta.url);
const sha256 = bytes=>createHash('sha256').update(bytes).digest('hex');
async function parse(bytes) {
  const data = bytes.byteOffset === 0 && bytes.buffer.byteLength === bytes.length ? bytes.buffer : bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length);
  return new GLTFLoader().parseAsync(data,'');
}
export async function gauge() { return escort(await parse(readFileSync(path('gauge.glb')))); }
const keys = ['raw','ratio','plain','motion'];
const speeds = Array.from({length:40},(_,i)=>.65 + 1.35*i/39);
function median(values) {
  if (!values.length) return null;
  values.sort((a,b)=>a-b);
  const i = values.length>>1;
  return (values[i]+values[values.length-1-i])/2;
}
function sources(key) {
  if (key !== 'plain' && key !== 'motion') return {codeLines:null};
  const text = readFileSync(path(key+'.mjs'),'utf8'), lines = text.trimEnd().split('\n');
  return {codeLines:lines.length,nonCommentLines:lines.filter(s=>!/^\s*(\/\/.*)?$/.test(s)).length,bytes:Buffer.byteLength(text),sha256:sha256(text)};
}
function run(options,makeRequest) {
  const rows = [], pairs = {both:0,onlyPlain:0,onlyMotion:0,neither:0};
  const coverage = Object.fromEntries(keys.map(k=>[k,0]));
  for (const profile of Object.keys(profiles)) for (const velocity of speeds) {
    const valid = new Set();
    for (const {id,native} of options) {
      const input = makeRequest(id,velocity,profile);
      const tracks = comparePlans(id,input,native);
      // Neither controller is the oracle. Independently check the package's
      // underlying proof, including exclusions covering *all* legal transfers.
      const fit = fitRollPace(input,velocity,input.playback);
      auditRollPace(input,velocity,input.playback,fit);
      if (tracks.motion.accepted !== fit.accepted || (fit.accepted && Math.abs(fit.playback-tracks.motion.playback)>1e-7)) {
        throw new Error(`Disagreement between proof and replay: ${id} ${velocity} ${profile}`);
      }
      const row = {id,velocity,profile};
      for (const k of keys) {
        const {accepted,slipMm,playback,switches} = tracks[k];
        row[k] = {accepted,slipMm,playback,switches};
        if (accepted) valid.add(k);
      }
      ++pairs[row.plain.accepted ? (row.motion.accepted?'both':'onlyPlain') : (row.motion.accepted?'onlyMotion':'neither')];
      rows.push(row);
    }
    for (const k of valid) coverage[k]++;
  }
  const methods = {};
  for (const k of keys) {
    const passed = rows.filter(r=>r[k].accepted);
    const slips = rows.map(r=>r[k].slipMm);
    methods[k] = {passes:passed.length, medianSlipMm:median(slips), maxSlipMm:Math.max(...slips),
      medianPaceChangePct:median(passed.map(r=>100*Math.abs(r[k].playback-1))),...sources(k)};
  }
  return {total:rows.length,clips:options.length,methods,pairs,coverage,rows};
}

// External control: joint proxies, NOT the authored GAUGE surface markers.
async function quaternius(file) {
  const bytes = readFileSync(file), hash = sha256(bytes);
  if (hash !== '69591853d817488edaa8fd9bf8fc1d821eaeaf789f8627b3cd23b41c4ed67997') throw new Error('Unrecognized Quaternius GLB');
  const {scene,animations} = await parse(bytes);
  const id = 'Walk_Loop', clip = animations.find(a=>a.name===id), mixer = new AnimationMixer(scene);
  mixer.clipAction(clip).play();
  const frames = 40, duration = clip.duration, v = new Vector3();
  const contacts = ['l','r'].map((name,k)=>{
    const heel = [], ball = [], start = 20*k;
    const foot = scene.getObjectByName('foot_'+name), toe = scene.getObjectByName('ball_'+name);
    for (let j=0; j<=20; j++) {
      mixer.setTime((start+j)%frames*duration/frames);
      heel.push(foot.getWorldPosition(v).z);
      ball.push(toe.getWorldPosition(v).z);
    }
    return {start,name,heel,ball,window:[5,9]};
  });
  const native = contacts.reduce((s,c)=>s+c.ball[5]-c.ball[20],0)*frames/(2*15*duration);
  return {sha256:hash,native,...run([{id,native}],(_,velocity,p)=>({frames,duration,velocity,contacts,
    speed:[0,4],playback:[1-profiles[p],1+profiles[p]],offset:.030,rate:.4,tolerance:.005}))};
}

function timings(lab) {
  // Preparation only. Warm both, alternate order, keep the full request mix.
  const inputs = [];
  for (const v of speeds) for (const {id} of lab.clips) for (const p of Object.keys(profiles)) inputs.push(lab.request(id,v,p));
  const plans = [A,B], milliseconds = [[],[]];
  for (const r of inputs.slice(0,12)) { A(r); B(r); }
  for (const [i,r] of inputs.entries()) for (let j=0; j<2; ++j) {
    const k = (i+j)%2, t = performance.now();
    plans[k](r);
    milliseconds[k].push(performance.now()-t);
  }
  for (const [k,v] of milliseconds.entries()) console.log(['plain','motion'][k],{n:v.length,medianMs:median(v),p95Ms:v[Math.ceil(.95*v.length)-1]});
}

// Separate numeric work (a possible native kernel) from Three.js work.
// The input asset is already parsed. No GPU, display sync or network here.
async function costs() {
  const asset = await parse(readFileSync(path('gauge.glb')));
  const lab = escort(asset);
  console.log({node:process.version, cpu:cpus()[0].model, ...lab.rig});
  function time(label,count,fn) {
    const batches = [];
    let checksum = 0;
    for (let b=0;b<11;b++) {
      const t = performance.now();
      for (let i=0;i<count;i++) checksum += fn(i);
      if (b>=2) batches.push((performance.now()-t)/count);
    }
    if (!Number.isFinite(checksum)) throw new Error(label);
    console.log(label,{perBatch:count,medianMs:median(batches),slowestBatchMs:batches.at(-1)});
  }
  for (const speed of [1.28,1.70,2]) {
    const input = {...lab.request('Patrol',speed),tolerance:(10-reserveMm.Patrol)/2000};
    const solve = ()=>fitRollPace(input,speed,input.playback);
    time(`Patrol ${speed}: numeric fit including certificate`,8,()=>solve().solves);
    time(`${speed}: end-to-end choice with FK and any actor creation`,1,()=>escortGuard(asset,speed)?.actor.playback ?? 0);
  }
  const {actor} = escortGuard(asset,1.28);
  time('advance only (periodic offset and travel)',10000,i=>actor.solution.position(i/60));
  time('player: advance, mixer and transforms, no draw',360,i=>{
    actor.seek(i/60);
    return actor.root.position.z;
  });
}

function report(name,result) {
  const {total,pairs,methods,coverage} = result;
  console.log(name,total,pairs,coverage);
  console.table(methods);
  if (process.argv.includes('--write')) writeFileSync(path(name),JSON.stringify(result)+'\n');
  else if (!isDeepStrictEqual(result,JSON.parse(readFileSync(path(name),'utf8')))) throw new Error(`Results changed: ${name}`);
}
if (import.meta.main) {
  if (process.argv.includes('--cost')) {
    await costs();
  } else if (process.argv.includes('--external')) {
    report('quaternius.json',await quaternius(process.env.STRIDE_WALK_GLB));
  } else {
    const lab = await gauge();
    if (process.argv.includes('--time')) timings(lab);
    else {
      const files = ['gauge.glb','clips.json','challenge.md','../../exports/motion-stride-0.1.0.tgz'];
      const sha = Object.fromEntries(files.map(f=>[f,sha256(readFileSync(path(f)))]));
      const result = run(lab.clips,lab.request);
      result.sha256 = sha;
      result.originalWindow = run(lab.clips,(...args)=>lab.request(...args,'wide'));
      report('results.json',result);
    }
  }
}
