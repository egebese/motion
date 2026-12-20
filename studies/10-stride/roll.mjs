import strides from '../../research/stride-data/replica.json' with {type: 'json'};
import {trial, pairedInput} from '../../research/stride-roll/trial.mjs';
import {fitRollPace} from '../../runtime/roll.mjs';

export const trialCount = strides.length;
export function rollTrial(index) {
  if (!Number.isInteger(index) || index < 0 || index >= trialCount) throw new RangeError('Unknown WBDS stride');
  return trial(strides[index], index).summary;
}

export function retime(index) {
  if (!Number.isInteger(index) || index < 0 || index >= trialCount) throw new RangeError('Unknown WBDS stride');
  const record = strides[index];
  const fit = fitRollPace(pairedInput(record),record.speed,[.95,1.05]);
  return {accepted:fit.accepted,playback:fit.playback,error:fit.tolerance*1000};
}
