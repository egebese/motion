// Verify a serialized fitRoll result using only the source samples. No solver imports.
import assert from 'node:assert/strict';

// Membership in a proof rectangle is constant between consecutive boundaries.
function covers(domain, boxes, axis = 0) {
  if (!boxes.length) return false;
  if (axis === domain.length) return true;
  const [a, b] = domain[axis];
  const starts = new Set([a]);
  for (const {lo, hi} of boxes) {
    starts.add(lo[axis]);
    if (hi[axis] < b) starts.add(hi[axis] + 1);
  }
  for (const t of starts) {
    if (!covers(domain, boxes.filter(box => box.lo[axis] <= t && box.hi[axis] >= t), axis + 1)) return false;
  }
  return true;
}

export function auditRoll(input, speed, fit) {
  const {frames: n, duration, offset, rate, contacts} = input;
  const {root, switches, anchors, proof, tolerance} = fit;
  const dt = duration / n, eps = 1e-8;
  const domain = domains(contacts);
  assert.ok(Number.isFinite(tolerance) && tolerance >= 0 && fit.speed === speed);
  assert.equal(fit.accepted, tolerance <= input.tolerance + 1e-12);
  assert.ok(root.length === n + 1 && root[0] === 0 && root[n] === 0);
  for (let i = 1; i <= n; i++) {
    assert.ok(Math.abs(root[i]) <= offset + eps && Math.abs(root[i] - root[i - 1]) <= rate * dt + eps);
  }
  let residual = 0;
  for (const [k, p] of contacts.entries()) {
    const s = switches[k];
    assert.ok(Number.isInteger(s) && s >= domain[k][0] && s <= domain[k][1]);
    for (let j = 0; j < p.heel.length; j++) {
      const f = p.start + j, shift = speed * dt * f + root[f % n];
      if (j <= s) residual = Math.max(residual, Math.abs(p.heel[j] + shift - anchors[2 * k]));
      if (j >= s) {
        const anchor = anchors[2 * k + 1] + Math.floor((p.start + s) / n) * duration * speed;
        residual = Math.max(residual, Math.abs(p.ball[j] + shift - anchor));
      }
    }
  }
  assert.ok(residual <= tolerance + eps, 'witness misses a loaded sample');
  if (tolerance > eps) verifyBoxes(input, speed, proof, tolerance);
  return residual;
}

function domains(contacts) {
  return contacts.map(p => p.window ?? [1, p.heel.length - 2]);
}

// Reconstruct the unscaled marker inequalities in physical seconds. At a
// different tempo use the pin branch valid at the original probe, even
// where the other branch has since become tighter.
function verifyBoxes(input, speed, proof, tolerance, playback = 1, probe = playback, strict = false) {
  const {frames:n, duration, offset, rate, contacts} = input;
  const domain = domains(contacts), dt = duration / playback / n;
  for (const {lo, hi, steps} of proof) {
    for (const [k, [a, b]] of domain.entries()) {
      assert.ok(Number.isInteger(lo[k]) && Number.isInteger(hi[k]) && a <= lo[k] && lo[k] <= hi[k] && hi[k] <= b);
    }
    function sample(m, j) {
      if (m === -1) return [0, 0];
      assert.ok(Number.isInteger(m) && m >= 0 && Number.isInteger(j));
      const k = Math.floor(m / 2), p = contacts[k], ball = m % 2, f = p.start + j;
      assert.ok(ball ? hi[k] <= j : lo[k] >= j, 'cycle uses an absent observation');
      return [f % n, (ball ? p.ball : p.heel)[j] + speed * dt * f];
    }
    let bound = 0, terms = 0;
    for (const [k, {from, to, i, j, pivot}] of steps.entries()) {
      assert.equal(steps.at(k - 1).to, from, 'broken cycle');
      if (pivot) {
        assert.ok(Number.isInteger(from) && from >= 0 && to === (from ^ 1));
        const id = Math.floor(from / 2), {heel, ball} = contacts[id];
        let lowest = Infinity;
        for (let s = lo[id]; s <= hi[id]; s++) {
          lowest = Math.min(lowest, from % 2 ? ball[s] - heel[s] : heel[s] - ball[s]);
        }
        bound += lowest;
        terms += 2;
        continue;
      }
      const [a, x] = sample(from, i), [b, y] = sample(to, j);
      const dist = Math.abs(b - a);
      const travel = rate * dt * Math.min(dist, n - dist);
      const capped = (from === -1 || to === -1) && offset * probe < rate * (duration / n) * Math.min(dist, n - dist);
      bound += x - y - (capped ? offset : travel);
      terms += (from !== -1) + (to !== -1);
    }
    assert.ok(terms > 0 && (strict ? bound / terms > tolerance : bound / terms >= tolerance - 1e-8),
      'cycle too weak to exclude a better solution');
  }
  assert.ok(covers(domain, proof), 'unscreened schedule');
}

export function auditRollPace(input, speed, playback, fit) {
  const [min,max] = playback;
  const origin = Math.max(min,Math.min(1,max));
  assert.ok(min <= fit.playback && fit.playback <= max);
  assert.equal(fit.duration,input.duration / fit.playback);
  const residual = auditRoll({...input,duration:fit.duration},speed,fit);
  let left = origin, right = origin;
  for (const {at,lo,hi,proof} of fit.exclusions) {
    const l = lo ?? -Infinity, h = hi ?? Infinity;
    assert.ok(l < at && at < h && min <= at && at <= max && l < right && h > left, 'disconnected playback proof');
    // Strict at an interior point and nonnegative at both ends proves
    // strict positivity everywhere inside by affinity in inverse playback.
    verifyBoxes(input,speed,proof,input.tolerance,at,at,true);
    verifyBoxes(input,speed,proof,input.tolerance,Math.max(l,min),at,l < min);
    verifyBoxes(input,speed,proof,input.tolerance,Math.min(h,max),at,h > max);
    left = Math.min(left,l);
    right = Math.max(right,h);
  }
  if (fit.overlapFloor !== undefined) {
    assert.ok(!fit.accepted && fit.overlapFloor > input.tolerance);
    const {proof} = fit.exclusions[0];
    assert.equal(proof.length,1);
    const [a,b] = proof[0].steps;
    assert.equal(proof[0].steps.length,2);
    const frame = (id,j) => input.contacts[id >> 1].start + j;
    const lap = frame(a.from,a.i) - frame(a.to,a.j);
    assert.ok(lap % input.frames === 0 && lap === frame(b.to,b.j) - frame(b.from,b.i));
    verifyBoxes(input,0,proof,fit.overlapFloor);
  }
  if (fit.accepted) {
    const nearest = Math.min(left >= min ? Math.abs(left-1) : Infinity, right <= max ? Math.abs(right-1) : Infinity);
    assert.ok(Math.abs(Math.abs(fit.playback-1) - nearest) <= 1e-7, 'not the nearest certified playback');
  } else assert.ok(left < min && right > max,'uncovered playback');
  return residual;
}
