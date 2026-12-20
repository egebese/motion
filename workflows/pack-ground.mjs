// Build a small reusable library twice and a complete, editable study kit.
// Does not publish to either registry. Only explicit artefacts enter the zip.
import {execFileSync} from 'node:child_process';
import {cpSync,existsSync,lstatSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {join,dirname,basename} from 'node:path';
import {localizeKit} from './ground-offline.mjs';
import {prepareAssets,staticSite} from './ground-release.mjs';
const base=fileURLToPath(new URL('../',import.meta.url)),out=join(base,'exports');
const stage=mkdtempSync(join(base,'.pack-ground-')),kit=join(stage,'motion-ground');
const target=join(stage,'target'),npm=join(stage,'js'),rust=join(stage,'rust');
const version=readFileSync(join(base,'ground/Cargo.toml'),'utf8').match(/^version = "([^"]+)"$/m)[1];
const crate=`motion-ground-${version}.crate`,tgz=`motion-ground-${version}.tgz`;
const copy=(from,to)=>{
  mkdirSync(dirname(to),{recursive:true});
  cpSync(from,to,{recursive:true,filter:p=>{
    const name=basename(p);
    if((name.startsWith('.') && name!=='.gitignore') || ['__pycache__','target','Library','Temp','Logs','obj','node_modules'].includes(name) || /\.(blend1|log|tmp|pem|key)$/.test(name)) return false;
    if(lstatSync(p).isSymbolicLink()) throw Error(`Refusing symlink in release: ${p}`);
    return true;
  }});
};
const file=(path,content)=>writeFileSync(path,JSON.stringify(content,null,2)+'\n');
const manifest=JSON.parse(readFileSync(join(base,'package.json')));
const dir=join(base,'ground');
try {
  mkdirSync(out,{recursive:true});
  for(const name of ['src','Cargo.toml','Cargo.lock','tests','motion_ground.h','ABI.md','examples','GETTING_STARTED.md']) copy(join(dir,name),join(rust,name));
  for(const name of ['wasm.mjs','rig.mjs','clip.mjs','anatomy.mjs','surface.mjs','motion_ground.wasm','ABI.md','THIRD_PARTY.md']) copy(join(dir,name),join(npm,name));
  for(const dest of [rust,npm]) copy(join(base,'LICENSE'),join(dest,'LICENSE'));
  copy(join(dir,'GETTING_STARTED.md'),join(npm,'README.md'));
  file(join(npm,'package.json'),{
    name:'motion-ground',version,type:'module',license:'MIT',
    description:'Detect and repair foot and hand contacts with Rust / WebAssembly',
    keywords:['animation','foot-sliding','gltf','three','wasm','ik'],
    sideEffects:false,publishConfig:{tag:'beta',access:'public'},
    exports:{'.':'./wasm.mjs','./three':'./clip.mjs','./rig':'./rig.mjs','./motion_ground.wasm':'./motion_ground.wasm'},
    peerDependencies:{three:'^0.187.0'},peerDependenciesMeta:{three:{optional:true}}
  });
  execFileSync('npm',['pack','--ignore-scripts','--pack-destination',out],{cwd:npm,stdio:'inherit'});
  execFileSync('cargo',['package','--offline','--allow-dirty','--target-dir',target],{cwd:rust,stdio:'inherit'});
  copy(join(target,'package',crate),join(out,crate));
  if(!process.argv.includes('--modules-only')) assembleKit();
} finally {rmSync(stage,{recursive:true,force:true});}

