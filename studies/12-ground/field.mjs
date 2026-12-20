import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {autoRepair} from '../../ground/clip.mjs';
import {reference,score} from '../../benchmarks/field-score.mjs';
import {trials} from '../../benchmarks/field-protocol.mjs';
import {createPair} from './pair.mjs';
import {readGlb,writeGlb} from './glb.mjs';

const $=id=>document.getElementById(id);
const mm=v=>v===0?'0':v<.005?'<0.01':v.toFixed(v<10?2:1);
const assets=new Map();
const host=$('stage');
let pair,report,current,generation=0;
let time=0,rate=.25,foot=0,view='body',playing=!matchMedia('(prefers-reduced-motion: reduce)').matches;
let last=0,dirty=true,visible=true;

function options(id,rows,selected) {
  $(id).replaceChildren(...rows.map(([value,label])=>new Option(label,value,false,value===selected)));
}
function press(id,key,value) {
  for(const b of $(id).querySelectorAll('button')) b.setAttribute('aria-pressed',String(b.dataset[key]===String(value)));
}
function play(on) {
  playing=on;
  $('play').setAttribute('aria-label',on?'Pause':'Play');
  $('play').querySelector('path').setAttribute('d',on?'M7 5h3.4v14H7zM13.6 5H17v14h-3.4z':'M8 5v14l11-7z');
}
function camera(name) {
  view=name;
  pair.setView(view);
  press('views','view',view);dirty=true;
}
function select(row) {
  const actions=report.rows.filter(r=>r.model===row.model && r.condition==='game');
  const speeds=report.rows.filter(r=>r.model===row.model && r.clipIndex===row.clipIndex);
  $('model').value=row.model;
  options('motion',actions.map(r=>[String(r.clipIndex),r.title]),String(row.clipIndex));
  options('condition',speeds.map(r=>[r.condition,`${Math.hypot(...r.velocity).toFixed(2)} m/s${r.condition==='stress'?' · +12%':''}`]),row.condition);
  $('condition').disabled=speeds.length===1;
}
function fail(e) {
  host.dataset.state='error';$('status').textContent=e.message;
  $('download').disabled=true;
  console.error(e);
}
async function load(row) {
  const ticket=++generation,model=report.models.find(m=>m.id===row.model);
  current=null;select(row);pair.clear();
  $('save').textContent='';$('download').disabled=true;
  host.dataset.state='loading';$('status').textContent=`Loading ${model.title}…`;
  document.querySelector('.measurements').inert=true;
  try {
    if(!assets.has(model.id)) {
      const response=await fetch(model.file);
      if(!response.ok) throw Error(`Missing model: ${model.title}`);
      const asset=await readGlb(await response.arrayBuffer());
      assets.set(model.id,asset);
    }
    if(generation!==ticket) return;
    const {scene,clips}=assets.get(model.id),clip=clips[row.clipIndex];
    const made=await autoRepair(scene,clip,{travel:u=>row.velocity.map(v=>v*clip.duration*u),looped:row.looped});
    if(generation!==ticket) return;
    // Only the evaluator sees these windows. Run it on the actual textured
    // model so the headline and graph come from the playback in this tab.
    const ref=reference(scene,clip,trials[model.id].carrier,row.windows),traces=[],original=[],corrected=[];
    const distance=points=>points.map(p=>1000*Math.hypot(p.x-points[0].x,p.z-points[0].z));
    const metrics=score(ref,made,made.stride,(i,a,b)=>{
      traces[i]=[distance(a),distance(b)];original[i]=a;corrected[i]=b;
    });
    ref.actor.stop();
    const rest=clone(made.root);
    // The source includes mutually exclusive equipment all visible at once.
    // Leave the download alone; hide only those options on BOTH actors.
    if(model.id==='knight') for(const slot of ['handslotl','handslotr']) made.root.getObjectByName(slot).visible=false;
    const figures=[{root:clone(made.root),clip:made.rawClip,traces:original},{root:made.root,clip:made.clip,traces:corrected}];
    const {run}=pair.load({...made.detection,figures,fitSurface:true,windows:row.windows,duration:clip.duration,stride:made.stride});
    current={model,row,made,metrics,traces,rest,run,duration:clip.duration};
    const url=new URL(location.href);url.searchParams.set('case',row.id);history.replaceState(null,'',url);
    foot=metrics.peaks[0].rawSkinMm>=metrics.peaks[1].rawSkinMm?0:1;
    time=row.windows[foot].from*clip.duration;
    camera(view);present();plot();
    host.dataset.case=row.id;host.dataset.state='ready';$('status').textContent='';
    document.querySelector('.measurements').inert=false;
    $('download').disabled=false;dirty=true;
  } catch(e) { if(generation===ticket) fail(e); }
}
function present() {
  const {metrics:m,model,row}=current;
  $('raw').textContent=mm(m.rawSkinMm);$('fixed').textContent=mm(m.fixedSkinMm);
  const gain=m.rawSkinMm-m.fixedSkinMm;
  $('result').textContent=Math.abs(gain)<=.1?'No meaningful difference (within 0.1 mm)':
    `${mm(Math.abs(gain))} mm ${gain>0?'less':'more'} slide at ${Math.hypot(...row.velocity).toFixed(2)} m/s`;
  $('fixed').style.color=Math.abs(gain)<=.1?'var(--ink)':gain>0?'var(--pass)':'var(--fail)';
  $('split').textContent=`${model.split==='holdout'?'Held-out rig':'Development rig'} · ${current.duration.toFixed(2)} s`;
  $('title').textContent=`${model.title} / ${row.title}`;
  $('measures').replaceChildren();
  for(const [label,a,b] of [['Sole vertex',m.rawSkinMm,m.fixedSkinMm],['Toe joint',m.rawMm,m.fixedMm]]) {
    const tr=$('measures').insertRow();
    for(const text of [label,mm(a)+' mm',mm(b)+' mm']) tr.insertCell().textContent=text;
  }
  $('alternatives').textContent=`Same detector, sole vertex: IK alone ${mm(row.ikOnly.fixedSkinMm)} mm · root alone ${mm(row.rootOnly.fixedSkinMm)} mm.`;
  $('credit').textContent=`${model.artist} · ${model.license}`;$('credit').href=model.source;$('file').href=model.file;
}
function plot() {
  const {row,traces}=current,w=row.windows[foot];
  press('feet','foot',foot);
  $('window').textContent=`${Math.round(w.from*100)}–${Math.round(w.to*100)}% of cycle${w.to>1?' · across seam':''}`;
  const [a,b]=traces[foot],max=Math.ceil(Math.max(1,...a,...b));
  $('extent').textContent=`${max} mm`;
  const path=series=>series.map((y,i)=>`${i?'L':'M'}${(2+i*295/(series.length-1)).toFixed(2)} ${(106-y*94/max).toFixed(2)}`).join('');
  $('beforeLine').setAttribute('d',path(a));$('afterLine').setAttribute('d',path(b));
  dirty=true;
}
function tick(now) {
  const dt=Math.min(.1,(now-last)/1000);last=now;
  if(visible && current && (dirty||playing)) {
    const {run,duration,row}=current;
    if(playing) time=(time+dt*rate)%run;
    const u=pair.frame(time,playing?dt:0),w=row.windows[foot];
    const t=((u<w.from?u+1:u)-w.from)/(w.to-w.from);
    $('cursor').style.visibility=t>=0&&t<=1?'visible':'hidden';
    $('cursor').setAttribute('transform',`translate(${2+295*t} 0)`);
    $('clock').textContent=(u*duration).toFixed(2)+' s';$('scrub').value=u;
    dirty=false;
  }
  requestAnimationFrame(tick);
}
function seek(t) {
  if(!current) return;
  play(false);time=(t+current.run)%current.run;dirty=true;
}
function bind() {
  $('model').onchange=()=>{
    const active=report.rows.find(r=>r.model===$('model').value && r.condition===$('condition').value);
    load(active);
  };
  $('motion').onchange=$('condition').onchange=()=>{
    const rows=report.rows.filter(r=>r.model===$('model').value && r.clipIndex===+$('motion').value);
    load(rows.find(r=>r.condition===$('condition').value)??rows[0]);
  };
  $('play').onclick=()=>play(!playing);
  $('back').onclick=()=>seek(time-1/60);$('fwd').onclick=()=>seek(time+1/60);
  $('scrub').oninput=e=>{if(current) seek(+e.target.value*current.duration);};
  $('rate').onclick=e=>{if(e.target.dataset.rate) {rate=+e.target.dataset.rate;press('rate','rate',rate);}};
  $('views').onclick=e=>{if(e.target.dataset.view) camera(e.target.dataset.view);};
  $('feet').onclick=e=>{if(e.target.dataset.foot!==undefined && current) {foot=+e.target.dataset.foot;plot();seek(current.duration*current.row.windows[foot].from);}};
  $('focus').onclick=()=>{
    if(!current) return;
    time=current.row.windows[foot].from*current.duration;rate=.1;press('rate','rate',rate);camera('feet');play(true);
    if(!visible) host.scrollIntoView({block:'center'});
  };
  const layers=()=>{pair.show({marks:false,trails:$('marks').checked,bones:$('bones').checked});dirty=true;};
  $('marks').onchange=$('bones').onchange=layers;layers();
  $('download').onclick=save;
  pair.onmove=pair.onstale=()=>{dirty=true;};
  new IntersectionObserver(entries=>{visible=entries.at(-1).isIntersecting;dirty=true;}).observe(host);
  document.addEventListener('keydown',e=>{
    if(e.target.closest('button,input,select,a,[role=application]') || e.altKey || e.ctrlKey || e.metaKey) return;
    const id={' ':'play',',':'back','.':'fwd'}[e.key];
    if(id) {e.preventDefault();$(id).click();}
  });
}
async function save() {
  const item=current;if(!item) return;
  const {rest,made,model,row}=item;
  $('download').disabled=true;$('save').textContent='Writing the GLB…';
  try {
    const note={source:model.source,artist:model.artist,license:model.license,clip:row.clip,changes:'Repaired pose tracks and added travel',stride:made.stride.toArray(),looped:row.looped};
    if(model.id==='walker') note.licenseUrl='https://creativecommons.org/licenses/by/4.0/';
    const file=await writeGlb(rest,made.clip,note),link=document.createElement('a');
    link.download=row.id+'-ground.glb';link.href=URL.createObjectURL(new Blob([file],{type:'model/gltf-binary'}));
    link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    if(current===item) $('save').textContent='World travel is baked in. Do not apply it twice.';
  } catch(e) { if(current===item) $('save').textContent=e.message; }
  finally { if(current===item) $('download').disabled=false; }
}
try {
  const response=await fetch('./field.json');
  if(!response.ok) throw Error('Missing measurements. Run npm run bench:ground:field.');
  report=await response.json();
  pair=createPair(host,$('scene'),$('pad'));
  options('model',report.models.map(m=>[m.id,m.title]));
  bind();play(playing);requestAnimationFrame(tick);
  const id=new URLSearchParams(location.search).get('case');
  await load(report.rows.find(r=>r.id===id)??report.rows[0]);
} catch(e) { fail(e); }
