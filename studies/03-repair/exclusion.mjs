import {geometry} from '../01-sharing/study.mjs';
import {limits} from '../02-load/statics.mjs';

// One-sided numerical certificate, not an exact-arithmetic proof. Assume binary64
// and ordinary few-ulp library functions. In program.mjs's SI ranges the 8–150°
// knee limits keep squared distance > .016 and both Heron factors > .001.
// Expand squared distances by 1e-12, positions by 1e-9 m and normalized moment
// cuts by 1e-8 m (also covering the hold solver's 1e-12 clipping tolerance).
const positionPad = 1e-9, cutPad = 1e-8;

// Relative to the ankle the forward knee is f*(dx,dy) + g*(dy,-dx).
// f is monotone in squared hip distance u; bound g by enclosing the two
// nonnegative factors of the triangle area separately. The hip is never below
// the ankle in the geometric band. Return midpoint/radius boxes, not FK samples.
export function knee(out, {thigh:a, shin:b}, x, y0, y1, ax, ay) {
  const dx = x-ax, v0 = Math.max(0,y0-ay), v1 = Math.max(0,y1-ay);
  const u0 = dx*dx + v0*v0 - 1e-12, u1 = dx*dx + v1*v1 + 1e-12;
  const f0 = .5 + (b*b-a*a)/(2*u0), f1 = .5 + (b*b-a*a)/(2*u1);
  const outer = (a+b)**2, inner = (a-b)**2;
  const g0 = Math.sqrt((outer-u1)*(u0-inner))/(2*u1);
  const g1 = Math.sqrt((outer-u0)*(u1-inner))/(2*u0);
  const f = (f0+f1)/2, df = Math.abs(f1-f0)/2, v = (v0+v1)/2;
  out.x = ax + dx*f + (v0*g0+v1*g1)/2;
  out.rx = Math.abs(dx)*df + (v1*g1-v0*g0)/2 + positionPad;
  out.y = ay + v*f - dx*(g0+g1)/2;
  out.ry = v*df + (v1-v0)/2*(Math.abs(f)+df) + Math.abs(dx)*(g1-g0)/2 + positionPad;
}

// Half-planes a*n+b*t+c <= 0. Rather than intersecting nearly parallel edges
// in 2D, eliminate shear by positive combinations of opposite signs of b.
// Clip the remaining normal interval, with outward slack after elimination
// and division. Zero shear ranges, point soles and tangencies need no pivot.
export class Projection {
  // Four friction inequalities and 8*7 distinct moment comparisons at most.
  positive = new Float64Array(3*60);
  negative = new Float64Array(3*60);
  moments = new Float64Array(5*8);
  rear = {};
  front = {};

  clip(a, c) {
    c -= 1e-11;
    if (a > 0) this.hi = Math.min(this.hi,-c/a + 1e-12);
    else if (a < 0) this.lo = Math.max(this.lo,-c/a - 1e-12);
    else return c > 0;
    return this.lo > this.hi;
  }

  separates(a, b, c) {
    c -= cutPad;
    if (b === 0) return this.clip(a,c);
    const other = b > 0 ? this.negative : this.positive;
    const end = b > 0 ? this.neg : this.pos;
    const abs = Math.abs(b);
    for (let k = 0; k < end; k += 3) {
      if (this.clip(a*other[k+1] + abs*other[k], c*other[k+1] + abs*other[k+2])) return true;
    }
    const rows = b > 0 ? this.positive : this.negative;
    const i = b > 0 ? this.pos : this.neg;
    rows[i] = a; rows[i+1] = abs; rows[i+2] = c;
    if (b > 0) this.pos += 3;
    else this.neg += 3;
    return false;
  }

  // Necessary interval on the normalized rear sole moment m. For a joint
  // centered at x*n-y*t+c, use n >= 0 and |t| <= mu*n to enlarge both ends.
  band(i, lowX, highX, y, lowC, highC) {
    const v = this.moments;
    v[i] = lowX; v[i+1] = highX; v[i+2] = y; v[i+3] = lowC; v[i+4] = highC;
  }

  joint(i, x, rx, y, ry, c, radius) {
    const spread = rx + this.mu*ry;
    this.band(i,x-spread,x+spread,y,c-radius,c+radius);
  }

