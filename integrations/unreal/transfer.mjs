// Preflight before starting Unreal. No solver rerun or substitution of a fresh trajectory.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdirSync, mkdtempSync, readFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {resolve as resolveProgram, schedule} from '../../studies/03-repair/program.mjs';

const editor = '/Users/Shared/Epic Games/UE_5.9/Engine/Binaries/Mac/UnrealEditor-Cmd';
const project = dirname(fileURLToPath(import.meta.url));
const distance = ([x,y,z], [a,b,c]) => Math.hypot(x-a, y-b, z-c);

function point(v, label) {
  assert(Array.isArray(v) && v.length === 3 && v.every(Number.isFinite), `Invalid ${label}`);
  return v;
}

function validate(data) {
  assert(data?.format === 'motion.trace/1' && data.units === 'm' && data.basis === 'X-forward Y-up Z-right',
    'Expected motion.trace/1, world metres, X-forward Y-up Z-right');
  assert(data.status === 'ok' && data.diagnosis === null, `Unsuccessful trace: ${JSON.stringify(data.diagnosis)}`);
  const {rig, program, frames} = data;
  assert(data.fps === 60 && Array.isArray(frames) && frames.length === 121, 'Expected 121 samples at 60 Hz');
  assert.deepEqual(program, resolveProgram(program), 'Trace must contain the resolved Study 03 program');
  schedule(program, frames.length);
  assert.deepEqual(rig, program.bodies[program.rig], 'Rig does not match the program');
  const anchors = {rear:[0,0,-.1], front:[program.stride,program.rise,.1]};
  for (const [i, frame] of frames.entries()) {
    assert(frame?.index === i, `Bad time at ${i}`);
    assert.deepEqual(frame.contacts, ['rear','front'], `Bad contacts at ${i}`);
    const [x,y,z] = point(frame.hip, `pelvis at ${i}`);
    assert(Math.abs(z) < 1e-6, `Off-plane pelvis at ${i}`);
    for (const [side,anchor] of Object.entries(anchors)) {
      const label = `${side} at ${i}`;
      const hip = point(frame[side]?.hip, `hip ${label}`);
      const knee = point(frame[side].knee, `knee ${label}`);
      const ankle = point(frame[side].ankle, `ankle ${label}`);
      assert(distance(hip,[x,y,anchor[2]]) < 1e-6 && Math.abs(knee[2]-anchor[2]) < 1e-6 &&
        distance(ankle,anchor) < 1e-6, `Invalid plane or support: ${label}`);
      assert(Math.abs(distance(hip,knee)-rig.thigh) < 1e-6 && Math.abs(distance(knee,ankle)-rig.shin) < 1e-6,
        `Invalid link length: ${label}`);
    }
  }
}

function main(args) {
  const [file, flag, asset] = args;
  assert(args.length === 1 || (args.length === 3 && flag === '--verify' && /^\/Game\/\w+$/.test(asset)),
    'Usage: node transfer.mjs TRACE.json [--verify /Game/MotionTrace]');
  const input = resolve(file), bytes = readFileSync(input);
  validate(JSON.parse(bytes));
  for (const dir of ['Content','Saved','DerivedDataCache']) mkdirSync(join(project,dir), {recursive:true});
  const run = mkdtempSync(join(project,'Saved','Transfer-'));
  const log = join(run,'editor.log'), report = join(run,'report.json');
  const result = spawnSync(editor, [join(project,'MotionTransfer.uproject'), '-run=pythonscript',
    `-script=${join(project,'sequencer.py')}`, '-unattended', '-nullrhi', '-nosound', '-nop4', '-nosplash',
    '-DDC=MotionTransfer', `-UserDir=${join(project,'Saved','User')}`, `-abslog=${log}`], {
    cwd:project, stdio:['ignore','inherit','inherit'],
    env:{...process.env, TMPDIR:run+'/', MOTION_INPUT:input, MOTION_REPORT:report, MOTION_VERIFY:asset ?? '',
      MOTION_SHA256:createHash('sha256').update(bytes).digest('hex')},
  });
  if (result.error) throw result.error;
  assert(result.status === 0, `Unreal exited ${result.signal ?? result.status}; see ${log}`);
  console.log(readFileSync(report,'utf8'));
  console.log(`Report: ${report}`);
}

try {
  main(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
