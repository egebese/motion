// The rules of Gate Run, and nothing else: no rendering, no library, no clock
// of its own. One state moves in fixed ticks from one input, the pace the
// player wants, so a run is its list of inputs and replays exactly. Both
// halves of the page are drawn from this one state. The meter at the end
// traces one point of each sole through the scoring windows of the field
// protocol and never knows which half was repaired.

export const HZ = 120, DT = 1 / HZ;
/** Seconds a change of pace takes: the game cross-fades two clips, the same way on both halves. */
export const BLEND = .25;
/** Seconds the knight stands before the clock starts; the gates already move. */
export const COUNTDOWN = 2;
/** Metres before and behind a gate in which a closed gate catches the knight. */
export const HALF = .45;
/** A portcullis below this share of its travel is in the way. */
export const CLEAR = .8;
/** A blade within this angle of the vertical, in radians, is in the way. */
export const EDGE = .26;

/**
 * The course: a straight line along +Z. `gate` is a portcullis, `blade` a
 * pendulum, `hush` a stretch that must be crossed no faster than `limit` m/s:
 * the carpet at a walk, the planks at a creep. Times are seconds, places
 * metres; obstacles are in order and apart. The medals are times to beat.
 */
export const course = {
  length: 52,
  limit: 90,
  medals: {gold: 42, silver: 55},
  obstacles: [
    {kind: 'hush', surface: 'carpet', z: 1.5, end: 9, limit: 1.05},
    {kind: 'gate', z: 12.5, period: 5, offset: 0, open: 2.8, fall: .2, shut: 1.2},
    {kind: 'blade', z: 17.5, period: 3.4, offset: .6, swing: 1.1},
    {kind: 'hush', surface: 'planks', z: 21, end: 24.5, limit: .7},
    {kind: 'gate', z: 29, period: 3.4, offset: 1.1, open: 1.6, fall: .2, shut: .9},
    {kind: 'blade', z: 33.5, period: 3, offset: 0, swing: 1.1},
    {kind: 'blade', z: 36.1, period: 3, offset: 1.9, swing: 1.1},
    {kind: 'gate', z: 41, period: 4.2, offset: 2.4, open: 2, fall: .2, shut: 1.3},
    {kind: 'gate', z: 43.8, period: 4.2, offset: .5, open: 2, fall: .2, shut: 1.3},
    {kind: 'blade', z: 48, period: 2.5, offset: .3, swing: 1.1},
  ],
};

const cycle = (o, t) => (((t + o.offset) % o.period) + o.period) % o.period;

/** How far a portcullis is raised at `t`: 1 clear of the arch, 0 on the floor. It drops fast and climbs slowly. */
export function raised(o, t) {
  const at = cycle(o, t);
  if (at < o.open) return 1;
  if (at < o.open + o.fall) return 1 - ((at - o.open) / o.fall) ** 2;
  if (at < o.open + o.fall + o.shut) return 0;
  const x = (at - o.open - o.fall - o.shut) / (o.period - o.open - o.fall - o.shut);
  return x * x * (3 - 2 * x);
}
/** Angle of a blade from the vertical at `t`, in radians. */
export const swung = (o, t) => o.swing * Math.cos(2 * Math.PI * cycle(o, t) / o.period);
/** Whether a gate or blade would catch a knight standing in it at `t`. */
export const lethal = (o, t) => o.kind === 'gate' ? raised(o, t) < CLEAR : o.kind === 'blade' && Math.abs(swung(o, t)) < EDGE;
/** What the lamps of a gate show: `shut`, `warn` when it shuts within 0.6 s, or `open`. */
export function signal(o, t) {
  if (lethal(o, t)) return 'shut';
  return lethal(o, t + .2) || lethal(o, t + .4) || lethal(o, t + .6) ? 'warn' : 'open';
}

/**
 * The start of a run. `w` is the weight of each pace's clip and sums to 1.
 * `cycles` counts walk cycles and `idle` cycles of the standing clip, both
 * without wrapping, so the place in a clip is the fraction and a scoring
 * window is an interval on that count.
 */
export function start(paces) {
  return {tick: -Math.round(COUNTDOWN * HZ), status: 'run', z: 0, v: 0, target: 0, w: paces.map((_, i) => Number(i === 0)), cycles: 0, idle: 0, next: 0, cause: -1};
}
export const copy = s => ({...s, w: s.w.slice()});
export const seconds = s => s.tick * DT;

/**
 * One tick. `want` is the index of the pace asked for; pace 0 stands still.
 * Ends the run as `won`, `caught` by a gate, `heard` on the planks or `late`.
 */
