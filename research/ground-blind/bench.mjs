import {createHash} from 'node:crypto';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {isAbsolute, join, relative, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {diameter, reference} from '../../benchmarks/field-score.mjs';
import {autoRepair} from '../../ground/clip.mjs';

const here = path => new URL(path, import.meta.url);
const hash = data => createHash('sha256').update(data).digest('hex');
const manifest = readFileSync(here('inputs.json'));
const {assets, rc6, three, fieldScoreSha256} = JSON.parse(manifest);
const cache = process.env.GROUND_BLIND_CACHE;
const [mode, extra] = process.argv.slice(2);
if (extra !== undefined || ![undefined, '--download', '--write'].includes(mode))
  throw Error('Usage: node research/ground-blind/bench.mjs [--download | --write]');
if (!cache || !isAbsolute(cache)) throw Error('Set GROUND_BLIND_CACHE to an absolute directory outside the repository');
const rel = relative(fileURLToPath(here('../../')), cache);
if (rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel)) throw Error('Use an external cache, not the repository');

function check(bytes, expected, what) {
  if (hash(bytes) !== expected) throw Error(`SHA-256 mismatch: ${what}`);
}

async function bytesFor(asset) {
  const file = join(cache, asset.id + '.glb');
  if (mode === '--download' && !existsSync(file)) {
    const response = await fetch(asset.url);
    if (!response.ok) throw Error(`${asset.id}: HTTP ${response.status}`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    check(bytes, asset.sha256, asset.url);
    writeFileSync(file, bytes, {flag: 'wx'});
    return bytes;
  }
  const bytes = readFileSync(file);
  check(bytes, asset.sha256, file);
  return bytes;
}

function parse(bytes) {
  // Same headless geometry path as field-source, with Three's stock Meshopt decoder.
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).register(parser => ({
    name: 'geometryOnly',
    beforeRoot() {
      for (const mesh of parser.json.meshes) for (const primitive of mesh.primitives) delete primitive.material;
    }
  }));
  const data = bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
    ? bytes.buffer : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  return loader.parseAsync(data, '');
}

// Reference creates an independent clone and a clamped, seekable Three mixer.
// A rigid foot has no qualifying skinned vertices; its predeclared proxy is the joint origin.
function measure(actor, windows, probes, shift) {
  return windows.map(({marker, from, to}, side) => {
    const probe = probes[side];
    const node = probe ? actor.meshes[probe.mesh] : actor.root.getObjectByName(marker);
    const n = Math.ceil((to - from) * Math.round(actor.duration * 240) * 2);
    const path = [];
    for (let i = 0; i <= n; i++) {
      const u = from + (to - from) * i / n;
      actor.seek(u);
      const p = new Vector3();
      if (probe) node.getVertexPosition(probe.vertex, p).applyMatrix4(node.matrixWorld);
      else p.setFromMatrixPosition(node.matrixWorld);
      if (shift) p.addScaledVector(shift, u);
      path.push(p);
    }
    const mm = diameter(path);
    if (!Number.isFinite(mm)) throw Error('Nonfinite slide');
    return mm;
  });
}

function matchedShift(take, ref) {
  const path = take.rawClip.tracks.find(track => track.name === '.position');
  const shift = take.stride.clone().sub(ref.delta);
  const error = new Vector3();
  if (take.clip.duration !== ref.actor.duration || !path || path.times.length !== take.detection.frames)
    throw Error('Mismatched playback clock or path');
  for (let i = 0; i < path.times.length; i++) {
    error.fromArray(path.values, 3 * i).addScaledVector(shift, -path.times[i] / ref.actor.duration);
    if (!(error.length() <= 1e-5)) throw Error('Source and bake paths differ');
  }
  return shift;
}

