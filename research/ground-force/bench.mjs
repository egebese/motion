import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { ground } from '../../ground/wasm.mjs';

const hz = 150, frames = 5 * hz, chains = 2;
const shape = { frames, chains, looped: false };
const solve = { ...shape, mode: 1, blend: 6, maxRoot: 0.055, maxLimb: 0.16 };
const file = name => new URL(name, import.meta.url);
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

// Marker data and the requested speed. Only the informed control also
// receives a velocity difference; the other two never see the source speed.
export function observation(delta, speed) {
  assert.equal(delta.length, frames * chains * 12);
  assert.ok(Number.isFinite(speed) && speed > 0);
  const rows = new Float64Array(frames * chains * 32);
  const lab = new Float64Array(chains * 12);
  let i = 0;
  for (let f = 0; f < frames; f++) {
    const travel = speed * f / hz;
    for (let c = 0; c < chains; c++) {
      const p = (f * chains + c) * 32;
      for (let k = 0; k < 12; k++) {
        const j = c * 12 + k;
        lab[j] += delta[i++];
        rows[p + k] = lab[j] / 100000 + (k % 3 === 0 ? travel : 0);
      }
      rows.copyWithin(p + 13, p + 9, p + 12);
      rows[p + 16] = 1; // One elevated forefoot observation, not a sole surface.
    }
  }
  return { rows, options: { ...solve, hz } };
}

function observe(repair, delta, speed, method, velocityDelta) {
  const { rows } = observation(delta, speed);
  const detected = repair.detect(rows, { ...shape, hz, floor: 0 });
  const walk = method !== 'lock' && repair.walk(detected, { ...solve, hz, velocityDelta });
  const result = walk || repair(detected, solve);
  assert.ok(result.every(Number.isFinite));
  let acceleration = 0, peakY = 0;
  const stride = chains * 32;
  for (let f = 1; f < frames - 1; f++) {
    for (let i = 17 + f * stride; i < 20 + f * stride; i++) {
      acceleration += (result[i - stride] - 2 * result[i] + result[i + stride]) ** 2;
    }
  }
  for (let p = 0; p < result.length; p += 32) peakY = Math.max(peakY, Math.abs(result[p + 24] - rows[p + 7]));
  const tracks = Array.from({ length: chains }, (_, c) => {
    const before = new Float64Array(2 * frames), after = new Float64Array(2 * frames);
    const active = new Uint8Array(frames);
    let peakEditMm = 0;
    for (let f = 0; f < frames; f++) {
      const p = (f * chains + c) * 32;
      const bit = detected[p + 12];
      assert.ok(bit === 0 || bit === 1);
      active[f] = bit;
      // Actual distal movement already includes the common root correction.
      const dx = result[p + 23] - rows[p + 6];
      const dy = result[p + 24] - rows[p + 7];
      const dz = result[p + 25] - rows[p + 8];
      peakEditMm = Math.max(peakEditMm, Math.hypot(dx, dy, dz) * 1000);
      before[2 * f] = rows[p + 9];
      before[2 * f + 1] = rows[p + 11];
      after[2 * f] = before[2 * f] + dx;
      after[2 * f + 1] = before[2 * f + 1] + dz;
    }
    return { before, after, active, peakEditMm };
  });
  return { tracks, method: walk ? (velocityDelta ? 'delta' : 'drift') : 'plant', peakHeightEditMm: round(1000 * peakY),
    rootEditRmsAcceleration: round(hz ** 2 * Math.sqrt(acceleration / (frames - 2))) };
}

// Exact sampled XZ diameter, not endpoint displacement or the diagonal
// of an axis-aligned bounding box. A typical stance has ~100 samples.
function span(track, first, last) {
  let max = 0;
  for (let i = 2 * first; i < 2 * last; i += 2) {
    for (let j = i + 2; j <= 2 * last; j += 2) {
      const dx = track[j] - track[i], dz = track[j + 1] - track[i + 1];
      max = Math.max(max, dx * dx + dz * dz);
    }
  }
  return Math.sqrt(max) * 1000;
}

