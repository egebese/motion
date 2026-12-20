// Checks the files a consumer will receive, not the working checkout.
// Publishing commands are dry runs only; no auth or repository access needed.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename, dirname, join, relative, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {decodeBlend} from './ground-release.mjs';

const output = fileURLToPath(new URL('../exports/', import.meta.url));
const work = mkdtempSync(join(tmpdir(), 'motion-consumer-'));
const kit = join(work,'motion-ground'), site = join(work,'site'), app = join(work,'app');
const run = (cwd,cmd,...args) => execFileSync(cmd,args,{cwd,stdio:'inherit',env:{...process.env,CARGO_TARGET_DIR:join(work,'target')}});
const read = path => readFileSync(path,'utf8');
const npmFlags = ['--ignore-scripts','--no-fund','--no-audit','--prefer-offline'];
function inspect(root) {
  for (const entry of readdirSync(root,{recursive:true,withFileTypes:true})) {
    if (entry.isDirectory()) continue;
    const path = join(entry.parentPath,entry.name);
    assert(entry.isFile() && !/^(?:\.env|\.npmrc|\.netrc|id_rsa)/.test(entry.name), `Forbidden release entry: ${path}`);
    if (root===site) assert(!/\.(?:dylib|exe|so|dll|py|cs|uasset)$/.test(path),path);
    const bytes = path.endsWith('.blend') ? decodeBlend(path) : readFileSync(path);
    if (bytes.includes('/Users/') || bytes.includes('PRIVATE KEY-----')) {
      if (/\/Users\/(?!Shared\/)[\w.-]+|-----BEGIN (?:OPENSSH |RSA |EC )?PRIVATE KEY-----/.test(bytes.toString('latin1'))) throw Error(`Private metadata: ${path}`);
    }
    if (!path.endsWith('.html')) continue;
    for (const [,url] of bytes.toString().matchAll(/\b(?:src|href)=["']([^"']+)["']/g)) {
      if (/^(?:https?:|data:|#)/.test(url)) continue;
      const target = resolve(dirname(path),decodeURIComponent(url.split(/[?#]/)[0]));
      assert(!relative(root,target).startsWith('..') && existsSync(target), `Broken link: ${path} → ${url}`);
    }
  }
}
try {
  const lines=read(join(output,'motion-ground.sha256')).trim().split('\n');
  const files=lines.map(line=>{
    const [sha,name]=line.split('  ');
    assert(name && name===basename(name));
    const path=join(output,name);
    assert.equal(createHash('sha256').update(readFileSync(path)).digest('hex'),sha,name);
    return path;
  });
  assert.equal(new Set(files).size,6);
  const tgz=files.find(f=>basename(f).startsWith('motion-ground-') && f.endsWith('.tgz')),crate=files.find(f=>f.endsWith('.crate'));
  const id=basename(crate,'.crate');
  const upm=files.find(f=>basename(f).startsWith('com.motion.ground-'));
  const plugin=files.find(f=>f.endsWith('-Mac-arm64.zip'));
  assert.equal(basename(upm),id.replace('motion-ground-','com.motion.ground-')+'.tgz');
  const upmInfo=JSON.parse(execFileSync('tar',['-xOzf',upm,'package/package.json']));
  assert.equal(upmInfo.name,'com.motion.ground');
  assert.equal('motion-ground-'+upmInfo.version,id);
  assert(execFileSync('tar',['-xOzf',upm,'package/LICENSE.md'],{encoding:'utf8'}).includes('Permission is hereby granted'));
  run(work,'unzip','-q',plugin);
  const native=join(work,'MotionGround/Source/ThirdParty/Mac/libmotion_ground.dylib');
  assert.equal(createHash('sha256').update(readFileSync(native)).digest('hex'),read(native+'.sha256').trim());
  inspect(join(work,'MotionGround'));
  for(const name of ['LICENSE','THIRD_PARTY.md']) assert(existsSync(join(work,'MotionGround/Resources',name)));
  run(work,'unzip','-q',join(output,'motion-ground.zip'));
  run(work,'unzip','-q',join(output,'motion-ground-site.zip'),'-d',site);
  inspect(kit);inspect(site);
  assert(read(join(site,'ground/THIRD_PARTY.md')).includes('Emscripten authors'));
  assert(existsSync(join(kit,'demos/blender/GPL-3.0.txt')));
  for(const path of [upm,plugin]) assert(readFileSync(join(kit,'exports',basename(path))).equals(readFileSync(path)));
  for(const f of readdirSync(join(kit,'research/ground-external'),{recursive:true}))
    assert(!/\.(?:bvh|glb|vrm|fbx|zip|npz)$/i.test(f),'External holdout media: '+f);
  for(const host of ['blender','unity','unreal']) {
    const path=join('demos',host+'.zip');
    assert(readFileSync(join(site,path)).equals(readFileSync(join(kit,path))),`Mismatched ${host} demo`);
    const extracted=join(work,host);
    run(work,'unzip','-q',join(site,path),'-d',extracted);
    inspect(extracted);
    for(const file of readdirSync(join(kit,'demos',host),{recursive:true,withFileTypes:true})) {
      if(file.isDirectory()) continue;
      const source=join(file.parentPath,file.name);
      assert(readFileSync(source).equals(readFileSync(join(extracted,relative(join(kit,'demos'),source)))),source);
    }
  }
  assert(readFileSync(join(site,'exports/motion-ground.zip')).equals(readFileSync(join(output,'motion-ground.zip'))),
    'The optional source download must be the same audited kit');
  for (const root of [kit,site]) for (const path of [tgz,crate]) {
    assert(readFileSync(join(root,'exports',basename(path))).equals(readFileSync(path)));
  }
  console.log('Checksums, shipped package identity, HTML paths and private metadata: OK');
  run(kit,'npm','ci',...npmFlags);
  run(kit,'npm','test');
  if(process.env.GROUND_BLIND_CACHE) {
    run(kit,'npm','run','bench:ground:blind');
    run(kit,process.execPath,'research/ground-blind/replay.mjs','--rc7');
    run(kit,'npm','run','bench:ground:followup');
    run(kit,'npm','run','bench:ground:followup:flow');
  }
  const flow=join(kit,'ground/evidence/flow.json'), expected=readFileSync(flow);
  run(kit,'npm','run','bench:ground:flow');
  assert(readFileSync(flow).equals(expected),'The packaged playback results differ from the shipped evidence');
  mkdirSync(app);
  writeFileSync(join(app,'package.json'),'{"private":true,"type":"module"}\n');
  run(app,'tar','-xzf',crate);
  run(join(app,id),'cargo','test','--offline','--locked','--quiet');
  run(join(app,id),'cargo','run','--offline','--locked','--quiet','--example','contact');
  // Cargo needs the registry index even with zero dependencies. A dry run
  // packages and builds the crate, then stops before the upload.
  run(join(kit,'ground'),'cargo','publish','--dry-run','--registry','crates-io','--locked');
  run(app,'npm','install',tgz,...npmFlags);
  const binary=join(app,'node_modules/.bin/motion');
  const asset=join(kit,'studies/12-ground/people/hiker.glb');
  const options=['--speed','0.6','--clip','walk'];
  const command=(...args)=>JSON.parse(execFileSync(binary,args,{cwd:app}));
  const inspected=command('inspect',asset,...options);
  const fixed=command('fix',asset,'-o','avatar.glb',...options);
  const compared=command('compare',asset,'avatar.glb',...options);
  assert.deepEqual(compared.clips[0].before,inspected.clips[0].before);
  assert.deepEqual(compared.clips[0].after,fixed.clips[0].after);
  assert(fixed.clips[0].status==='repaired' && compared.clips[0].after.peakSlideMm<10);
  assert(existsSync(join(app,'node_modules/motion-ground/skills/motion-ground/SKILL.md')));
  assert(!readdirSync(join(app,'node_modules/motion-ground'),{recursive:true}).some(f=>/\.(?:bvh|glb|vrm|fbx|zip|npz)$/i.test(f)));
  run(app,'npm','publish',tgz,'--dry-run','--offline','--tag','beta','--access','public','--ignore-scripts');
  run(app,process.execPath,'--input-type=module','--eval',`
    import assert from 'node:assert/strict';
    import {readFileSync} from 'node:fs';
    import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
    import {autoRepair} from 'motion-ground/three';
    import {ground} from 'motion-ground';
    import {adaptTravel} from 'motion-ground/travel';
    const repair=await ground();
    const bytes=readFileSync('../site/research/ground-force/travel-walker.glb');
    const {scene,animations}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
    const brake=animations.find(a=>a.name==='Brake');
    const adapted=await adaptTravel(scene,brake,[.12,0],{repair});
    assert(adapted.changed && adapted.clip.duration===brake.duration);
    assert(adapted.clip.tracks.every(t=>t.values.every(Number.isFinite)));
    for(const [opt,method] of [[{},'plant'],[{sourceSpeed:1},'carrier'],[{grounded:false},'bypass']]) {
      const {detection:d,clip,rawClip,solution}=await autoRepair(scene,brake,{repair,...opt});
      assert.equal(d.method,method);
      assert.equal(clip.duration,brake.duration);
      assert.equal(rawClip.duration,brake.duration);
      assert(solution.every(Number.isFinite));
      assert.equal(d.spans.length>0,method!=='bypass');
    }
  `);
  console.log(`${id}: independent crate and npm installs, release dry runs and actual GLB repair passed. Nothing published.`);
} finally {
  rmSync(work,{recursive:true,force:true});
}
