#!/usr/bin/env node
import {parseArgs} from 'node:util';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {execute,save} from './commands.mjs';

const help=`motion inspect input.glb [options]
motion fix input.glb [-o output.glb] [options]
motion compare input.glb output.glb [options]
motion mcp --root directory

  --clip name|index     exact name or zero-based index; default all
  --speed m/s           requested net +Z speed; otherwise keep/infer travel
  --floor metres        horizontal ground height (default 0)
  --loop | --no-loop    force cyclic or continuous; default auto
  --issues file.json    list of {side,start,end,marker?}, in seconds, one clip
  --report file.json    also save the JSON receipt; never overwrite files

Use the same speed and clip on inspect, fix and compare. Review refused actions:
they retain source data. A completed report is not a claim that every action passed.`;

async function main() {
  const {positionals:[command,input,other,...extra],values:v}=parseArgs({allowPositionals:true,
    options:{clip:{type:'string'},output:{type:'string',short:'o'},speed:{type:'string'},floor:{type:'string'},
      loop:{type:'boolean'},'no-loop':{type:'boolean'},issues:{type:'string'},report:{type:'string'},
      root:{type:'string'},help:{type:'boolean',short:'h'}}});
  if(!command||v.help) return console.log(help);
  if(command==='mcp') {
    if(!v.root || Object.keys(v).length!==1 || input) throw Error('Expected motion mcp --root directory');
    return (await import('./mcp.mjs')).serve(resolve(v.root));
  }
  if(!input || extra.length || v.root!==undefined || v.loop&&v['no-loop']) throw Error(help);
  const number=key=>{
    if(v[key]===undefined) return;
    if(!v[key].trim() || !Number.isFinite(+v[key])) throw Error('Expected a finite --'+key);
    return Number(v[key]);
  };
  if(command==='fix') v.output??=input.replace(/\.glb$/i,'')+'.ground.glb';
  if(v.report && v.output && resolve(v.report)===resolve(v.output)) throw Error('Report and output paths must differ');
  const issues=v.issues===undefined?undefined:JSON.parse(await readFile(v.issues,'utf8'));
  const report=await execute({command,input,other,output:v.output,issues,
    clip:/^\d+$/.test(v.clip)?Number(v.clip):v.clip,speed:number('speed'),floor:number('floor'),
    looped:v['no-loop']?false:v.loop});
  const json=JSON.stringify(report,null,2)+'\n';
  if(v.report!==undefined) await save(v.report,json);
  process.stdout.write(json);
}
main().catch(error=>{process.stderr.write(JSON.stringify({error:error.message})+'\n');process.exitCode=1;});
