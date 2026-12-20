// A loop of in-place, forward-axis marker samples -> all admissible rig/speed pairs.
// Units: metres, seconds. Derivation and numerical limits: studies/10-stride/README.md.
const EPS = 1e-12;

function prepare({frames, duration, speed, offset, rate, tolerance, contacts}) {
  if (!Number.isSafeInteger(frames) || frames < 2 || !(duration > 0) || !Number.isFinite(duration) ||
      ![offset, rate, tolerance].every(x => Number.isFinite(x) && x >= 0) ||
      !Array.isArray(speed) || speed.length !== 2 || !speed.every(Number.isFinite) || !(speed[0] < speed[1]) ||
      !Array.isArray(contacts)) throw new RangeError('Invalid stride clock, speed range, limits or contacts');
  const dt = duration / frames, step = dt * rate;
  const names = new Set();
  const plants = contacts.map(({name, start, x, to = x}, k) => {
    if (typeof name !== 'string' || !name.trim() || names.has(name) || !Number.isInteger(start) ||
        start < 0 || start >= frames || !Array.isArray(x) || !Array.isArray(to) ||
        x.length < 2 || x.length > frames + 1 || x.length !== to.length) {
      throw new RangeError(`Invalid contact ${k}: require unique name, start frame and matching samples`);
    }
    names.add(name);
    return Array.from(x, (p, j) => {
      if (!Number.isFinite(p) || !Number.isFinite(to[j])) throw new RangeError(`Invalid marker ${name}[${j}]`);
      const f = start + j;
      return {f, phase: f % frames, x: p, slope: to[j] - p, t: f * dt};
    });
  });
  return {frames, duration, speed: [...speed], step, offset, tolerance, plants};
}

// Circular min-plus distance transform. Nothing improves by walking past
// a global minimum, so one sweep from it in each direction suffices.
function spread(a, origin, step) {
  if (step === Infinity) return; // No rate constraint: only simultaneous samples meet.
  const n = a.length;
  let first = 0;
  for (let i = 1; i < n; i++) if (a[i] < a[first]) first = i;
  for (const dir of [-1, 1]) {
    for (let i = first, d = 1; d < n; d++) {
      const j = (i + dir + n) % n;
      if (a[i] + step < a[j]) {
        a[j] = a[i] + step;
        if (origin) origin[j] = origin[i];
      }
      i = j;
    }
  }
}

// Eliminate all frame variables. Arc k -> l limits anchor[l] - anchor[k].
// Keep the winning *unwrapped* observations, not just the value: they define
// a globally valid separating plane even when the winner changes elsewhere.
function arcs(model, blend, speed, tolerance) {
  const {frames, plants, step} = model;
  const pin = plants.length, edges = [];
  const offset = model.offset * scaleAt(model, blend);
  const radius = i => i === 0 ? 0 : Math.min(offset, step * Math.min(i, frames - i));
  const work = new Float64Array(frames), source = new Array(frames);
  for (const plant of plants) for (const p of plant) p.q = p.x + blend * p.slope + speed * p.t;
  for (const [k, plant] of plants.entries()) {
    work.fill(Infinity);
    let hi, lo;
    for (const p of plant) {
      const r = radius(p.phase);
      if (!hi || p.q + r < hi.q + radius(hi.phase)) hi = p;
      if (!lo || r - p.q < radius(lo.phase) - lo.q) lo = p;
      if (-p.q < work[p.phase]) {
        work[p.phase] = -p.q;
        source[p.phase] = p;
      }
    }
    if (Number.isFinite(radius(hi.phase))) {
      edges.push({u: pin, v: k, to: hi, distance: radius(hi.phase), w: hi.q + radius(hi.phase) + tolerance},
        {u: k, v: pin, from: lo, distance: radius(lo.phase), w: -lo.q + radius(lo.phase) + tolerance});
    }
    // The path through the pin is already represented by the two arcs above.
    spread(work, source, step);
    for (const [l, other] of plants.entries()) {
      let best = Infinity, to;
      for (const p of other) {
        const value = work[p.phase] + p.q;
        if (value < best) { best = value; to = p; }
      }
      if (!to) continue;
      const from = source[to.phase];
      const delta = Math.abs(to.phase - from.phase);
      const distance = delta === 0 ? 0 : step * Math.min(delta, frames - delta);
      edges.push({u: k, v: l, from, to, distance, w: to.q - from.q + distance + 2 * tolerance});
    }
  }
  return edges;
}

