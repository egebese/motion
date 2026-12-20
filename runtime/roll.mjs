import {fitStride} from './stride.mjs';

// One transfer per loaded window. The switch sample belongs to BOTH markers.
export function pinRoll(input, switches) {
  const contacts = [];
  for (const [k, {name, start, heel, ball}] of input.contacts.entries()) {
    const s = switches[k];
    if (!Number.isInteger(s) || s < 1 || s >= ball.length - 1) throw new RangeError(`Invalid switch ${name}`);
    contacts.push({name: `${name}:heel`, start, x: heel.slice(0, s + 1)},
      {name: `${name}:ball`, start: (start + s) % input.frames, x: ball.slice(s)});
  }
  return {...input, contacts};
}

// A cycle from one concrete solve also bounds every schedule retaining its
// observations. A heel sample imposes switch >= j, a ball sample switch <= j.
function exclusion(domain, contacts, switches, fit, transport, probe, incumbent) {
  const lo = domain.lo.slice(), hi = domain.hi.slice();
  const {witness, input: pinned} = fit;
  const moving = [];
  function index(m, f) {
    return m === -1 ? 0 : f - pinned.contacts[m].start + (m % 2 ? switches[m >> 1] : 0);
  }
  function requirePoint(marker, j) {
    if (marker === -1) return;
    const k = marker >> 1;
    if (marker % 2) hi[k] = Math.min(hi[k], j);
    else lo[k] = Math.max(lo[k], j);
  }
  // Use indices on the full stance, independent of which side of the loop
  // seam a later switch starts on. Anchor-origin shifts cancel in a cycle.
  const steps = witness.steps.map(({from, to, i, j}) => {
    i = index(from, i);
    j = index(to, j);
    if (transport && from >= 0 && (from ^ 1) === to && i === j) {
      // The equality of times is preserved at *every* switch. Only the
      // measured, signed heel-to-ball separation changes the cycle weight.
      const k = from >> 1, {heel, ball} = contacts[k];
      const gap = s => (from % 2 ? -1 : 1) * (ball[s] - heel[s]);
      moving.push({k, gap});
      return {from, to, pivot: true};
    }
    requirePoint(from, i);
    requirePoint(to, j);
    return {from, to, i, j};
  });
  if (moving.length) {
    // A simple nonzero cycle can use each transfer at most once. Maximize
    // its weight by independent 1D scans and try the weakest lower bound.
    const candidate = switches.slice();
    let loss = 0;
    for (const {k, gap} of moving) {
      for (let s = lo[k]; s <= hi[k]; s++) if (gap(s) > gap(candidate[k])) candidate[k] = s;
      loss += gap(candidate[k]) - gap(switches[k]);
    }
    const count = witness.count;
    if (fit.tolerance - loss / count < incumbent - 1e-12) {
      incumbent = Math.min(incumbent, probe(candidate).tolerance);
    }
    // Grow a provable box around the original switch. A rise in one
    // axis consumes that much of the available cycle slack for all others.
    let slack = count * (fit.tolerance - incumbent + 1e-12);
    for (const {k, gap} of moving) {
      const base = gap(switches[k]);
      let a = switches[k], b = a, spent = 0;
      while (a > lo[k] && gap(a - 1) - base <= slack) spent = Math.max(spent, gap(--a) - base);
      while (b < hi[k] && gap(b + 1) - base <= slack) spent = Math.max(spent, gap(++b) - base);
      lo[k] = a;
      hi[k] = b;
      slack -= spent;
    }
  }
  return {lo, hi, steps};
}

// Split each remaining rectangle by the excluded box into disjoint slabs.
function remove(box, ban, next) {
  const {lo, hi} = box;
  for (let k = 0; k < lo.length; k++) {
    if (lo[k] > ban.hi[k] || hi[k] < ban.lo[k]) { next.push(box); return; }
  }
  for (let k = 0; k < lo.length; k++) {
    if (lo[k] < ban.lo[k]) {
      next.push({lo: lo.slice(), hi: hi.with(k, ban.lo[k] - 1)});
      lo[k] = ban.lo[k];
    }
    if (hi[k] > ban.hi[k]) {
      next.push({lo: lo.with(k, ban.hi[k] + 1), hi: hi.slice()});
      hi[k] = ban.hi[k];
    }
  }
}

