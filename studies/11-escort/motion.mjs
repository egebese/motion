import {fitRoll, fitRollPace} from 'motion-stride/roll';

// Each box in a fixed-clock proof covers a set of handoff pairs. Summing
// its cycle cancels anchors and bounds the error below by a + b / playback.
// The minimum across the covering boxes is valid for *any* handoffs.
function envelope({contacts, frames, duration, offset, rate, velocity}, fit) {
  const dt = duration / frames, t = 1 / fit.playback;
  const lines = fit.proof.map(({lo, hi, steps}) => {
    let a = 0, b = 0, count = 0;
    function sample(marker, j, sign) {
      if (marker < 0) return 0; // pinned origin
      const p = contacts[marker >> 1];
      a += sign * (marker % 2 ? p.ball[j] : p.heel[j]);
      return p.start + j;
    }
    for (const {from, to, i, j, pivot} of steps) {
      count += (from >= 0) + (to >= 0);
      if (pivot) {
        // Both markers move together at transfer; take the weakest gap.
        const k = from >> 1, {heel, ball} = contacts[k];
        let gap = Infinity;
        for (let s = lo[k]; s <= hi[k]; s++) {
          gap = Math.min(gap, from % 2 ? ball[s] - heel[s] : heel[s] - ball[s]);
        }
        a += gap;
      } else {
        const f = sample(from, i, 1), g = sample(to, j, -1);
        b += velocity * dt * (f - g); // travel is unwrapped, root is cyclic
        const d = Math.abs(f % frames - g % frames);
        const travel = rate * dt * Math.min(d, frames - d);
        if ((from < 0 || to < 0) && offset < t * travel) a -= offset;
        else b -= travel;
      }
    }
    return {a: a / count, b: b / count};
  });
  return {t, bound(u) {
    let value = Infinity;
    for (const {a, b} of lines) value = Math.min(value, a + b * u);
    return value;
  }};
}

// fitRollPace's failure track is optimal only at the nominal clock. Search
// the other clocks for a lower diagnostic score, not just a faster replay.
function diagnostic(input, initial) {
  let best = initial;
  const eps = 1e-9; // metres
  function probe(playback) {
    const fit = fitRoll({...input, duration: input.duration / playback}, input.velocity);
    fit.playback = playback;
    if (fit.tolerance < best.tolerance) best = fit;
    return envelope(input, fit);
  }
  function refine(left, right) {
    const goal = best.tolerance - eps;
    let lo = left.t, hi = right.t;
    if (left.bound(hi) >= goal || right.bound(lo) >= goal) return;
    // Each envelope is concave and tight at its own endpoint. If both
    // exceed the goal at one point, together they rule out the interval.
    // Otherwise probe near their crossing and retain both subintervals.
    for (;;) {
      const mid = lo + (hi - lo) / 2;
      const x = left.bound(mid), y = right.bound(mid);
      if (Math.min(x, y) >= goal) return;
      if (Math.abs(x - y) < eps || mid === lo || mid === hi) {
        const playback = 1 / mid;
        if (1 / playback <= left.t || 1 / playback >= right.t) return;
        const p = probe(playback);
        refine(left, p);
        refine(p, right);
        return;
      }
      if (x > y) lo = mid;
      else hi = mid;
    }
  }
  const nominal = envelope(input, initial);
  const [min, max] = input.playback;
  if (nominal.bound(1 / max) < best.tolerance - eps) refine(probe(max), nominal);
  if (nominal.bound(1 / min) < best.tolerance - eps) refine(nominal, probe(min));
  return best;
}

export function plan(request) {
  // Contact labels need not be unique; use stable IDs for the solver.
  const input = {...request, contacts: request.contacts.map((p, i) => ({...p, name: String(i)}))};
  const fit = fitRollPace(input, input.velocity, input.playback);
  const {playback, root, switches} = fit.accepted ? fit : diagnostic(input, fit);
  const {velocity, duration, frames, tolerance} = request;
  function passes(start, marker, first, last) {
    let low = Infinity, high = -Infinity;
    for (let j = first; j <= last; j++) {
      const f = start + j;
      const x = marker[j] + velocity * f * duration / (frames * playback) + root[f % frames];
      low = Math.min(low, x);
      high = Math.max(high, x);
    }
    return (high - low) / 2 <= tolerance + 1e-8;
  }
  const accepted = request.contacts.every(({start, heel, ball}, k) =>
    passes(start, heel, 0, switches[k]) && passes(start, ball, switches[k], ball.length - 1));
  return {playback, root, switches, accepted};
}
