// Counterfactual turns of the same WBDS development poses, not new recordings.
// +X forward, +Z right. Positive turn bends toward +Z; positive offset places
// the actor pivot to the right of the take's mean bilateral GTR midpoint.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {ground} from '../../ground/wasm.mjs';
import {controlBytes,observation,score} from './bench.mjs';

const file=name=>new URL(name,import.meta.url);
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const input=readFileSync(file('samples.json')),control=controlBytes(),wasm=readFileSync(file('../../ground/motion_ground.wasm'));
const rc4=await ground(control),current=await ground(wasm);
const markers=[0,3,6,9,13];

function laboratory({delta,speed}) {
  const {rows,options}=observation(delta,speed);
  const {frames,chains,hz}=options;
  let x=0,z=0;
  for(let f=0;f<frames;f++) for(let leg=0;leg<chains;leg++) {
    const i=32*(f*chains+leg);
    for(const k of markers) rows[i+k]-=speed*f/hz;
    x+=rows[i]; z+=rows[i+2];
  }
  return {rows,options,speed,hipX:x/(frames*chains),hipZ:z/(frames*chains)};
}

// One fixed local pivot P per take: P + R(theta)(lab - P) + factor*arc.
// Keep sway. Do not recenter each frame. The reference uses the SAME pivot
// and turn at factor 1, so only (factor - 1)*arc is unwanted translation.
function turn({rows:lab,options,speed,hipX:px,hipZ},degrees,offsetMm,factor) {
  const {frames,chains,hz}=options,rows=lab.slice(),pathDelta=new Float64Array(2*frames);
  const pz=hipZ+offsetMm/1000,yaw=degrees*Math.PI/180,radius=speed*(frames-1)/hz/yaw;
  for(let f=0;f<frames;f++) {
    const angle=yaw*f/(frames-1),c=Math.cos(angle),s=Math.sin(angle);
    const x=radius*s,z=radius*(1-c);
    pathDelta[2*f]=(factor-1)*x; pathDelta[2*f+1]=(factor-1)*z;
    for(let i=32*f*chains;i<32*(f+1)*chains;i+=32) for(const k of markers) {
      const a=lab[i+k]-px,b=lab[i+k+2]-pz;
      rows[i+k]=px+c*a-s*b+factor*x;
      rows[i+k+2]=pz+s*a+c*b+factor*z;
    }
  }
  return {rows,options,pathDelta};
}

// Both binaries see exactly the same observations and ordinary ABI options.
function solve(rows,options,offsetMm) {
  const labels=rc4.detect(rows,options);
  assert.deepEqual(current.detect(rows,options),labels);
  const run=repair=>{
    const walk=repair.walk(labels,options);
    const result=walk??repair(labels,options);
    assert(result.every(Number.isFinite));
    return {method:walk?'walk':'point',result};
  };
  const result=current.walk(labels,{...options,pivotOffset:offsetMm/1000});
  assert(result?.every(Number.isFinite));
  return {rc4:run(rc4),current:run(current),calibrated:{method:'pivot',result}};
}

function assess({method,result},{rows,options:{frames,chains},pathDelta},loads) {
  const beforeMm=[],afterMm=[],active=new Uint8Array(frames),after=new Float64Array(2*frames);
  for(let leg=0;leg<chains;leg++) {
    if(loads[leg]===null) continue;
    for(let f=0;f<frames;f++) {
      const i=32*(f*chains+leg);
      assert(result[i+12]===0||result[i+12]===1);
      active[f]=result[i+12];
      // The returned world ankle edit already includes root motion. Applied to
      // MT1, this gives the residual from the unedited nominal curved track.
      after[2*f]=pathDelta[2*f]+(result[i+23]-rows[i+6]);
      after[2*f+1]=pathDelta[2*f+1]+(result[i+25]-rows[i+8]);
    }
    for(const {full:[a,b]} of score({before:pathDelta,after,active},loads[leg]).stances) {
      assert(Number.isFinite(a+b));
      beforeMm.push(a); afterMm.push(b);
    }
  }
  assert(afterMm.length);
  return {method,beforeMm,afterMm};
}

// Separate coordinate sanity check, never pooled with the pivot sweep.
// Rotate displacement vectors too, but only translate absolute positions.
const world={degrees:37,xMetres:2.75,zMetres:-1.125};
const c=Math.cos(world.degrees*Math.PI/180),s=Math.sin(world.degrees*Math.PI/180);
function reframe({rows,pathDelta}) {
  for(let i=0;i<rows.length;i+=32) for(const k of markers) {
    const x=rows[i+k],z=rows[i+k+2];
    rows[i+k]=world.xMetres+c*x-s*z; rows[i+k+2]=world.zMetres+s*x+c*z;
  }
  for(let i=0;i<pathDelta.length;i+=2) {
    const x=pathDelta[i],z=pathDelta[i+1];
    pathDelta[i]=c*x-s*z; pathDelta[i+1]=s*x+c*z;
  }
}

