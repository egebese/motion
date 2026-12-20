// Sagittal statics, SI units. Internally divide forces and moments by body weight.
// Unknowns: n = rear normal/W, t = rear shear/W, m = rear moment/W.
export const limits = Object.freeze({ankle: 90, knee: 115, hip: 140});
const joints = Object.keys(limits);
const minShare = .02;
const eps = 1e-12;

// A polygon in (n,t), including degenerate segments/points at friction limits.
// A convex polygon gains at most one vertex per clip. Four initial vertices,
// four friction cuts and at most eight lower x eight upper moment cuts.
class Polygon {
  xy = new Float64Array(2 * (4 + 4 + 8 * 8));
  scratch = new Float64Array(this.xy.length);

  reset(mu) {
    const a = minShare, b = 1 - minShare;
    const v = this.xy;
    v[0] = v[6] = a; v[2] = v[4] = b;
    v[1] = v[3] = -mu; v[5] = v[7] = mu;
    this.end = 8;
  }

  // Keep a*n + b*t + c <= 0.
  cut(a, b, c) {
    const {xy, scratch, end} = this;
    let x = xy[end - 2], y = xy[end - 1], prev = a*x + b*y + c;
    let k = 0;
    for (let i = 0; i < end; i += 2) {
      const n = xy[i], t = xy[i + 1], next = a*n + b*t + c;
      if ((prev > eps) !== (next > eps)) {
        const f = Math.max(0, Math.min(1, prev / (prev - next)));
        scratch[k++] = x + (n - x)*f;
        scratch[k++] = y + (t - y)*f;
      }
      if (next <= eps) { scratch[k++] = n; scratch[k++] = t; }
      x = n; y = t; prev = next;
    }
    this.xy = scratch;
    this.scratch = xy;
    this.end = k;
    return k > 0;
  }
}

// The gravitational moment arm beyond each joint, including only distal masses.
function arm(leg, joint) {
  if (joint === 'ankle') return 0;
  const x = leg[joint][0], knee = leg.knee[0];
  const shank = .05 * ((knee + leg.target[0])/2 - x);
  return joint === 'knee' ? shank : shank + .10 * ((knee + leg.hip[0])/2 - x);
}

// Each interval states L(n,t) <= m <= U(n,t); both endpoints are affine.
// Project m away by requiring every lower bound <= every upper bound.
export class Hold {
  polygon = new Polygon();
  lower = [];
  upper = [];
  center = new Float64Array(8);

  constructor() {
    for (let i = 0; i < 8; i++) {
      this.lower.push([0,0,0]);
      this.upper.push([0,0,0]);
    }
  }

  set(spot, a, b, c, upperA = a, upperC = c) {
    const l = this.lower[spot], u = this.upper[spot];
    l[0] = a; u[0] = upperA; l[1] = u[1] = b;
    l[2] = this.center[spot] = c; u[2] = upperC;
  }

  prepare({pose, com}, {mass, push, mu, sole, payload = 0}, inertia = null) {
    this.pose = pose;
    const gravity = 9.81 * (mass + payload);
    // Normalize by the required resultant normal. The optional Newton–Euler
    // audit supplies rates of momentum, not a second set of applied loads.
    this.weight = gravity + (inertia?.fy ?? 0);
    this.inertia = inertia;
    this.bodyShare = 9.81 * mass / this.weight;
    this.mu = mu;
    this.p = (push - (inertia?.fx ?? 0)) / this.weight;
    const [d,r] = pose.front.target;
    this.d = d; this.r = r;
    // Sum of sole moments: z = base + d*n - r*t (about their own ankles).
    this.base = (gravity*com[0] + (pose.hip[1]+.36)*push + (inertia?.moment ?? 0))/this.weight - r*this.p - d;
    const heel = sole/3, toe = 2*heel;
    // -heel*n <= m <= toe*n; -heel*(1-n) <= z-m <= toe*(1-n).
    this.set(0, -heel, 0, 0, toe);
    this.set(1, d + toe, -r, this.base - toe, d - heel, this.base + heel);
    for (let i = 0; i < joints.length; i++) {
      const joint = joints[i], {rear, front} = pose;
      // Center each interval at the m that cancels this joint's torque.
      this.set(2 + i, rear[joint][0], -rear[joint][1], this.bias(rear,joint));
      const dx = d - front[joint][0], dy = front[joint][1] - r;
      const bias = this.base + dx - dy*this.p - this.bias(front,joint);
      this.set(5 + i, d - dx, -r - dy, bias);
    }
  }

  bias(leg, joint) {
    const gravity = this.bodyShare * arm(leg,joint);
    if (!this.inertia) return gravity;
    const side = leg === this.pose.rear ? 'rear' : 'front';
    return gravity + this.inertia[side][joint] / this.weight;
  }

  contact() {
    const {polygon: poly, mu, p} = this;
    poly.reset(mu);
    return poly.cut(-mu,1,0) && poly.cut(-mu,-1,0) &&
      poly.cut(mu,-1,-mu-p) && poly.cut(mu,1,p-mu) && this.project(0, 2);
  }

  project(start, count) {
    for (let i = 0; i < count; i++) {
      const l = this.lower[i];
      for (let j = i < start ? start : 0; j < count; j++) {
        if (i === j) continue; // Each individual interval is ordered by construction.
        const u = this.upper[j];
        if (!this.polygon.cut(l[0]-u[0], l[1]-u[1], l[2]-u[2])) return false;
      }
    }
    return true;
  }

  actuate(scale) {
    for (let i = 2; i < 8; i++) {
      const center = this.center[i];
      const half = scale * limits[joints[(i - 2) % 3]] / this.weight;
      this.lower[i][2] = center - half;
      this.upper[i][2] = center + half;
    }
    return this.project(2, 8);
  }

  // Any convex combination works; this is one witness, not a pressure estimate.
  witness(count) {
    const {xy, end} = this.polygon;
    let n = 0, t = 0;
    for (let i = 0; i < end; i += 2) { n += xy[i]; t += xy[i + 1]; }
    n /= end/2; t /= end/2;
    let lo = -Infinity, hi = Infinity;
    for (let i = 0; i < count; i++) {
      const l = this.lower[i], u = this.upper[i];
      lo = Math.max(lo, l[0]*n + l[1]*t + l[2]);
      hi = Math.min(hi, u[0]*n + u[1]*t + u[2]);
    }
    const m = (lo + hi)/2;
    return {
      rear: this.load(this.pose.rear, n, t, m),
      front: this.load(this.pose.front, 1-n, -this.p-t, this.base + this.d*n - this.r*t - m),
    };
  }

  load(leg, n, t, m) {
    const [x,y] = leg.target;
    const torques = {};
    for (const joint of joints) {
      const [jx,jy] = leg[joint];
      torques[joint] = this.weight * (m + (x-jx)*n - (y-jy)*t - this.bias(leg,joint));
    }
    return {normal: n*this.weight, shear: t*this.weight, cop: m/n, torques};
  }
}
