import loadMujoco from '../../node_modules/@mujoco/mujoco/mujoco.js';
import {run as repair} from '../03-repair/study.mjs';
import {applyLoad,drive,plan} from './drive.mjs';
import {modelXML,padRadius,poseFromState} from './model.mjs';

let engine;
export const getEngine=()=>engine ??= loadMujoco();
const deg=180/Math.PI;
export const gates=Object.freeze({hipMm:30,driftMm:10,penetrationMm:3,pitchDeg:5,jointDeg:10,angleExcessDeg:1,railMm:10});
const errorKeys=[...Object.keys(gates),'liftMm'];

function errors(path,q,target,out) {
  const {rig,rail,o}=path;
  out.hipMm=1000*Math.hypot(q[0]-target[0],q[1]-target[1]);
  out.pitchDeg=Math.abs(q[2])*deg;
  out.railMm=rail ? 1000*Math.abs(q[3]-target[3]) : 0;
  out.driftMm=out.penetrationMm=out.liftMm=out.jointDeg=out.angleExcessDeg=0;
  for (let side=0;side<2;side++) {
    const i=(rail?4:3)+side*3;
    const a=q[i]+q[2],b=a+q[i+1],foot=b+q[i+2];
    const x=q[0]+rig.thigh*Math.sin(a)+rig.shin*Math.sin(b);
    const y=q[1]-rig.thigh*Math.cos(a)-rig.shin*Math.cos(b);
    const d=y-side*o.rise+padRadius*(Math.cos(foot)-1);
    const offset=o.sole*Math.sin(foot)/3;
    const gap=d+Math.min(-offset,2*offset);
    out.penetrationMm=Math.max(out.penetrationMm,-1000*gap);
    out.liftMm=Math.max(out.liftMm,1000*gap);
    out.driftMm=Math.max(out.driftMm,1000*Math.abs(x-side*o.stride));
    out.angleExcessDeg=Math.max(out.angleExcessDeg,rig.kneeMin+q[i+1]*deg,-q[i+1]*deg-rig.kneeMax,Math.abs(q[i+2])*deg-o.ankleRange);
    for (let j=i;j<i+3;j++) out.jointDeg=Math.max(out.jointDeg,deg*Math.abs(q[j]-target[j]));
  }
}

