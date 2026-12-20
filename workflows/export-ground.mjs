// node workflows/export-ground.mjs caution 1 exports/ground/caution.glb
import {readFileSync,writeFileSync} from 'node:fs';
import {loadRig} from '../ground/node.mjs';
import {moves} from '../ground/catalog.mjs';
import {prepare} from '../ground/evaluate.mjs';
import {exportPair} from '../ground/export.mjs';
const [id,factor='1',out]=process.argv.slice(2);
if(id==='--list') console.table(moves.map(({id,title,genre})=>({id,title,genre})));
else {
  const move=moves.find(m=>m.id===id),travelFactor=Number(factor);
  if(!move||!Number.isFinite(travelFactor)||!out?.endsWith('.glb')) throw Error('Expected <id> <travel-factor> <new-path.glb> or --list');
  const {asset,repair}=await loadRig();
  const take=prepare(asset,move,repair,{travelFactor,automatic:process.argv.includes('--auto')});
  const b=readFileSync(new URL('../studies/11-escort/gauge.glb',import.meta.url));
  writeFileSync(out,exportPair(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),take),{flag:'wx'});
  console.log(out,take.metrics);
}
