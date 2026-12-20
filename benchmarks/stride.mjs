// Local CPU microbenchmark, not a frame-time budget. No extraction, audit or draw calls.
import {cpus} from 'node:os';
import {compileStride, compilePace} from '../runtime/stride.mjs';
import {fitRoll} from '../runtime/roll.mjs';
import {trial} from '../research/stride-roll/trial.mjs';
import data from '../research/stride-data/replica.json' with {type:'json'};

const {input, fit} = trial(data[0],0);
const speed = data[0].speed;
const map = compileStride(fit.input);
const band = map.range(0);
if (!band) throw new Error('Empty timing fixture');
function time(label, count, fn) {
  let value;
  const elapsed = [];
  for (let b = 0; b < 9; b++) {
    const t = performance.now();
    for (let i = 0; i < count; i++) value = fn(i);
    if (b >= 2) elapsed.push((performance.now() - t) / count);
  }
  if (value == null) throw new Error(`Missing ${label} result`);
  elapsed.sort((a,b) => a-b);
  console.log(label, {perBatch:count, medianMs:elapsed[3], worstBatchMsPerCall:elapsed[6]});
}
console.log({node:process.version, cpu:cpus()[0].model, frames:input.frames, speed, probes:fit.solves});
time('fixed-sample exclusion',1,() => fitRoll(input,speed,{transport:false}));
time('transported exclusion',1,() => fitRoll(input,speed));
time('compile stride',25,() => compileStride(fit.input));
time('compile pace',25,() => compilePace(fit.input,{playback:[.8,1.25]}));
time('materialize trajectory',1000,i => map.at(0, band[0]+(band[1]-band[0])*i/1000));
const track = map.at(0,(band[0]+band[1])/2);
time('sample position',10000,i => track.position(i/60));