export function simulate(mj,model,path,experiment,mode,trace=false,controller=null,models=null) {
  const feedforward=mode!=='baseline', contact=mode==='feedback';
  const {rail,rig}=path, {substeps,kick,start=45,stop=51}=experiment;
  const frames=[],steps=120*substeps,hz=60*substeps;
  const accel=trace ? new Array(steps).fill(0) : null;
  const metrics={pass:true,steps,minShare:1,saturatedSteps:0,lostSteps:0,longestLossMs:0,peakUtilization:0,firstFailure:null};
  const err={},loss=[0,0];
  metrics.railTravelM=metrics.railSpeedMps=metrics.railAccelMps2=metrics.transferN=0;
  let transfer=0;
  // First-order filter: 25% of the way to the new force at 960 Hz.
  const alpha=1-.75**(960/hz);
  // The root slides are unactuated. Their constraint forces are the sum
  // of plate reactions, independently of the touch sensors on the feet.
  let mass=model.body_subtreemass[1];
  const impulse={mass,contact:[0,0],push:0,kick:0,weight:-2*9.81*mass,sensorErrorN:0};
  if (models) {
    impulse.weight=0;
    impulse.exchange=[0,0];
    impulse.transfers=[];
  }
  for (const key of errorKeys) metrics[key]=0;
  const data=new mj.MjData(model);
  try {
    const q=data.qpos,v=data.qvel,command=data.qfrc_applied,normal=data.sensordata;
    const desired=new Float64Array(q.length);
    const reaction=data.qfrc_constraint;
    q.set(path.q[0]); v.set(path.velocity[0]);
    const control=controller?.(mj,model,data,path,hz,metrics);
    for (let k=0;k<=steps;k++) {
      const t=Math.floor(k/substeps), part=k%substeps;
      const kickN=t>=start && t<stop ? kick : 0;
      const speed=rail?v[3]:0;
      // An incoming or departing payload moves with its attachment. Only
      // inertial parameters change; all coordinates and velocities persist.
      if (models && !part && t && path.rows[t].payload!==path.rows[t-1].payload) {
        model=models.get(path.rows[t].payload);
        const delta=path.rows[t].payload-path.rows[t-1].payload;
        const x=(rail?q[3]:0)+path.o.offset,c=Math.cos(q[2]),s=Math.sin(q[2]);
        const vx=v[0]+speed*c-v[2]*(x*s+.24*c);
        const vy=v[1]+speed*s+v[2]*(x*c-.24*s);
        impulse.exchange[0]+=delta*vx;
        impulse.exchange[1]+=delta*vy;
        impulse.transfers.push({t,delta,vx,vy});
        mass=model.body_subtreemass[1];
      }
      if (models && k<steps) impulse.weight-=mass*9.81/hz;
      drive(path,t,part/substeps,q,v,command,desired,feedforward,transfer);
      if (control && k<steps) {
        const lastReaction=reaction[0];
        mj.mj_step1(model,data);
        control(t,desired,lastReaction,model);
      }
      let peak=0;
      for (let j=3;j<command.length;j++) peak=Math.max(peak,Math.abs(command[j])/path.cap[j]);
      // Install the real external force only after the motor decision.
      applyLoad(command,q,rail,path.rows[t].push+kickN);
      if (rail) {
        metrics.railTravelM=Math.max(metrics.railTravelM,Math.abs(q[3]));
        metrics.railSpeedMps=Math.max(metrics.railSpeedMps,Math.abs(speed));
      }
      if (k<steps) {
        metrics.transferN=Math.max(metrics.transferN,Math.abs(transfer));
        if (peak>=1) metrics.saturatedSteps++;
        metrics.peakUtilization=Math.max(metrics.peakUtilization,peak);
      }
      errors(path,q,desired,err);
      let failed=false;
      for (const key of errorKeys) {
        metrics[key]=Math.max(metrics[key],err[key]);
        if (err[key]>gates[key]) failed=true;
      }
      let frame;
      if (part===0) {
        const pose=poseFromState(q,rig,rail);
        const railN=rail?command[3]-command[0]*Math.cos(q[2]):0;
        frame={pose,...err,railN,kickN,transferN:transfer,torques:Array.from(command.subarray(rail?4:3))};
        if (trace) frame.railVelocity=speed;
        frames.push(frame);
      }
      // mj_step computes the touch sensors for q(k) before advancing to
      // q(k+1). The terminal sample is observed, never advanced or reset.
      if (k===steps) mj.mj_forward(model,data);
      else if (control) mj.mj_step2(model,data);
      else mj.mj_step(model,data);
      const total=normal[0]+normal[1];
      if (!Number.isFinite(total+peak+q[0]+q[1]) || Math.abs(data.time-Math.min(k+1,steps)/hz)>1e-8) {
        throw new Error(`MuJoCo: numerical instability or a restart, step ${k}.`);
      }
      if (frame) {
        frame.normal=[normal[0],normal[1]];
        frame.comVelocity=[normal[2],normal[3]];
      }
      impulse.sensorErrorN=Math.max(impulse.sensorErrorN,Math.abs(total-reaction[1]));
      if (k<steps) {
        if (rail) {
          const a=(v[3]-speed)*hz;
          if (accel) accel[k]=a;
          metrics.railAccelMps2=Math.max(metrics.railAccelMps2,Math.abs(a));
        }
        impulse.contact[0]+=reaction[0]/hz;
        impulse.contact[1]+=reaction[1]/hz;
        impulse.push+=path.rows[t].push/hz;
        impulse.kick+=kickN/hz;
      }
      if (!k) continue;
      // Only a *previous* solved reaction may affect the next command.
      // No contact at all supplies no direction for a load transfer.
      if (contact && k<steps) {
        const deficit=total>0 ? Math.max(0,.05-normal[0]/total)-Math.max(0,.05-normal[1]/total) : 0;
        transfer+=alpha*(.8*mass*9.81*deficit-transfer);
      }
      for (let side=0;side<2;side++) {
        const share=total>0 ? normal[side]/total : 0;
        metrics.minShare=Math.min(metrics.minShare,share);
        loss[side]=share<.02 ? loss[side]+1 : 0;
        metrics.longestLossMs=Math.max(metrics.longestLossMs,loss[side]*1000/hz);
      }
      if (loss[0] || loss[1]) metrics.lostSteps++;
      if (failed || metrics.longestLossMs>10) {
        metrics.pass=false;
        metrics.firstFailure ??= Math.ceil(k/substeps);
      }
    }
  } finally { data.delete(); }
  // Compare like with like: Study 03 bounds centered differences at 60 Hz.
  // Keep the much faster physical peak above as a separate observation.
  metrics.railSampleAccelMps2=0;
  if (rail) for (let i=1;i<frames.length-1;i++) {
    const second=frames[i-1].pose.carriage-2*frames[i].pose.carriage+frames[i+1].pose.carriage;
    metrics.railSampleAccelMps2=Math.max(metrics.railSampleAccelMps2,3600*Math.abs(second));
  }
  const initial=frames[0].comVelocity,final=frames.at(-1).comVelocity;
  if (models) {
    impulse.finalMass=mass;
    const change=i=>mass*final[i]-impulse.mass*initial[i]-impulse.exchange[i];
    impulse.residualNs=Math.hypot(change(0)-impulse.contact[0]-impulse.push-impulse.kick,
      change(1)-impulse.contact[1]-impulse.weight);
  } else {
    impulse.residualNs=Math.hypot(mass*(final[0]-initial[0])-impulse.contact[0]-impulse.push-impulse.kick,
      mass*(final[1]-initial[1])-impulse.contact[1]-impulse.weight);
  }
  if (trace) {
    metrics.strictPass=metrics.pass && metrics.railAccelMps2<=5 && metrics.railSpeedMps<=.75 && metrics.railTravelM<=.18;
    return {frames,metrics,impulse,accel};
  }
  return {frames,metrics,impulse};
}