const versions=['rc4','current','calibrated'];
const stats=values=>({meanMm:values.reduce((a,b)=>a+b,0)/values.length,maxMm:Math.max(...values),under10:values.filter(x=>x<10).length});
function evaluate(degrees,offsetMm,factor) {
  const records={},sanity={};
  for(const key of versions) sanity[key]={contactFlips:0,methodChanges:0,maxAnkleDiffMm:0,maxScoreDiffMm:0,thresholdFlips:0};
  for(const [id,{pose,loads}] of samples) {
    const trial=turn(pose,degrees,offsetMm,factor),base=solve(trial.rows,trial.options,offsetMm);
    const record=records[id]={};
    for(const key of versions) {
      const {method,beforeMm,afterMm}=assess(base[key],trial,loads);
      record.rawMm??=beforeMm;
      assert.deepEqual(beforeMm,record.rawMm);
      record[key]={method,afterMm};
    }
    reframe(trial);
    const moved=solve(trial.rows,trial.options,offsetMm);
    for(const key of versions) {
      const check=sanity[key],a=base[key].result,b=moved[key].result;
      const {method,beforeMm,afterMm}=assess(moved[key],trial,loads);
      if(record[key].method!==method) check.methodChanges++;
      for(let i=0;i<a.length;i+=32) {
        if(a[i+12]!==b[i+12]) check.contactFlips++;
        const dx=world.xMetres+c*a[i+23]-s*a[i+25]-b[i+23];
        const dz=world.zMetres+s*a[i+23]+c*a[i+25]-b[i+25];
        check.maxAnkleDiffMm=Math.max(check.maxAnkleDiffMm,1000*Math.hypot(dx,a[i+24]-b[i+24],dz));
      }
      assert.equal(afterMm.length,record.rawMm.length);
      afterMm.forEach((value,i)=>{
        assert(Math.abs(beforeMm[i]-record.rawMm[i])<1e-8);
        const original=record[key].afterMm[i];
        check.maxScoreDiffMm=Math.max(check.maxScoreDiffMm,Math.abs(value-original));
        if((value<10)!==(original<10)) check.thresholdFlips++;
      });
    }
  }
  const files=Object.values(records),raw=files.flatMap(r=>r.rawMm);
  assert.equal(raw.length,151);
  if(factor===1) assert(raw.every(x=>x===0));
  const summary={stances:raw.length,raw:stats(raw)};
  for(const key of versions) {
    const ids=Object.keys(records),pointFallbacks=ids.filter(id=>records[id][key].method==='point');
    const failedFiles=ids.filter(id=>records[id][key].afterMm.some(x=>x>=10));
    const values=files.flatMap(r=>r[key].afterMm);
    const fallback=pointFallbacks.flatMap(id=>records[id][key].afterMm);
    summary[key]={...stats(values),failedFiles,pointFallbacks,fallbackStances:fallback.length,fallbackUnder10:fallback.filter(x=>x<10).length};
  }
  return {degrees,offsetMm,factor,summary,sanity,records};
}

const samples=Object.entries(JSON.parse(input)).filter(([,v])=>!v.excluded).map(([id,v])=>[id,{pose:laboratory(v),loads:v.loads}]);
assert.equal(samples.length,18);
// Two different edits with exactly the same observations. Changing only
// the pivot by d adds d*(sin(theta),1-cos(theta)); removing d/r from
// the speed multiplier cancels that displacement at *every* marker.
function ambiguousPair(pose) {
  const offsetMm=100,degrees=90;
  const {hz,frames}=pose.options;
  const radius=pose.speed*(frames-1)/(hz*Math.PI/2);
  const factor=1-offsetMm/(1000*radius);
  const a=turn(pose,degrees,0,1),b=turn(pose,degrees,offsetMm,factor);
  let maxInputDiffM=0;
  for(let i=0;i<a.rows.length;i++) if(i%32<16 && i%32!==12)
    maxInputDiffM=Math.max(maxInputDiffM,Math.abs(a.rows[i]-b.rows[i]));
  assert(maxInputDiffM<1e-12);
  return {degrees,offsetMm,factor,maxInputDiffM,finalTargetSeparationMm:1000*Math.hypot(...b.pathDelta.slice(-2))};
}
const report={samplesSha256:hash(input),rc4WasmSha256:hash(control),wasmSha256:hash(wasm),files:samples.length,world,conditions:[]};
report.ambiguity=Object.fromEntries(samples.map(([id,{pose}])=>[id,ambiguousPair(pose)]));
console.log('Positive = right (+Z). Same 151 stances per row; full residual mean / worst mm, <10 incl. fallback, files failing / falling back.');
for(const factor of [1.12,1]) for(const degrees of [-90,90]) for(const offsetMm of [-100,-50,0,50,100]) {
  const run=evaluate(degrees,offsetMm,factor),{summary,sanity}=run;
  report.conditions.push(run);
  const row=versions.map(key=>{
    const m=summary[key],w=sanity[key];
    return `${key} ${m.meanMm.toFixed(3)}/${m.maxMm.toFixed(3)} ${m.under10} ${m.failedFiles.length}/${m.pointFallbacks.length}; world Δ max ${w.maxScoreDiffMm.toExponential(2)} mm, ${w.thresholdFlips} flips`;
  });
  console.log(`${factor===1?'nominal':'+12%'} ${degrees}° pivot ${offsetMm} mm: raw ${summary.raw.meanMm.toFixed(3)}; ${row.join(' | ')}`);
}
if(process.argv.includes('--write')) writeFileSync(file('stress.json'),JSON.stringify(report,null,2)+'\n');
