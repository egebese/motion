import {createHash} from 'node:crypto';
import {open,unlink} from 'node:fs/promises';
import {parseFile,writeRepairs} from './files.mjs';
import {compareReplay,veto} from './doctor.mjs';
import {review,followThrough} from './review.mjs';

const digest=data=>createHash('sha256').update(data).digest('hex');
async function load(path) {
  const f=await open(path,'r');
  try {
    const stat=await f.stat();
    if(!stat.isFile() || stat.size>256*1024*1024) throw Error('Expected a regular GLB up to 256 MiB');
    const bytes=await f.readFile();
    const asset=await parseFile(bytes);
    if(!asset.animations.length) throw Error('No animation clips in '+path);
    return {bytes,...asset};
  } finally {await f.close();}
}

export async function save(path,bytes) {
  const file=await open(path,'wx');
  try {await file.writeFile(bytes);}
  catch(e) {await file.close();await unlink(path);throw e;}
  await file.close();
}

// Don't compare measurements across unrelated meshes, even if skeleton names match.
function topology(scene) {
  const hash=createHash('sha256');
  scene.traverse(m=>{
    if(!m.isSkinnedMesh) return;
    hash.update(JSON.stringify(m.skeleton.bones.map(b=>b.name)));
    for(const key of ['position','skinIndex','skinWeight']) {
      const a=m.geometry.attributes[key];
      hash.update(JSON.stringify([a.itemSize,a.count,a.normalized]));
      hash.update(a.array);
    }
  });
  return hash.digest('hex');
}

function sameAction(a,b) {
  return a.duration===b.duration && a.tracks.length===b.tracks.length && a.tracks.every((t,i)=>{
    const u=b.tracks[i];
    return t.name===u.name && t.getInterpolation()===u.getInterpolation() && ['times','values'].every(key=>
      t[key].length===u[key].length && t[key].every((x,j)=>x===u[key][j]));
  });
}

function select(animations,clip) {
  const indices=animations.map((_,i)=>i);
  if(clip===undefined) return indices;
  const selected=indices.filter(i=>typeof clip==='string'?animations[i].name===clip:i===clip);
  if(selected.length!==1) throw Error('Expected exactly one clip matching '+JSON.stringify(clip)+' (use a zero-based index for duplicates)');
  return selected;
}

export async function execute({command,input,other,output,clip,speed,looped,floor,issues}) {
  if(!['inspect','fix','compare'].includes(command)) throw Error('Expected inspect, fix or compare');
  if((command==='fix')!==(output!==undefined) || command==='fix'&&!output) throw Error('Only fix requires an output path');
  if((command==='compare')!==(other!==undefined)) throw Error('Only compare requires a second input');
  const source=await load(input),comparison=other===undefined?null:await load(other);
  if(comparison && topology(source.scene)!==topology(comparison.scene)) throw Error('Different skinned geometry or joint order');
  const selected=select(source.animations,clip);
  if(issues!==undefined && selected.length!==1) throw Error('Select one clip for a targeted report');
  const result={schema:'motion-ground/1',command,inputSha256:digest(source.bytes),
    units:{time:'s',speed:'m/s',position:'m',acceleration:'m/s²',displacement:'mm',angle:'deg'},clips:[]};
  const changes=new Map(),contexts=new Map();
  for(const i of selected) {
    const original=source.animations[i];
    const {report,take,context}=await review(source.scene,original,{speed,looped,floor,issues,inspect:command!=='fix'});
    report.index=i;result.clips.push(report);
    if(comparison && context) {
      const candidate=comparison.animations[i];
      if(!candidate||original.name!==candidate.name) throw Error('Different action index or name at '+i);
      // Untouched in-place actions still need the same game displacement. A
      // changed action must already contain the bake: never mask missing travel.
      const unedited=sameAction(original,candidate);
      report.after=unedited?report.before:compareReplay(context,comparison.scene,candidate);
      report.status='compared';
      report.reasons=unedited?['unchanged']:veto(report.before,report.after);
      if(!unedited && !report.detection.looped) {
        report.followThrough=followThrough(take,comparison.scene,candidate,report);
        report.reasons.push(...report.followThrough.reasons);
      }
    }
    if(command==='fix' && report.status==='repaired') {
      changes.set(i,take);contexts.set(i,context);
    }
  }
  if(comparison) result.otherSha256=digest(comparison.bytes);
  if(command==='fix') {
    let bytes=source.bytes;
    if(changes.size) {
      bytes=await writeRepairs(source.bytes,changes);
      const exported=await parseFile(bytes);
      if(topology(source.scene)!==topology(exported.scene)) throw Error('Export changed skinned geometry');
      for(const entry of result.clips) {
        if(!changes.has(entry.index)) continue;
        const candidate=exported.animations[entry.index];
        if(candidate?.name!==entry.name) throw Error('Export changed action order or name');
        entry.after=compareReplay(contexts.get(entry.index),exported.scene,candidate);
        entry.reasons=veto(entry.before,entry.after);
        if(!entry.detection.looped) {
          entry.followThrough=followThrough(changes.get(entry.index),exported.scene,candidate,entry);
          entry.reasons.push(...entry.followThrough.reasons);
        }
        if(entry.reasons.length) {
          entry.status='refused';entry.attempt=entry.after;entry.after=entry.before;
          entry.reasons.unshift('export-regression');changes.delete(entry.index);
        }
      }
      if(changes.size!==contexts.size) {
        // Rebuild from source; dropping one action must not alter a sibling.
        bytes=changes.size?await writeRepairs(source.bytes,changes):source.bytes;
        if(changes.size) {
          const final=await parseFile(bytes);
          for(const entry of result.clips) if(changes.has(entry.index)) {
            const action=final.animations[entry.index];
            entry.after=compareReplay(contexts.get(entry.index),final.scene,action);
            if(veto(entry.before,entry.after).length || !entry.detection.looped &&
                followThrough(changes.get(entry.index),final.scene,action,entry).reasons.length)
              throw Error('Unstable multi-action export; no output written');
          }
        }
      }
    }
    await save(output,bytes);
    result.outputSha256=digest(bytes);result.edited=[...changes.keys()];
  }
  return result;
}
