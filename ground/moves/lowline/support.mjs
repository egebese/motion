import { hips, shoulders } from '../../pose.mjs';

export const rad = Math.PI / 180;
export const wave = u => Math.sin(2 * Math.PI * u);
export const arch = t => Math.sin(Math.PI * t) ** 2;
export function ease(u, a = 0, b = 1) {
  const t = Math.max(0, Math.min(1, (u - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
export const sides = fn => [fn(1, 0), fn(-1, 1)];
export const move = (family, genre, id, title, description, duration, sample, loop = false, prop = 'none') =>
  ({ id, title, family, genre, description, duration, loop, prop, sample });

// Planar pairs are [left, forward]. All returned 3D landmarks are pivot-relative.
export function offset(x, z, yaw) {
  const c = Math.cos(yaw * rad), s = Math.sin(yaw * rad);
  return [x * c + z * s, z * c - x * s];
}
export const world = (body, x, z) => [x - body.travel[0], z - body.travel[2]];
export const travel = (x, z, t) => [x * t, 0, z * t];

// Bank about the spine rather than world Z: near horizontal an Euler Z roll
// alone would steer the body sideways. Convert Y-X-Y to the host's Y-X-Z.
function spine(pitch, yaw, bank) {
  if (Math.abs(bank) < 1e-10) return [pitch, yaw, 0];
  const a = pitch * rad, b = bank * rad, branch = pitch > 90 ? -1 : 1;
  return [(branch < 0 ? 180 : 0) + branch * Math.asin(Math.sin(a) * Math.cos(b)) / rad,
    yaw + Math.atan2(branch * Math.sin(b), branch * Math.cos(a) * Math.cos(b)) / rad,
    Math.atan2(branch * Math.sin(a) * Math.sin(b), branch * Math.cos(a)) / rad];
}
export function body(path, height, hipPitch, chestPitch, yaw = 0, twist = 0, bank = 0, x = 0, z = 0) {
  const pose = {
    travel: path, pelvis: [x, height, z], hip: spine(hipPitch, yaw, bank * .36),
    chest: spine(chestPitch, yaw + twist, bank), head: [24, yaw + twist, bank * .32]
  };
  return { pose, hips: hips(pose), shoulders: shoulders(pose) };
}

// Contact coordinates stay in place during the stance; the lifting arc
// carries through to the next footprint, including across a loop seam.
export function cycle(u, start, duty, dx, dz) {
  const phase = (u === 1 ? 0 : u) - start;
  const t = phase - Math.floor(phase);
  const swing = ease(t, duty, 1);
  const stride = duty * .5 - t + swing;
  return { x: dx * stride, z: dz * stride, lift: arch(swing), planted: t <= duty };
}

export function palm(s, [x, z], yaw = 0, lift = 0, planted = true, pole = [s, .32, -.58]) {
  const arc = Math.min(1, lift * 9);
  const [mx, mz] = offset(0, .051, yaw);
  return {
    p: [x, .043 + lift, z], rot: [0, yaw - s * 90, s * (90 - 17 * arc)], pole,
    marker: [mx, -.043, mz], lock: planted ? 'palm' : false, curl: .14 * arc
  };
}

// One independent hand transfer between two fixed world supports.
export function post(pose, s, u, from, to = from, a = 0, b = 1, high = .105, bow = .05) {
  if (from === to) return palm(s, world(pose, from[0], from[1]), from[2]);
  const t = ease(u, a, b), arc = arch(t);
  return palm(s, world(pose, from[0] + (to[0] - from[0]) * t + s * bow * arc,
    from[1] + (to[1] - from[1]) * t), from[2] + (to[2] - from[2]) * t,
    high * arc, u <= a || u >= b);
}
export function hand(s, [x, y, z], rot, curl, pole = [s, -.15, -.64]) {
  return { p: [x, y, z], rot, curl, pole, lock: false };
}

// The heel bears weight in a recline, the sole under a bent knee.
export function seatFoot(s, [x, z], pitch, yaw, lift = 0, planted = false, flare = .35) {
  const angle = pitch * rad;
  return { p: [x, .1 * Math.cos(angle) - .072 * Math.sin(angle) + lift, z],
    rot: [pitch, yaw, 0], pole: [s * flare, 1, .2], lock: planted ? (pitch < 0 ? 'heel' : 'sole') : false };
}

// GAUGE's toe box extends past the ball. A tucked boot bears on its tip,
// not on the horizontal sole marker; the trailing boot is free to scrape.
function toe(x, z, pitch, yaw, lift, planted) {
  const a = pitch * rad, y = .23 * Math.sin(a) + .046 * Math.cos(a);
  const [mx, mz] = offset(0, .23 * Math.cos(a) - .046 * Math.sin(a), yaw);
  return { p: [x, y + lift, z], rot: [pitch, yaw, 0], marker: [mx, -y, mz], lock: planted ? 'ball' : false };
}

const radius = dy => Math.sqrt(.42 ** 2 - dy ** 2);
// Intersect the two projected bone circles at knee-pad height. Choose the
// outside solution, so a braced leg folds laterally instead of into the floor.
export function brace(h, s, [x, z], yaw = 0, pitch = 119, lift = 0, planted = true) {
  const foot = toe(x, z, pitch, yaw, lift, planted);
  const y = .078 + .52 * lift, dx = x - h[0], dz = z - h[2], d = Math.hypot(dx, dz);
  const r = radius(h[1] - y), q = radius(foot.p[1] - y);
  const along = (r * r - q * q + d * d) / (2 * d);
  const out = s * Math.sqrt(Math.max(0, r * r - along * along));
  foot.pole = [(along * dx - out * dz) / d, y - h[1], (along * dz + out * dx) / d];
  return foot;
}

// Free legs: block the knee first, then swing the boot on its shin arc.
function shin(h, knee, yaw, pitch, lift) {
  const boot = toe(0, 0, pitch, yaw, lift, false);
  const [x, z] = offset(0, -radius(boot.p[1] - knee[1]), yaw);
  boot.p[0] = knee[0] + x;
  boot.p[2] = knee[2] + z;
  boot.pole = [knee[0] - h[0], knee[1] - h[1], knee[2] - h[2]];
  return boot;
}
export function trail(h, s, opening, yaw = 0, lift = 0, pitch = 141, fold = opening * .36) {
  const y = .078 + lift * .55;
  const [x, z] = offset(0, -radius(h[1] - y), yaw - s * opening);
  return shin(h, [h[0] + x, y, h[2] + z], yaw + s * fold, pitch, lift);
}
export function kneel(h, s, dx, dz, lift, yaw = 0, pitch = 139) {
  const y = h[1] - Math.sqrt(.42 ** 2 - dx * dx - dz * dz);
  return shin(h, [h[0] + dx, y, h[2] + dz], yaw + s * 5, pitch, lift);
}
