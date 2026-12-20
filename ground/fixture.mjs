// A portable two-foot take with a crossing stance, a side drift and bounded
// extension. Expected values come from the shipping Wasm, not the native DLL.
import {readFileSync,writeFileSync} from 'node:fs';
import {ground} from './wasm.mjs';
const repair=await ground(readFileSync(new URL('./motion_ground.wasm',import.meta.url)));
const frames=73,chains=2,config={frames,chains,looped:1,blend:7,maxRoot:.055,maxLimb:.16};
const rows=new Float64Array(frames*chains*32);
for(let f=0;f<frames;f++) for(let c=0;c<chains;c++) {
  const u=f/(frames-1),phase=(u+c/2)%1;
  const swing=Math.max(0,(phase-.58)/.42), ease=swing*swing*(3-2*swing);
  const ankle=[c?-.1:.1,.10+.13*Math.sin(swing*Math.PI)**2, .95*u+.92*(.29-phase+ease)+.016*Math.sin(u*4*Math.PI)];
  const hip=[ankle[0],.85+.015*Math.cos(4*Math.PI*u),.95*u];
  const dy=ankle[1]-hip[1], dz=ankle[2]-hip[2];
  const d=Math.hypot(dy,dz), h=Math.sqrt(.42**2-d*d/4);
  const knee=[hip[0],hip[1]+dy*.5+h*dz/d,hip[2]+dz*.5-h*dy/d];
  ankle[0]+=.009*Math.sin(2*Math.PI*u); knee[0]=hip[0]=ankle[0];
  const point=[ankle[0],ankle[1]-.1,ankle[2]+.03];
  rows.set([...hip,...knee,...ankle,...point,+(phase<=.58),...point,0],(f*chains+c)*32);
}
const solved=repair(rows,config);
writeFileSync(new URL('./fixture.json',import.meta.url),JSON.stringify({fps:60,...config,rows:[...solved]})+'\n');
