import {run as transfer} from '../01-sharing/study.mjs';
import {Hold, limits} from './statics.mjs';

export {limits};
export const defaults = Object.freeze({stride: .56, rise: .12, mass: 75, push: 65, mu: .55,
  strength: 1, sole: .24, ankleRange: 60, mode: 'adapted'});

function checkOptions(o) {
  if (!['adapted','independent'].includes(o.mode)) throw new RangeError('Unknown trajectory');
  for (const key of Object.keys(defaults)) {
    if (key !== 'mode' && !Number.isFinite(o[key])) throw new RangeError(`Non-finite ${key}`);
  }
  if (o.mass <= 0 || o.stride <= 0 || o.rise < 0 || o.sole < 0 || o.mu < 0 ||
      o.strength < 0 || o.ankleRange < 0 || o.ankleRange > 180) throw new RangeError('Invalid load geometry or capacity');
}

function center(pose, axis) {
  const hip = pose.hip[axis];
  const leg = ({knee, ankle}) => .05*(hip + knee[axis]) + .025*(knee[axis] + ankle[axis]);
  return .70*(hip + (axis === 1 ? .27 : 0)) + leg(pose.rear) + leg(pose.front);
}
function ankle({knee, ankle}) {
  return Math.atan2(knee[0]-ankle[0], knee[1]-ankle[1]) * 180/Math.PI;
}

export function sample(pose, available, options, hold, witness = true) {
  const angles = {rear: ankle(pose.rear), front: ankle(pose.front)};
  const {mass, payload = 0, offset = 0} = options;
  const com = [center(pose,0), center(pose,1)];
  if (payload) {
    com[0] += (pose.hip[0] + offset - com[0]) * payload / (mass + payload);
    com[1] += (pose.hip[1] + .24 - com[1]) * payload / (mass + payload);
  }
  const row = {pose, angles, com, status: 'unavailable', loads: null};
  if (pose.carriage !== undefined) com[0] += (.7*mass+payload)*pose.carriage/(mass+payload);
  if (!available) return row;
  if (Math.max(Math.abs(angles.rear), Math.abs(angles.front)) > options.ankleRange + 1e-10) {
    row.status = 'ankle';
  } else if (Math.abs(options.push) > options.mu * 9.81 * (mass + payload) + 1e-10) {
    row.status = 'friction';
  } else {
    hold.prepare(row, options);
    if (!hold.contact()) row.status = 'support';
    else if (!hold.actuate(options.strength)) row.status = 'torque';
    else {
      row.status = 'ok';
      if (witness) row.loads = hold.witness(8);
    }
  }
  return row;
}

// A trajectory that Study 01 could not construct is deliberately not rescued by
// analyzing a different path. In that case the nominal pose is display-only.
export function run(settings = {}) {
  const options = {...defaults, ...settings};
  checkOptions(options);
  const {frames, fps, cases} = transfer({stride: options.stride, rise: options.rise});
  const hold = new Hold();
  return {options, frames, fps, cases: cases.map(c => {
    const path = c[options.mode];
    return {rig: c.rig, available: Boolean(path),
      samples: (path ?? c.nominal).map(pose => sample(pose, Boolean(path), options, hold))};
  })};
}

// One-frame diagnostic. A contact-only solution gives a finite upper bound;
// bisection returns the feasible side and its corresponding loads.
export function demand(row, options) {
  if (row.status !== 'ok' && row.status !== 'torque') return null;
  const hold = new Hold();
  hold.prepare(row, options);
  if (!row.loads) hold.contact();
  const loads = row.loads ?? hold.witness(2);
  let lo = 0, hi = 0;
  for (const {torques} of Object.values(loads)) {
    for (const k of Object.keys(limits)) hi = Math.max(hi, Math.abs(torques[k]) / limits[k]);
  }
  while (hi - lo > 1e-6 * Math.max(1, hi)) {
    const mid = (lo + hi)/2;
    hold.contact();
    if (hold.actuate(mid)) hi = mid;
    else lo = mid;
  }
  hold.contact();
  if (!hold.actuate(hi)) throw new Error('Failed to reconstruct a feasible demand bound');
  return {scale: hi, loads: hold.witness(8)};
}
