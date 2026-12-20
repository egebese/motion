import {readFileSync} from 'node:fs';
import {trial} from './trial.mjs';
import {fitRoll, pinRoll} from '../../runtime/roll.mjs';
import {auditRoll} from '../../workflows/audit-roll.mjs';

const fixture = process.argv.includes('--replica') ? 'replica' : 'roll';
const data = JSON.parse(readFileSync(new URL(`../stride-data/${fixture}.json`, import.meta.url), 'utf8'));
function measure(record, index) {
  const {input, summary, score, single, fit} = trial(record, index, !process.argv.includes('--static'));
  const {contacts} = input;
  const {speed, origin, ball, mid, possible} = summary;
  const separate = contacts.map(p => fitRoll({...input, contacts: [p]}, speed, {transport: false}).switches[0]);
  const extreme = sign => score(pinRoll(input, contacts.map(({heel, ball, window: [a, b]}) => {
    let pick = a;
    for (let j = a + 1; j <= b; j++) if (sign * ((ball[j] - heel[j]) - (ball[pick] - heel[pick])) > 1e-12) pick = j;
    return pick;
  })));
  const replay = auditRoll(input, speed, fit) * 1000;
  return {index, origin, speed, ball, heel: single('heel'), mid,
    separate: score(pinRoll(input, separate)), extremes: Math.min(extreme(1), extreme(-1)), joint: fit.tolerance * 1000, replay,
    left: fit.switches[0], right: fit.switches[1], solves: fit.solves, possible};
}
// Exploratory stress only: change the requested game speed, not the markers.
const rows = process.argv.includes('--stress')
  ? [.95, 1.05].flatMap(factor => data.map((record, i) =>
      ({factor, ...measure({...record, speed: record.speed * factor}, i)})))
  : data.map(measure);
if (process.argv.includes('--csv')) {
  console.log(Object.keys(rows[0]).join(','));
  for (const row of rows) console.log(Object.values(row).join(','));
} else {
  const total = key => rows.reduce((a, r) => a + r[key], 0);
  console.log({strides: rows.length, jointSolves: total('solves'), possible: total('possible')});
  for (const key of ['ball', 'heel', 'mid', 'separate', 'extremes', 'joint']) {
    const mm = rows.map(r => r[key]).sort((a, b) => a - b);
    const median = (mm[Math.floor(mm.length / 2)] + mm[Math.floor((mm.length - 1) / 2)]) / 2;
    console.log(key, {median, max: mm.at(-1), passes: [1, 5, 10].map(e => mm.filter(x => x <= e + 1e-9).length),
      jointBetter: rows.filter(r => r.joint < r[key] - .01).length, jointWorse: rows.filter(r => r.joint > r[key] + .01).length});
  }
  console.log('worst', rows.reduce((a, b) => a.joint > b.joint ? a : b));
}
