// Plans and simulates off the main thread, so playback and orbiting never wait
// for Study 03 or MuJoCo. One request runs at a time; the viewer discards any
// answer whose id is no longer the newest.
//
// The same program and experiment are then given, unchanged, to the frozen
// Study 06: its plan decision and its guarded trial are the comparison. A
// failure there is reported beside this study's answer and never replaces it.
import {run} from './study.mjs';
import {run as before} from '../06-guard/study.mjs';

async function comparison(program, experiment) {
  try {
    const {reason, reference, guarded} = await before(program, experiment);
    return {reason, reference, guarded};
  } catch (err) {
    return {error: err instanceof Error ? err.message : String(err)};
  }
}

self.onmessage = async ({data: {id, program, experiment}}) => {
  try {
    const started = performance.now();
    const result = await run(program, experiment);
    const ms = performance.now() - started;
    const baseline = await comparison(program, experiment);
    self.postMessage({id, result, baseline, ms, total: performance.now() - started});
  } catch (err) {
    self.postMessage({id, error: err instanceof Error ? err.message : String(err)});
  }
};