export function score({ before, after, active, peakEditMm }, intervals, split = false) {
  const n = active.length;
  const stances = [];
  let tp = 0, fn = 0, edge = 0, short = 0, missed = 0, end = -1;
  for (const [a, b] of intervals) {
    assert.ok(Number.isInteger(a) && Number.isInteger(b) && a > end && b > a && b <= n * 2);
    end = b;
    const first = Math.ceil(a / 2), last = Math.floor((b - 1) / 2);
    let hits = 0;
    for (let f = first; f <= last; f++) hits += active[f];
    tp += hits;
    fn += last - first + 1 - hits;
    if (a === 0 || b === 2 * n) { edge++; continue; }
    if (b - a < 60) { short++; continue; }
    if (!hits) missed++;
    const trim = Math.ceil((last - first) / 5);
    const pair = k => [span(before, first + k, last - k), span(after, first + k, last - k)];
    const stance = { middle: pair(trim), full: pair(0) };
    if (split) {
      stance.entry = [before, after].map(t => span(t, first, first + trim));
      stance.exit = [before, after].map(t => span(t, last - trim, last));
    }
    stances.push(stance);
  }
  const fp = active.reduce((sum, bit) => sum + bit, 0) - tp;
  const tn = n - tp - fp - fn;
  return { tp, fp, fn, tn, stances, missed, edge, short, peakEditMm };
}

const round = value => Number(value.toFixed(6));
const ratio = (num, den) => den ? round(num / den) : null;

function excursions(stances, key) {
  let before = 0, after = 0, improved = 0, worse = 0;
  let maxBefore = 0, maxAfter = 0, under10Before = 0, under10After = 0;
  for (const stance of stances) {
    const [a, b] = stance[key];
    before += a;
    after += b;
    maxBefore = Math.max(a, maxBefore);
    maxAfter = Math.max(b, maxAfter);
    if (a < 10) under10Before++;
    if (b < 10) under10After++;
    if (a - b > 1e-6) improved++;
    if (b - a > 1e-6) worse++;
  }
  const n = stances.length;
  return { meanBeforeMm: ratio(before, n), meanAfterMm: ratio(after, n),
    maxBeforeMm: n ? round(maxBefore) : null, maxAfterMm: n ? round(maxAfter) : null,
    under10Before, under10After,
    improved, worse, unchanged: n - improved - worse };
}

function summarize(feet) {
  const sum = key => feet.reduce((n, foot) => n + foot[key], 0);
  const tp = sum('tp'), fp = sum('fp'), fn = sum('fn'), tn = sum('tn');
  assert.equal(tp + fp + fn + tn, feet.length * frames);
  const stances = feet.flatMap(foot => foot.stances);
  return {
    tp, fp, fn, tn, precision: ratio(tp, tp + fp), recall: ratio(tp, tp + fn),
    stances: stances.length, missed: sum('missed'), edge: sum('edge'), short: sum('short'),
    middle: excursions(stances, 'middle'), full: excursions(stances, 'full'),
    peakEditMm: round(Math.max(...feet.map(foot => foot.peakEditMm))),
  };
}

// A stationary point can score zero while erasing the original toe roll.
// Subtract the unedited nominal path after the solve, then score the same
// intervals on the residual. Pairwise distances ignore a constant anchor.
function restoration(track, intervals, addedSpeed) {
  const { before, after, active } = track;
  const injected = new Float64Array(before.length), residual = new Float64Array(before.length);
  for (let f = 0; f < active.length; f++) {
    injected[2 * f] = addedSpeed * f / hz;
    residual[2 * f] = after[2 * f] - before[2 * f] + injected[2 * f];
    residual[2 * f + 1] = after[2 * f + 1] - before[2 * f + 1];
  }
  return score({ before: injected, after: residual, active }, intervals, true).stances;
}

function errors(stances) {
  return Object.fromEntries(['entry', 'middle', 'exit', 'full'].map(key => [key, excursions(stances, key)]));
}