// Offline, exact for these discrete pivot choices. Return the best diagnostic
// even if it exceeds the user's tolerance. No contact is deleted to fit.
export function fitRoll(input, speed, {transport = true} = {}) {
  const domain = {lo: [], hi: []};
  if (!input.contacts.length) throw new RangeError('Expected at least one loaded window');
  for (const {name, heel, ball, start, window} of input.contacts) {
    if (!Array.isArray(heel) || !Array.isArray(ball) || heel.length !== ball.length ||
        heel.length < 3 || heel.length > input.frames + 1 || !Number.isInteger(start) || start < 0 || start >= input.frames ||
        typeof name !== 'string' || !name.trim()) throw new RangeError('Invalid marker pair');
    const [a, b] = window ?? [1, heel.length - 2];
    if (!(Number.isInteger(a) && Number.isInteger(b) && a >= 1 && a <= b && b < heel.length - 1))
      throw new RangeError(`Invalid handoff range ${name}`);
    for (let i = 0; i < heel.length; i++) {
      if (!Number.isFinite(heel[i]) || !Number.isFinite(ball[i])) throw new RangeError(`Invalid marker ${name}[${i}]`);
    }
    domain.lo.push(a);
    domain.hi.push(b);
  }
  let pending = [{lo: domain.lo.slice(), hi: domain.hi.slice()}], best, solves = 0;
  const proof = [];
  function probe(switches) {
    const pinned = pinRoll(input, switches);
    const fit = fitStride(pinned, 0, speed);
    if (!fit) throw new RangeError('Speed outside search domain');
    solves++;
    fit.switches = switches;
    fit.input = pinned;
    if (!best || fit.tolerance < best.tolerance) best = fit;
    return fit;
  }
  while (pending.length) {
    const {lo, hi} = pending.at(-1);
    const switches = lo.map((a, k) => Math.round((a + hi[k]) / 2));
    const fit = probe(switches);
    if (!fit.witness) break; // zero is a universal lower bound
    const ban = exclusion(domain, input.contacts, switches, fit, transport, probe, best.tolerance);
    if (!best.witness) break;
    proof.push(ban);
    const next = [];
    for (const box of pending) remove(box, ban, next);
    pending = next;
  }
  return {...best, accepted: best.tolerance <= input.tolerance + 1e-12, solves, proof};
}

// Multiply a contact-cycle deficit by playback s. World travel and the
// physical rate allowance become constant. At a pin keep the tighter of
// the two valid bounds at the probe; it remains a valid bound everywhere.
// Each proof box gives one affine deficit, positive throughout a half-line.
function blockedPace({frames, contacts, offset, rate, tolerance, duration}, speed, at, proof) {
  let lo = -Infinity, hi = Infinity;
  const dt = duration / frames;
  for (const box of proof) {
    let a = 0, b = 0;
    function observe(marker, j, sign) {
      if (marker === -1) return 0;
      const p = contacts[marker >> 1], f = p.start + j;
      a += sign * (marker % 2 ? p.ball[j] : p.heel[j]) - tolerance;
      b += sign * speed * dt * f;
      return f % frames;
    }
    for (const {from, to, i, j, pivot} of box.steps) {
      if (pivot) {
        const k = from >> 1, {heel, ball} = contacts[k];
        let lowest = Infinity;
        for (let t = box.lo[k]; t <= box.hi[k]; t++) {
          lowest = Math.min(lowest, from % 2 ? ball[t] - heel[t] : heel[t] - ball[t]);
        }
        a += lowest - 2 * tolerance;
        continue;
      }
      const d = Math.abs(observe(from,i,1) - observe(to,j,-1));
      const travel = rate * dt * Math.min(d, frames - d);
      if ((from === -1 || to === -1) && offset * at < travel) a -= offset;
      else b -= travel;
    }
    if (!(a * at + b > 0)) throw new Error('Unresolved playback bound at machine precision');
    if (a > 0) lo = Math.max(lo, -b / a);
    if (a < 0) hi = Math.min(hi, -b / a);
  }
  if (!(lo < at && at < hi)) throw new Error('No representable playback cut');
  return {at, lo: Number.isFinite(lo) ? lo : null, hi: Number.isFinite(hi) ? hi : null, proof};
}

