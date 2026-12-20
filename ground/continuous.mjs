// A whole-walk drift estimate cannot undo a different residual in each stance.
// This bounded alternative targets the actual material point inferred on the
// raw take, not an ankle projection. No pose derivatives are estimated from
// stance labels. Never change the carrier or replace non-leg tracks.
import {AnimationClip,Quaternion,Vector3} from 'three';
import {repairClip} from './clip.mjs';

// Smooth the *edit*, not the source pose. In each leg solve
//   min sum w_i |q_i - delta_i|² + lambda sum |q_{i+1}-2q_i+q_{i-1}|²
// in a continuous quaternion hemisphere, then normalize and compose. A stance
// has high confidence; low swing weight lets the release start before impact.
// Cholesky has just two subdiagonals; reuse it for all twelve scalar channels.
export function softenEdits(take,pinned,stiffness) {
  const {rawClip,detection:{frames:n,spans,chains}}=take;
  const tracks=pinned.tracks.slice();
  const d=new Float64Array(n),l=new Float64Array(n),m=new Float64Array(n);
  const w=new Float64Array(n),x=new Float64Array(4*n);
  const q=new Quaternion(),prior=new Quaternion(),p=new Quaternion();
  for(let leg=0;leg<2;leg++) {
    w.fill(.001);
    for(const s of spans) if(s.chain===leg) w.fill(1,s.first,s.last+1);
    for(let i=0;i<n;i++) {
      const off=i===1||i===n-1?-2:-4;
      m[i]=i<2?0:stiffness/d[i-2];
      l[i]=i===0?0:(off*stiffness-m[i]*l[i-1])/d[i-1];
      const diag=i===0||i===n-1?1:i===1||i===n-2?5:6;
      d[i]=Math.sqrt(w[i]+stiffness*diag-l[i]**2-m[i]**2);
    }
    for(const name of chains[leg]) {
      const index=tracks.findIndex(t=>t.name===name+'.quaternion');
      if(index<0 || tracks[index].times.length!==n) continue;
      const t=tracks[index]=tracks[index].clone();
      const source=rawClip.tracks.find(u=>u.name===t.name)?.createInterpolant();
      const rest=take.root.getObjectByName(name).quaternion;
      const original=i=>source?p.fromArray(source.evaluate(t.times[i])).normalize():p.copy(rest);
      prior.identity();
      for(let i=0;i<n;i++) {
        q.fromArray(t.values,4*i).normalize().multiply(original(i).invert());
        if(prior.dot(q)<0) q.set(-q.x,-q.y,-q.z,-q.w);
        prior.copy(q);q.toArray(x,4*i);
        for(let j=4*i;j<4*i+4;j++)
          x[j]=(w[i]*x[j]-(i?l[i]*x[j-4]:0)-(i>1?m[i]*x[j-8]:0))/d[i];
      }
      for(let i=n-1;i>=0;i--) {
        for(let j=4*i;j<4*i+4;j++)
          x[j]=(x[j]-(i+1<n?l[i+1]*x[j+4]:0)-(i+2<n?m[i+2]*x[j+8]:0))/d[i];
        q.fromArray(x,4*i).normalize().multiply(original(i)).normalize().toArray(t.values,4*i);
      }
    }
  }
  return new AnimationClip(pinned.name,pinned.duration,tracks);
}

export function pinMeasured(take,contacts,repair) {
  const {root,rawClip,detection}=take;
  const legs=['left','right'].map((side,i)=>({chain:detection.chains[i],
    windows:contacts.filter(c=>c.side===side).sort((a,b)=>a.start-b.start),p:new Vector3()})).filter(l=>l.windows.length);
  const chains=legs.map(l=>l.chain);
  if(chains.some(c=>c.length!==3)) throw Error('Targeted repair needs articulated leg chains');
  const duration=rawClip.duration;
  const samples=new Map();
  const patch=repairClip(repair,root,rawClip,{chains,hz:240,maxRoot:0,mode:2,looped:detection.looped,
    support(actor,u) {
      if(!samples.size) {
        const meshes=[];actor.traverse(n=>{if(n.isSkinnedMesh) meshes.push(n);});
        for(const leg of legs) for(const c of leg.windows) {
          const {probe}=c;
          if(probe.type==='skin') {
            const mesh=meshes[probe.mesh];
            samples.set(c,p=>mesh.getVertexPosition(probe.vertex,p).applyMatrix4(mesh.matrixWorld));
          } else {
            const landmark=actor.getObjectByName(probe.landmark);
            samples.set(c,p=>p.setFromMatrixPosition(landmark.matrixWorld));
          }
        }
      }
      const t=u*duration;
      return legs.map(leg=>{
        const w=leg.windows.find(c=>t>=c.start-1e-8 && t<=c.end+1e-8 ||
          c.end>duration && t+duration<=c.end+1e-8);
        if(!w) return null;
        const point=samples.get(w)(leg.p);
        return {point,height:point.y};
      });
    }});
  const edited=new Set(chains.flat().map(n=>n+'.quaternion'));
  return new AnimationClip(rawClip.name,rawClip.duration,[...rawClip.tracks.filter(t=>!edited.has(t.name)),
    ...patch.clip.tracks.filter(t=>edited.has(t.name))]);
}