function assembleKit() {
  for(const name of ['LICENSE','.gitignore','.github/workflows/ground.yml','BETA.md','ground','characters/gauge','studies/11-escort','exports/motion-stride-0.1.0.tgz',
    'studies/12-ground','tests/ground.test.mjs','tests/ground-clip.test.mjs','tests/ground-auto.test.mjs',
    'benchmarks/field-protocol.mjs','benchmarks/field-score.mjs','benchmarks/field-source.mjs','benchmarks/ground-field.mjs',
    'tests/ground-field.test.mjs','tests/ground-roll.test.mjs','tests/ground-play.test.mjs','research/ground-force','research/ground-air',
    'research/ground-blind/README.md','research/ground-blind/bench.mjs','research/ground-blind/results.json',
    'research/ground-blind/inputs.json','research/ground-blind/replay.mjs','research/ground-blind/followup.json',
    'research/ground-blind/flow.json','research/ground-blind/rc8.json','research/ground-blind/flow-rc8.json',
    'exports/motion-ground-0.3.0-rc.6.tgz','exports/motion-ground-0.3.0-rc.7.tgz',
    'tests/ground-native.test.mjs',
    'exports/motion-ground-0.3.0-rc.1.tgz','exports/motion-ground-0.3.0-rc.2.tgz',
    'exports/motion-ground-0.3.0-rc.3.tgz','exports/motion-ground-0.3.0-rc.4.tgz',
    'exports/motion-ground-0.3.0-rc.5.tgz','benchmarks/ground-flow.mjs',
    'research/stride-data/extract.py','research/stride-data/README.md',
    'benchmarks/ground.mjs','benchmarks/ground-time.mjs',
    'benchmarks/ground-sole.mjs','benchmarks/ground-ual.mjs','benchmarks/ground-host.py','benchmarks/ground-reach.mjs',
    'workflows/export-ground.mjs','workflows/ground-hosts.mjs','workflows/pack-ground.mjs','workflows/ground-offline.mjs',
    'workflows/ground-release.mjs','workflows/ground-walker.mjs','workflows/check-ground-release.mjs',
    'integrations/blender/ground','integrations/unity/README.md','integrations/unity/Assets/MotionGround',
    'integrations/unity/ProjectSettings/ProjectVersion.txt','integrations/unity/Packages/manifest.json',
    'integrations/unity/verify.sh','integrations/unreal/MotionTransfer.uproject','integrations/unreal/Config/DefaultEngine.ini',
    'integrations/unreal/ground','exports/ground',`exports/${crate}`,`exports/${tgz}`]) copy(join(base,name),join(kit,name));
  for(const path of ['studies/12-ground/play.html','studies/12-ground/index.html','studies/12-ground/results.json','studies/12-ground/auto-results.json',
    'studies/12-ground/field.html','studies/12-ground/field.json','research/ground-force/results.json',
    'research/ground-force/roll.json','research/ground-force/phase.json','research/ground-air/results.json',
    'research/ground-force/paths.json','ground/evidence/hosts-walk.json',
    'research/ground-force/adaptive.json','research/ground-force/dynamic.json',
    'research/ground-force/game.json','research/ground-force/travel.glb',
    'research/ground-force/pivot.json','research/ground-force/landing.json',
    'research/ground-force/first-rc5.json','research/ground-force/first-rc5.wasm','ground/evidence/hosts-walk-rc4.json',
    'research/ground-force/curves.json','research/ground-force/styles.json',
    'ground/evidence/flow.json','ground/evidence/hosts-walk-rc5.json','research/ground-force/styles-rc5.json',
    'research/ground-force/stress.json','research/ground-force/travel-knight.glb','research/ground-force/travel-walker.glb',
    'ground/evidence/hosts.json','ground/libmotion_ground.dylib']) {
    if(!existsSync(join(kit,path))) throw Error('Missing study artifact: '+path);
  }
  const name='motion-ground-lab', dependencies={three:manifest.dependencies.three,'motion-stride':'file:exports/motion-stride-0.1.0.tgz'};
  file(join(kit,'package.json'),{name,type:'module',private:true,engines:{node:'>=22.12'},
    scripts:{...Object.fromEntries(Object.entries(manifest.scripts).filter(([key])=>key==='start'||key.includes('ground'))),
      test:'node --test --test-concurrency=1 tests/ground*.test.mjs research/ground-force/bench.test.mjs'},dependencies});
  const lock=JSON.parse(readFileSync(join(base,'package-lock.json')));
  const packages={'':{name,dependencies,engines:{node:'>=22.12'}}};
  for(const id of Object.keys(dependencies)) {
    const key='node_modules/'+id;
    const {dev,...entry}=lock.packages[key];
    packages[key]=entry;
  }
  file(join(kit,'package-lock.json'),{name,lockfileVersion:3,requires:true,packages});
  copy(join(kit,'BETA.md'),join(kit,'README.md'));
  localizeKit(kit,crate,tgz);
  prepareAssets(kit);
  for(const host of ['blender','unity','unreal']) {
    const folder=join(kit,'demos',host),archive=folder+'.zip';
    copy(join(base,'demos',host),folder);
    for(const name of ['LICENSE','ground/THIRD_PARTY.md']) copy(join(base,name),join(folder,basename(name)));
    execFileSync('zip',['-qrX',archive,host],{cwd:dirname(folder)});
    copy(archive,join(base,'demos',host+'.zip'));
  }
  const zip='motion-ground.zip',web='motion-ground-site.zip',site=join(stage,'site');
  execFileSync('zip',['-qrX',zip,'motion-ground'],{cwd:stage});
  staticSite(base,kit,site,crate,tgz);
  execFileSync('zip',['-qrX',join(stage,web),'.'],{cwd:site});
  for(const path of [zip,web]) copy(join(stage,path),join(out,path));
  const checks=[zip,web,crate,tgz].map(name=>createHash('sha256').update(readFileSync(join(out,name))).digest('hex')+'  '+name);
  writeFileSync(join(out,'motion-ground.sha256'),checks.join('\n')+'\n');
  console.log(checks.join('\n'));
}
