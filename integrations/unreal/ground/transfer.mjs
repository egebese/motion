// Two isolated UE processes: author, then load the packages from disk and remeasure.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync} from 'node:fs';
import {dirname, isAbsolute, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const project = dirname(here);
const editor = process.env.UE_EDITOR ?? '/Users/Shared/Epic Games/UE_5.9/Engine/Binaries/Mac/UnrealEditor-Cmd';

function launch(stage, source, solved, run, env) {
  const log = join(run, `${stage}.log`);
  const report = join(run, `${stage}.json`);
  const child = spawnSync(editor, [join(project, 'MotionTransfer.uproject'), '-run=pythonscript',
    `-script=${join(here, 'motion_ground.py')}`, '-unattended', '-nullrhi', '-nosound', '-nop4',
    '-nosplash', '-NoLiveCoding', '-NoShaderCompile', '-corelimit=2', '-corelimitphysical=2',
    '-DDC=MotionTransfer', `-UserDir=${join(project, 'Saved', 'User')}`, `-abslog=${log}`], {
    cwd:project, stdio:['ignore', 'inherit', 'inherit'],
    env:{...env, TMPDIR:run+'/', MG_STAGE:stage, MG_REPORT:report, MG_SOURCE:source, MG_SOLVED:solved},
  });
  if (child.error) throw child.error;
  assert(child.status === 0, `UE ${stage} exited ${child.signal ?? child.status}; see ${log}`);
  const measured = JSON.parse(readFileSync(report, 'utf8'));
  assert(measured.stage === stage && measured.fixtureSha256 === env.MG_DIGEST, `Wrong ${stage} report`);
  return measured;
}

function main(args) {
  const [flag, source, solved] = args;
  assert(!args.length || (args.length === 3 && flag === '--verify' && source !== solved &&
    [source, solved].every(path => /^\/Game\/\w+$/.test(path))),
    'Usage: node integrations/unreal/ground/transfer.mjs [--verify /Game/MotionGroundSource /Game/MotionGroundSolved]');
  const {MG_LIB, MG_FIXTURE, MG_REPORT} = process.env;
  assert(MG_LIB && isAbsolute(MG_LIB) && MG_FIXTURE && MG_REPORT,
    'Set MG_LIB (absolute path), MG_FIXTURE (JSON path) and MG_REPORT (output path)');
  const output = resolve(MG_REPORT);
  const lib = realpathSync(MG_LIB), fixture = realpathSync(MG_FIXTURE);
  assert(output !== lib && output !== fixture, 'Output must not replace an input');
  const raw = readFileSync(fixture);
  const {fps, frames, chains, looped, blend, maxRoot, maxLimb, rows} = JSON.parse(raw);
  assert(fps === 60 && chains === 2 && Number.isInteger(frames) && frames >= 2 && frames <= 8192 &&
    [0,1].includes(looped) && Number.isInteger(blend) && blend >= 0 && blend <= 120 &&
    Number.isFinite(maxRoot) && maxRoot >= 0 && maxRoot <= 1 &&
    Number.isFinite(maxLimb) && maxLimb >= 0 && maxLimb <= 2 &&
    Array.isArray(rows) && rows.length === frames*chains*32 && rows.every(Number.isFinite),
    'Expected two complete ABI 1 chains per 60 Hz frame with valid solve options');
  for (const dir of ['Content', 'Saved', 'DerivedDataCache']) mkdirSync(join(project, dir), {recursive:true});
  mkdirSync(dirname(output), {recursive:true});
  const run = mkdtempSync(join(project, 'Saved', 'Ground-'));
  const env = {...process.env, MG_LIB:lib, MG_FIXTURE:fixture, MG_DIGEST:createHash('sha256').update(raw).digest('hex')};
  console.log(`UE logs: ${run}`);
  const created = flag ? null : launch('author', '', '', run, env);
  const measured = launch('reload', source ?? created.source.asset, solved ?? created.corrected.asset, run, env);
  const json = JSON.stringify(measured, null, 2) + '\n';
  writeFileSync(output, json);
  console.log(json);
}

try {
  main(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
