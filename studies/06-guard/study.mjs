import {execute} from '../05-forward/study.mjs';
import {applyLoad} from '../05-forward/drive.mjs';
import {railLimit} from '../05-forward/model.mjs';

const clip=(x,l,h)=>Math.max(l,Math.min(h,x));
const bound=4.8;

// Maximum outward speed whose sampled braking distance fits before a stop.
function stoppingSpeed(distance,hz) {
  const half=bound/(2*hz);
  return Math.min(.75,Math.sqrt(2*bound*Math.max(0,distance)+half*half)-half);
}

// Shift the *command*, never the state or the scoring curve. Linearize the
// two planted IK branches in the requested horizontal hip displacement.
function posture(path,desired,command,scale,pitchMargin) {
  const {rail,cap,kp,rig}=path;
  const dx=-.004*scale,lean=pitchMargin*scale;
  for (let j=rail?4:3;j<desired.length;j+=3) {
    const a=desired[j], b=a+desired[j+1],det=Math.sin(b-a);
    const da=-Math.sin(b)*dx/(rig.thigh*det);
    const db=Math.sin(a)*dx/(rig.shin*det);
    command[j]=clip(command[j]+kp[j]*(da-lean),-cap[j],cap[j]);
    command[j+1]=clip(command[j+1]+kp[j+1]*(db-da),-cap[j+1],cap[j+1]);
    command[j+2]=clip(command[j+2]-kp[j+2]*db,-cap[j+2],cap[j+2]);
  }
  if (rail) command[3]=clip(command[3]+kp[3]*dx,-railLimit,railLimit);
}

// The plant is already at mj_step1. Evaluate several torques at exactly the
// same (q,v); mj_step2 performs the only integration of the accepted command.
function controller(reserve,mj,model,data,path,hz,metrics,adapt=null) {
  const {rail,rows}=path;
  const q=data.qpos,v=data.qvel,command=data.qfrc_applied,acc=data.qacc,sensors=data.sensordata;
  let mass=model.body_subtreemass[1];
  const stage=mj.mjtStage.mjSTAGE_VEL.value;
  metrics.corrections=metrics.forceEstimateN=metrics.probes=metrics.unbracketed=0;
  metrics.posture=reserve;
  const decay=Math.exp(-1/(hz*.6));
  // A fixed backward lean can overload the rear foot in a narrow stance.
  const span=2*path.o.stride/(path.rig.thigh+path.rig.shin);
  const pitchMargin=.8*Math.PI/180*Math.min(1,span*span);
  let lastV=null,lastPush=0,reverseImpulse=0;
  function predict(u,external) {
    command[3]=u+external;
    mj.mj_forwardSkip(model,data,stage,1);
    metrics.probes++;
    return acc[3];
  }
  function govern(force) {
    const external=force*Math.cos(q[2]);
    const raw=command[3];
    applyLoad(command,q,true,force);
    const low=Math.max(-bound,(-stoppingSpeed(.18+q[3],hz)-v[3])*hz);
    const high=Math.min(bound,(stoppingSpeed(.18-q[3],hz)-v[3])*hz);
    const a=predict(raw,external);
    const target=clip(clip(a,low,high),-bound,bound);
    if (a===target) return raw;
    metrics.corrections++;
    // Bracket with the opposing motor limit. If this is insufficient,
    // command the limit and let the measured acceleration expose the miss.
    let x=raw,y=a;
    let u=a<target ? railLimit : -railLimit;
    let z=predict(u,external);
    if ((z-target)*(a-target)>0) {
      metrics.unbracketed++;
      return Math.abs(a-target)<Math.abs(z-target) ? raw : u;
    }
    for (let i=0;i<12 && Math.abs(z-target)>.002 && Math.abs(y-target)>.002;i++) {
      const probe=i<5 ? x+(target-y)*(u-x)/(z-y) : (x+u)/2;
      const value=predict(probe,external);
      if ((value-target)*(y-target)>0) { x=probe; y=value; }
      else { u=probe; z=value; }
    }
    return Math.abs(y-target)<Math.abs(z-target) ? x : u;
  }
  return (t,desired,lastReaction,active=model)=>{
    if (model!==active) {
      // The COM velocity changes definition when material is attached.
      // Rebase the observer rather than interpreting it as an external kick.
      model=active;
      mass=model.body_subtreemass[1];
      lastV=null;
    }
    // Momentum balance of the previous interval, never the kick schedule.
    const observed=lastV===null ? 0 : mass*hz*(sensors[2]-lastV)-lastReaction-lastPush;
    lastV=sensors[2]; lastPush=rows[t].push;
    const force=Math.abs(observed)<1 ? 0 : clip(observed,-300,300);
    metrics.forceEstimateN=Math.max(metrics.forceEstimateN,Math.abs(force));
    adapt?.(t,desired,force);
    if (reserve) {
      // A reverse impulse releases the forward margin, with no schedule input.
      reverseImpulse=reverseImpulse*decay+Math.min(0,force+1)/hz;
      const phase=clip((desired[0]/path.o.stride-.18)/.64,0,1);
      posture(path,desired,command,phase*phase*Math.max(0,1+reverseImpulse/10),pitchMargin);
    }
    if (rail) command[3]=govern(lastPush+force);
  };
}

export const drives={withReserve:controller.bind(null,true),limiter:controller.bind(null,false)};
export function run(program={},experiment={}) {
  return execute(program,experiment,drives);
}