const origin = {f: 0, x: 0, slope: 0, t: 0};
function scaleAt(model, blend) {
  return model.pace ? model.pace.base + blend * model.pace.width : 1;
}

function certificate(cycle, pin, tolerance, model, blend) {
  let c = 0, b = 0, v = 0, count = 0;
  const steps = cycle.reverse().map(({u, v: dest, from = origin, to = origin, distance}) => {
    // At variable tempo the active displacement cap scales with playback,
    // but paths limited by physical rate have fixed (scaled) lengths.
    if (model.pace && (u === pin || dest === pin) && distance === model.offset * scaleAt(model, blend)) {
      c += model.offset * model.pace.base;
      b += model.offset * model.pace.width;
    } else c += distance;
    c += to.x - from.x;
    b += to.slope - from.slope;
    v += to.t - from.t;
    count += (u !== pin) + (dest !== pin);
    return {from: u === pin ? -1 : u, to: dest === pin ? -1 : dest, i: from.f, j: to.f, distance};
  });
  c += count * tolerance * scaleAt(model, 0);
  if (model.pace) b += count * tolerance * model.pace.width;
  return {c, b, v, count, steps};
}

function solve(model, blend, speed, budget) {
  const {plants, frames, step} = model;
  const scale = scaleAt(model, blend), tolerance = scale * budget, offset = scale * model.offset;
  const n = plants.length + 1, pred = new Array(n), potential = new Float64Array(n);
  const edges = arcs(model, blend, speed, tolerance);
  for (let pass = 0; pass < n; pass++) {
    let last = -1;
    for (const edge of edges) {
      const {u, v, w} = edge;
      if (potential[u] + w < potential[v] - EPS) {
        potential[v] = potential[u] + w;
        pred[v] = edge;
        last = v;
      }
    }
    if (last < 0) break;
    if (pass === n - 1) {
      for (let i = 0; i < n; i++) last = pred[last].u;
      const cycle = [];
      let id = last;
      do { cycle.push(pred[id]); id = pred[id].u; } while (id !== last);
      return {cut: certificate(cycle, n - 1, budget, model, blend)};
    }
  }
  const anchors = plants.map((_, k) => potential[k] - potential[n - 1]);
  // Intersect the two extremal Lipschitz extensions with zero (smallest
  // absolute edit at each phase for these anchors, not a jerk optimum).
  const high = new Float64Array(frames).fill(offset), negLow = new Float64Array(frames).fill(offset);
  high[0] = negLow[0] = 0;
  for (const [k, plant] of plants.entries()) for (const p of plant) {
    const center = anchors[k] - p.q;
    high[p.phase] = Math.min(high[p.phase], center + tolerance);
    negLow[p.phase] = Math.min(negLow[p.phase], tolerance - center);
  }
  spread(high, null, step);
  spread(negLow, null, step);
  const root = new Array(frames + 1);
  root[0] = root[frames] = 0;
  for (let i = 1; i < frames; i++) root[i] = Math.max(-negLow[i], Math.min(0, high[i]));
  return {blend, speed, root, anchors};
}

const value = (cut, blend, speed) => cut.c + cut.b * blend + cut.v * speed;
const same = (p, q) => Math.abs(p.blend - q.blend) <= EPS && Math.abs(p.speed - q.speed) <= EPS;
function clip(vertices, cut) {
  const out = [];
  const add = p => { if (!out.length || !same(out.at(-1), p)) out.push(p); };
  // At zero tolerance two opposing cuts can meet *only* along an edge.
  // Don't clip the edge away because its first intersection rounded outward.
  function side(p) {
    const d = value(cut, p.blend, p.speed);
    return Math.abs(d) <= EPS / 4 ? 0 : d;
  }
  let prev = vertices.at(-1), a = side(prev);
  for (const p of vertices) {
    const b = side(p);
    if (a * b < 0) {
      const t = a / (a - b);
      add({blend: prev.blend + t * (p.blend - prev.blend), speed: prev.speed + t * (p.speed - prev.speed)});
    }
    if (b >= 0) add(p);
    prev = p;
    a = b;
  }
  if (out.length > 1 && same(out[0], out.at(-1))) out.pop();
  return out;
}

