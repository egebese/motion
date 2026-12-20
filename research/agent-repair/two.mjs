import { Vector3 } from 'three';
import { autoRepair } from '../../ground/clip.mjs';

export async function correct(scene, clip, speed) {
  const { root, clip: baked, rawClip, detection } = await autoRepair(scene, clip, {
    speed,
    looped: true,
  });

  // Ground can also detect hand contacts. Retain the original arm keys and
  // interpolation, using the tracks already rebound to the cloned actor.
  if (detection.chains.length > 2) {
    const arms = new Set(detection.chains.slice(2).flat().map(name => `${name}.quaternion`));
    baked.tracks = baked.tracks.filter(track => !arms.has(track.name));
    for (const track of rawClip.tracks) {
      if (arms.has(track.name)) baked.tracks.push(track);
    }
  }

  return { root, clip: baked, stride: new Vector3(0, 0, speed * clip.duration) };
}
