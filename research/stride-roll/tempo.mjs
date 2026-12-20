import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pairedInput} from './trial.mjs';
import {fitRoll, fitRollPace, pinRoll} from '../../runtime/roll.mjs';
import {compilePace} from '../../runtime/stride.mjs';
import {auditRollPace} from '../../workflows/audit-roll.mjs';

const playback = [.95,1.05];
const cost = p => p === null ? Infinity : Math.abs(p-1);
function compare(record, index) {
  const {speed} = record;
  const input = pairedInput(record);
  const fixed = fitRoll(input,speed);
  const fit = fitRollPace(input,speed,playback);
  const replay = auditRollPace(input,speed,playback,JSON.parse(JSON.stringify(fit)));
  function retime(switches) {
    return compilePace(pinRoll(input,switches),{playback}).at(speed)?.playback ?? null;
  }
  function extreme(sign) {
    return retime(input.contacts.map(({heel,ball,window:[a,b]}) => {
      let best = a;
      for (let j=a+1; j<=b; j++) if (sign*(ball[j]-heel[j]) > sign*(ball[best]-heel[best])) best = j;
      return best;
    }));
  }
  const high = extreme(1), low = extreme(-1);
  const controls = {
    fixed: fixed.accepted ? 1 : null,
    mid: retime(input.contacts.map(p => Math.round((p.heel.length-1)/2))),
    extrema: cost(high) <= cost(low) ? high : low,
    sequential: retime(fixed.switches),
  };
  const joint = fit.accepted ? fit.playback : null;
  for (const p of Object.values(controls)) assert.ok(cost(joint) <= cost(p)+1e-7,`missed cheaper playback: ${index}`);
  return {index,origin:record.origin,speed,fixedMm:1000*fixed.tolerance,...controls,joint,
    replayMm: joint === null ? null : 1000*replay,solves:fit.solves,excludedIntervals:fit.exclusions.length,
    overlapFloorMm: fit.overlapFloor === undefined ? null : 1000*fit.overlapFloor};
}

const csv = process.argv.includes('--csv');
for (const name of ['roll','replica','tempo']) {
  const records = JSON.parse(readFileSync(new URL(`../stride-data/${name}.json`,import.meta.url)));
  const rows = records.map(compare);
  if (csv) {
    if (name==='roll') console.log(['cohort',...Object.keys(rows[0])].join(','));
    for (const r of rows) console.log([name,...Object.values(r)].join(','));
    continue;
  }
  const report = {};
  for (const key of ['fixed','mid','extrema','sequential','joint']) {
    report[key] = {passes:rows.filter(r=>r[key]!==null).length,
      jointOnly:rows.filter(r=>r[key]===null && r.joint!==null).length,
      lessChange:rows.filter(r=>r[key]!==null && cost(r.joint)<cost(r[key])-1e-7).length};
  }
  const edits = rows.filter(r=>r.fixed===null && r.joint!==null).map(r=>cost(r.joint)*100).sort((a,b)=>a-b);
  const middle = Math.floor(edits.length/2);
  console.log({name,n:rows.length,report,retimed:edits.length,
    percent:edits.length ? {min:edits[0],median:(edits[middle]+edits[Math.ceil(edits.length/2)-1])/2,max:edits.at(-1)} : null,
    solves:rows.reduce((s,r)=>s+r.solves,0),failed:rows.filter(r=>r.joint===null).map(r=>r.index)});
}
