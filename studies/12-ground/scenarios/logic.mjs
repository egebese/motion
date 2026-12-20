// The rules of the three small games on the scenarios page, with nothing to
// draw and nothing to load. One state, stepped 120 times a second, carries the
// character along a straight lane; both figures on the page are posed from it,
// so they share the input, the path, the clock and the tempo by construction.
//
// A game is a list of `paces` (looping clips, each at one game speed), a list
// of `actions` (clips played once, moving by their own root travel) and a
// `course` of things along the lane. The numbers a pace or an action needs
// here (speed, period, travel, the windows its contacts are planted in) are
// read off the baked clips by scenarios-cast.mjs and handed in as `rules`.
import {spread} from '../play-logic.mjs';

/** Simulation steps a second, and the seconds one step takes. */
export const HZ = 120, DT = 1 / HZ;
/** Seconds the character waits on the start plate; the course's own clocks run through them. */
export const COUNTDOWN = 1.5;
/** Seconds an action takes to fade in over the pace it interrupts, and to fade back out once it has played. */
export const EASE_IN = .15, EASE_OUT = .25;
/** An input is one integer: a pace by its index, or an action as `ACT + index`. */
export const ACT = 100;
/** Metres before a standing ward at which the character runs into it. */
export const BODY = .42;

/**
 * The start of a run. `w` holds the weight of each pace's clip and sums to 1; `cycles` counts
 * walk cycles without wrapping, so the place in a clip is its fraction. `act` is the action
 * playing (-1 for none), `at` its seconds and `a` its weight over the paces. `done` has one
 * entry per thing on the course: 0 open, 1 passed, -1 failed.
 */
export function start(rules) {
  const first = rules.first ?? 0;
  return {
    tick: -Math.round(COUNTDOWN * HZ), status: 'run', cause: '', z: 0, v: 0, target: first, w: rules.paces.map((_, i) => Number(i === first)),
    cycles: 0, act: -1, at: 0, a: 0, done: rules.course.items.map(() => 0), next: 0, struck: 0, signalled: 0,
  };
}
export const copy = s => ({...s, w: s.w.slice(), done: s.done.slice()});
export const seconds = s => s.tick * DT;

/** Root travel of action `k` after `t` seconds, in metres along the lane. */
export function travel(rules, k, t) {
  const {path, duration} = rules.actions[k], n = path.length - 1, f = Math.min(n, Math.max(0, t / duration * n)), i = Math.min(n - 1, Math.floor(f));
  return path[i] + (path[i + 1] - path[i]) * (f - i);
}

/** What the sensor of a course does at `t` seconds: `quiet`, `warn` shortly before it listens, or `listen`. */
export function sensor(course, t) {
  const l = course.listen;
  if (!l) return 'quiet';
  const at = ((t % l.period) + l.period) % l.period;
  return at >= l.from && at < l.from + l.length ? 'listen' : at >= l.from - l.warn && at < l.from ? 'warn' : 'quiet';
}

/** How much of the pose is one of the low ones, 0 to 1: the paces marked `low` by their weight, and a low action by its own. */
export function lowness(rules, s) {
  let low = 0;
  for (let i = 0; i < s.w.length; i++) if (rules.paces[i].low) low += s.w[i];
  return low * (1 - s.a) + (s.act >= 0 && rules.actions[s.act].low ? s.a : 0);
}

/** Whether action `k` may start now: nothing else is playing, and its pace, if it needs one, plays alone. */
export function ready(rules, s, k) {
  const action = rules.actions[k];
  return !!action && s.status === 'run' && s.tick > 0 && s.act < 0 && s.a === 0 && (action.needs == null || s.w[action.needs] === 1);
}

function end(s, status, cause = '') {
  s.status = status;
  s.cause = cause;
  return s;
}

/**
 * One tick. `codes` are the inputs that arrived since the last one, in order.
 * A run ends `won` or `lost`; `cause` then says why: `seen`, `heard`, `ward` or `late`.
 */
