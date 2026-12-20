import { readFileSync } from 'node:fs';
import { compilePace } from '../../runtime/stride.mjs';

function probe({ clip, blend, playback, speeds, frames }) {
  const map = compilePace(clip, { blend, playback });
  return {
    speeds: map.speeds,
    probes: speeds.map(speed => {
      const limits = map.range(speed);
      const result = map.at(speed);
      if (!result) return { limits, answer: null };
      const { blend, playback, duration, root, anchors } = result;
      const positions = frames.map(f => result.position(f * duration / clip.frames));
      return { limits, answer: { blend, speed: result.speed, playback, duration, root, anchors, positions } };
    }),
  };
}

const requests = JSON.parse(readFileSync(0, 'utf8'));
const reports = requests.map(request => {
  try { return probe(request); }
  catch (error) { return { error: error.stack }; }
});
process.stdout.write(JSON.stringify({ node: process.version, reports }));
