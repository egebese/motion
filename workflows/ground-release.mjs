// Release-only transforms. Never rewrite a developer's Blender source or plugin.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync} from 'node:fs';
import {dirname, join, relative, resolve} from 'node:path';

const limit = 64 * 1024 * 1024;
export const blends = ['characters/gauge/gauge.blend', 'exports/ground/gauge-ground-v1.blend'];
export const decodeBlend = file => execFileSync('zstd', ['-qdc', file], {maxBuffer:limit});

export function prepareAssets(kit) {
  for (const path of blends) {
    const file = join(kit, path), data = decodeBlend(file);
    // Blender persists the previous file-browser directory in the UI blocks.
    // Only clear a standalone, NUL-terminated home directory, never a path
    // to an asset. Zero padding leaves block offsets and addresses intact.
    const start = data.indexOf('/Users/');
    if (start < 0) continue;
    const end = data.indexOf(0, start);
    assert(end > start && end - start <= 256 && /^\/Users\/[^/]+\/?$/.test(data.toString('utf8', start, end)), `Review external references in ${path}`);
    data.fill(0, start, end);
    assert(!data.includes('/Users/'), `Other local references in ${path}`);
    // Stream into the staged file. Bidirectional synchronous pipes can
    // block when a large Blender payload fills the compressor's stdout.
    execFileSync('zstd', ['-q', '-T1', '-f', '-o', file, '-'], {input:data});
  }
  const mac = join(kit,'ground/libmotion_ground.dylib');
  if (!readFileSync(mac).includes('@rpath/libmotion_ground.dylib')) {
    assert.equal(process.platform, 'darwin', 'Make the macOS example relocatable before shipping it');
    execFileSync('install_name_tool', ['-id','@rpath/libmotion_ground.dylib', mac]);
    execFileSync('codesign', ['--force','--sign','-', mac]);
  }
  for (const path of ['studies/12-ground/field/walker.glb','research/ground-force/travel-walker.glb']) {
    const bytes = readFileSync(join(kit,path));
    const doc = JSON.parse(bytes.toString('utf8',20,20 + bytes.readUInt32LE(12)));
    assert(!doc.images && !doc.textures && doc.asset.copyright.includes('CC BY 4.0'), `Run ground-walker and bench:ground:game before shipping ${path}`);
  }
  // The earlier catalog remains available to lab users. The default URL
  // enters the comparison directly, including on project-hosted subpaths.
  renameSync(join(kit,'index.html'), join(kit,'library.html'));
  writeFileSync(join(kit,'index.html'), '<!doctype html><html lang="en"><meta charset="utf-8"><title>Motion Ground</title><meta http-equiv="refresh" content="0;url=./studies/12-ground/play.html"><a href="./studies/12-ground/play.html">Play Motion Ground</a></html>\n');
}

