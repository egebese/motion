import {drives as guard} from '../06-guard/study.mjs';

// Sustained flexed-leg demand in the *unmodified* inverse witness. On a
// slider, require material rearward travel as well; a parked rail is not
// the same problem as braking an already displaced upper body.
export function highDemand({raw,cap,rail,q}) {
  const knee=cap.length-2,ankle=knee+1;
  let consecutive=0;
  for (let t=1;t<raw.length-1;t++) {
    const u=raw[t];
    if (u && u[knee]>=.98*cap[knee] && -u[ankle]>=.98*cap[ankle] && (!rail || q[t][3]<=-.02)) {
      if (++consecutive>=12) return true;
    } else consecutive=0;
  }
  return false;
}

const bound=(x,limit)=>Math.max(-limit,Math.min(limit,x));
const joints=['hip','knee','ankle'];

// For a measured reverse force, ask the rear leg for forward shear. Move
// normal load from front to rear along two parallel lines half a sole ahead
// of the ankles. Their couple offsets the applied moment about the floor.
function counterLoad(path,t,q,u,shear) {
  const {cap,o,rail,rows}=path;
  const normal=(q[1]+.36)*shear/o.stride;
  const {rear,front}=rows[t].pose;
  let j=rail?4:3;
  for (const joint of joints) {
    const [x,y]=rear[joint];
    u[j]=bound(u[j]+normal*(x-o.sole/2)-shear*y,cap[j]);
    u[j+3]=bound(u[j+3]-normal*(front[joint][0]-o.stride-o.sole/2),cap[j+3]);
    j++;
  }
  if (rail) u[3]=bound(u[3]+shear,cap[3]);
}

function withReserve(mj,model,data,path,hz,metrics) {
  const {rail,cap,kp,kd,rig,o,velocity}=path;
  const q=data.qpos,u=data.qfrc_applied;
  const previous=new Float64Array(q.length);
  // A fixed angular margin consumes more of a metric hip-error budget on
  // long legs. A barely moving carriage needs less reserve than a deep one.
  const scale=rail ? Math.min(1,path.q.reduce((m,p)=>Math.max(m,-p[3]),0)/.05)
    : Math.min(1,.8/(rig.thigh+rig.shin));
  metrics.postureScale=scale;
  const decay=Math.exp(-1/(hz*.6));
  let impulse=0;
  function offset(j,bias,extra=0) {
    u[j]=bound(u[j]+scale*(kp[j]*bias+kd[j]*(bias-previous[j])*hz)+extra,cap[j]);
    previous[j]=bias;
  }
  function adapt(t,desired,force) {
    const p=Math.max(0,Math.min(1,(desired[0]/o.stride-.18)/.64));
    let dx,dy,lean,hipTorque=0;
    if (rail) {
      // On return, let a measured forward impulse unwind the posture and
      // advance the carriage. At the turning point the release is zero.
      impulse=bound(decay*impulse+force/hz,15);
      const release=velocity[t][0]<0 ? Math.max(0,impulse)*(1-p) : 0;
      dx=(-.021+.004*release)*p*(1-.65*(1-p));
      dy=-.89*dx*desired[0]/desired[1]-.00025*p*release;
      lean=(2.6-.25*release)*p*(1+.4*(1-p));
      offset(3,.05/12*release*p);
      // Limit excessive rearward hip excursion through both hip motors.
      hipTorque=-1200*Math.max(0,desired[0]-q[0]-.02);
    } else {
      dx=-.017*p*p;
      dy=-1.05*dx*desired[0]/desired[1];
      lean=3.8*p*p;
    }
    // Linearized planted-foot IK, including the vertical component that
    // keeps the rear leg near its current length as it approaches extension.
    for (let j=rail?4:3;j<q.length;j+=3) {
      const a=desired[j],b=a+desired[j+1],det=Math.sin(b-a);
      const da=(Math.cos(b)*dy-Math.sin(b)*dx)/(rig.thigh*det);
      const db=(Math.sin(a)*dx-Math.cos(a)*dy)/(rig.shin*det);
      offset(j,da-lean*Math.PI/180,hipTorque);
      offset(j+1,db-da);
      offset(j+2,-db);
    }
    if (force<0) counterLoad(path,t,q,u,-force);
  }
  const control=guard.limiter(mj,model,data,path,hz,metrics,adapt);
  metrics.posture=true;
  return control;
}

export const drives={withReserve,limiter:guard.limiter};
