// Simulates off the main thread, so playback and orbiting never wait for
// MuJoCo. A plain request answers with the whole result of one pair of trials.
// A sweep answers once per force with the verdicts alone; the viewer ends a
// sweep it no longer wants by terminating this worker.
import {run} from './study.mjs';

const brief = ({metrics: m}) => ({pass: m.pass, status: m.status, reason: m.reason,
  firstFailure: m.firstFailure, stepped: Boolean(m.landing), stepMm: m.stepMm});

self.onmessage = async ({data: {id, experiment, sweep}}) => {
  try {
    const started = performance.now();
    if (!sweep) {
      const result = await run(experiment);
      return self.postMessage({id, result, ms: performance.now() - started});
    }
    for (const [index, kick] of sweep.kicks.entries()) {
      const {hold, step} = await run({kick, substeps: sweep.substeps});
      self.postMessage({id, index, hold: brief(hold), step: brief(step)});
    }
    self.postMessage({id, done: true, ms: performance.now() - started});
  } catch (err) {
    self.postMessage({id, error: err instanceof Error ? err.message : String(err)});
  }
};
