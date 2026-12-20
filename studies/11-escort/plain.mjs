// Simple directed cycles on the four marker targets, including self-loops.
const cycles = []
function extend(first, last, edges) {
  cycles.push([...edges, 4 * last + first])
  for (let k = first + 1; k < 4; ++k) {
    if (k !== last && !edges.some(edge => edge % 4 === k))
      extend(first, k, [...edges, 4 * last + k])
  }
}
for (let k = 0; k < 4; ++k) extend(k, k, [])

export function plan(request) {
  const { frames: n, duration, velocity, playback: [slow, fast], offset: B,
          rate, tolerance, contacts } = request
  const dt = duration / n
  const preferred = dt / Math.min(fast, Math.max(slow, 1))
  const groups = contacts.flatMap(({ start, heel, ball }) => [
    { start, data: heel, first: 0, last: 0 },
    { start, data: ball, first: 0, last: ball.length - 1 }
  ])
  const bound = new Float64Array(16), slope = new Float64Array(16)
  const cost = new Float64Array(n + 1), gradient = new Float64Array(n + 1)
  const cap = (f, step) => Math.min(B, Math.min(f, n - f) * step)

  // Min-plus distance transform on a line, with the seam already set at both ends.
  function spread(values, step, trackSlope) {
    for (let dir = 1; dir >= -1; dir -= 2) {
      for (let i = dir > 0 ? 1 : n - 1; i > 0 && i < n; i += dir) {
        if (values[i - dir] + step < values[i]) {
          values[i] = values[i - dir] + step
          if (trackSlope) gradient[i] = gradient[i - dir] + rate
        }
      }
    }
  }

  // t is seconds per frame. A start-dependent constant in each marker position
  // is absorbed by its target, so j stays unwrapped even when f crosses zero.
  function evaluate(t) {
    const step = rate * t, travel = velocity * t
    for (let a = 0; a < 4; ++a) {
      const src = groups[a]
      cost.fill(Infinity)
      let seam = Infinity, seamSlope = 0
      for (let j = src.first; j <= src.last; ++j) {
        const f = (src.start + j) % n, p = src.data[j] + travel * j
        if (p < cost[f]) {
          cost[f] = p
          gradient[f] = velocity * j
        }
        const limit = cap(f, step)
        if (p + limit < seam) {
          seam = p + limit
          seamSlope = velocity * j + (limit < B ? rate * Math.min(f, n - f) : 0)
        }
      }
      cost[0] = cost[n] = seam
      gradient[0] = gradient[n] = seamSlope
      spread(cost, step, true)

      // For every locked pair i,j: target[a] - target[b] <=
      // p[i] - p[j] + min(step*cyclicDistance, cap[i]+cap[j]) + 2*error.
      // The seam seeds cover travel via frame zero; seam+B covers the offset cap.
      for (let b = 0; b < 4; ++b) {
        const dst = groups[b], edge = 4 * a + b
        let min = Infinity, m = 0
        for (let j = dst.first; j <= dst.last; ++j) {
          const f = (dst.start + j) % n
          const diff = Math.min(cost[f], seam + B) - (dst.data[j] + travel * j)
          if (diff < min) {
            min = diff
            m = (cost[f] <= seam + B ? gradient[f] : seamSlope) - velocity * j
          }
        }
        bound[edge] = min
        slope[edge] = m
      }
    }

    // Difference constraints are feasible iff every cycle is nonnegative.
    // The tightest cycle gives the exact minimax error and a supporting line.
    let error = 0, derivative = 0
    for (const cycle of cycles) {
      let sum = 0
      for (const edge of cycle) sum -= bound[edge]
      const value = sum / (2 * cycle.length)
      if (value > error) {
        error = value
        let m = 0
        for (const edge of cycle) m -= slope[edge]
        derivative = m / (2 * cycle.length)
      }
    }
    return { t, error, derivative }
  }

  let best, switches
  const eps = 1e-11
  const passes = p => p.error <= tolerance + eps
  const deviation = p => Math.abs(dt / p.t - 1)
  function improves(p) {
    if (!best) return true
    if (passes(best)) return passes(p) && deviation(p) < deviation(best)
    return p.error < best.error - eps || passes(p)
  }

  // Error is convex piecewise linear in t. Starting at the preferred playback,
  // jump to the earliest possible pass on the current tangent, no farther than
  // its intersection with the opposite tangent. If impossible, find the minimum.
  function optimize() {
    let left = evaluate(preferred), right
    const dir = -Math.sign(left.derivative)
    let end = dt / (dir > 0 ? slow : fast)
    while (!passes(left) && dir * left.derivative < 0 && left.t !== end) {
      const width = dir * (end - left.t), fall = -dir * left.derivative
      const rise = right ? dir * right.derivative : 0
      const cross = right ? (left.error - right.error + rise * width) / (fall + rise) : width
      const advance = Math.min(width, cross, (left.error - tolerance) / fall)
      const t = advance >= width ? end : left.t + dir * advance
      if (advance <= 0 || t === left.t || (right && dir * (t - end) >= 0))
        return right && right.error < left.error ? right : left
      if (!improves({ t, error: left.error - fall * advance })) return null
      const point = evaluate(t)
      if (passes(point) || point.derivative === 0) return point
      if (dir * point.derivative < 0) left = point
      else {
        right = point
        end = t
      }
    }
    return left
  }

  function select(a, b, c, d) {
    groups[0].last = a
    groups[1].first = b
    groups[2].last = c
    groups[3].first = d
  }

  // For a rectangle of switch choices, only enforce samples common to every
  // choice. Its optimum bounds all descendants, even with overlapping stances.
  function search(a, b, c, d) {
    select(a, b, c, d)
    const result = optimize()
    if (!result || !improves(result)) return
    if (a === b && c === d) {
      best = result
      switches = [a, c]
    } else if (b - a >= d - c) {
      const mid = Math.floor((a + b) / 2)
      search(a, mid, c, d)
      search(mid + 1, b, c, d)
    } else {
      const mid = Math.floor((c + d) / 2)
      search(a, b, c, mid)
      search(a, b, mid + 1, d)
    }
  }
  const [a, b] = contacts[0].window, [c, d] = contacts[1].window
  const x = Math.floor((a + b) / 2), y = Math.floor((c + d) / 2)
  search(x, x, y, y)
  if ((a !== b || c !== d) && !(passes(best) && best.t === preferred)) search(a, b, c, d)

  // Recover compatible targets by shortest paths, then center their free common
  // translation in the interval allowed by the fixed root at frame zero.
  select(switches[0], switches[0], switches[1], switches[1])
  const playback = Math.min(fast, Math.max(slow, dt / best.t))
  const t = dt / playback, step = rate * t, travel = velocity * t
  const { error } = evaluate(t)
  const targets = [0, 0, 0, 0]
  for (let pass = 0; pass < 3; ++pass)
    for (let i = 0; i < 4; ++i)
      for (let j = 0; j < 4; ++j)
        targets[i] = Math.min(targets[i], targets[j] + bound[4 * i + j] + 2 * error)
  let low = -Infinity, high = Infinity
  for (let k = 0; k < 4; ++k) {
    const g = groups[k]
    for (let j = g.first; j <= g.last; ++j) {
      const center = g.data[j] + travel * j - targets[k]
      const radius = error + cap((g.start + j) % n, step)
      low = Math.max(low, center - radius)
      high = Math.min(high, center + radius)
    }
  }
  const shift = (low + high) / 2
  const upper = cost, negativeLower = gradient
  upper.fill(B)
  negativeLower.fill(B)
  for (let k = 0; k < 4; ++k) {
    const g = groups[k]
    for (let j = g.first; j <= g.last; ++j) {
      const f = (g.start + j) % n
      const r = targets[k] + shift - (g.data[j] + travel * j)
      upper[f] = Math.min(upper[f], r + error)
      negativeLower[f] = Math.min(negativeLower[f], error - r)
    }
  }
  // The midpoint of the two extremal feasible tracks is itself feasible.
  for (const values of [upper, negativeLower]) {
    values[0] = values[n] = 0
    spread(values, step, false)
  }
  const root = Array.from(upper, (u, i) => {
    const limit = cap(i, step)
    return Math.min(limit, Math.max(-limit, (u - negativeLower[i]) / 2))
  })
  let worst = 0
  for (const g of groups) {
    let min = Infinity, max = -Infinity
    for (let j = g.first; j <= g.last; ++j) {
      const f = g.start + j
      const p = g.data[j] + velocity * f * duration / (n * playback) + root[f % n]
      min = Math.min(min, p)
      max = Math.max(max, p)
    }
    worst = Math.max(worst, (max - min) / 2)
  }
  return { playback, root, switches, accepted: worst <= tolerance + 1e-8 }
}