function project(model) {
  const [lo, hi] = model.speed;
  let vertices = [{blend: 0, speed: lo}, {blend: 1, speed: lo}, {blend: 1, speed: hi}, {blend: 0, speed: hi}];
  const cuts = [];
  // Every remaining vertex has a primal witness -> by convexity the entire
  // polygon is feasible. Every removed point violates an actual cycle.
  for (;;) {
    const p = vertices.find(v => !v.root);
    if (!p) return {vertices, cuts};
    const solution = solve(model, p.blend, p.speed, model.tolerance);
    if (!solution.cut) Object.assign(p, solution);
    else {
      if (!(value(solution.cut, p.blend, p.speed) < -EPS / 4)) throw new Error('Unresolved stride cut at machine precision');
      cuts.push(solution.cut);
      vertices = clip(vertices, solution.cut);
    }
  }
}

// Cross a convex polygon by a vertical line. Keep the two edge weights so
// runtime evaluation never needs a solve or a lookup on a sampled grid.
function slice(vertices, blend) {
  let lo, hi, prev = vertices.at(-1);
  function include(a, b, t) {
    const speed = a.speed + t * (b.speed - a.speed);
    if (!lo || speed < lo.speed) lo = {a, b, t, speed};
    if (!hi || speed > hi.speed) hi = {a, b, t, speed};
  }
  for (const p of vertices) {
    if (Math.abs(p.blend - blend) <= EPS) include(p, p, 0);
    if ((prev.blend < blend && blend < p.blend) || (p.blend < blend && blend < prev.blend)) {
      include(prev, p, (blend - prev.blend) / (p.blend - prev.blend));
    }
    prev = p;
  }
  return lo ? [lo, hi] : null;
}

function interpolate([lo, hi], speed, scale = 1) {
  const t = hi.speed === lo.speed ? 0 : Math.max(0, Math.min(1, (speed - lo.speed) / (hi.speed - lo.speed)));
  function mix(key) {
    const a = lo.a[key], b = lo.b[key], c = hi.a[key], d = hi.b[key];
    return a.map((x, i) => ((1 - t) * (x + lo.t * (b[i] - x)) + t * (c[i] + hi.t * (d[i] - c[i]))) / scale);
  }
  return {root: mix('root'), anchors: mix('anchors')};
}

function track(solution, duration) {
  const {root, speed} = solution;
  solution.position = function position(seconds) {
    if (!Number.isFinite(seconds)) throw new TypeError('Expected seconds');
    const cycles = seconds / duration, f = (cycles - Math.floor(cycles)) * (root.length - 1);
    const i = Math.min(Math.floor(f), root.length - 2);
    return speed * seconds + root[i] + (f - i) * (root[i + 1] - root[i]);
  };
  return solution;
}

export function compileStride(input) {
  return strideMap(prepare(input));
}

// Is the limitation intrinsic to the observed contacts, or set by a chosen
// controller? Remove both root caps, never the loop closure or a sample.
export function contactLimit(input) {
  const model = prepare(input);
  model.step = model.offset = Infinity;
  const seen = new Uint8Array(model.frames);
  for (const plant of model.plants) for (let j = 1; j < plant.length; j++) seen[plant[j - 1].phase] = 1;
  const gaps = [];
  for (let i = 0; i < seen.length; i++) if (!seen[i]) gaps.push(i);
  return {...strideMap(model), gaps};
}

