// Assembles a self-contained HyperFrames project from this folder.
//
//   node workflows/film/stage.mjs /path/outside/the/repo/film
//
// The film source keeps no copy of Three.js or of the evidence GLB. This step
// copies both beside the compositions, where the renderer can serve them, and
// refuses to stage copy whose figures differ from measured.json.
import {cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {dirname, join, relative, resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '../..');
const target = process.argv[2] && resolve(process.argv[2]);
if (!target) { console.error('usage: node workflows/film/stage.mjs TARGET_DIRECTORY'); process.exit(2); }
const inside = relative(repo, target);
if (!inside || (!inside.startsWith('..' + sep) && inside !== '..')) {
  console.error('Stage outside the repository: the target receives copies of Three.js and the GLB.');
  process.exit(2);
}

const measured = JSON.parse(readFileSync(join(here, 'measured.json'), 'utf8'));
const glb = join(repo, measured.evidence.file);
if (createHash('sha256').update(readFileSync(glb)).digest('hex') !== measured.evidence.sha256)
  throw Error(`${measured.evidence.file} changed since it was measured. Run: node workflows/film/measure.mjs --write`);

// Every figure in the copy names its reading: <b data-mm="01 Raw.left">240.40</b>.
const sources = ['index.html', ...readdirSync(join(here, 'compositions')).filter(f => f.endsWith('.html')).map(f => join('compositions', f))];
let figures = 0;
for (const file of sources) {
  const html = readFileSync(join(here, file), 'utf8');
  for (const [, key, shown] of html.matchAll(/data-mm="([^"]+)"[^>]*>([^<]*)</g)) {
    const [take, side] = key.split('.');
    const value = measured.shipped[take]?.[side];
    if (value === undefined) throw Error(`${file}: no reading named ${key}`);
    if (shown.trim() !== value.toFixed(2)) throw Error(`${file}: shows ${shown.trim()} for ${key}, measured ${value.toFixed(2)}`);
    figures++;
  }
}

// Replace only what this script wrote before; leave render output and Studio state alone.
for (const name of ['index.html', 'compositions', 'assets', 'hyperframes.json', 'meta.json', 'package.json'])
  rmSync(join(target, name), {recursive: true, force: true});
mkdirSync(target, {recursive: true});
for (const name of ['index.html', 'compositions', 'assets', 'hyperframes.json', 'meta.json', 'package.json'])
  cpSync(join(here, name), join(target, name), {recursive: true});

const three = join(repo, 'node_modules/three');
if (!existsSync(three)) throw Error('Install the repository dependencies first: npm ci --ignore-scripts');
const vendor = join(target, 'assets/vendor/three');
for (const file of [
  'LICENSE',
  'build/three.module.js',
  'build/three.core.js',
  'examples/jsm/loaders/GLTFLoader.js',
  'examples/jsm/utils/BufferGeometryUtils.js',
  'examples/jsm/utils/SkeletonUtils.js',
  'examples/jsm/environments/RoomEnvironment.js',
]) cpSync(join(three, file), join(vendor, file));
cpSync(glb, join(target, 'assets/evidence/hiker-report.glb'));
writeFileSync(join(target, 'assets/evidence/measured.json'), JSON.stringify(measured));

const version = JSON.parse(readFileSync(join(three, 'package.json'), 'utf8')).version;
console.log(`staged ${target}`);
console.log(`three ${version}, ${measured.evidence.file} ${measured.evidence.sha256.slice(0, 12)}, ${figures} figures match measured.json`);