export function step(rules, s, codes = []) {
  if (s.status !== 'run') return s;
  const {paces, actions, course} = rules;
  s.tick++;
  const t = s.tick * DT;
  for (const code of codes) {
    if (!Number.isInteger(code)) continue;
    if (code >= 0 && code < paces.length) s.target = code;
    else if (ready(rules, s, code - ACT)) {
      s.act = code - ACT;
      s.at = 0;
    }
  }
  // On the start plate a pace is taken at once: the clock has not started and nothing has moved.
  if (t <= 0) {
    for (let i = 0; i < s.w.length; i++) s.w[i] = Number(i === s.target);
    return s;
  }
  const k = s.target, was = s.w[k];
  if (was < 1) {
    // The last step lands on exactly 1, so "one pace alone" is a plain comparison.
    const next = was + DT / rules.blend, now = next > 1 - 1e-9 ? 1 : next, scale = (1 - now) / (1 - was);
    for (let i = 0; i < s.w.length; i++) s.w[i] = i === k ? now : now === 1 ? 0 : s.w[i] * scale;
  }
  // An action fades in over its first moments, plays through at full weight and fades out held on its last pose.
  let moved = 0, hit = false, finished = false;
  if (s.act >= 0) {
    const action = actions[s.act];
    if (s.at < action.duration) {
      const before = s.at;
      s.a = Math.min(1, s.a + DT / (action.ease ?? EASE_IN));
      s.at = Math.min(action.duration, before + DT);
      if (s.at > action.duration - 1e-9) s.at = action.duration;
      moved = travel(rules, s.act, s.at) - travel(rules, s.act, before);
      hit = action.hit != null && before < action.hit && s.at >= action.hit;
      finished = s.at === action.duration;
      // The pace resumes where its feet best meet the action's last pose.
      if (finished && action.resume != null) s.cycles = Math.floor(s.cycles) + action.resume;
    } else {
      s.a = Math.max(0, s.a - DT / EASE_OUT);
      if (s.a < 1e-9) Object.assign(s, {a: 0, act: -1, at: 0});
    }
  }
  let speed = 0, rate = 0;
  for (let i = 0; i < paces.length; i++) {
    speed += s.w[i] * paces[i].speed;
    rate += s.w[i] / paces[i].period;
  }
  const free = 1 - s.a, dz = free * speed * DT + s.a * moved;
  s.cycles += free * rate * DT;
  s.z += dz;
  s.v = dz / DT;

  // The course. Things are met in order along the lane; `next` is the first not yet behind.
  if (hit) {
    s.struck++;
    const reach = s.z + actions[s.act].reach;
    course.items.forEach((item, i) => {
      if (item.kind === 'ward' && !s.done[i] && reach >= item.z - item.near && reach <= item.z + item.far) s.done[i] = 1;
    });
  }
  for (let i = s.next; i < course.items.length; i++) {
    const item = course.items[i];
    if (item.kind === 'low') {
      if (s.z > item.from && s.z < item.to && lowness(rules, s) < .5) {
        s.done[i] = -1;
        return end(s, 'lost', 'seen');
      }
      if (s.z >= item.to) s.done[i] = 1;
      else break;
    } else if (item.kind === 'mark') {
      if (s.z < item.z) break;
      // A mark takes paint from a steady aim: an upright aiming pace alone, at or under its speed.
      const steady = s.a === 0 && paces.reduce((sum, pace, p) => sum + (pace.aims ? s.w[p] : 0), 0) > .999 && s.v <= item.max + 1e-9;
      s.done[i] = steady ? 1 : -1;
    } else if (item.kind === 'ward') {
      if (!s.done[i] && s.z >= item.z - BODY) {
        s.done[i] = -1;
        return end(s, 'lost', 'ward');
      }
      if (!s.done[i] || s.z < item.z) break;
    }
    s.next = i + 1;
  }
  if (sensor(course, t) === 'listen' && s.v > course.listen.max + 1e-9) return end(s, 'lost', 'heard');
  if (course.pad) {
    // The last thing asked for is an action, played through on the pad.
    if (finished && actions[s.act].signal && s.z >= course.pad.from && s.z <= course.length) {
      s.signalled = 1;
      return end(s, 'won');
    }
    if (s.z >= course.length) return end(s, 'lost', 'overrun');
  } else if (s.z >= course.length) return end(s, 'won');
  if (t >= course.limit) return end(s, 'lost', 'late');
  return s;
}

/**
 * Plays an input log of `[tick, code]` pairs: each code is given at the step that leaves that tick.
 * Stops at the end of the run or at `until`, a tick. `each` is called with the state after every step,
 * and with the state before it as its second argument.
 */
export function play(rules, script, {until = Infinity, each} = {}) {
  const s = start(rules);
  let at = 0;
  while (s.status === 'run' && s.tick < until) {
    const codes = [], before = each ? copy(s) : null;
    while (at < script.length && script[at][0] <= s.tick) codes.push(script[at++][1]);
    step(rules, s, codes);
    each?.(s, before);
  }
  return s;
}

/**
 * The auto-demo's input log: `rules.pilot` is asked at every tick what it wants, a pace or an action,
 * and is given only the rules and the state, as a player is. What it asks for is logged when it changes.
 */
export function autopilot(rules) {
  const s = start(rules), script = [];
  let pace = -1;
  for (let guard = 0; s.status === 'run' && guard < 120 * HZ; guard++) {
    const want = rules.pilot(rules, s), codes = [];
    if (want.pace !== pace) codes.push(pace = want.pace);
    if (want.act != null && ready(rules, s, want.act)) codes.push(ACT + want.act);
    for (const code of codes) script.push([s.tick, code]);
    step(rules, s, codes);
  }
  return script;
}

