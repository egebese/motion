import {rigs} from '../01-sharing/study.mjs';
import {padRadius} from '../05-forward/model.mjs';

export const rig=rigs[1];
const {thigh,shin}=rig;
const hipX=.01, hipY=.91;
const knee=-Math.acos((hipX**2+hipY**2-thigh**2-shin**2)/(2*thigh*shin));
const hip=Math.atan2(-hipX,hipY)-Math.atan2(shin*Math.sin(knee),thigh+shin*Math.cos(knee));
export const initial=[hipX,hipY,0,hip,knee,-hip-knee,hip,knee,-hip-knee];
const clip=(x,l,h)=>Math.max(l,Math.min(h,x));

// World-space offsets, angular rates and ankle Jacobian times velocity. The
// guard uses these same physical coordinates, never the desired swing arc.
function observe(leg,q,v,sole) {
  const {i}=leg;
  const a=q[2]+q[i], b=a+q[i+1];
  leg.foot=b+q[i+2];
  leg.u=v[2]+v[i]; leg.w=leg.u+v[i+1]; leg.spin=leg.w+v[i+2];
  leg.dx=thigh*Math.sin(a); leg.dy=-thigh*Math.cos(a);
  leg.ex=shin*Math.sin(b); leg.ey=-shin*Math.cos(b);
  leg.kx=q[0]+leg.dx; leg.ky=q[1]+leg.dy;
  leg.x=leg.kx+leg.ex; leg.y=leg.ky+leg.ey;
  leg.vx=v[0]-leg.u*leg.dy-leg.w*leg.ey;
  leg.vy=v[1]+leg.u*leg.dx+leg.w*leg.ex;
  const sin=Math.sin(leg.foot),cos=Math.cos(leg.foot),offset=sole*sin/3;
  leg.gap=leg.y+padRadius*(cos-1)+Math.min(-offset,2*offset);
  leg.heel=leg.x-sole*cos/3-padRadius*sin;
  leg.toe=leg.x+2*sole*cos/3-padRadius*sin;
}

// Desired accelerations at the swing ankle. A small negative endpoint asks
// the controller to seek the plate rather than asymptoting above it. The
// first measured new reaction, not this clock, ends the swing command.
function swing(leg,time,target) {
  const T=leg.duration,H=.04,depth=.0006,u=Math.min(1,time/T);
  const x=u**3*(10+u*(-15+6*u)),vx=30*u*u*(1-u)**2/T,ax=60*u*(1-u)*(1-2*u)/T**2;
  const y=16*u*u*(1-u)**2,vy=32*u*(1-u)*(1-2*u)/T,ay=u===1?0:32*(1-6*u*(1-u))/T**2;
  leg.ax=target*ax+3600*(target*x-leg.x)+120*(target*vx-leg.vx);
  leg.ay=H*ay+3600*(H*y-depth*x-leg.y)+120*(H*vy-depth*vx-leg.vy);
  leg.alpha=-6400*leg.foot-150*leg.spin;
}

// Invert J q̈ = a_ankle − J̇ q̇ for the two absolute rod accelerations,
// then subtract the parent's acceleration to get each relative hinge DOF.
function solveLeg(leg,acc) {
  const {i,ax,ay,u,w,dx,dy,ex,ey}=leg;
  const x=ax-acc[0]+dx*u*u+ex*w*w,y=ay-acc[1]+dy*u*u+ey*w*w;
  const det=dx*ey-ex*dy;
  const a=(ex*x+ey*y)/det,b=-(dx*x+dy*y)/det;
  acc[i]=a-acc[2]; acc[i+1]=b-a; acc[i+2]=leg.alpha-b;
}

// Subtract each allocated contact's Jᵀ f. The three root equations are
// satisfied by the modelled ground wrench, NOT written to qfrc_applied.
function motors(leg,q,wrench,offset,share,command,cap) {
  const {i,x,y,kx,ky}=leg;
  const px=x+offset,fx=share*wrench[0],fy=share*wrench[1];
  command[i]=wrench[i]+(q[0]-px)*fy-q[1]*fx;
  command[i+1]=wrench[i+1]+(kx-px)*fy-ky*fx;
  command[i+2]=wrench[i+2]+(x-px)*fy-y*fx;
  for (let j=i;j<i+3;j++) command[j]=clip(command[j],-cap[j-3],cap[j-3]);
}

