// Solves off the main thread so scrubbing and orbiting never wait for a search.
// The last result is kept here: a trace is produced from the solver's own
// objects, not from a copy that crossed the thread boundary.
import {run, trace} from './study.mjs';
import {dynamicSummary} from './inertia.mjs';

let last = null;
function solve(settings) {
  const started = performance.now();
  const result = run(settings);
  const ms = performance.now() - started;
  // A motion run already carries its per-frame verdicts in result.movement.
  const dynamics = result.repaired && !result.movement ? dynamicSummary(result.repaired, result.options) : null;
  last = result;
  return {result, ms, dynamics};
}

self.onmessage = ({data: {id, kind, settings}}) => {
  try {
    if (kind === 'trace') {
      const current = last && JSON.stringify(last.options) === JSON.stringify(settings);
      self.postMessage({id, trace: trace(current ? last : run(settings))});
    } else self.postMessage({id, ...solve(settings)});
  } catch (err) {
    self.postMessage({id, error: err instanceof Error ? err.message : String(err)});
  }
};
