// A synthetic in-place walk for Study 10, authored so that its ground truth is
// known. The stride is first written in the world on the short rig: each foot
// lands on its heel, rolls flat, rolls over its toe and swings to the next
// plant, while the hip advances by S·u + n(u) with a periodic, nonlinear n
// shared by both feet. Two-link IK turns that into joint angles; removing the
// hip's forward travel leaves the in-place clip. Every rig replays the SAME
// angles: only the leg and foot lengths change, affinely in `blend`, so each
// forward marker position is exactly affine in `blend` as well.
//
// Units: metres, radians, seconds. X forward, Y up. No DOM, no dependencies.

export const frames = 36;     // intervals in one loop
export const duration = 1.2;  // seconds per loop at 1× playback (30 Hz)
export const stride = 1.16;   // world travel of the short rig per loop

// Segment lengths of the two rigs. Blend 0 is the short one, blend 1 the long
// one; thigh, shin and foot grow by one factor, so a foot that is flat on the
// floor of one rig is flat on the floor of every rig.
const short = {thigh: .40, shin: .40, ankle: .07, heel: .05, toe: .16};
export const reach = 1.3;     // long rig ÷ short rig
export const rigOf = blend => {
  const s = 1 + (reach - 1) * blend;
  return {scale: s, thigh: short.thigh * s, shin: short.shin * s, ankle: short.ankle * s, heel: short.heel * s, toe: short.toe * s};
};

// Phases of one foot, counted from its heel strike.
export const phases = {flat: .10, heelOff: .40, toeOff: .62};
const strike = .30, lift = .90;      // sole pitch at heel strike and at toe-off
const clearance = .035;              // extra ankle lift in mid swing
const hipAt = -.215;                 // hip ahead of the left heel at its strike
const hipMean = .845, hipBob = .0175;
// The shared nonlinear part of the authored hip travel: twice per stride from
// the double-support surge, once per stride from an uneven left/right push.
const surge = .018, surgeAt = .02, limp = .012, limpAt = -.125;

const smooth = w => w * w * (3 - 2 * w);
const turn = (a, x, y) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
const wrap = u => u - Math.floor(u);

export const drift = u => surge * Math.sin(4 * Math.PI * (u - surgeAt)) + limp * Math.sin(2 * Math.PI * (u - limpAt));
const hipHeight = u => hipMean - hipBob * Math.cos(4 * Math.PI * u);

// World ankle and sole pitch of one foot of the short rig, its heel planted at
// x = 0 for this stride. Pitch is positive with the toe up.
function footAt(u) {
  const {ankle, heel, toe} = short, {flat, heelOff, toeOff} = phases;
  if (u < flat) {
    const pitch = strike * (1 - smooth(u / flat));
    return {pitch, ankle: turn(pitch, heel, ankle)};
  }
  if (u < heelOff) return {pitch: 0, ankle: [heel, ankle]};
  const [px, py] = turn(-lift, -toe, ankle), from = [heel + toe + px, py];
  if (u < toeOff) {
    const pitch = -lift * smooth((u - heelOff) / (toeOff - heelOff)), [x, y] = turn(pitch, -toe, ankle);
    return {pitch, ankle: [heel + toe + x, y]};
  }
  const w = (u - toeOff) / (1 - toeOff), q = smooth(w), [tx, ty] = turn(strike, heel, ankle);
  return {pitch: -lift + (lift + strike) * smooth(w),
    ankle: [from[0] + (stride + tx - from[0]) * q, from[1] + (ty - from[1]) * q + clearance * Math.sin(Math.PI * w) ** 2]};
}

// Joint angles at loop phase u (0 at the left heel strike): for each leg the
// thigh and shin angle from straight down, forward positive, and the sole
// pitch; plus the hip height in short-rig metres and a cosmetic arm swing.
// `stretch` is the largest hip–ankle distance over leg length; below 1 the
// knee never locks and the authored plants are reproduced exactly.
export function poseAt(u) {
  u = wrap(u);
  const hip = [stride * u + hipAt + drift(u), hipHeight(u)], L1 = short.thigh, L2 = short.shin;
  let stretch = 0;
  const legs = [0, .5].map(lag => {
    const v = wrap(u + lag), {ankle, pitch} = footAt(v);
    // The plant this foot is in or heading away from started `v` of a loop ago.
    const dx = ankle[0] + stride * (u - v) - hip[0], dy = ankle[1] - hip[1], d = Math.hypot(dx, dy);
    stretch = Math.max(stretch, d / (L1 + L2));
    const thigh = Math.atan2(dx, -dy) + Math.acos(Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d)));
    const shin = Math.atan2(dx - L1 * Math.sin(thigh), -dy - L1 * Math.cos(thigh));
    return {thigh, shin, pitch};
  });
  // Each arm is farthest back when the leg of its own side lands.
  const swing = .42 * Math.cos(2 * Math.PI * u);
  return {height: hip[1], legs, arms: [-swing, swing], stretch};
}

