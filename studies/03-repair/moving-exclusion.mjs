import {geometry} from '../01-sharing/study.mjs';
import {knee, Projection} from './exclusion.mjs';
import {inverseDynamics} from './inertia.mjs';

// Forces divided by weight; accelerations in g's. Work in physical metres,
// including the prescribed reference line. Bracket every path, not just paths
// on the repair grid. As in exclusion.mjs assume ordinary binary64/libm; widen
// the length, area and final wrench bounds. Refuse ill-conditioned pivots.
const scale = 60**2/9.81, pad = 1e-9;
const maxAbs = (a,b) => Math.max(Math.abs(a),Math.abs(b));

// B = knee-ankle, C = knee-hip, D = -B cross C (twice triangle area).
function area(k,rig,x,y0,y1) {
  const u0 = x*x + y0*y0 - 1e-9, u1 = x*x + y1*y1 + 1e-9;
  const s = (rig.thigh+rig.shin)**2, d = (rig.thigh-rig.shin)**2;
  k.low = .5*Math.sqrt((s-u1)*(u0-d));
  k.high = .5*Math.sqrt((s-u0)*(u1-d));
}

// A bar denotes the average of center and neighbor. Fixed rod lengths give
// delta B = perp(Bbar)*w where w = -(Cbar dot delta H)/Dbar. This is exact:
// w = 2 tan(delta angle/2). Similarly swap B,C for the thigh. Enclose half
// the squared chord and the error in replacing delta angle by its sine.
function chord(out, i, length, x, rx, y, ry, dx, lo, hi, d0, d1) {
  const margin = rx*Math.abs(dx) + ry*maxAbs(lo,hi) + 1e-11;
  const a = x*dx + Math.min(y*lo,y*hi) - margin;
  const b = x*dx + Math.max(y*lo,y*hi) + margin;
  const min = Math.max(a,-b,0)/d1, max = maxAbs(a,b)/d0;
  out[i] += 2*length**2*min**2/(4+min**2)*scale;
  out[i+1] += 2*length**2*max**2/(4+max**2)*scale;
  out[i+2] += length**2*max**3/72*scale; // I/m times |angle|³/6
}

function neighbor(work,rig,k,x,y,ry,ax,ay,other,lo,hi) {
  const {tmp,terms} = work, dx = other.x-x;
  const y0 = Math.max(other.low,y-ry+lo)-1e-12, y1 = Math.min(other.high,y+ry+hi)+1e-12;
  knee(tmp,rig,other.x,y0,y1,ax,ay);
  area(tmp,rig,other.x-ax,y0-ay,y1-ay);
  const bx = (k.x+tmp.x)/2, by = (k.y+tmp.y)/2;
  const rx = (k.rx+tmp.rx)/2, rY = (k.ry+tmp.ry)/2;
  // Dbar = (D0+D1)/2 - (delta B cross delta H)/4.
  const e = ((Math.abs(k.x-tmp.x)+2*rx)*maxAbs(lo,hi) +
    (Math.abs(k.y-tmp.y)+2*rY)*Math.abs(dx))/4 + pad;
  const d0 = (k.low+tmp.low)/2-e, d1 = (k.high+tmp.high)/2+e;
  if (!(d0 > .001)) return false;
  chord(terms,0,rig.shin,bx-(x+other.x)/2,rx,by-(y+(lo+hi)/4),rY+ry+(hi-lo)/4,dx,lo,hi,d0,d1);
  chord(terms,3,rig.thigh,bx-ax,rx,by-ay,rY,dx,lo,hi,d0,d1);
  return true;
}

// Interval arithmetic, centered to keep the cross products well conditioned.
const range = (lo,hi) => ({v:(lo+hi)/2,e:(hi-lo)/2});
const plus = (a,b) => ({v:a.v+b.v,e:a.e+b.e});
const minus = (a,b) => ({v:a.v-b.v,e:a.e+b.e});
const times = (a,b,e=0) => ({v:a.v*b,e:a.e*Math.abs(b)+(Math.abs(a.v)+a.e)*e});
const cross = (x,rx,y,ry,fx,fy) => minus(times(fy,x,rx),times(fx,y,ry));

