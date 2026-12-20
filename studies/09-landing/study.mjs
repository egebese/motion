import {getEngine} from '../05-forward/study.mjs';
import {limits} from '../02-load/statics.mjs';
import {applyLoad} from '../05-forward/drive.mjs';
import {modelXML,poseFromState} from '../05-forward/model.mjs';
import {controller,initial,rig} from './controller.mjs';

const deg=180/Math.PI,fps=60;
const legCap=[limits.hip,limits.knee,limits.ankle];
export const gates=Object.freeze({driftMm:10,penetrationMm:3,clearanceMm:20,airMs:100,stepMm:80,
  dwellMs:500,speedMps:.02,positionMm:10,pitchDeg:5,angleExcessDeg:1,minShare:.02,lossMs:10,
  utilization:1,landingSpeedMps:.25,jointSpeedRad:.1,footSpeedMps:.02});
export const examples=[['rescue',120],['small',60],['overload',300],['back',-160],['quiet',0]]
  .map(([id,kick])=>({id,kick,substeps:16}));

function drift(leg,origin) {
  return 1000*Math.max(Math.abs(leg.x-origin.x),Math.abs(leg.heel-origin.heel),Math.abs(leg.toe-origin.toe));
}

function simulate(mj,model,data,buffers,o,allowStep) {
  const {substeps,cap,sole}=o,hz=fps*substeps,steps=3*hz;
  const q=data.qpos,v=data.qvel,s=data.sensordata,com=data.subtree_com;
  const command=data.qfrc_applied,reaction=data.qfrc_constraint;
  const mass=model.body_subtreemass[1];
  const frames=[],impulse={mass,contact:[0,0],kick:0,weight:0,sensorErrorN:0};
  const metrics={decision:null,unweight:null,liftoff:null,landing:null,recoveryTime:null,excursion:null,
    peakSpeed:0,peakUtilization:0,saturatedSteps:0,peakEstimateN:0,driftMm:0,stanceDriftMm:0,stanceSlipMm:0,
    penetrationMm:0,angleExcessDeg:0,pitchDeg:0,stepMm:0,clearanceMm:0,airMs:0,dwellMs:0,
    longestLossMs:0,reason:null,firstFailure:null};
  const base={x:0,heel:-sole/3,toe:2*sole/3};
  let anchor=base,dwellStart=null,origin,oldLoss=0,newLoss=0;
  // Sole initialization of the floating system. Both trials start at rest.
  q.set(initial);
  const control=controller(mj,model,data,buffers,hz,sole,cap,allowStep);
  const {rear,front}=control;
  // The solve produces forces for q(k) but advances q to k+1. Retain the
  // nine pre-step coordinates for an exact, possibly off-grid stop frame.
  const measured=new Float64Array(9);
  const velStage=mj.mjtStage.mjSTAGE_VEL.value;
  for (let k=0;k<=steps;k++) {
    const t=k/hz,lastReaction=reaction[0];
    mj.mj_step1(model,data);
    control.drive(t,lastReaction,metrics.landing);
    if (!k) origin=com[3];
    metrics.decision=control.decision;
    metrics.peakEstimateN=Math.max(metrics.peakEstimateN,Math.abs(control.estimate));
    let utilization=0,angleExcessDeg=0,jointSpeed=Math.abs(v[2]);
    for (let j=3;j<9;j++) {
      utilization=Math.max(utilization,Math.abs(command[j])/cap[j-3]);
      jointSpeed=Math.max(jointSpeed,Math.abs(v[j]));
    }
    for (let j=4;j<9;j+=3) angleExcessDeg=Math.max(angleExcessDeg,rig.kneeMin+q[j]*deg,
      -q[j]*deg-rig.kneeMax,Math.abs(q[j+1])*deg-o.ankleRange);
    const pitchDeg=Math.abs(q[2])*deg,penetrationMm=1000*Math.max(0,-rear.gap,-front.gap);
    const rearSpeed=Math.hypot(rear.vx,rear.vy),frontSpeed=Math.hypot(front.vx,front.vy);
    measured.set(q);
    // Install the real force only after this tick's six motor decisions.
    const kickN=k>=o.start*substeps && k<o.stop*substeps ? o.kick : 0;
    applyLoad(command,q,false,kickN);
    if (k===steps) mj.mj_forwardSkip(model,data,velStage,0);
    else mj.mj_step2(model,data);
    const total=s[0]+s[1],speed=Math.hypot(s[2],s[3]);
    if (!Number.isFinite(total+speed+utilization+q[0]+q[1]) || Math.abs(data.time-Math.min(k+1,steps)/hz)>1e-8)
      throw new Error(`MuJoCo: sayısal kararsızlık veya yeniden başlatma, adım ${k}.`);
    impulse.sensorErrorN=Math.max(impulse.sensorErrorN,Math.abs(total-reaction[1]));
    metrics.peakSpeed=Math.max(metrics.peakSpeed,speed);
    metrics.peakUtilization=Math.max(metrics.peakUtilization,utilization);
    metrics.penetrationMm=Math.max(metrics.penetrationMm,penetrationMm);
    metrics.angleExcessDeg=Math.max(metrics.angleExcessDeg,angleExcessDeg);
    metrics.pitchDeg=Math.max(metrics.pitchDeg,pitchDeg);
    if (k>o.start*substeps && metrics.decision===null &&
        (Math.abs(s[2])>gates.speedMps || 1000*Math.abs(com[3]-origin)>gates.positionMm))
      metrics.excursion??=t;

    // First positive reaction after actual separation is the landing; no
    // retry, and no counting the commanded endpoint as a measured contact.
    if (metrics.decision!==null && !metrics.landing) {
      if (s[1]===0) metrics.unweight??=t;
      if (s[1]===0 && front.gap>0) {
        metrics.liftoff??=t;
        metrics.clearanceMm=Math.max(metrics.clearanceMm,1000*front.gap);
        metrics.airMs=(t-metrics.liftoff)*1000;
      } else if (metrics.liftoff!==null) {
        if (s[1]>0 && front.gap<=0) {
          metrics.landing={t,x:front.x,speed:frontSpeed};
          metrics.stepMm=1000*Math.abs(front.x);
          anchor={x:front.x,heel:front.heel,toe:front.toe};
          if (frontSpeed>gates.landingSpeedMps) metrics.reason='impact';
          else if (metrics.stepMm<gates.stepMm || front.x*control.target<=0) metrics.reason='shortStep';
          else if (metrics.clearanceMm<gates.clearanceMm || metrics.airMs<gates.airMs) metrics.reason='lowStep';
        } else metrics.reason='contact';
      }
    }
    const phase=metrics.landing?'stance':metrics.liftoff!==null?'swing':metrics.decision!==null?'unload':'fixed';
    const stanceDrift=drift(rear,base);
    const driftMm=Math.max(stanceDrift,phase==='swing'?0:drift(front,anchor));
    metrics.driftMm=Math.max(metrics.driftMm,driftMm);
    metrics.stanceDriftMm=Math.max(metrics.stanceDriftMm,stanceDrift);
    const minimum=gates.minShare*Math.max(total,mass*9.81);
    const rearLoaded=s[0]>=minimum,frontLoaded=s[1]>=minimum;
    oldLoss=k && !rearLoaded ? oldLoss+1 : 0;
    newLoss=k && (phase==='fixed'||phase==='stance') && !frontLoaded ? newLoss+1 : 0;
    metrics.longestLossMs=Math.max(metrics.longestLossMs,1000*Math.max(oldLoss,newLoss)/hz);
    if (utilization>gates.utilization) metrics.reason='torque';
    else if (penetrationMm>gates.penetrationMm) metrics.reason='penetration';
    else if (driftMm>gates.driftMm || metrics.stanceSlipMm>gates.driftMm) metrics.reason='slip';
    else if (pitchDeg>gates.pitchDeg) metrics.reason='pitch';
    else if (angleExcessDeg>gates.angleExcessDeg) metrics.reason='joint';
    else if (metrics.longestLossMs>gates.lossMs) metrics.reason='contact';

    const goal=origin+.45*(metrics.landing?.x??0);
    const settled=(phase==='fixed'||phase==='stance') && rearLoaded && frontLoaded &&
      Math.abs(com[3]-goal)*1000<=gates.positionMm && speed<=gates.speedMps &&
      jointSpeed<=gates.jointSpeedRad && Math.max(rearSpeed,frontSpeed)<=gates.footSpeedMps;
    if (settled) dwellStart??=k;
    else dwellStart=null;
    metrics.dwellMs=dwellStart===null?0:1000*(k-dwellStart)/hz;
    if (k===steps && !metrics.reason) {
      if (metrics.decision!==null && !metrics.landing) metrics.reason='noLanding';
      else if (metrics.decision!==null && metrics.excursion===null) metrics.reason='noExcursion';
      else if (metrics.dwellMs<gates.dwellMs) metrics.reason='noDwell';
    }
    if (metrics.reason) metrics.firstFailure=t;
    if (k%substeps===0 || metrics.reason) frames.push({t,phase,target:control.target,pose:poseFromState(measured,rig,false),
      normal:[s[0],s[1]],com:[com[3],com[4]],comVelocity:[s[2],s[3]],kickN,torques:Array.from(command.subarray(3)),
      utilization,gapMm:[1000*rear.gap,1000*front.gap],driftMm,penetrationMm,goal,settled});
    if (metrics.reason || k===steps) break;
    if (utilization===1) metrics.saturatedSteps++;
    // Tangential speed of the rigid foot at plate height (y = 0) is
    // independent of x, so coincident heel/toe loads count only once.
    if (s[0]>0) metrics.stanceSlipMm+=1000*Math.abs(rear.vx+rear.spin*rear.y)/hz;
    impulse.contact[0]+=reaction[0]/hz;
    impulse.contact[1]+=reaction[1]/hz;
    impulse.kick+=kickN/hz;
  }
  const end=frames.at(-1);
  impulse.weight=-mass*9.81*end.t;
  impulse.residualNs=Math.hypot(mass*end.comVelocity[0]-impulse.contact[0]-impulse.kick,
    mass*end.comVelocity[1]-impulse.contact[1]-impulse.weight);
  metrics.pass=metrics.reason===null;
  metrics.status=!metrics.pass?'fail':metrics.excursion===null?'hold':'recovered';
  if (metrics.status==='recovered') metrics.recoveryTime=dwellStart/hz;
  return {frames,metrics,impulse,target:control.target};
}

