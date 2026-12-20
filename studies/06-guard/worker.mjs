// Plans and simulates off the main thread, so playback and orbiting never wait
// for Study 03 or MuJoCo. One request runs at a time; the viewer discards any
// answer whose id is no longer the newest.
import {run} from './study.mjs';

self.onmessage = async ({data: {id, program, experiment}}) => {
  try {
    const started = performance.now();
    const result = await run(program, experiment);
    self.postMessage({id, result, ms: performance.now() - started});
  } catch (err) {
    self.postMessage({id, error: err instanceof Error ? err.message : String(err)});
  }
};