async function evaluate(asset, scene, clip, ranges, row) {
  const windows = ranges.map(([a, b], side) => ({
    marker: asset.markers[side], distalOnly: asset.distalOnly, from: a / 24, to: b / 24
  }));
  const carrier = asset.rigid ? 'Bone' : asset.carrier;
  const ref = reference(scene, clip, carrier, asset.rigid ? [] : windows);
  let fixed;
  try {
    row.durationSec = clip.duration;
    row.probes = asset.rigid ? asset.markers : ref.probes;
    let take;
    try {
      take = await autoRepair(scene, clip);
    } catch (error) {
      row.status = error.message.startsWith('Unsupported rig:') ? 'unsupported' : 'bake-error';
      row.reason = error.message;
      row.sourceOnlyMm = measure(ref.actor, windows, ref.probes);
      return;
    }
    const {detection: d, stride} = take;
    row.travel = d.travel;
    row.strideM = stride.toArray();
    row.method = d.method;
    row.footSpans = d.spans.filter(s => s.chain < 2).length;
    const shift = matchedShift(take, ref);
    // Empty windows: reuse only the playback helper, never pick a new sole on the bake.
    fixed = reference(take.root, take.clip, carrier, []).actor;
    const raw = measure(ref.actor, windows, ref.probes, shift);
    const baked = measure(fixed, windows, ref.probes);
    row.byFootMm = {raw, fixed: baked};
    row.rawMm = Math.max(...raw);
    row.fixedMm = Math.max(...baked);
    const drop = row.rawMm - row.fixedMm;
    row.change = drop > .1 ? 'improved' : drop < -.1 ? 'regressed' : 'tie';
    if (d.refusal || !row.footSpans) {
      row.status = 'abstained';
      row.reason = d.refusal ?? 'no foot support';
    } else if (Math.hypot(stride.x, stride.z) < .1) row.status = 'insufficient-travel';
    else if (row.change === 'regressed') row.status = 'regression';
    else row.status = row.fixedMm < 10 ? 'pass' : 'residual';
  } finally {
    ref.actor.stop();
    fixed?.stop();
  }
}

async function run() {
  const installed = JSON.parse(readFileSync(new URL('../package.json', import.meta.resolve('three'))));
  if (installed.version !== three) throw Error(`Expected three@${three}`);
  for (const [file, digest] of Object.entries(rc6.sha256)) check(readFileSync(here('../../' + file)), digest, file);
  check(readFileSync(here('../../benchmarks/field-score.mjs')), fieldScoreSha256, 'field-score.mjs');
  const protocol = readFileSync(here('README.md'), 'utf8').split('## Reproduction\n')[0];
  const pins = {protocol: hash(protocol), inputs: hash(manifest), runner: hash(readFileSync(here('bench.mjs')))};
  const rows = [];
  for (const asset of assets) {
    const bytes = await bytesFor(asset);
    let model;
    try {
      model = await parse(bytes);
    } catch (error) {
      for (const clip of Object.keys(asset.clips)) rows.push({id: asset.id, clip, status: 'load-error', reason: error.message});
      continue;
    }
    for (const [name, ranges] of Object.entries(asset.clips)) {
      const row = {id: asset.id, clip: name};
      rows.push(row);
      try {
        const clip = model.animations.find(c => c.name === name);
        if (!clip) throw Error('Missing selected clip');
        await evaluate(asset, model.scene, clip, ranges, row);
      } catch (error) {
        row.status = 'measurement-error';
        row.reason = error.message;
      }
    }
  }
  const total = {
    characters: assets.length,
    charactersPassed: assets.filter(a => rows.every(r => r.id !== a.id || r.status === 'pass')).length,
    clips: rows.length, paired: rows.filter(r => r.change).length,
    passed: rows.filter(r => r.status === 'pass').length, statuses: {}, changes: {}
  };
  for (const {status, change} of rows) {
    total.statuses[status] = (total.statuses[status] ?? 0) + 1;
    if (change) total.changes[change] = (total.changes[change] ?? 0) + 1;
  }
  console.table(rows.map(({id, clip, status, rawMm, fixedMm, change, reason}) => ({id, clip, status, rawMm, fixedMm, change, reason})));
  console.log(total);
  if (mode === '--write') {
    const record = {version: rc6.version, node: process.version, three, sha256: pins, total, rows};
    writeFileSync(here('results.json'), JSON.stringify(record, null, 2) + '\n');
  }
  if (rows.some(r => r.status.endsWith('-error'))) process.exitCode = 1;
}

if (mode === '--download') {
  mkdirSync(cache, {recursive: true});
  for (const asset of assets) {
    await bytesFor(asset);
    console.log(asset.id, 'verified');
  }
} else await run();