export function step(paces, s, want, track = course) {
  if (s.status !== 'run') return s;
  s.tick++;
  const t = s.tick * DT;
  if (t <= 0) return s;
  if (Number.isInteger(want) && want >= 0 && want < paces.length) s.target = want;
  const k = s.target, was = s.w[k];
  if (was < 1) {
    // The last step lands on exactly 1, so "one pace alone" is a plain comparison.
    const next = was + DT / BLEND, now = next > 1 - 1e-9 ? 1 : next, scale = (1 - now) / (1 - was);
    for (let i = 0; i < s.w.length; i++) s.w[i] = i === k ? now : now === 1 ? 0 : s.w[i] * scale;
  }
  let v = 0, moving = 0, rate = 0;
  for (let i = 0; i < paces.length; i++) {
    v += s.w[i] * paces[i].speed;
    if (!i) continue;
    moving += s.w[i];
    rate += s.w[i] / paces[i].period;
  }
  // Leaving a standstill, the walk starts at the top of a cycle.
  if (moving > 0 && s.v === 0) s.cycles = Math.ceil(s.cycles);
  if (moving > 0) s.cycles += DT * rate / moving;
  s.idle += DT / paces[0].period;
  s.v = v;
  s.z += v * DT;
  const o = track.obstacles[s.next];
  if (o?.kind === 'hush') {
    if (s.z > o.z && s.z < o.end && v > o.limit + 1e-9) return end(s, 'heard');
    if (s.z >= o.end) s.next++;
  } else if (o) {
    if (s.z > o.z - HALF && s.z < o.z + HALF && lethal(o, t)) return end(s, 'caught');
    if (s.z >= o.z + HALF) s.next++;
  }
  if (s.z >= track.length) return end(s, 'won');
  if (t >= track.limit) return end(s, 'late');
  return s;
}
function end(s, status) {
  s.status = status;
  s.cause = status === 'won' || status === 'late' ? -1 : s.next;
  return s;
}

/** The medal a finished run earned: `gold`, `silver`, `bronze`, or `null` for a run that did not finish. */
export function medal(s, track = course) {
  if (s.status !== 'won') return null;
  const t = seconds(s);
  return t <= track.medals.gold ? 'gold' : t <= track.medals.silver ? 'silver' : 'bronze';
}

/**
 * Plays a script of `[tick, pace]` pairs: from that tick on, that pace is
 * asked for. Stops at the end of the run or at `until`, a tick. `each` is
 * called with the state after every tick.
 */
export function play(paces, script, {until = Infinity, track = course, each} = {}) {
  const s = start(paces);
  let at = 0, want = 0;
  while (s.status === 'run' && s.tick < until) {
    while (at < script.length && script[at][0] <= s.tick) want = script[at++][1];
    step(paces, s, want, track);
    each?.(s);
  }
  return s;
}

/**
 * The auto-demo's driver: a script that finishes the course, found by trying
 * runs on these same rules. At each gate it compares going straight through at
 * every pace with running up, waiting and then going, and keeps whichever is
 * clear first. It reads the gates exactly as a player sees them and is given
 * nothing else.
 */
export function autopilot(paces, track = course) {
  const s = start(paces), script = [], fastest = paces.length - 1;
  let want = 0;
  const ask = pace => {
    if (pace !== want) script.push([s.tick, want = pace]);
  };
  const hold = (state, pace, done) => {
    for (let n = 0; n < 30 * HZ && state.status === 'run' && !done(state); n++) step(paces, state, pace, track);
    return state;
  };
  // Stopping takes one blend at a falling speed: half the speed times the blend.
  const reach = state => state.z + state.v * BLEND / 2;
  ask(0);
  while (s.tick < 0) step(paces, s, 0, track);
  while (s.status === 'run') {
    const index = s.next, o = track.obstacles[index], past = state => state.next > index;
    if (!o) {
      ask(fastest);
      hold(s, fastest, () => false);
    } else if (o.kind === 'hush') {
      const slow = paces.reduce((best, pace, i) => pace.speed <= o.limit && pace.speed > paces[best].speed ? i : best, 0);
      ask(fastest);
      hold(s, fastest, state => state.z >= o.z - .75);
      ask(slow);
      hold(s, slow, past);
    } else {
      const wait = o.z - HALF - .25;
      let best = null;
      const offer = (state, plan) => {
        if (state.status === 'run' && past(state) && (!best || state.tick < best.tick)) best = {tick: state.tick, ...plan};
      };
      for (let pace = fastest; pace > 0; pace--) offer(hold(copy(s), pace, past), {pace, stop: false});
      const near = hold(copy(s), fastest, state => reach(state) >= wait);
      hold(near, 0, state => state.v === 0);
      if (near.status === 'run') for (let delay = 0; delay <= o.period * HZ; delay += 6) {
        const stood = hold(copy(near), 0, state => state.tick >= near.tick + delay);
        for (let pace = fastest; pace > 0; pace--) offer(hold(copy(stood), pace, past), {pace, stop: true, go: stood.tick});
      }
      // No way through was found: stand where it is safe until the clock runs out.
      if (!best) {
        ask(0);
        hold(s, 0, () => false);
        break;
      }
      if (best.stop) {
        ask(fastest);
        hold(s, fastest, state => reach(state) >= wait);
        ask(0);
        hold(s, 0, state => state.tick >= best.go);
      }
      ask(best.pace);
      hold(s, best.pace, past);
    }
  }
  return script;
}

