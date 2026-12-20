// Necessary condition, not another controller. Scope: the constant-load,
// no-cargo, level contact normals of the Study 08 low-friction fixtures.
import {cases} from './conditions.mjs';
import {gates} from '../studies/05-forward/study.mjs';
import {padRadius} from '../studies/05-forward/model.mjs';
import {run} from '../studies/08-tracking/study.mjs';
import {auditTracking} from '../workflows/audit-forward.mjs';

const rad=Math.PI/180;
function bound({program:o,rig,reference,guarded,experiment}) {
  const {mu,mass:m,sole,push}=o;
  if (o.payload || o.events.length || experiment.kick || push<=0) throw new RangeError('Expected constant positive load and no cargo.');
  const rail=o.objective==='carriage',mount=rail ? .1 : 0,M=m+.1+mount,duration=2;
  const q=([x,y])=>x+mu*y;
  // Nominal upright postures. The constant shank/foot COM terms cancel
  // in differences when the anchors coincide; keep them here for clarity.
  function center(p) {
    let total=(.8*m+mount)*q(p.hip)+.7*m*((p.carriage??0)+mu*.27);
    for (const leg of [p.rear,p.front]) {
      total+=m*.075*q(leg.knee)+(m*.025+.05)*q(leg.ankle)+.05*(sole/6+mu*padRadius);
    }
    return total/M;
  }
  // Chord length <= radius times angular error. Chain the allowed errors
  // on the relative angles, then mass-weight the displacement of each COM.
  const pitch=gates.pitchDeg*rad,joint=gates.jointDeg*rad;
  const upper=(rail ? gates.railMm/1000 : 0)+Math.hypot(.27,rail ? .18 : 0)*pitch;
  const knee=rig.thigh*(pitch+joint),ankle=knee+rig.shin*(pitch+2*joint);
  const pad=Math.hypot(sole/6,padRadius)*(pitch+3*joint);
  const radius=gates.hipMm/1000+(.7*m*upper+.15*m*knee+(.05*m+.1)*ankle+.1*pad)/M;
  const maxEnd=center(reference.at(-1))+Math.hypot(1,mu)*radius;
  const initial=q(guarded.frames[0].comVelocity);
  const minEnd=center(reference[0])+duration*initial+.5*duration**2*(push/M-mu*9.81);
  return {initial,minEnd,maxEnd,gapMm:1000*(minEnd-maxEnd)};
}

const rows=[];
for (const [,condition,p] of cases()) {
  if (condition!=='slippery') continue;
  for (const objective of ['motion','carriage']) {
    const r=await run({...p,objective});
    if (r.reason==='unavailable') continue; // no reference for this family
    auditTracking(r);
    const {initial,minEnd,maxEnd,gapMm}=bound(r);
    const {contact}=r.guarded.impulse;
    if (!(gapMm>0) || r.guarded.metrics.strictPass || contact[0]+p.mu*contact[1]<-1e-6)
      throw new Error(`Unexpected traction result: ${objective} / ${p.rig} / ${p.stride}`);
    rows.push({objective,rig:p.rig,stride:p.stride,rise:p.rise,initial,minEnd,maxEnd,gapMm});
  }
}
if (process.argv.includes('--csv')) {
  console.log(Object.keys(rows[0]).join(','));
  for (const row of rows) console.log(Object.values(row).map(x=>typeof x==='number'?Number(x.toPrecision(10)):x).join(','));
} else console.table(rows);