/** The objectives of a course as the state has them: `{key, state}` with state `open`, `done` or `failed`, and a count where one is kept. */
export function goals(rules, s) {
  const {course} = rules, kinds = kind => course.items.map((item, i) => item.kind === kind ? s.done[i] : null).filter(v => v !== null);
  const out = [], over = s.status !== 'run';
  const low = kinds('low'), marks = kinds('mark'), wards = kinds('ward');
  if (low.length) out.push({key: 'low', state: low.includes(-1) ? 'failed' : low.every(v => v === 1) ? 'done' : 'open'});
  if (marks.length) {
    const got = marks.filter(v => v === 1).length;
    out.push({key: 'marks', got, of: marks.length, state: got === marks.length ? 'done' : marks.includes(-1) ? 'failed' : 'open'});
  }
  if (wards.length) {
    const got = wards.filter(v => v === 1).length;
    out.push({key: 'wards', got, of: wards.length, state: got === wards.length ? 'done' : wards.includes(-1) ? 'failed' : 'open'});
  }
  if (course.listen) out.push({key: 'quiet', state: s.cause === 'heard' ? 'failed' : over ? 'done' : 'open'});
  if (course.pad) out.push({key: 'signal', state: s.signalled ? 'done' : over ? 'failed' : 'open'});
  out.push({key: 'time', state: s.status === 'won' ? 'done' : over ? 'failed' : 'open'});
  return out;
}

/** `gold`, `silver` or `bronze` for a run that was won with every objective done; `null` otherwise. */
export function medal(rules, s) {
  if (s.status !== 'won' || goals(rules, s).some(goal => goal.state !== 'done')) return null;
  const t = seconds(s), {gold, silver} = rules.course.medals;
  return t <= gold ? 'gold' : t <= silver ? 'silver' : 'bronze';
}

/** A short fingerprint of anything that can be written as JSON: the input log of a run, or its last state. */
export function digest(value) {
  let h = 2166136261;
  for (const ch of JSON.stringify(value)) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
  return (h >>> 0).toString(16).padStart(8, '0');
}

// ── Contacts ───────────────────────────────────────────────────────────────

/**
 * Groups the contact runs of one limb into stances. `runs` are `{key, chain, first, last}` in samples of a
 * clip `frames` long; a looping clip's run may end past `frames`. A foot that lands on its heel, settles on
 * its sole and leaves over the ball is three runs and one stance: each run follows its own point of the
 * limb, and the stance's slide is the largest of theirs.
 * @returns stances `{chain, from, to, parts: [{key, from, to}]}` in units of the clip: cycles for a loop, the
 *   clip's own fraction for a clip played once
 */
export function stancesOf(runs, frames, loop) {
  const out = [];
  for (const chain of new Set(runs.map(run => run.chain))) {
    const mine = runs.filter(run => run.chain === chain && run.last > run.first).sort((a, b) => a.first - b.first), used = new Set();
    const follows = (a, b) => b.first === a.last || loop && b.first + frames === a.last;
    // A stance starts at a run that follows no other; a limb that never leaves the floor starts at its first run.
    const heads = mine.filter(head => !mine.some(other => other !== head && follows(other, head)));
    for (const head of heads.length ? heads : mine.slice(0, 1)) {
      const parts = [];
      let from = head.first / frames, run = head, shift = 0;
      while (run && !used.has(run)) {
        used.add(run);
        if (run.first + shift < parts.at(-1)?.to * frames - 1e-6) shift += frames;
        parts.push({key: run.key, from: (run.first + shift) / frames, to: (run.last + shift) / frames});
        const last = run;
        run = mine.find(other => !used.has(other) && follows(last, other));
      }
      out.push({chain, from, to: parts.at(-1).to, parts});
    }
  }
  return out.sort((a, b) => a.from - b.from || a.chain - b.chain);
}

const mix = (a, b, f) => ({...b, z: a.z + (b.z - a.z) * f, cycles: a.cycles + (b.cycles - a.cycles) * f, at: a.at + (b.at - a.at) * f, tick: a.tick + (b.tick - a.tick) * f});

/**
 * Follows the planted contacts of both figures while a game runs.
 *
 * A channel is a pace or an action; each has the stances of its clip, taken from the labels of the catalogue
 * on the untreated clip, never from the repair. While one channel plays alone and its clock passes through
 * a stance, `sample(state, channel, key)` is asked where that contact's point is on the floor in both
 * figures: `[x, z, x, z]`, untreated first, optionally followed by the two heights. The ends of every run
 * are sampled at their exact place between two ticks. A stance's slide, for each figure, is the largest
 * spread among its runs. A stance that a blend touches is scored for neither figure and counted in `cut`.
 */
