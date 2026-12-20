import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';

const cli = fileURLToPath(new URL('../ground/cli.mjs', import.meta.url));
const source = new URL('../studies/12-ground/people/hiker.glb', import.meta.url);
const request = (id, method, params) => ({jsonrpc: '2.0', id, method, params});
const call = (id, name, args) => request(id, 'tools/call', {name, arguments: args});
const handshake = [
  request(0, 'initialize', {protocolVersion: '2025-06-18', capabilities: {}, clientInfo: {name: 'test', version: '1'}}),
  request(undefined, 'notifications/initialized')
];

function workspace(t) {
  const dir = mkdtempSync(join(tmpdir(), 'motion-ground-mcp-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const root = join(dir, 'assets');
  mkdirSync(join(root, 'clips'), {recursive: true});
  copyFileSync(source, join(root, 'clips', 'Hiker walk.glb'));
  return root;
}

function run(root, ...messages) {
  const input = messages.map(m => typeof m === 'string' ? m : JSON.stringify(m)).join('\r\n') + '\r\n';
  const child = spawnSync(process.execPath, [cli, 'mcp', '--root', root], {
    cwd: join(root, '..'), input, encoding: 'utf8', timeout: 20000, maxBuffer: 16 * 1024 * 1024
  });
  assert.ifError(child.error);
  assert.equal(child.status, 0, child.stderr);
  return child.stdout.trimEnd().split('\n').map(line => {
    const reply = JSON.parse(line);
    assert.equal(reply.jsonrpc, '2.0');
    return reply;
  });
}

const input = 'clips/Hiker walk.glb';
test('stdio negotiates MCP, repairs a walk and compares the saved GLB without changing the source', t => {
  const root = workspace(t);
  const options = {input, clip: 'walk', speed: 0.6, looped: true};
  const output = 'review.glb';
  const replies = run(root, ...handshake, request('list', 'tools/list'),
    call(1, 'motion_inspect', options), call(2, 'motion_fix', {...options, output}),
    call(3, 'motion_compare', {...options, other: output}));
  assert.deepEqual(replies.map(r => r.id), [0, 'list', 1, 2, 3]);
  assert.equal(replies[0].result.protocolVersion, '2025-06-18');
  assert.ok(replies[0].result.capabilities.tools);
  const {tools} = replies[1].result;
  assert.deepEqual(tools.map(t => t.name).sort(), ['motion_compare', 'motion_fix', 'motion_inspect']);
  assert.ok(tools.find(t => t.name === 'motion_fix').inputSchema.required.includes('output'));
  const clips = replies.slice(2).map(({result}) => {
    assert.ok(!result.isError, result.content[0].text);
    assert.deepEqual(JSON.parse(result.content[0].text), result.structuredContent);
    assert.equal(result.structuredContent.clips.length, 1);
    return result.structuredContent.clips[0];
  });
  assert.deepEqual(clips.map(c => c.status), ['inspected', 'repaired', 'compared']);
  assert.ok(clips[2].before && clips[2].after);
  assert.ok(clips[2].after.peakSlideMm < clips[2].before.peakSlideMm);
  assert.equal(replies[3].result.structuredContent.outputSha256, replies[4].result.structuredContent.otherSha256);
  assert.ok(readFileSync(source).equals(readFileSync(join(root, input))));
});

test('an explicit left toe report measures just that contact, rather than the inferred windows', t => {
  const root = workspace(t);
  const issues = [{side: 'left', start: 0.15, end: 0.45, marker: 'toe'}];
  const [, {result}] = run(root, ...handshake, call(1, 'motion_inspect', {input, clip: 'walk', speed: 0.6, issues}));
  assert.ok(!result.isError, result.content[0].text);
  const [clip] = result.structuredContent.clips;
  assert.equal(clip.source, 'reported');
  assert.deepEqual(clip.before.contacts.map(({side, start, end}) => ({side, start, end})),
    [{side: 'left', start: 0.15, end: 0.45}]);
});

test('stdio confines every path, rejects unsafe options and cannot overwrite a file', t => {
  const root = workspace(t);
  const outside = join(root, '..', 'outside.glb');
  copyFileSync(source, outside);
  symlinkSync(join(root, input), join(root, 'inside.glb'));
  symlinkSync(join(root, '..'), join(root, 'link'), 'dir');
  symlinkSync(join(root, '..', 'new.glb'), join(root, 'dangling.glb'));
  writeFileSync(join(root, 'taken.glb'), 'keep me');
  const attempts = [
    call(1, 'motion_inspect', {input: '../outside.glb'}),
    call(2, 'motion_inspect', {input: join(root, input)}),
    call(3, 'motion_inspect', {input: 'inside.glb'}),
    call(4, 'motion_compare', {input, other: 'link/outside.glb'}),
    call(5, 'motion_fix', {input, output: 'link/new.glb'}),
    call(6, 'motion_fix', {input, output: 'dangling.glb'}),
    call(7, 'motion_fix', {input, output: 'taken.glb'}),
    call(8, 'motion_fix', {input, output: input}),
    call(9, 'motion_fix', {input}),
    call(10, 'motion_inspect', {input, command: 'fix', output: 'new.glb'}),
    call(11, 'motion_inspect', {input, clip: -1}),
    call(12, 'motion_fix', {input, output: 'new.glb', issues: [{side: 'left', start: 0.4, end: 0.1}]}),
    call(13, 'motion_inspect', {input: 'clips/../' + input})
  ];
  const replies = run(root, ...handshake, ...attempts).slice(1);
  assert.deepEqual(replies.map(r => r.id), attempts.map(a => a.id));
  for (const {id, result} of replies) {
    assert.equal(result.isError, true, `call ${id}`);
    assert.ok(result.content[0].text);
  }
  assert.equal(readFileSync(join(root, 'taken.glb'), 'utf8'), 'keep me');
  assert.ok(readFileSync(source).equals(readFileSync(join(root, input))));
  assert.ok(!existsSync(join(root, '..', 'new.glb')) && !existsSync(join(root, 'new.glb')));
});

test('malformed messages do not break the session and notifications never start a repair', t => {
  const root = workspace(t);
  const replies = run(root, '{', 'null', request(1, 'tools/list'), ...handshake,
    request(2, 'unknown'), call(3, 'motion_delete', {input}),
    call(undefined, 'motion_fix', {input, output: 'not-requested.glb'}), request('live', 'ping'));
  assert.deepEqual(replies.map(r => [r.id, r.error?.code]), [
    [null, -32700], [null, -32600], [1, -32002], [0, undefined], [2, -32601], [3, -32602], ['live', undefined]
  ]);
  assert.deepEqual(replies.at(-1).result, {});
  assert.ok(!existsSync(join(root, 'not-requested.glb')));
});
