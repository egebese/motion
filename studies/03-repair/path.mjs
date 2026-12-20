// Layers must be sorted by increasing normalized height. Edges connect adjacent
// samples only. Keep the sparse predecessor window, not a dense transition matrix.
export function select(layers, rate) {
  const step = rate + 1e-11;
  const last = layers.length - 1;
  let peak = Infinity;
  const parent = [];
  for (const smooth of [false, true]) {
    let prev, best, end;
    for (let t = 0; t <= last; t++) {
      const layer = layers[t], before = layers[t-1];
      const values = new Float64Array(layer.length).fill(Infinity);
      if (smooth) parent[t] = new Int32Array(layer.length);
      best = Infinity;
      let left = 0;
      for (let j = 0; j < layer.length; j++) {
        const {h, edit} = layer[j];
        const abs = Math.abs(edit);
        if (abs > peak) continue;
        if (!t) values[j] = smooth ? edit*edit : abs;
        else {
          while (left < before.length && h - before[left].h > step) left++;
          for (let i = left; i < before.length && before[i].h - h <= step; i++) {
            if (prev[i] === Infinity) continue;
            const score = smooth ? prev[i] + edit*edit + 4*(edit - before[i].edit)**2
              : Math.max(abs, prev[i]);
            if (score < values[j]) {
              values[j] = score;
              if (smooth) parent[t][j] = i;
              else if (score === abs) break;
            }
          }
        }
        if (values[j] < best) { best = values[j]; end = j; }
      }
      if (best === Infinity) return {indices:null, frame:t};
      prev = values;
    }
    if (!smooth) peak = best;
    else {
      const indices = new Array(layers.length);
      for (let t = last; t >= 0; t--) {
        indices[t] = end;
        end = parent[t][end];
      }
      return {indices, peak, cost:best};
    }
  }
}