function evaluate(repair, samples, factor, method) {
  const trials = {}, excluded = {}, all = [], recovery = [];
  const participants = new Map();
  for (const [name, clip] of Object.entries(samples)) {
    if (clip.excluded) {
      excluded[name] = clip.excluded;
      continue;
    }
    const speed = factor * clip.speed;
    // Only the informed game-controller control knows the injected velocity.
    const extra = method === 'informed' ? [speed - clip.speed, 0] : undefined;
    const { tracks, ...stats } = observe(repair, clip.delta, speed, method, extra);
    // Score only instrumented sides. Both kinematic chains still enter the solver.
    const sides = [0, 1].filter(i => clip.loads[i] !== null);
    assert.ok(sides.length, `No force coverage: ${name}`);
    const feet = sides.map(i => score(tracks[i], clip.loads[i]));
    const restored = sides.flatMap(i => restoration(tracks[i], clip.loads[i], speed - clip.speed));
    trials[name] = { speed, scoredSides: sides, ...stats, ...summarize(feet), recovery: errors(restored) };
    recovery.push(...restored);
    all.push(...feet);
    const id = name.split('walk')[0];
    if (!participants.has(id)) participants.set(id, []);
    participants.get(id).push(...restored);
  }
  assert.ok(all.length > 0, 'No valid trials');
  const records = Object.values(trials);
  const summary = { included: records.length, excluded, ...summarize(all),
    driftTrials: records.filter(t => t.method === 'drift').length,
    informedTrials: records.filter(t => t.method === 'delta').length,
    peakHeightEditMm: Math.max(...records.map(t => t.peakHeightEditMm)),
    rootEditRmsAcceleration: round(Math.sqrt(records.reduce((sum,t) => sum + t.rootEditRmsAcceleration ** 2, 0) / records.length)),
    recovery: errors(recovery) };
  assert.equal(recovery.length, summary.stances);
  const bySubject = Object.fromEntries(Array.from(participants, ([id, stances]) => [id, excursions(stances, 'full')]));
  return { factor, summary, bySubject, trials };
}

function compare(repair, previous, input) {
  const samples = JSON.parse(input);
  const report = { samplesSha256: sha256(input) };
  for (const [k, factor] of [['nominal', 1], ['stress', 1.12], ['slower', 0.88]]) {
    const rc4 = evaluate(previous, samples, factor, 'adaptive');
    const lock = evaluate(repair, samples, factor, 'lock');
    const adaptive = evaluate(repair, samples, factor, 'adaptive');
    const informed = evaluate(repair, samples, factor, 'informed');
    for (const name of Object.keys(lock.trials)) {
      for (const key of ['tp','fp','fn','tn','stances','missed']) {
        assert.equal(rc4.trials[name][key], lock.trials[name][key]);
        assert.equal(adaptive.trials[name][key], lock.trials[name][key]);
        assert.equal(informed.trials[name][key], lock.trials[name][key]);
      }
    }
    report[k] = { lock, rc4, adaptive, informed };
    for (const [mode, {summary:s}] of Object.entries(report[k])) {
      const e = s.recovery.full;
      console.log(`${k} ${mode}: ${s.driftTrials}/${s.included} inferred; ${s.stances} stances; recovery mm ${e.meanBeforeMm} -> ${e.meanAfterMm}, ${e.under10After} under 10; XZ ${s.full.meanAfterMm}; Y edit max ${s.peakHeightEditMm}; root RMS ${s.rootEditRmsAcceleration}`);
    }
  }
  return report;
}

export function controlBytes() {
  const archive = readFileSync(file('../../exports/motion-ground-0.3.0-rc.4.tgz'));
  assert.equal(sha256(archive), '22ff567fc98d90ca98f78b9a475062f93a464fe43dea1866ba78827d339ab59e');
  return execFileSync('tar', ['-xOzf', '-', 'package/motion_ground.wasm'], { input: archive });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const wasm = readFileSync(file('../../ground/motion_ground.wasm'));
  const control = controlBytes();
  const repair = await ground(wasm), previous = await ground(control);
  const report = { wasmSha256: sha256(wasm), rc4WasmSha256: sha256(control) };
  for (const [split, source] of Object.entries({ development: 'samples', holdout: 'holdout', replication: 'replication', final: 'final', fast: 'fast', transfer: 'transfer', pivot: 'pivot' })) {
    if (split === 'pivot' && process.argv.includes('--dev')) break;
    console.log(split === 'pivot' ? 'Transfer T04 01–42' : `Development: ${source}`);
    report[split] = compare(repair, previous, readFileSync(file(`${source}.json`)));
  }
  if (report.pivot && process.argv.includes('--write'))
    writeFileSync(file('landing.json'), JSON.stringify(report, null, 2) + '\n');
}