function leg(work,output,k,ax,ay,y0,y1,ux,uy,l0,l1,r0,r1) {
  const {box,left,right,terms} = work, {rig,x,q} = box;
  const y = (y0+y1)/2, ry = (y1-y0)/2;
  area(k,rig,x-ax,y0-ay,y1-ay);
  terms.fill(0);
  if (!neighbor(work,rig,k,x,y,ry,ax,ay,left,l0,l1) ||
      !neighbor(work,rig,k,x,y,ry,ax,ay,right,r0,r1)) return false;
  // Sum the two exact squared-length identities B dot delta B = -|delta B|²/2.
  // Thus knee acceleration Z solves B dot Z = -SB, C dot Z = C dot U - SC.
  // No subtraction of uncertain positions amplified by 3600.
  const bx = k.x-ax, by = k.y-ay, cx = k.x-x, cy = k.y-y, rx = k.rx, rY = k.ry;
  const inv = range(1/k.high,1/k.low);
  const dot = plus(times(ux,cx,rx),times(uy,cy,rY+ry));
  const w = times(minus(dot,range(terms[3],terms[4])),inv.v,inv.e);
  const h = times(range(terms[0],terms[1]),inv.v,inv.e);
  const zx = plus(times(w,by,rY),times(h,cy,rY+ry));
  const zy = plus(times(w,-bx,rx),times(h,-cx,rx));
  output.x = times(zx,.075*q); output.y = times(zy,.075*q);
  // Distributed rod moment about P: m[(A-P)/2 + (B-A)/6] cross accel(A)
  // + m[(A-P)/2 + (B-A)/3] cross accel(B), plus the angular remainder.
  const knee = times(cross(bx,rx,by,rY,zx,zy),-.05*q/6);
  knee.e += .05*q*terms[2];
  const thigh = times(cross(cx,rx,cy,rY+ry,plus(ux,times(zx,2)),plus(uy,times(zy,2))),.1*q/6);
  thigh.e += .10*q*terms[5];
  output.knee = knee;
  output.hip = plus(plus(thigh,knee),times(cross(cx,rx,cy,rY+ry,zx,zy),.025*q));
  return true;
}

function shift(v,i,m) {
  v[i+3] += m.v-m.e;
  v[i+4] += m.v+m.e;
}

function separated(work,y0,y1,l0,l1,r0,r1,u0,u1) {
  const {box,rear,front,ux} = work;
  if (box.empty(y0,y1)) return true; // also prepares the static moment bands
  const {q,mu,offset,x,d,r,p,heel,moments:v} = box;
  const uy = range(u0*scale,u1*scale);
  if (!leg(work,rear,box.rear,0,0,y0,y1,ux,uy,l0,l1,r0,r1) ||
      !leg(work,front,box.front,d,r,y0,y1,ux,uy,l0,l1,r0,r1)) return false;
  const fx = plus(times(ux,1-.2*q),plus(rear.x,front.x));
  const fy = plus(times(uy,1-.2*q),plus(rear.y,front.y));
  const nMax = 1+fy.v+fy.e+1e-7;
  if (nMax < 0) return true;
  const nMin = Math.max(0,1+fy.v-fy.e-1e-7);
  const t = fx.v-p, e = fx.e+1e-7;
  if (Math.abs(t) > mu*nMax+e) return true;
  const torso = minus(times(uy,(1-q)*offset),times(ux,.7*q*.27+(1-q)*.24));
  const hip = plus(rear.hip,torso), total = plus(hip,front.hip);
  const y = (y0+y1)/2, ry = (y1-y0)/2, k = box.front;
  const base = plus(total,cross(x-d,0,y-r,ry,fx,fy));
  shift(v,5,base);
  v[8] -= 2*heel*(nMax-1); v[9] += heel*(nMax-1);
  shift(v,15,base);
  shift(v,20,rear.knee);
  shift(v,25,minus(plus(total,cross(x-k.x,k.rx,y-k.y,ry+k.ry,fx,fy)),front.knee));
  shift(v,30,rear.hip); shift(v,35,hip);
  box.lo = .02*nMin; box.hi = .98*nMax; box.pos = box.neg = 0;
  if (box.separates(-mu,1,0) || box.separates(-mu,-1,0) ||
      box.separates(mu,-1,t-e-mu*nMax) || box.separates(mu,1,-t-e-mu*nMax)) return true;
  return box.disjoint(1e-7);
}

// Three variables: central physical hip height, sum of the two neighboring
// height displacements (acceleration), and half their difference (velocity).
function cover(work,y0,y1,u0,u1,v0,v1,depth) {
  if (++work.cells > 350000) return false;
  const {left:a,right:b} = work;
  const l0 = Math.max(a.min,a.low-y1,u0/2-v1)-1e-13, l1 = Math.min(a.max,a.high-y0,u1/2-v0)+1e-13;
  const r0 = Math.max(b.min,b.low-y1,u0/2+v0)-1e-13, r1 = Math.min(b.max,b.high-y0,u1/2+v1)+1e-13;
  if (l0>l1 || r0>r1) return true;
  u0 = Math.max(u0,l0+r0); u1 = Math.min(u1,l1+r1);
  v0 = Math.max(v0,(r0-l1)/2); v1 = Math.min(v1,(r1-l0)/2);
  y0 = Math.max(y0,a.low-l1,b.low-r1); y1 = Math.min(y1,a.high-l0,b.high-r0);
  if (y0>y1 || u0>u1 || v0>v1 || separated(work,y0,y1,l0,l1,r0,r1,u0,u1)) return true;
  if (!depth) return false;
  // As D shrinks the velocity-dependent squared chords matter more. This
  // affects only which edge to split; both closed children must be excluded.
  const weight = Math.max(3,120*Math.min(work.box.rear.low,work.box.front.low ?? 0));
  const aWidth = (u1-u0)*weight, hWidth = y1-y0, vWidth = v1-v0;
  if (hWidth >= Math.max(aWidth,vWidth)) {
    const mid = (y0+y1)/2;
    return cover(work,y0,mid,u0,u1,v0,v1,depth-1) && cover(work,mid,y1,u0,u1,v0,v1,depth-1);
  }
  if (aWidth >= vWidth) {
    const mid = (u0+u1)/2;
    return cover(work,y0,y1,u0,mid,v0,v1,depth-1) && cover(work,y0,y1,mid,u1,v0,v1,depth-1);
  }
  const mid = (v0+v1)/2;
  return cover(work,y0,y1,u0,u1,v0,mid,depth-1) && cover(work,y0,y1,u0,u1,mid,v1,depth-1);
}