export function run(program={},experiment={}) {
  return execute(program,experiment,null);
}

export function prepare(program,experiment,compare) {
  if (!experiment || typeof experiment!=='object' || Array.isArray(experiment)) throw new TypeError('The experiment conditions must be an object.');
  const {kick=0,substeps=16,start=45,stop=51}=experiment;
  const keys=compare ? ['kick','substeps','start','stop'] : ['kick','substeps'];
  if (!Number.isFinite(kick) || Math.abs(kick)>300 || ![8,16,32].includes(substeps) ||
      !Number.isInteger(start) || !Number.isInteger(stop) || start<0 || start>=stop || stop>120 ||
      Object.keys(experiment).some(k=>!keys.includes(k))) throw new RangeError('Invalid force, time window or substep count.');
  if (!program || typeof program!=='object' || Array.isArray(program)) throw new TypeError('The motion program must be an object.');
  const r=repair({objective:'carriage',...program});
  const {options,rig,repaired,movement}=r;
  const varying=repaired?.some(row=>row.payload!==repaired[0].payload);
  const reason=r.diagnosis?.reason ?? (varying?'payloadChange':options.sole===0?'point':movement.outcome!=='ok'?movement.outcome:null);
  const result={program:options,experiment:{kick,substeps},rig,fps:r.fps,reference:repaired?.map(row=>row.pose)??null,
    reason,reserveMm:0,feedback:null};
  if (compare) {
    result.experiment={kick,substeps,start,stop};
    result.guarded=result.preflight=null;
  } else result.baseline=result.direct=null;
  return {r,result};
}

export async function execute(program,experiment,compare) {
  const {r,result}=prepare(program,experiment,compare);
  if (result.reason) return result;
  const {options,rig,repaired}=r,{substeps,kick}=result.experiment;
  const path=plan(r);
  const mj=await getEngine();
  result.engine=mj.mj_versionString();
  result.reserveMm=path.bias ? 1000*Math.max(...path.bias.map(Math.abs)) : 0;
  const model=mj.MjModel.from_xml_string(modelXML(rig,{...options,payload:repaired[0].payload},substeps));
  try {
    if (compare) {
      // The dry run always has zero disturbance, independent of the test.
      const preview=simulate(mj,model,path,{substeps,kick:0},'feedback',true,compare.withReserve);
      result.preflight=preview.metrics;
      const accepted=preview.metrics.strictPass;
      result.guarded=accepted && !kick ? preview : simulate(mj,model,path,result.experiment,
        'feedback',true,accepted ? compare.withReserve : compare.limiter);
      result.feedback=simulate(mj,model,path,result.experiment,'feedback',true);
    } else {
      result.baseline=simulate(mj,model,path,result.experiment,'baseline');
      result.direct=simulate(mj,model,{...path,ff:path.raw,bias:null},result.experiment,'direct');
      result.feedback=simulate(mj,model,path,result.experiment,'feedback');
    }
  } finally { model.delete(); }
  return result;
}
