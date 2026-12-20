// Only a transport: all expected answers and witness checks live in Python.
import { readFileSync } from 'node:fs';
import { compileStride, contactLimit } from '../../runtime/stride.mjs';

function probe({ clip, times, points, blends, inverse, unlimited }) {
  const map = unlimited ? contactLimit(clip) : compileStride(clip);
  function replay(result) {
    if (!result) return null;
    const { blend, speed, root, anchors, tolerance, witness } = result;
    return { blend, speed, root, anchors, tolerance, witness,
      positions: times.map(t => result.position(t)) };
  }
  return {
    gaps: map.gaps,
    vertices: map.vertices,
    vertexReplay: map.vertices.map(({ blend, speed }) => replay(map.at(blend, speed))),
    sections: blends.map(b => map.range(b)),
    queries: points.map(([b, v]) => ({
      answer: replay(map.at(b, v)), explanation: map.explain(b, v),
    })),
    inverse: inverse.map(([b, v]) => replay(map.best(b, v))),
  };
}

const requests = JSON.parse(readFileSync(0, 'utf8'));
const reports = requests.map(request => {
  try { return probe(request); }
  catch (error) { return { error: error.stack }; }
});
process.stdout.write(JSON.stringify({ node: process.version, reports }));