  empty(y0, y1) {
    const {rig, x, d, r, rear, front, mu, p, q, heel, capacity} = this;
    knee(rear,rig,x,y0,y1,0,0);
    knee(front,rig,x,y0,y1,d,r);
    // |tilt| <= range iff knee height above the ankle >= shin*cos(range).
    if (rear.y+rear.ry < this.minY || front.y+front.ry < r+this.minY) return true;

    // Sum of sole moments = base + d*n - r*t. Only body fraction q has
    // leg mass. For a joint at J the rear bias is its distal gravity arm;
    // the front bias is base + d-Jx - (Jy-r)*p minus its distal arm.
    const y = (y0+y1)/2, ry = (y1-y0)/2;
    const com = q*(.8*x + .075*(rear.x+front.x) + .025*d) + (1-q)*(x+this.offset);
    const base = com + (y+.36-r)*p - d;
    const radius = .075*q*(rear.rx+front.rx) + Math.abs(p)*ry;
    const toe = 2*heel;
    this.band(0,-heel,toe,0,0,0);
    this.band(5,d+toe,d-heel,r,base-toe-radius,base+heel+radius);
    const ankle = capacity*limits.ankle;
    this.joint(10,0,0,0,0,0,ankle);
    this.joint(15,d,0,r,0,base,ankle+radius);
    const leg = capacity*limits.knee;
    this.joint(20,rear.x,rear.rx,rear.y,rear.ry,-.025*q*rear.x,leg+.025*q*rear.rx);
    this.joint(25,front.x,front.rx,front.y,front.ry,
      base + (1-.025*q)*(d-front.x) - (front.y-r)*p,
      leg + radius + (1-.025*q)*front.rx + Math.abs(p)*front.ry);
    // For the front hip the height and front knee terms cancel exactly.
    const hip = q*(.075*rear.x-.10*x), spread = capacity*limits.hip + .075*q*rear.rx;
    this.joint(30,x,0,y,ry,hip,spread);
    this.joint(35,x,0,y,ry,hip + (1-q)*this.offset + .36*p,spread);

    this.lo = .02; this.hi = .98; this.pos = this.neg = 0;
    if (this.separates(-mu,1,0) || this.separates(-mu,-1,0) ||
        this.separates(mu,-1,-mu-p) || this.separates(mu,1,p-mu)) return true;
    return this.disjoint(0);
  }

  // Eliminate m: every lower bound must be <= every upper bound. Each
  // band's own comparison already holds on the normal interval. Drop cuts
  // already implied by the normal bracket and the rear friction cone.
  disjoint(slack) {
    const v = this.moments;
    // The translating upper body's extra gravity moment appears in all
    // front intervals and none on the rear. Cancel it between like sides;
    // otherwise give each comparison the most favorable offset in the box.
    const travel = this.travel ?? 0;
    for (let i = 0; i < v.length; i += 5) {
      for (let j = 0; j < v.length; j += 5) {
        if (i === j) continue;
        const opposite = (i===5 || i>=25) !== (j===5 || j>=25);
        const a = v[i]-v[j+1], b = v[j+2]-v[i+2], c = v[i+3]-v[j+4]-slack-(opposite?travel:0);
        const slope = a + this.mu*Math.abs(b);
        if (slope*(slope > 0 ? this.hi : this.lo) + c <= 0) continue;
        if (this.separates(a,b,c)) return true;
      }
    }
    return false;
  }

  cover(y0, y1, depth) {
    if (++this.cells > 2048) return false;
    if (this.empty(y0,y1)) return true;
    if (!depth || y0 === y1) return false;
    const mid = (y0+y1)/2;
    return this.cover(y0,mid,depth-1) && this.cover(mid,y1,depth-1);
  }
}

// A single impossible hold suffices, even if the sampled graph first lost
// connectivity elsewhere. A null result says nothing about feasibility (in
// particular, rate alone may obstruct a path). No grid spacing enters the proof.
export function exclude(result) {
  if (result.options.objective === 'carriage') return null;
  if (!['noCandidate','rate'].includes(result.diagnosis?.reason)) return null;
  return staticProof(result,0);
}

export function excludeRail(result) {
  if (result.options.objective!=='carriage' || result.diagnosis?.reason!=='carriage') return null;
  return staticProof(result,.18);
}

function staticProof({diagnosis, options, rig, baseline, independent},travel) {
  const {stride:d, rise:r, ankleRange, budget, sole, mass, strength, offset, mu} = options;
  const g = geometry(rig,{stride:d,rise:r,reference:'chord'});
  const box = new Projection();
  Object.assign(box,{rig,d,r,mu,offset,heel:sole/3,minY:rig.shin*Math.cos(ankleRange*Math.PI/180)-positionPad});
  // Try the reported frame first, then its neighbors in both directions. A
  // known passing height can only skip a proof attempt, never justify one.
  for (let i = 0; i < 2*baseline.length-1; i++) {
    const frame = diagnosis.frame + (i%2 ? (i+1)/2 : -i/2);
    const row = baseline[frame];
    if (!row || row.status === 'ok' || independent[frame].status === 'ok') continue;
    const {pose, push, payload} = row;
    const {height, hip:[x,y]} = pose;
    const low = Math.max(g.low[frame],height-budget), high = Math.min(g.high[frame],height+budget);
    const weight = 9.81*(mass+payload);
    Object.assign(box,{x,p:push/weight,q:mass/(mass+payload),capacity:strength/weight,cells:0});
    box.travel=travel*(.7*mass+payload)/(mass+payload);
    const y0 = y+(low-height)*g.length-positionPad, y1 = y+(high-height)*g.length+positionPad;
    if (low <= high && box.cover(y0,y1,24)) return {frame,reason:'excluded',low,high,cells:box.cells};
  }
  return null;
}