export function controller(mj,model,data,buffers,hz,sole,cap,allowStep) {
  const [acc,wrench,slope]=buffers.map(b=>b.GetView());
  const q=data.qpos,v=data.qvel,bias=data.qfrc_bias,command=data.qfrc_applied;
  const sensors=data.sensordata,com=data.subtree_com,mass=model.body_subtreemass[1];
  const rear={i:3,ax:0,ay:0,alpha:0},front={i:6};
  const state={rear,front,decision:null,target:null,estimate:0,drive};
  let previousVelocity=null,observedImpulse=0,origin;

  function inertia(ax,out) {
    acc[0]=ax;
    solveLeg(rear,acc); solveLeg(front,acc);
    mj.mj_mulM(model,data,out,acc);
  }
  function moment(f) { return f[2]+q[0]*f[1]-q[1]*f[0]; }
  // In single support, eliminate the pressure coordinate via p*Fy=L.
  // This makes stance knee demand affine in the same unknown acceleration.
  function kneeTorque(f) { return f[4]+rear.kx*f[1]-moment(f)-rear.ky*f[0]; }

  function drive(t,lastReaction,landing) {
    observe(rear,q,v,sole); observe(front,q,v,sole);
    // Use only momentum change, preceding plate reaction and current state.
    if (previousVelocity===null) origin=com[3];
    const force=previousVelocity===null ? 0 : (sensors[2]-previousVelocity)*hz*mass-lastReaction;
    previousVelocity=sensors[2];
    state.estimate=Math.abs(force)>1 ? force : 0;
    observedImpulse+=state.estimate/hz;
    const capture=com[3]-origin+sensors[2]/3;
    if (allowStep && state.decision===null && Math.abs(capture)>sole*5/24 && Math.abs(observedImpulse)>.065*75) {
      state.decision=t;
      const severity=clip((Math.abs(state.estimate)-150)/150,0,1);
      state.target=Math.sign(capture)*(.17+.08*severity);
      front.duration=.32-.065*severity;
    }
    const flying=state.decision!==null && !landing;
    if (flying) swing(front,t-state.decision,state.target);
    else front.ax=front.ay=front.alpha=0;

    const ax=25*(hipX+.45*(state.target??0)-q[0])-10*v[0];
    acc[1]=625*(hipY-q[1])-50*v[1]; acc[2]=-900*q[2]-60*v[2];
    // M q̈ + bias − estimated external load is affine in the horizontal
    // acceleration. Evaluate twice on the same mass matrix (no rollouts).
    inertia(ax,wrench); inertia(ax+1,slope);
    for (let j=0;j<9;j++) {
      slope[j]-=wrench[j];
      wrench[j]+=bias[j];
    }
    wrench[0]-=state.estimate;
    wrench[2]+=.36*Math.cos(q[2])*state.estimate;

    // Limit pressure to the current support. Admit the landing foot's
    // leverage progressively, retaining load on the original stance leg.
    const upper=landing ? clip((t-landing.t)/.035,.04,.94) : flying ? 0 : .5;
    const span=front.x-rear.x;
    const heel=rear.x+Math.min(0,span)*upper-.92*sole/3;
    const toe=rear.x+Math.max(0,span)*upper+Math.min(.95*sole*2/3,(flying?85:150)/Math.max(wrench[1],1));
    const p=clip(moment(wrench)/wrench[1],heel,toe);
    let delta=(p*wrench[1]-moment(wrench))/(moment(slope)-p*slope[1]);
    if (flying) {
      // Preserve 3 N·m for the transient instead of clipping the knee
      // after the ground wrench was chosen and rolling off the heel.
      const torque=kneeTorque(wrench),k=kneeTorque(slope),limit=cap[1]-3;
      if (torque+k*delta>limit && Math.abs(k)>1e-8) delta=(limit-torque)/k;
    }
    for (let j=0;j<9;j++) wrench[j]+=delta*slope[j];
    const share=landing ? clip((p-rear.x-sole/6)/span,.04,upper) : upper;
    const offset=(flying ? moment(wrench)/wrench[1] : p)-rear.x-share*span;
    motors(rear,q,wrench,offset,1-share,command,cap);
    motors(front,q,wrench,offset,share,command,cap);
  }
  return state;
}