function strideMap(model) {
  const {vertices, cuts} = project(model);
  const valid = blend => Number.isFinite(blend) && blend >= 0 && blend <= 1;
  const inside = (blend, speed) => valid(blend) && Number.isFinite(speed) && speed >= model.speed[0] && speed <= model.speed[1];
  function range(blend) {
    const pair = valid(blend) && slice(vertices, blend);
    return pair ? [pair[0].speed, pair[1].speed] : null;
  }
  function at(blend, speed) {
    if (!inside(blend, speed)) return null;
    const pair = slice(vertices, blend);
    if (!pair) return null;
    const [lo, hi] = pair;
    if (speed < lo.speed - EPS || speed > hi.speed + EPS) return null;
    return track({blend, speed, ...interpolate(pair, speed)}, model.duration);
  }
  function explain(blend, speed) {
    if (!inside(blend, speed)) return {reason: 'domain'};
    const limits = range(blend);
    if (limits && speed >= limits[0] - EPS && speed <= limits[1] + EPS) return null;
    let cut, extra = -Infinity;
    for (const c of cuts) {
      const cost = -value(c, blend, speed) / c.count;
      if (cost > extra) { extra = cost; cut = c; }
    }
    return {reason: 'cycle', cut, deficit: extra * cut.count, minTolerance: model.tolerance + extra};
  }
  function best(blend, speed) {
    return inside(blend, speed) ? minimum(model, blend, speed) : null;
  }
  return {vertices, cuts, range, at, explain, best};
}

// Inverse query only, without building a polygon for a single point.
export function fitStride(input, blend, speed) {
  const model = prepare(input);
  if (!Number.isFinite(blend) || blend < 0 || blend > 1 || !Number.isFinite(speed) ||
      speed < model.speed[0] || speed > model.speed[1]) return null;
  return minimum(model, blend, speed);
}

// A binding cycle gives a lower bound, a replay gives the upper.
function minimum(model, blend, speed) {
  let tolerance = 0, witness = null;
  for (;;) {
    const answer = solve(model, blend, speed, tolerance);
    if (!answer.cut) return track({...answer, tolerance, witness}, model.duration);
    const shortfall = -value(answer.cut, blend, speed);
    if (!(shortfall > 0)) throw new Error('Unresolved stride bound at machine precision');
    witness = {...answer.cut, c: answer.cut.c - tolerance * answer.cut.count};
    tolerance += shortfall / answer.cut.count;
  }
}

// Freeze anatomy, vary playback s instead. Multiply the entire contact
// inequality by s: p*s + speed*t + s*r - s*anchor. The new displacement
// and tolerance caps scale with s; the physical rate cap stays U*dt.
export function compilePace(input, {blend = 0, playback} = {}) {
  const model = prepare(input);
  if (!Number.isFinite(blend) || blend < 0 || blend > 1 || !Array.isArray(playback) || playback.length !== 2 ||
      !playback.every(Number.isFinite) || !(playback[0] > 0 && playback[0] < playback[1])) {
    throw new RangeError('Expected rig blend in [0,1] and two increasing positive playback factors');
  }
  const base = playback[0], width = playback[1] - base;
  model.pace = {base, width};
  for (const plant of model.plants) for (const p of plant) {
    const x = p.x + blend * p.slope;
    p.x = x * base;
    p.slope = x * width;
  }
  // Transpose the projection: slice by game speed and interpolate scaled
  // witnesses along the playback axis before returning to physical units.
  const {vertices} = project(model);
  let min = Infinity, max = -Infinity;
  for (const p of vertices) {
    min = Math.min(min, p.speed);
    max = Math.max(max, p.speed);
    const rate = scaleAt(model, p.blend);
    p.blend = p.speed;
    p.speed = rate;
  }
  function section(speed) {
    if (!Number.isFinite(speed) || speed < model.speed[0] || speed > model.speed[1]) return null;
    return slice(vertices, speed);
  }
  function range(speed) {
    const pair = section(speed);
    return pair ? [pair[0].speed, pair[1].speed] : null;
  }
  function at(speed) {
    const pair = section(speed);
    if (!pair) return null;
    const playback = Math.max(pair[0].speed, Math.min(1, pair[1].speed));
    const duration = model.duration / playback;
    return track({blend, speed, playback, duration, ...interpolate(pair, playback, playback)}, duration);
  }
  return {speeds: vertices.length ? [min, max] : null, range, at};
}
