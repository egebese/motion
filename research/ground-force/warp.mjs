// Geometric perturbations of complete laboratory poses, never foot targets.
// This module produces observations for the native and WebAssembly trials.
import {observation} from './bench.mjs';

export function warp({delta,speed},scenario,transfer=false) {
  const {rows,options}=observation(delta,speed);
  const {frames,hz,chains}=options,T=(frames-1)/hz;
  const pathDelta=new Float64Array(2*frames);
  const curved=scenario==='turn'||scenario==='nominalTurn';
  const pivot=transfer==='pivot';
  const yaw=pivot?110*Math.PI/180:transfer?-65*Math.PI/180:Math.PI/2;
  const radius=speed*T/yaw;
  const change=scenario==='nominalTurn'?0:pivot?-.10:transfer?-.11:.12;
  // The warp rotates about lab Z=0. Only the calibrated arm may use
  // this local, pre-warp offset. Never send it in ordinary options.
  let hipZ=0;
  if(curved) for(let i=0;i<rows.length;i+=32) hipZ+=rows[i+2];
  for(let f=0;f<frames;f++) {
    const t=f/hz,u=t/T,angle=curved?yaw*u:0;
    const c=Math.cos(angle),s=Math.sin(angle);
    const x=curved?radius*s:speed*t,z=curved?radius*(1-c):0;
    if(scenario==='ramp') pathDelta[2*f]=pivot?speed*t*(-.16+.13*u):transfer?speed*t*(.09-.12*u):.12*speed*t*(u-1);
    else if(scenario==='reversal') pathDelta[2*f]=pivot?speed*(.14*t-.23*Math.max(t-.63*T,0)):transfer?
      speed*(-.10*t+.24*Math.max(t-.37*T,0)):.12*speed*Math.min(t,T-t);
    else if(curved) {pathDelta[2*f]=change*x;pathDelta[2*f+1]=change*z;}
    else throw new Error('Unknown trajectory: '+scenario);
    for(let i=32*f*chains;i<32*(f+1)*chains;i+=32) for(const k of [0,3,6,9,13]) {
      const a=rows[i+k]-speed*t,b=rows[i+k+2];
      rows[i+k]=x+c*a-s*b+pathDelta[2*f];
      rows[i+k+2]=z+s*a+c*b+pathDelta[2*f+1];
    }
  }
  return {rows,options,pathDelta,pivotOffset:curved?-hipZ/(frames*chains):undefined};
}
