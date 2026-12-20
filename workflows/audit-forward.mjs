// Audit the recorded landmarks and commands, not the controller or its state.
// Use the full substep impulse ledger, not the decimated contact readings.
import {resolve,schedule} from '../studies/03-repair/program.mjs';
import {run as transfer} from '../studies/01-sharing/study.mjs';

const sides = ['rear','front'];
const gates = {hipMm:30,driftMm:10,penetrationMm:3,pitchDeg:5,jointDeg:10,angleExcessDeg:1,railMm:10};
const errors = [...Object.keys(gates),'liftMm'];
const torqueLimits = [140,115,90];
const distance = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
const tolerance = 1e-7;

export function auditForward(result) {
  return audit(result,['baseline','direct','feedback'],45,51,false);
}

export function auditGuard(result) {
  const {start,stop}=result.experiment;
  if (!Number.isInteger(start) || !Number.isInteger(stop) || start<0 || start>=stop || stop>120) {
    throw new Error('Invalid kick interval.');
  }
  if (typeof result.preflight?.strictPass!=='boolean' || result.preflight.strictPass!==result.guarded?.metrics.posture) {
    throw new Error('Invalid posture selection.');
  }
  return audit(result,['feedback','guarded'],start,stop,true);
}

export function auditTracking(result) {
  const {start,stop}=result.experiment;
  if (!Number.isInteger(start) || !Number.isInteger(stop) || start<0 || start>=stop || stop>120) {
    throw new Error('Invalid kick interval.');
  }
  return audit(result,['guarded'],start,stop,true,true);
}