export async function run(settings={}) {
  if (!settings || typeof settings!=='object' || Array.isArray(settings)) throw new TypeError('Deney koşulları bir nesne olmalı.');
  const {kick=120,substeps=16,sole=.12}=settings;
  if (!Number.isFinite(kick) || Math.abs(kick)>300 || ![8,16,32].includes(substeps) || ![.12,.24].includes(sole) ||
      Object.keys(settings).some(k=>!['kick','substeps','sole'].includes(k))) throw new RangeError('Geçersiz kuvvet, taban veya alt adım.');
  const options={kick,substeps,start:30,stop:36,kickHeight:.36,mass:75,mu:.55,sole,ankleRange:60,
    payload:0,offset:0,rise:0,stance:[0,0],cap:[...legCap,...legCap]};
  const mj=await getEngine();
  const model=mj.MjModel.from_xml_string(modelXML(rig,options,substeps));
  const buffers=Array.from({length:3},()=>new mj.DoubleBuffer(model.nv));
  function trial(step) {
    const data=new mj.MjData(model);
    try { return simulate(mj,model,data,buffers,options,step); }
    finally { data.delete(); }
  }
  try { return {engine:mj.mj_versionString(),options,rig,fps,hold:trial(false),step:trial(true)}; }
  finally {
    for (const buffer of buffers) buffer.delete();
    model.delete();
  }
}
