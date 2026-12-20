// Build a portable npm tarball without packaging the lab, MuJoCo, or data.
import {execFileSync} from 'node:child_process';
import {copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';

const repo = fileURLToPath(new URL('../', import.meta.url));
const stage = mkdtempSync(join(repo, '.pack-'));
try {
  for (const dir of ['runtime', 'integrations/three', 'workflows']) mkdirSync(join(stage, dir), {recursive:true});
  for (const file of ['runtime/stride.mjs', 'runtime/roll.mjs', 'integrations/three/stride.mjs', 'workflows/audit-roll.mjs', 'LICENSE']) {
    copyFileSync(join(repo,file), join(stage,file));
  }
  copyFileSync(join(repo,'runtime/README.md'), join(stage,'README.md'));
  writeFileSync(join(stage,'package.json'), JSON.stringify({
    name:'motion-stride', version:'0.1.0', private:true, type:'module', license:'MIT',
    exports:{'.':'./runtime/stride.mjs','./roll':'./runtime/roll.mjs','./three':'./integrations/three/stride.mjs',
      './audit':'./workflows/audit-roll.mjs'},
    peerDependencies:{three:'^0.187.0'}, peerDependenciesMeta:{three:{optional:true}},
  }, null, 2));
  execFileSync('npm', ['pack','--ignore-scripts','--pack-destination',join(repo,'exports')], {cwd:stage,stdio:'inherit'});
} finally {
  rmSync(stage, {recursive:true});
}
