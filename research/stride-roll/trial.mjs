import {fitStride} from '../../runtime/stride.mjs';
import {fitRoll, pinRoll} from '../../runtime/roll.mjs';

const metres = x => x / 100000;

// Convert the measured 150 Hz WBDS windows; do not infer loading from the fit.
export function pairedInput({frames, L, R}) {
  const contacts = [L, R].map(({start, heel, x}, k) => ({
    name: k === 0 ? 'L' : 'R', start, heel: heel.map(metres), ball: x.map(metres),
    window: [Math.ceil((x.length - 1) / 5), Math.floor(4 * (x.length - 1) / 5)],
  }));
  return {frames, duration: frames / 150, speed: [0, 3], offset: .03, rate: .30, tolerance: .005, contacts};
}

export function trial(record, index, transport = true) {
  const {frames, speed, origin} = record;
  const input = pairedInput(record), {contacts} = input;
  const score = plan => fitStride(plan, 0, speed).tolerance * 1000;
  const single = key => score({...input, contacts: contacts.map(p => ({name: p.name, start: p.start, x: p[key]}))});
  const mid = contacts.map(p => Math.round((p.ball.length - 1) / 2));
  const fit = fitRoll(input, speed, {transport});
  const possible = contacts.reduce((n, {window: [a, b]}) => n * (b - a + 1), 1);
  const summary = {index, origin, frames, speed, ball: single('ball'), mid: score(pinRoll(input, mid)),
    joint: fit.tolerance * 1000, passed: fit.accepted, switches: fit.switches, solves: fit.solves, possible};
  return {input, summary, score, single, fit};
}
