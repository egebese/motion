import {reference, score} from '../../benchmarks/field-score.mjs';

// Observation windows on these two tevy walk cycles, not source frame indices
// or the detector's output. Do not use them for an arbitrary uploaded clip.
const contacts = [
  {side: 'Left', marker: 'toe_L', from: 3, to: 11},
  {side: 'Right', marker: 'toe_R', from: 15, to: 23},
];
const windows = contacts.map(({marker, from, to}) => ({marker, from: from / 24, to: to / 24}));

// Call before handing the bake to a live player. Select the shoe vertex once
// on the source, then replay its actual skin on both branches at equal travel.
export function measureWalk(scene, clip, bake) {
  const ref = reference(scene, clip, 'hips', windows);
  try {
    const {peaks} = score(ref, bake, bake.stride);
    return peaks.map(({rawSkinMm, fixedSkinMm}, i) => {
      const {side, from, to} = contacts[i];
      return {side, from, to, rawMm: rawSkinMm, fixedMm: fixedSkinMm};
    });
  } finally {
    ref.actor.stop();
  }
}