function audit(result,sources,start,stop,strict,extended=false) {
  const {reference,rig,fps,experiment:{kick,substeps}} = result;
  if (result.reason !== null || fps !== 60 || !Array.isArray(reference) || reference.length !== 121 ||
      !Number.isFinite(kick) || Math.abs(kick)>300 || ![8,16,32].includes(substeps)) {
    throw new Error('Expected a simulated 121-sample forward experiment at 60 Hz.');
  }
  const o = resolve(result.program), rail = o.objective === 'carriage';
  if (!o.objective || (!extended && !o.sole)) throw new Error('Expected a moving program with finite soles.');
  for (const [key,value] of Object.entries(o.bodies[o.rig])) {
    if (rig[key] !== value) throw new Error(`Wrong selected rig: ${key}`);
  }
  const base=extended ? transfer({stride:o.stride,rise:o.rise},o.bodies).cases[o.rig][o.mode] : null;
  const anchors = {rear:[0,0,-.1],front:[o.stride,o.rise,.1]};
  const report = {linkMm:0,hipMm:0,driftMm:0,torqueExcess:0};
  const pads = [-o.sole/3,2*o.sole/3];
  let source = 'reference', t = 0;
  function check(valid,key) {
    if (!valid) throw new Error(`${source} frame ${t}: invalid ${key}`);
  }
  function vector(v,n,key) {
    check(Array.isArray(v) && v.length === n,key);
    for (let i=0;i<n;i++) check(Number.isFinite(v[i]),key);
  }
  function record(key,value) {
    check(Number.isFinite(value) && value <= tolerance,key);
    report[key] = Math.max(report[key],value);
  }
  function geometry(pose,isReference) {
    vector(pose.hip,3,'hip');
    const [x,y,z] = pose.hip;
    check(z === 0,'hip plane');
    if (isReference) {
      const phase = .5-.32*Math.cos(Math.PI*t/fps);
      check(Math.abs(x-o.stride*phase) <= 1e-10,'reference clock');
      check(Number.isFinite(pose.height) && Math.abs(y-o.rise*phase-pose.height*(rig.thigh+rig.shin))<=1e-10,'reference height');
      check(Number.isFinite(pose.error) && Number.isFinite(pose.rateError),'reference errors');
      if (extended) {
        check(base && Math.abs(pose.height-base[t].height)<=o.budget+tolerance,'height budget');
        if (t) check(Math.abs(pose.height-reference[t-1].height)*fps<=rig.rate+tolerance,'height speed');
      }
      check(pose.pitch === undefined || pose.pitch === 0,'reference pitch');
      check(rail ? Number.isFinite(pose.carriage) && Math.abs(pose.carriage) <= .18+tolerance
        : pose.carriage === undefined || pose.carriage === 0,'reference carriage');
    } else {
      check(Number.isFinite(pose.pitch),'pitch');
      check(Number.isFinite(pose.carriage) && (rail || pose.carriage === 0),'carriage');
    }
    for (const side of sides) {
      const {hip,knee,ankle,foot,target} = pose[side], anchor = anchors[side];
      vector(hip,3,'leg hip'); vector(knee,3,'knee'); vector(ankle,3,'ankle');
      check(hip[2] === anchor[2] && knee[2] === anchor[2] && ankle[2] === anchor[2],'leg plane');
      check(Math.hypot(hip[0]-x,hip[1]-y) <= 1e-10,'hip attachment');
      record('linkMm',1000*Math.max(Math.abs(distance(hip,knee)-rig.thigh),Math.abs(distance(knee,ankle)-rig.shin)));
      if (isReference) {
        check(foot === undefined || foot === 0,'reference foot');
        check(Number.isFinite(pose[side].angle) && Number.isFinite(pose[side].error),'reference leg');
        vector(target,3,'target');
        check(distance(target,anchor) <= 1e-10,'target anchor');
        check(distance(ankle,anchor) <= 1e-8,'reference anchor');
      } else {
        check(Number.isFinite(foot),'foot');
        if (!t) check(Math.abs(foot) <= 1e-10 && distance(ankle,anchor) <= 1e-8 &&
          distance(knee,reference[0][side].knee) <= 1e-10,'initial leg');
      }
    }
  }
  for (;t<reference.length;t++) geometry(reference[t],true);

  const loads=schedule(o,reference.length);
  const expectedPush=loads.slice(0,-1).reduce((n,s)=>n+s.push,0)/fps;
  const expectedKick=(stop-start)*kick/fps;
  for (source of sources) {
    t = 0;
    const {frames,metrics:m,impulse} = result[source];
    check(Array.isArray(frames) && frames.length === reference.length,'frames');
    const mass=o.mass+loads[0].payload+(rail ? .2 : .1);
    const varying=loads.some(s=>s.payload!==loads[0].payload);
    check(impulse && (extended || !varying) && Math.abs(impulse.mass-mass)<tolerance,'physical mass');
    const finalMass=mass+loads.at(-1).payload-loads[0].payload;
    const exchange=[0,0];
    let weight=-19.62*mass,maximumMass=mass;
    if (varying) {
      check(Math.abs(impulse.finalMass-finalMass)<tolerance,'final mass');
      vector(impulse.exchange,2,'payload impulse');
      weight=0;
      let index=0;
      for (let k=0;k<loads.length;k++) {
        const active=mass+loads[k].payload-loads[0].payload;
        if (k<120) weight-=9.81*active/fps;
        maximumMass=Math.max(maximumMass,active);
        if (!k || loads[k].payload===loads[k-1].payload) continue;
        const event=impulse.transfers[index++];
        const delta=loads[k].payload-loads[k-1].payload;
        check(event?.t===k && event.delta===delta,'mass transition');
        exchange[0]+=delta*event.vx;
        exchange[1]+=delta*event.vy;
      }
      check(index===impulse.transfers.length && exchange.every((v,i)=>Math.abs(v-impulse.exchange[i])<tolerance),'mass flux');
    }
    const transferLimit=source==='feedback' || source==='guarded' ? .04*maximumMass*9.81 : 0;
    check(m.transferN>=0 && m.transferN<=transferLimit+tolerance,'transferN');
    for (const key of ['railTravelM','railSpeedMps','railAccelMps2']) {
      check(Number.isFinite(m[key]) && m[key]>=0 && (rail || m[key]===0),key);
    }
    check(Math.abs(impulse.push-expectedPush)<tolerance && Math.abs(impulse.kick-expectedKick)<tolerance &&
      Math.abs(impulse.weight-weight)<tolerance,'applied impulse');
    check(impulse.sensorErrorN>=0 && impulse.sensorErrorN<tolerance,'contact sensor sum');
    vector(impulse.contact,2,'ground impulse');
    const change=axis=>finalMass*frames.at(-1).comVelocity[axis]-mass*frames[0].comVelocity[axis]-exchange[axis];
    const residual=Math.hypot(change(0)-expectedPush-expectedKick-impulse.contact[0],
      change(1)-weight-impulse.contact[1]);
    check(Math.abs(impulse.residualNs-residual)<tolerance,'momentum residual');
    check(m.steps === 120*substeps,'steps');
    for (const key of ['lostSteps','saturatedSteps']) {
      check(Number.isInteger(m[key]) && m[key]>=0 && m[key]<=m.steps,key);
    }
    check(Number.isFinite(m.minShare) && m.minShare>=0 && m.minShare<=.5,'minShare');
    check(Number.isFinite(m.peakUtilization) && m.peakUtilization>=0 && m.peakUtilization<=1+tolerance,'peakUtilization');
    check(m.pass === true ? m.firstFailure === null : m.pass === false && Number.isInteger(m.firstFailure) &&
      m.firstFailure>=1 && m.firstFailure<=120,'firstFailure');
    for (const key of errors) check(Number.isFinite(m[key]) && m[key]>=0,key);
    // Substep maxima may exceed all samples. Validate the decision against
    // those maxima, not a reconstruction that misses short excursions.
    const loss = m.longestLossMs*fps*substeps/1000;
    check(Number.isFinite(m.longestLossMs) && Math.abs(loss-Math.round(loss))<=tolerance &&
      loss>=0 && loss<=m.lostSteps+tolerance && (loss>0)===(m.lostSteps>0) &&
      (m.minShare<.02)===(m.lostSteps>0),'longestLossMs');
    const within = Object.entries(gates).every(([key,limit]) => m[key]<=limit);
    check(m.pass === (within && m.longestLossMs<=10),'pass');
    if (strict) {
      // Reconstruct semi-implicit slider integration from the signed trace,
      // not the twice-differenced 60 Hz positions or the solver prediction.
      const {accel}=result[source], hz=fps*substeps;
      vector(accel,m.steps,'accel');
      let v=frames[0].railVelocity, u=frames[0].pose.carriage;
      let speed=Math.abs(v), travel=Math.abs(u), peak=0;
      for (let k=0;k<m.steps;k++) {
        const a=accel[k];
        v+=a/hz;
        u+=v/hz;
        peak=Math.max(peak,Math.abs(a));
        speed=Math.max(speed,Math.abs(v));
        travel=Math.max(travel,Math.abs(u));
        if ((k+1)%substeps===0) {
          t=(k+1)/substeps;
          check(Math.abs(frames[t].railVelocity-v)<tolerance,'railVelocity');
          check(Math.abs(frames[t].pose.carriage-u)<tolerance,'integrated carriage');
        }
      }
      t=0;
      check(Math.abs(speed-m.railSpeedMps)<tolerance,'railSpeedMps');
      check(Math.abs(travel-m.railTravelM)<tolerance,'railTravelM');
      check(peak===m.railAccelMps2,'railAccelMps2');
      check(m.strictPass===(m.pass && peak<=5 && m.railSpeedMps<=.75 && m.railTravelM<=.18),'strictPass');
    }
    let lost = 0, saturated = 0, lastSpeed=0, peakAccel=0;
    for (;t<frames.length;t++) {
      const row = frames[t], {pose,normal,torques,railN} = row, ref = reference[t];
      check(row.index === undefined || row.index === t,'index');
      geometry(pose,false);
      const hip = 1000*distance(pose.hip,ref.hip);
      const drift = 1000*Math.max(Math.abs(pose.rear.ankle[0]),Math.abs(pose.front.ankle[0]-o.stride));
      const pitch = Math.abs(pose.pitch)*180/Math.PI;
      const travel = 1000*Math.abs(pose.carriage-(rail ? ref.carriage : 0));
      if (!t) check(Math.max(hip,pitch,travel)<=tolerance,'initial pose');
      for (const key of errors) {
        check(Number.isFinite(row[key]) && row[key]>=0 && row[key]<=m[key]+tolerance,key);
        if (key in gates && row[key]>gates[key]) check(!m.pass && m.firstFailure<=t,'firstFailure');
      }
      record('hipMm',Math.abs(row.hipMm-hip));
      record('driftMm',Math.abs(row.driftMm-drift));
      check(Math.abs(row.pitchDeg-pitch)<=tolerance,'pitchDeg');
      check(Math.abs(row.railMm-travel)<=tolerance,'railMm');
      // Rotate both 12 mm-radius sphere centers into world space, then
      // compare their lowest points against this foot's own plate.
      let lift = 0, penetration = 0;
      for (const side of sides) {
        const {foot,ankle} = pose[side];
        const dy = ankle[1]-anchors[side][1], sin = Math.sin(foot), cos = Math.cos(foot);
        let lowest = Infinity;
        for (const x of pads) {
          const center = dy+x*sin+.012*cos;
          lowest = Math.min(lowest,1000*(center-.012));
        }
        lift = Math.max(lift,lowest);
        penetration = Math.max(penetration,-lowest);
      }
      check(Math.abs(row.liftMm-lift)<=tolerance,'liftMm');
      check(Math.abs(row.penetrationMm-penetration)<=tolerance,'penetrationMm');
      check(row.kickN === (t>=start && t<stop ? kick : 0),'kickN');
      vector(normal,2,'normal');
      vector(row.comVelocity,2,'comVelocity');
      check(Math.abs(row.transferN)<=(t===120 ? transferLimit : m.transferN)+tolerance &&
        (t>0 || !row.transferN),'transferN');
      check(Math.abs(pose.carriage)<=m.railTravelM+tolerance,'railTravelM');
      if (t) {
        const speed=(pose.carriage-frames[t-1].pose.carriage)*fps;
        if (t>1) peakAccel=Math.max(peakAccel,fps*Math.abs(speed-lastSpeed));
        lastSpeed=speed;
      }
      check(normal[0]>=0 && normal[1]>=0,'normal');
      if (t) {
        const total = normal[0]+normal[1];
        const share = total ? Math.min(...normal)/total : 0;
        check(m.minShare<=share+tolerance,'minShare');
        if (share<.02) lost++;
      }
      vector(torques,6,'torques');
      check(Number.isFinite(railN) && (rail ? Math.abs(railN)<=450+tolerance : railN===0),'railN');
      let jointUsage = 0;
      for (let i=0;i<6;i++) {
        const cap = torqueLimits[i%3]*o.strength;
        record('torqueExcess',Math.abs(torques[i])-cap);
        jointUsage = Math.max(jointUsage,Math.abs(torques[i])/cap);
      }
      const usage = Math.max(jointUsage,Math.abs(railN)/450);
      // At the common starting position and velocity the PD-only trial
      // cannot apply a feedforward torque, even under a prescribed push.
      if (!t && source==='baseline') check(usage<=tolerance,'initial PD command');
      // The terminal command is recorded but not applied.
      if (t<120) {
        check(usage<=m.peakUtilization+tolerance,'peakUtilization');
        // Rail readback subtracts the applied push; cancellation can round
        // a near-limit value onto the cap. Count only definite saturations.
        if (jointUsage>=1) saturated++;
      }
    }
    check(Math.abs(peakAccel-m.railSampleAccelMps2)<tolerance,'railSampleAccelMps2');
    check(lost<=m.lostSteps,'lostSteps');
    check(saturated<=m.saturatedSteps && (m.saturatedSteps>0)===(m.peakUtilization>=1),'saturatedSteps');
  }
  return report;
}
