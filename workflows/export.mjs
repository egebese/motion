import {readFileSync, writeFileSync} from 'node:fs';
import {run, trace} from '../studies/03-repair/study.mjs';

const [file, input] = process.argv.slice(2);
if (!file || process.argv.length > 4) throw new Error('Usage: node workflows/export.mjs output.json [program.json]');
const result = run(input ? JSON.parse(readFileSync(input,'utf8')) : {});
const wire = trace(result);
writeFileSync(file, JSON.stringify(wire) + '\n', {flag:'wx'});
const status=wire.movement?.outcome ?? wire.status;
console.log({file,status,frames:wire.frames.length,diagnosis:wire.diagnosis,stats:result.stats});
if (!result.repaired) process.exitCode = 2;
else if (status!=='ok') process.exitCode = 3;