// Serve browser dependencies directly. Keep the optional source kit (with
// editor examples, research data and tools) in a single download, never
// imported by a running page or necessary for playback.
export function staticSite(base, kit, site, crate, tgz) {
  const include = (path, src = kit, dest = path) => {
    const to = join(site, dest);
    mkdirSync(dirname(to), {recursive:true});
    cpSync(join(src,path), to, {recursive:true});
  };
  for (const path of ['index.html','LICENSE','studies/11-escort','studies/12-ground',...blends,
    'exports/ground/caution.glb','exports/ground/caution-auto.glb','exports/motion-stride-0.1.0.tgz',
    `exports/${crate}`,`exports/${tgz}`,'benchmarks/field-score.mjs','benchmarks/field-protocol.mjs',
    'research/ground-force/replay.mjs','research/ground-force/travel.glb','research/ground-force/travel-knight.glb',
    'research/ground-force/travel-walker.glb','research/ground-blind/README.md','research/ground-blind/results.json',
    'research/ground-blind/inputs.json','research/ground-blind/followup.json','research/ground-blind/flow.json',
    'research/ground-blind/rc8.json','research/ground-blind/flow-rc8.json',
    'demos/blender.zip','demos/unreal.zip','demos/unity.zip',
    'ground/motion_ground.wasm','ground/moves','ground/evidence','ground/motion_ground.h',
    'research/ground-force/README.md','research/ground-force/styles.json','research/ground-force/styles-rc5.json',
    'research/ground-force/stress.json']) include(path);
  for (const name of readdirSync(join(kit,'ground'))) {
    if (name.endsWith('.md') || (name.endsWith('.mjs') && !['fixture.mjs','node.mjs'].includes(name))) include(`ground/${name}`);
  }
  // Avoid a CDN, bare node_modules routes (often blocked by hosts), or an
  // entire dependency tree. Resolve the small transitive set of Three addons.
  const modules = new Set(['three/build/three.module.js','three/build/three.core.js',
    'three/examples/jsm/libs/meshopt_decoder.module.js','three/examples/jsm/loaders/KTX2Loader.js',
    'three/examples/jsm/libs/basis/basis_transcoder.js','three/examples/jsm/libs/basis/basis_transcoder.wasm',
    'motion-stride/runtime/roll.mjs','motion-stride/runtime/stride.mjs']);
  for (const study of ['11-escort','12-ground']) {
    const dir = join(site,'studies',study);
    for (const name of readdirSync(dir)) {
      const file = join(dir,name);
      if (name.endsWith('.html')) {
        let html = readFileSync(file,'utf8').replaceAll('../../node_modules/','../../vendor/');
        if (study==='12-ground' && name==='index.html') html = html.replace('../../index.html','../../studies/12-ground/play.html').replace('Kit index</a>','Play comparison</a>');
        writeFileSync(file,html);
      } else if (name.endsWith('.mjs')) {
        for (const [,path] of readFileSync(file,'utf8').matchAll(/from\s*['"]three\/addons\/([\w./-]+)['"]/g)) modules.add('three/examples/jsm/'+path);
      }
    }
  }
  for (const path of modules) {
    assert(/^(three|motion-stride)\//.test(path) && !path.includes('..'));
    include('node_modules/'+path,base,'vendor/'+path);
    if (path.startsWith('three/examples/') && path.endsWith('.js')) {
      const code = readFileSync(join(site,'vendor',path),'utf8');
      for (const [,dep] of code.matchAll(/from\s*['"](\.[\w./-]+\.js)['"]/g)) modules.add(join(dirname(path),dep));
    }
  }
  include('node_modules/three/LICENSE',base,'vendor/three/LICENSE');
  const archive = 'exports/motion-ground.zip';
  include('motion-ground.zip',dirname(kit),archive);
  // A relative link to an editor or full research tree won't open on the
  // static host. Keep the original label and the path *inside* the download.
  const docs = readdirSync(join(site,'ground')).filter(name=>name.endsWith('.md')).map(name=>join('ground',name));
  for (const name of [...docs,'research/ground-force/README.md']) {
    const file = join(site,name);
    const zip = relative(dirname(file),join(site,archive));
    const play = relative(dirname(file),join(site,'studies/12-ground/play.html'));
    const text = readFileSync(file,'utf8').replace(/\[([^\]]+)\]\(([^ )?#]+)([^)]*)\)/g, (link,label,href) => {
      if (/^[a-z]+:/i.test(href)) return link;
      const path = resolve(dirname(file),href);
      if (existsSync(path)) return link;
      const entry = relative(site,path);
      assert(!entry.startsWith('..') && existsSync(join(kit,entry)),`Unknown documentation target: ${name} → ${href}`);
      return `${label} ([source kit](${zip}): \`${entry}\`)`;
    });
    writeFileSync(file,`[Download source kit](${zip}) · [Play comparison](${play})\n\n${text}`);
  }
  writeFileSync(join(site,'.nojekyll'),'');
}