export function createMeter(rules, {sample, opened, closed, dropped} = {}) {
  const P = rules.paces.length, channels = [...rules.paces, ...rules.actions];
  const live = [], plants = [];
  let cut = 0;
  // Where a channel's clock stands: cycles for a pace, the fraction played for an action. NaN while it is not playing.
  const count = (s, c) => c < P ? s.cycles : s.act === c - P ? s.at / rules.actions[c - P].duration : NaN;
  const alone = (s, c) => s.status === 'run' && (c < P ? s.w[c] === 1 && s.a === 0 && s.act < 0 : s.act === c - P && s.a === 1);
  const drop = stance => {
    stance.dropped = true;
    cut++;
    dropped?.(stance);
  };
  // Reads every run of `stance` that the clock passed through between two ticks, with its exact ends.
  const feed = (stance, prev, next, a, b) => {
    for (const trace of stance.traces) {
      if (trace.done || b < trace.from) continue;
      if (a < trace.from) trace.points.push(sample(mix(prev, next, (trace.from - a) / (b - a)), stance.channel, trace.key));
      if (b >= trace.to) {
        trace.points.push(sample(mix(prev, next, (trace.to - a) / (b - a)), stance.channel, trace.key));
        trace.done = true;
      } else if (b > trace.from) trace.points.push(sample(next, stance.channel, trace.key));
    }
  };
  return {
    /** Finished stances: `{channel, chain, tick, seconds, mm: [untreated, repaired], lift: [untreated, repaired]}`; `lift` is the widest height above or below the floor, in mm. */
    plants,
    /** Stances being followed. Each has `traces`, one per run, with the `points` read so far. */
    live,
    get cut() { return cut; },
    reset() {
      live.length = plants.length = cut = 0;
    },
    /** `prev` and `next` are the states before and after one tick. */
    advance(prev, next) {
      for (let i = live.length - 1; i >= 0; i--) {
        const stance = live[i], c = stance.channel, a = count(prev, c), b = count(next, c);
        // Leaving the channel, or the end of the run, cuts the stance.
        if (!alone(next, c) || !(b > a)) {
          live.splice(i, 1);
          drop(stance);
          continue;
        }
        feed(stance, prev, next, a, b);
        if (!stance.traces.every(trace => trace.done)) continue;
        live.splice(i, 1);
        const mm = [0, 0], lift = [0, 0];
        for (const {points} of stance.traces) for (const h of [0, 1]) {
          mm[h] = Math.max(mm[h], spread(points, 2 * h));
          for (const point of points) if (point.length > 4) lift[h] = Math.max(lift[h], Math.abs(point[4 + h]) * 1000);
        }
        const plant = {channel: c, chain: stance.chain, key: stance.traces.reduce((long, trace) => trace.to - trace.from > long.to - long.from ? trace : long).key, tick: next.tick, seconds: (stance.to - stance.from) * (c < P ? rules.paces[c].period : rules.actions[c - P].duration), mm, lift};
        plants.push(plant);
        closed?.(stance, plant);
      }
      for (let c = 0; c < channels.length; c++) {
        // Only what is on screen counts: a pace with some weight, or the action that is playing.
        if (c < P ? !(next.w[c] > 0) : next.act !== c - P) continue;
        const b = count(next, c);
        // An action's clock starts where the action does, so a stance that is planted from its first pose is met too.
        let a = count(prev, c);
        if (c >= P && prev.act !== next.act) a = -1e-9;
        if (!(b > a)) continue;
        const pure = alone(prev, c) && alone(next, c);
        for (const window of channels[c].stances) {
          // The next time this stance opens after `a`: once per cycle for a pace, once in all for an action.
          const from = c < P ? Math.floor(a - window.from) + 1 + window.from : window.from;
          if (!(from > a && from <= b)) continue;
          // A stance that opens inside a blend is scored for neither figure.
          if (!pure) {
            cut++;
            continue;
          }
          const stance = {channel: c, chain: window.chain, from, to: from + window.to - window.from, dropped: false,
            traces: window.parts.map(part => ({key: part.key, from: from + part.from - window.from, to: from + part.to - window.from, points: [], done: false}))};
          feed(stance, prev, next, a, b);
          live.push(stance);
          opened?.(stance);
        }
      }
    },
  };
}

/** Sums of a list of plants, for each figure: how many, their total, mean and worst slide in millimetres. */
export function tally(plants) {
  const sides = [0, 1].map(() => ({sum: 0, worst: 0, mean: 0}));
  for (const plant of plants) sides.forEach((side, i) => {
    side.sum += plant.mm[i];
    side.worst = Math.max(side.worst, plant.mm[i]);
  });
  for (const side of sides) side.mean = plants.length ? side.sum / plants.length : 0;
  return {count: plants.length, sides};
}