// Discard only prefixes or suffixes certified impossible even statically.
// Any holes between them remain in the outer interval. This also tightens
// velocity bounds where only a thin band of neighboring poses can stand.
function trim(box,band) {
  let width = (band.high-band.low)/2;
  for (let i=0;i<10;i++,width/=2) {
    if (band.high-band.low >= width && box.empty(band.low,band.low+width)) band.low += width;
    if (band.high-band.low >= width && box.empty(band.high-width,band.high)) band.high -= width;
  }
}

// Only the immutable program, baseline and fixed frame enter the proof. A
// moving witness may skip an attempt but never justify an exclusion. The
// caller has already ruled out stencils spanning a change in payload.
function certify({options,rig,baseline},frame) {
  const {stride:d,rise:r,budget,ankleRange,mass,strength,sole,mu,offset} = options;
  const {push,payload,pose} = baseline[frame], weight = 9.81*(mass+payload);
  const g = geometry(rig,{stride:d,rise:r,reference:'chord'});
  const box = new Projection();
  Object.assign(box,{rig,d,r,mu,offset,heel:sole/3,q:mass/(mass+payload),capacity:strength/weight,
    minY:rig.shin*Math.cos(ankleRange*Math.PI/180)-pad});
  function band(i) {
    const {height,hip:[x,y]} = baseline[i].pose;
    const delta = y-pose.hip[1]-(height-pose.height)*g.length;
    const bounds = {x,low:y+Math.max(g.low[i]-height,-budget)*g.length-pad,
      high:y+Math.min(g.high[i]-height,budget)*g.length+pad,
      min:delta-g.speed*g.length-pad,max:delta+g.speed*g.length+pad};
    box.x = x; box.p = baseline[i].push/weight;
    trim(box,bounds);
    return bounds;
  }
  const left = band(frame-1), right = band(frame+1), center = band(frame);
  box.x = pose.hip[0]; box.p = push/weight;
  const work = {box,left,right,tmp:{},terms:new Float64Array(6),rear:{},front:{},cells:0,
    ux:{v:(left.x+right.x-2*box.x)*scale,e:pad}};
  if (cover(work,center.low,center.high,left.min+right.min,left.max+right.max,
      (right.min-left.max)/2,(right.max-left.min)/2,40)) return {frame,reason:'inertia',cells:work.cells};
  return null;
}

const failed = ({status}) => status !== 'ok' && status !== 'unknown';

export function excludeFrame(result,frame) {
  const {options,repaired} = result;
  if (!repaired || options.objective === 'carriage' || !Number.isInteger(frame) ||
      frame <= 0 || frame >= repaired.length-1) return null;
  const state = inverseDynamics([repaired[frame-1],repaired[frame],repaired[frame+1]],options)[1];
  return failed(state) ? certify(result,frame) : null;
}

// Try the strongest horizontal reversals and the center of the longest
// failure run. Also probe either side of a load change, since the maximum
// load need not coincide with a kinematic extremum. Search order affects
// coverage under the cell cap, never the meaning of a reported exclusion.
export function excludeMoving(result) {
  const {options,repaired} = result;
  if (!repaired || options.objective === 'carriage') return null;
  const states = inverseDynamics(repaired,options);
  const candidates = new Set([60,1,119]);
  let longest=0, center, start=0;
  for (let t=1;t<states.length-1;t++) {
    if (!failed(states[t])) { start=t+1; continue; }
    if (!start) start=t;
    if (t-start+1>longest) { longest=t-start+1; center=Math.floor((t+start)/2); }
    const row=repaired[t];
    if (row.push!==repaired[t-1].push || row.push!==repaired[t+1].push) candidates.add(t);
  }
  if (longest) candidates.add(center);
  for (const t of candidates) {
    if (!failed(states[t])) continue;
    const proof = certify(result,t);
    if (proof) return proof;
  }
  return null;
}
