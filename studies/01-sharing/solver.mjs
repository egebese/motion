// An interval at frame k implies a cone of admissible values at every t.
// Propagate both extrema, carrying the original endpoint behind each bound.
const tolerance = 1e-11;

function envelopes(bands, speed) {
  const n = bands[0].low.length;
  const lower = new Array(n), upper = new Array(n);
  for (let t = 0; t < n; t++) {
    let lo = 0, hi = 0;
    for (let i = 1; i < bands.length; i++) {
      if (bands[i].low[t] > bands[lo].low[t]) lo = i;
      if (bands[i].high[t] < bands[hi].high[t]) hi = i;
    }
    lower[t] = {rig: lo, frame: t, value: bands[lo].low[t]};
    upper[t] = {rig: hi, frame: t, value: bands[hi].high[t]};
  }
  function relax(t, from) {
    const a = lower[from], b = upper[from];
    if (a.value - speed > lower[t].value) lower[t] = {...a, value: a.value - speed};
    if (b.value + speed < upper[t].value) upper[t] = {...b, value: b.value + speed};
  }
  for (let t = 1; t < n; t++) relax(t, t - 1);
  for (let t = n - 2; t >= 0; t--) relax(t, t + 1);
  let gap = 0, index = -1;
  for (let t = 0; t < n; t++) {
    const g = lower[t].value - upper[t].value;
    if (g > gap + tolerance) { gap = g; index = t; }
  }
  const endpoint = ({rig, frame}) => ({rig, frame});
  const witness = index < 0 ? null : {lower: endpoint(lower[index]), upper: endpoint(upper[index]), gap};
  return {lower, upper, gap, witness};
}

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// The contract requires sourceSpeed <= every individual speed (units / sample).
// preferred is a constant tie-breaker, not an additional hard constraint.
export function solve(bands, sourceSpeed, preferred = 0) {
  if (!(sourceSpeed >= 0) || bands.some(b => !(b.speed >= sourceSpeed))) {
    throw new RangeError('Require 0 <= sourceSpeed <= each instance speed');
  }
  const individual = bands.map(b => envelopes([b], b.speed));
  const independent = individual.map(({lower, upper, witness}) => witness ? null :
    lower.map((a, t) => clamp(preferred, a.value, upper[t].value)));
  const bad = individual.findIndex(c => c.witness);
  if (bad >= 0) {
    const {witness} = individual[bad];
    witness.lower.rig = witness.upper.rig = bad;
    return {feasible: false, radius: null, source: null, paths: null, independent, witness};
  }
  const {lower, upper, gap, witness} = envelopes(bands, sourceSpeed);
  const radius = gap / 2;
  const source = lower.map((a, t) => clamp(preferred, a.value - radius, upper[t].value + radius));
  // Clipping a slow curve between two faster Lipschitz bounds respects their speed.
  const paths = individual.map(c => source.map((h, t) => clamp(h, c.lower[t].value, c.upper[t].value)));
  return {feasible: true, radius, source, paths, independent, witness};
}
