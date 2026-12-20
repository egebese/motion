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
  assert.equal(new Set(files).size,4);
  const tgz=files.find(f=>f.endsWith('.tgz')), crate=files.find(f=>f.endsWith('.crate'));
  const id=basename(crate,'.crate');
  assert.equal(basename(tgz,'.tgz'),id);
  run(work,'unzip','-q',join(output,'motion-ground.zip'));
  run(work,'unzip','-q',join(output,'motion-ground-site.zip'),'-d',site);
  inspect(kit);inspect(site);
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
  run(app,'npm','install',tgz,'three@0.187.0',...npmFlags);
  run(app,'npm','publish',tgz,'--dry-run','--offline','--tag','beta','--access','public','--ignore-scripts');
  run(app,process.execPath,'--input-type=module','--eval',`
    import assert from 'node:assert/strict';
    import {readFileSync} from 'node:fs';
    import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
    import {autoRepair} from 'motion-ground/three';
    import {ground} from 'motion-ground';
    const repair=await ground();
    const bytes=readFileSync('../site/research/ground-force/travel-walker.glb');
    const {scene,animations}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
    const brake=animations.find(a=>a.name==='Brake');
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