// Compare two simultaneous markers that EVERY schedule must retain. Any
// common translation cancels, even across a wrap, as long as both
// observations use the same relative lap. Four residuals remain.
function forcedOverlap({frames,contacts,tolerance}) {
  const lo = contacts.map(p => p.window?.[0] ?? 1);
  const hi = contacts.map(p => p.window?.[1] ?? p.heel.length - 2);
  let worst = tolerance + 1e-12, conflict;
  for (let from = 0; from < 2 * contacts.length; from++) {
    const k = from >> 1, p = contacts[k], a = from % 2 ? p.ball : p.heel;
    const start = from % 2 ? hi[k] : 0, end = from % 2 ? a.length - 1 : lo[k];
    for (let to = 2 * (k + 1); to < 2 * contacts.length; to++) {
      const m = to >> 1, q = contacts[m], b = to % 2 ? q.ball : q.heel;
      for (let lap = -1; lap <= 1; lap++) {
        const shift = p.start - q.start + lap * frames;
        const first = Math.max(start, (to % 2 ? hi[m] : 0) - shift);
        const last = Math.min(end, (to % 2 ? b.length - 1 : lo[m]) - shift);
        if (first >= last) continue;
        let low = first, high = first;
        const gap = j => a[j] - b[j + shift];
        for (let j = first+1; j <= last; j++) {
          if (gap(j) < gap(low)) low = j;
          if (gap(j) > gap(high)) high = j;
        }
        const minimumError = (gap(high) - gap(low)) / 4;
        if (minimumError <= worst) continue;
        worst = minimumError;
        const steps = [{from,to,i:high,j:high+shift},{from:to,to:from,i:low+shift,j:low}];
        conflict = {minimumError, proof:[{lo,hi,steps}]};
      }
    }
  }
  return conflict;
}

// The union of legal playback intervals over discrete schedules can have
// holes. Grow one connected open interval of *proven impossibility*, always
// trying its closest surviving endpoint. A null end denotes infinity.
export function fitRollPace(input, speed, playback) {
  if (!Array.isArray(playback) || playback.length !== 2 || !playback.every(Number.isFinite) ||
      !(playback[0] > 0 && playback[0] < playback[1])) throw new RangeError('Expected positive playback range');
  const [min,max] = playback, exclusions = [];
  let lo = Math.max(min, Math.min(1, max)), hi = lo, initial, solves = 0;
  while (lo >= min || hi <= max) {
    const at = hi > max || (lo >= min && Math.abs(1 - lo) <= Math.abs(hi - 1)) ? lo : hi;
    const duration = input.duration / at;
    const fit = fitRoll({...input, duration}, speed);
    solves += fit.solves;
    fit.playback = at;
    fit.duration = duration;
    if (fit.accepted) return {...fit, solves, exclusions};
    if (!initial) {
      initial = fit;
      const conflict = forcedOverlap(input);
      if (conflict) {
        exclusions.push({at,lo:null,hi:null,proof:conflict.proof});
        return {...fit, solves, exclusions, overlapFloor:conflict.minimumError};
      }
    }
    const cut = blockedPace(input, speed, at, fit.proof);
    // Round derived cuts inward at closed domain ends, not past a
    // potentially playable endpoint. Do not reopen an earlier exclusion.
    if (cut.lo !== null && cut.lo < min && cut.lo >= min - 1e-12 && at !== min) cut.lo = min;
    if (cut.hi !== null && cut.hi > max && cut.hi <= max + 1e-12 && at !== max) cut.hi = max;
    exclusions.push(cut);
    lo = Math.min(lo, cut.lo ?? -Infinity);
    hi = Math.max(hi, cut.hi ?? Infinity);
  }
  // With no playable schedule report the diagnostic at the original clock.
  return {...initial, solves, exclusions};
}
