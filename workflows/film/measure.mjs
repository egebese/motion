// Recomputes every number the film shows, from the files a reader can open.
//
//   node workflows/film/measure.mjs            print, and compare with measured.json
//   node workflows/film/measure.mjs --write    rewrite measured.json
//
// "shipped" replays ground/evidence/hiker-report.glb exactly as a user would:
// three clips on one rig, travel already keyed on the MotionGround node.
// "live" reruns studies/12-ground/report-example.mjs on the original Hiker and
// must agree with the shipped file to 0.01 mm, as tests/ground-field.test.mjs does.
import {readFileSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {Vector3} from 'three';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {parseGeometry} from '../../benchmarks/field-source.mjs';
import {reference} from '../../benchmarks/field-score.mjs';
import {measureWalk} from '../../studies/12-ground/people.mjs';
import {slowHiker} from '../../studies/12-ground/report-example.mjs';

const SOURCE = new URL('../../studies/12-ground/people/hiker.glb', import.meta.url);
const EVIDENCE = new URL('../../ground/evidence/hiker-report.glb', import.meta.url);
const OUT = new URL('./measured.json', import.meta.url);
const SPEED = 0.60; // m/s, the game speed of report-example.mjs
const TAKES = ['01 Raw', '02 Automatic', '03 Left foot report'];
// The observation windows of studies/12-ground/people.mjs, in 24ths of the cycle.
const WINDOWS = [
  {side: 'Left', marker: 'toe_L', from: 3, to: 11},
  {side: 'Right', marker: 'toe_R', from: 15, to: 23},
];

const bytes = url => { const b = readFileSync(url); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const sha256 = url => createHash('sha256').update(readFileSync(url)).digest('hex');
const mm = v => Math.round(v * 1e4) / 1e4;

const {scene, animations} = await parseGeometry(bytes(SOURCE), MeshoptDecoder);
const walk = animations.find(a => a.name === 'walk');
const model = await parseGeometry(bytes(EVIDENCE));
if (model.animations.map(a => a.name).join() !== TAKES.join()) throw Error('Unexpected takes in hiker-report.glb');

// Travel as the file itself keys it, not as the library reports it.
const travelTrack = model.animations[0].tracks.find(t => t.name === 'MotionGround.position');
const stride = new Vector3().fromArray(travelTrack.values, travelTrack.values.length - 3)
  .sub(new Vector3().fromArray(travelTrack.values, 0));

// The sole vertices the benchmark selects on the untreated source, once.
const ref = reference(scene, walk, 'hips', WINDOWS.map(w => ({marker: w.marker, from: w.from / 24, to: w.to / 24})));
const probes = ref.probes.map(p => ({mesh: p.mesh, vertex: p.vertex}));
ref.actor.stop();

const shipped = {};
for (const clip of model.animations) {
  if (clip.duration !== walk.duration) throw Error(`${clip.name}: clock differs from the source walk`);
  const rows = measureWalk(scene, walk, {root: model.scene, clip, stride});
  shipped[clip.name] = Object.fromEntries(rows.map(r => [r.side.toLowerCase(), mm(r.fixedMm)]));
}

// Rerun the example on the source and require the same readings.
const {first, patch} = await slowHiker(scene, walk);
const [autoL, autoR] = measureWalk(scene, walk, first);
const [fixL, fixR] = measureWalk(scene, walk, {...patch, stride: first.stride});
const live = {
  '01 Raw': {left: mm(autoL.rawMm), right: mm(autoR.rawMm)},
  '02 Automatic': {left: mm(autoL.fixedMm), right: mm(autoR.fixedMm)},
  '03 Left foot report': {left: mm(fixL.fixedMm), right: mm(fixR.fixedMm)},
};
for (const take of TAKES) for (const side of ['left', 'right']) {
  const gap = Math.abs(shipped[take][side] - live[take][side]);
  if (!(gap < 0.01)) throw Error(`${take} ${side}: shipped ${shipped[take][side]} mm, live ${live[take][side]} mm`);
}
if (first.stride.distanceTo(stride) > 1e-6) throw Error('Keyed travel differs from the live bake');

const result = {
  note: 'Peak horizontal travel in mm of one sole skin vertex per shoe while that shoe is observed on the ground. Written by workflows/film/measure.mjs; do not edit by hand.',
  evidence: {file: 'ground/evidence/hiker-report.glb', sha256: sha256(EVIDENCE)},
  source: {file: 'studies/12-ground/people/hiker.glb', sha256: sha256(SOURCE), clip: 'walk'},
  speed: SPEED,
  duration: walk.duration,
  travel: stride.toArray().map(v => Math.round(v * 1e6) / 1e6),
  windows: WINDOWS.map((w, i) => ({side: w.side.toLowerCase(), from: w.from, to: w.to, of: 24, ...probes[i]})),
  takes: TAKES,
  shipped,
  live,
};
const text = JSON.stringify(result, null, 2) + '\n';

for (const take of TAKES) console.log(`${take.padEnd(20)} left ${shipped[take].left.toFixed(2).padStart(7)} mm   right ${shipped[take].right.toFixed(2).padStart(7)} mm`);
console.log(`travel ${stride.z.toFixed(3)} m per ${walk.duration.toFixed(4)} s cycle = ${(stride.z / walk.duration).toFixed(3)} m/s; shipped file and live rerun agree within 0.01 mm`);

if (process.argv.includes('--write')) {
  writeFileSync(OUT, text);
  console.log('wrote workflows/film/measured.json');
} else {
  let saved = null;
  try { saved = readFileSync(OUT, 'utf8'); } catch {}
  if (saved !== text) { console.error('measured.json is missing or stale: run with --write'); process.exit(1); }
  console.log('measured.json is current');
}