/** Largest distance between any two of the points, in millimetres: the field protocol's measure of slide. */
export function spread(points, at = 0) {
  let peak = 0;
  for (let i = 1; i < points.length; i++) for (let j = 0; j < i; j++) {
    peak = Math.max(peak, (points[i][at] - points[j][at]) ** 2 + (points[i][at + 1] - points[j][at + 1]) ** 2);
  }
  return 1000 * Math.sqrt(peak);
}

const mix = (a, b, f) => ({...b, w: b.w, z: a.z + (b.z - a.z) * f, cycles: a.cycles + (b.cycles - a.cycles) * f, idle: a.idle + (b.idle - a.idle) * f, tick: a.tick + (b.tick - a.tick) * f});

/**
 * Traces the planted soles of both halves while the game runs.
 *
 * Each pace has the scoring windows of its clip: for each foot, the part of
 * the cycle the field protocol marked as planted on the untouched clip. While
 * one pace plays alone and its cycle passes through a window, `sample(state,
 * pace, foot)` is asked for `[x, z, x, z]`: where that sole point is on the
 * floor in the untreated half and in the repaired half, at that state. The
 * edges of a window are sampled at their exact place between two ticks. When
 * the window closes, the slide of each half is the spread of its points. A
 * window that a change of pace cuts into is dropped for both halves and
 * counted in `cut`.
 */
export function createMeter(paces, {sample, opened, closed, dropped} = {}) {
  const live = [], plants = [];
  let cut = 0;
  const count = (s, pace) => pace ? s.cycles : s.idle;
  return {
    /** Finished plants: `{pace, foot, tick, mm: [untreated, repaired]}`. */
    plants,
    /** Windows being traced: `{pace, foot, from, to, points}`. */
    live,
    get cut() { return cut; },
    reset() {
      live.length = plants.length = cut = 0;
    },
    /** `prev` and `next` are the states before and after one tick. */
    advance(prev, next) {
      for (let i = live.length - 1; i >= 0; i--) {
        const trace = live[i], a = count(prev, trace.pace), b = count(next, trace.pace);
        if (next.w[trace.pace] !== 1 || next.status !== 'run') {
          live.splice(i, 1);
          cut++;
          dropped?.(trace);
        } else if (b >= trace.to) {
          trace.points.push(sample(mix(prev, next, (trace.to - a) / (b - a)), trace.pace, trace.foot));
          live.splice(i, 1);
          const plant = {pace: trace.pace, foot: trace.foot, tick: next.tick, mm: [spread(trace.points, 0), spread(trace.points, 2)]};
          plants.push(plant);
          closed?.(trace, plant);
        } else trace.points.push(sample(next, trace.pace, trace.foot));
      }
      const pace = next.target;
      if (next.status !== 'run' || prev.w[pace] !== 1 || next.w[pace] !== 1) return;
      const a = count(prev, pace), b = count(next, pace);
      paces[pace].windows.forEach((window, foot) => {
        const from = Math.floor(a - window.from) + 1 + window.from;
        if (!(from > a && from <= b)) return;
        const trace = {pace, foot, from, to: from + window.to - window.from, points: [sample(mix(prev, next, (from - a) / (b - a)), pace, foot)]};
        if (b > from) trace.points.push(sample(next, pace, foot));
        live.push(trace);
        opened?.(trace);
      });
    },
  };
}

/** Sums of a list of plants, for each half: how many, their total, mean and worst slide in millimetres. */
export function tally(plants) {
  const sides = [0, 1].map(() => ({sum: 0, worst: 0, mean: 0}));
  for (const plant of plants) sides.forEach((side, i) => {
    side.sum += plant.mm[i];
    side.worst = Math.max(side.worst, plant.mm[i]);
  });
  for (const side of sides) side.mean = plants.length ? side.sum / plants.length : 0;
  return {count: plants.length, sides};
}
