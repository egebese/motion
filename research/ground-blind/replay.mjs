// Keep the original scorer, inputs and recorded run byte-for-byte intact.
// A replay runs the unchanged bench in a disposable tree below this repo so
// module resolution still reaches its locked Three.js. No downloaded meshes
// or baked motions are written there.
import assert from 'node:assert/strict';
import {spawnSync,execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {copyFileSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const base=fileURLToPath(new URL('../../',import.meta.url));
const source=join(base,'research/ground-blind');
const [mode,extra]=process.argv.slice(2);
if(extra || ![undefined,'--rc7','--current','--record-current'].includes(mode)) throw Error('Expected [--rc7 | --current | --record-current]');
const first=!mode;
const sha=path=>createHash('sha256').update(readFileSync(path)).digest('hex');
const inputs=JSON.parse(readFileSync(join(source,'inputs.json')));
const original=JSON.parse(readFileSync(join(source,'results.json')));
assert.equal(sha(join(source,'bench.mjs')),original.sha256.runner);
assert.equal(sha(join(source,'inputs.json')),original.sha256.inputs);
const stage=mkdtempSync(join(base,'.pack-ground-replay-'));
try {
  const lab=join(stage,'research/ground-blind');
  mkdirSync(lab,{recursive:true});
  mkdirSync(join(stage,'ground'));
  mkdirSync(join(stage,'benchmarks'));
  for(const name of ['bench.mjs','README.md','inputs.json']) copyFileSync(join(source,name),join(lab,name));
  copyFileSync(join(base,'benchmarks/field-score.mjs'),join(stage,'benchmarks/field-score.mjs'));
  if(first) {
    const archive=join(base,'exports/motion-ground-0.3.0-rc.6.tgz');
    assert.equal(sha(archive),inputs.rc6.tarballSha256);
    execFileSync('tar',['-xzf',archive,'--strip-components=1','-C',join(stage,'ground')]);
  } else {
    const pin=inputs.rc6;
    pin.version='motion-ground@'+readFileSync(join(base,'ground/Cargo.toml'),'utf8').match(/^version = "([^"]+)"$/m)[1];
    delete pin.tarballSha256;
    if(mode==='--rc7') {
      const archive=join(base,'exports/motion-ground-0.3.0-rc.7.tgz');
      assert.equal(sha(archive),'2588d07a2a589e48b1e2652bfb11529feb798d673118e1eb493ad55c39999377');
      execFileSync('tar',['-xzf',archive,'--strip-components=1','-C',join(stage,'ground')]);
      const rc7=JSON.parse(readFileSync(join(source,'followup.json')));
      pin.version=rc7.version;
      pin.sha256=rc7.executables;
    } else {
      pin.sha256['ground/surface.mjs']=null;
      for(const file of Object.keys(pin.sha256)) {
        copyFileSync(join(base,file),join(stage,file));
        pin.sha256[file]=sha(join(stage,file));
      }
    }
    writeFileSync(join(lab,'inputs.json'),JSON.stringify(inputs,null,2)+'\n');
  }
  const proc=spawnSync(process.execPath,[join(lab,'bench.mjs'),'--write'],{stdio:'inherit'});
  if(proc.error) throw proc.error;
  const got=JSON.parse(readFileSync(join(lab,'results.json')));
  assert.equal(got.sha256.protocol,original.sha256.protocol);
  assert.equal(got.rows.length,original.rows.length);
  const errors=got.rows.filter(r=>r.status.endsWith('-error'));
  assert.equal(proc.status,errors.length?1:0);
  assert(errors.every(r=>r.status==='bake-error'),'Input or measurement failure');
  if(!first) got.executables=inputs.rc6.sha256;
  const dest=join(source,first?'results.json':mode==='--rc7'?'followup.json':'rc8.json');
  if(mode==='--record-current') writeFileSync(dest,JSON.stringify(got,null,2)+'\n');
  else {
    // Node/V8 revisions may differ in the last few floating-point bits.
    const comparable=record=>JSON.parse(JSON.stringify(record,(k,v)=>k==='node'?undefined:typeof v==='number'?+v.toFixed(7):v));
    assert.deepEqual(comparable(got),comparable(JSON.parse(readFileSync(dest))));
    console.log(`Reproduced ${got.version}: ${got.total.passed}/${got.total.clips} passed, ${errors.length} recorded bake errors. Matching the record is not a pass on every clip.`);
  }
} finally {rmSync(stage,{recursive:true,force:true});}
