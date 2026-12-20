// Quadratic trajectory subproblem. x is height times Hz² (after subtracting
// a constant); the stencil [1,-2,1] measures acceleration in leg lengths/s².
// A row touches at most three consecutive coordinates. The Newton matrix is
// symmetric pentadiagonal regardless of how many contact windows bind.
function factorSolve(d,b,c,x) {
  for (let i=0;i<d.length;i++) {
    if (i>=2) {
      c[i] /= d[i-2];
      d[i] -= c[i]*c[i]*d[i-2];
      b[i] -= c[i]*b[i-1]*d[i-2];
      x[i] -= c[i]*x[i-2];
    }
    if (i) {
      b[i] /= d[i-1];
      d[i] -= b[i]*b[i]*d[i-1];
      x[i] -= b[i]*x[i-1];
    }
    if (!(d[i]>0)) throw new Error('Non-positive curve pivot');
  }
  for (let i=d.length-1;i>=0;i--) {
    x[i] /= d[i];
    if (i+1<d.length) x[i] -= b[i+1]*x[i+1];
    if (i+2<d.length) x[i] -= c[i+2]*x[i+2];
  }
}

// Minimize squared curvature plus attachment to a requested shape. Height and
// rate are hard. Acceleration *predictions* have a quadratic overflow penalty:
// A x - bound + slack - dual/penalty = 0. Eliminate slack and dual increments
// using slack*dual = barrier. No predicted window can certify a moving frame.
export function fit(bands,target,windows,attach=2e-6) {
  const {low,high,speed,scale} = bands;
  const n = low.length, origin = target[0];
  const x = Float64Array.from(target,y=>(y-origin)*scale);
  const d = new Float64Array(n), b = new Float64Array(n), c = new Float64Array(n), dx = new Float64Array(n);
  const constraints = [];
  function pair(i,k,l,h,penalty=Infinity) {
    const value = x[i] + (k ? (k===1 ? -x[i-1] : x[i-2]-2*x[i-1]) : 0);
    for (const sign of [-1,1]) {
      const limit = sign<0 ? -l : h;
      constraints.push({i,k,sign,limit,inv:1/penalty,s:Math.max(.5,limit-sign*value),z:1,mid:-2});
    }
  }
  for (let i=0;i<n;i++) {
    pair(i,0,(low[i]-origin)*scale,(high[i]-origin)*scale);
    if (i) pair(i,1,-speed*scale,speed*scale);
    if (i<2) continue;
    const w = windows?.[i-1];
    if (w) pair(i,2,w.lo,w.hi,w.weight);
    if (bands.accel) pair(i,2,-bands.accel,bands.accel);
    for (const [pos,acc,limit] of bands.cuts?.[i-1] ?? []) {
      // pos*u[i-1] + acc*u''[i-1] <= limit. Pure position limits use
      // the same one-entry row as the static travel box.
      if (Math.abs(acc) < 1e-8*Math.abs(pos)) {
        constraints.push({i:i-1,k:0,sign:Math.sign(pos),limit:(limit-pos*origin)*scale/Math.abs(pos),
          inv:1e-5,s:1,z:1,mid:0});
      } else {
        constraints.push({i,k:2,sign:Math.sign(acc),limit:(limit-pos*origin)/Math.abs(acc),
          inv:1e-5,s:1,z:1,mid:pos/(scale*acc)-2});
      }
    }
  }
  function add(i,k,m,rhs,mid=-2) {
    d[i]+=m; dx[i]+=rhs;
    if (k===1) {
      b[i]-=m; d[i-1]+=m; dx[i-1]-=rhs;
    } else if (k===2) {
      d[i-1]+=mid*mid*m; d[i-2]+=m; b[i]+=mid*m; b[i-1]+=mid*m; c[i]+=m;
      dx[i-1]+=mid*rhs; dx[i-2]+=rhs;
    }
  }
  const dot = (v,i,k,mid=-2) => k===0 ? v[i] : k===1 ? v[i]-v[i-1] : v[i]+mid*v[i-1]+v[i-2];
  for (let pass=0;pass<32;pass++) {
    let gap = 0;
    for (const p of constraints) gap+=p.z*p.s;
    const mu = .08*gap/constraints.length;
    d.fill(attach); b.fill(0); c.fill(0);
    for (let i=0;i<n;i++) dx[i]=attach*((target[i]-origin)*scale-x[i]);
    for (let i=2;i<n;i++) add(i,2,1,-dot(x,i,2));
    for (const p of constraints) {
      const {i,k,sign,z,s,inv,limit} = p;
      p.res = sign*dot(x,i,k,p.mid)-limit;
      const denom = Math.max(s+inv*z,1e-10*z);
      p.m = z/denom;
      p.shift = ((p.res+s)*z+mu)/denom;
      add(i,k,p.m,-sign*p.shift,p.mid);
    }
    factorSolve(d,b,c,dx);
    let step = 1, change = 0;
    for (const p of constraints) {
      const v = p.sign*dot(dx,p.i,p.k,p.mid);
      p.dz = p.shift-p.z+p.m*v;
      p.ds = p.inv*(p.z+p.dz)-p.res-p.s-v;
      if (p.ds<0) step=Math.min(step,-.995*p.s/p.ds);
      if (p.dz<0) step=Math.min(step,-.995*p.z/p.dz);
    }
    for (let i=0;i<n;i++) {
      x[i]+=step*dx[i];
      change=Math.max(change,Math.abs(dx[i]));
    }
    for (const p of constraints) { p.s+=step*p.ds; p.z+=step*p.dz; }
    if (change<1e-6 && mu<1e-7) break;
  }
  // Every height in a slew-closed band has a successor. Remove numerical
  // boundary error here; the nonlinear checker still examines every pose.
  for (let i=0;i<n;i++) {
    const l=i ? Math.max(low[i],x[i-1]-speed) : low[i];
    const u=i ? Math.min(high[i],x[i-1]+speed) : high[i];
    x[i]=Math.max(l,Math.min(u,origin+x[i]/scale));
  }
  return x;
}