// Forward kinematics of the in-place clip: the hip stays at x = 0. `pose` holds
// angles only, so one pose serves every rig. Legs: 0 left, 1 right.
export function fk(pose, rig) {
  const hip = [0, pose.height * rig.scale];
  return {hip, legs: pose.legs.map(({thigh, shin, pitch}) => {
    const knee = [hip[0] + rig.thigh * Math.sin(thigh), hip[1] - rig.thigh * Math.cos(thigh)];
    const ankle = [knee[0] + rig.shin * Math.sin(shin), knee[1] - rig.shin * Math.cos(shin)];
    const [hx, hy] = turn(pitch, -rig.heel, -rig.ankle), [tx, ty] = turn(pitch, rig.toe, -rig.ankle);
    return {knee, ankle, pitch, heel: [ankle[0] + hx, ankle[1] + hy], toe: [ankle[0] + tx, ankle[1] + ty]};
  })};
}

// The clip: one pose per frame. `cut` moves the loop seam: frame 0 of the clip
// is frame `cut` of the stride as authored, the motion itself is unchanged.
export const poses = (cut = 0) => Array.from({length: frames}, (_, f) => poseAt((f + cut) / frames));
// Joint angles between two samples, blended linearly as a player would.
export function between(a, b, t) {
  const mix = (p, q) => p + t * (q - p);
  return {height: mix(a.height, b.height), arms: a.arms.map((p, i) => mix(p, b.arms[i])), stretch: Math.max(a.stretch, b.stretch),
    legs: a.legs.map((leg, i) => ({thigh: mix(leg.thigh, b.legs[i].thigh), shin: mix(leg.shin, b.legs[i].shin), pitch: mix(leg.pitch, b.legs[i].pitch)}))};
}

// The four markers and the samples in which each is planted, as authored: the
// heel from strike to heel-off, the toe from foot-flat to toe-off.
export const markers = [
  {name: 'left heel', leg: 0, point: 'heel', from: 0, to: phases.heelOff},
  {name: 'left toe', leg: 0, point: 'toe', from: phases.flat, to: phases.toeOff},
  {name: 'right heel', leg: 1, point: 'heel', from: .5, to: .5 + phases.heelOff},
  {name: 'right toe', leg: 1, point: 'toe', from: .5 + phases.flat, to: .5 + phases.toeOff},
];
const first = m => Math.ceil(m.from * frames - 1e-9), last = m => Math.floor(m.to * frames + 1e-9);

// Solver settings of the default experiment and its opening query.
export const settings = Object.freeze({cut: 0, speed: [.8, 1.5], tolerance: .004, offset: .026, rate: .25});
export const query = Object.freeze({blend: .35, speed: 1.07});

// The plain-JSON input of compileStride, read off the very FK that is drawn:
// `x` on the short rig, `to` on the long one. A window keeps its unwrapped
// length, so a plant that spans the seam stays one contact.
export function contractOf({cut = settings.cut, speed = settings.speed, tolerance = settings.tolerance, offset = settings.offset, rate = settings.rate} = {}) {
  if (!Number.isInteger(cut)) throw new RangeError('cut must be a whole number of frames');
  const clip = poses(0), rigs = [rigOf(0), rigOf(1)];
  const contacts = markers.map(m => {
    const x = [], to = [];
    for (let g = first(m); g <= last(m); g++) {
      const pose = clip[g % frames];
      x.push(fk(pose, rigs[0]).legs[m.leg][m.point][0]);
      to.push(fk(pose, rigs[1]).legs[m.leg][m.point][0]);
    }
    return {name: m.name, start: ((first(m) - cut) % frames + frames) % frames, x, to};
  });
  return {frames, duration, speed: [...speed], tolerance, offset, rate, contacts};
}

// Which loop cut of this gait, if any, produced these marker samples? Solver
// settings are free; the clock, labels, windows and every sample must agree.
export function cutOf(contract) {
  if (contract?.frames !== frames || contract.duration !== duration || contract.contacts?.length !== markers.length) return null;
  const own = contractOf({cut: 0}).contacts;
  const shift = ((own[0].start - contract.contacts[0].start) % frames + frames) % frames;
  const same = (a, b) => Array.isArray(a) && a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= 1e-12);
  const fits = contract.contacts.every((c, k) => c.name === own[k].name && c.start === ((own[k].start - shift) % frames + frames) % frames &&
    same(c.x, own[k].x) && same(c.to ?? c.x, own[k].to));
  return fits ? shift : null;
}

// Presets of the instrument. `seam` is the same stride cut where the shared
// offset is far from its value at the default seam, so the same root budget
// has to be spent differently.
export const examples = [
  {id: 'walk', settings: {...settings}, query: {...query}},
  {id: 'fast', settings: {...settings}, query: {blend: .35, speed: 1.16}},
  {id: 'long', settings: {...settings}, query: {blend: 1, speed: 1.26}},
  {id: 'seam', settings: {...settings, cut: 11}, query: {...query}},
];

export const example = contractOf();
