import {once} from 'node:events';
import {lstatSync, realpathSync} from 'node:fs';
import {join} from 'node:path';
import {createInterface} from 'node:readline';
import {execute} from './commands.mjs';

const versions = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const file = {type: 'string', description: 'Local .glb path relative to the configured root. Use / between directories; no links or .. components.'};
const issue = {
  type: 'object', additionalProperties: false, required: ['side', 'start', 'end'],
  properties: {
    side: {type: 'string', enum: ['left', 'right'], description: 'Character side, not screen side.'},
    start: {type: 'number', minimum: 0, description: 'Start in seconds from clip start.'},
    end: {type: 'number', exclusiveMinimum: 0, description: 'End in seconds, after start.'},
    marker: {type: 'string', enum: ['toe', 'heel', 'ankle']}
  }
};
const common = {
  input: file,
  clip: {oneOf: [{type: 'string', minLength: 1}, {type: 'integer', minimum: 0}], description: 'Clip name or zero-based index. Omit for all clips.'},
  speed: {type: 'number', description: 'Gameplay travel along +Z in metres per second, not a playback multiplier.'},
  looped: {type: 'boolean', description: 'Override loop detection.'},
  floor: {type: 'number', description: 'Ground height in metres (Y up).'},
  issues: {type: 'array', items: issue, minItems: 1, maxItems: 128,
    description: 'Known foot contacts on one clip, in seconds. Do not overlap intervals on the same side. Omit for automatic detection.'}
};
const outputSchema = {
  type: 'object', required: ['clips'], properties: {
    units: {type: 'object'},
    clips: {type: 'array', items: {type: 'object', required: ['status', 'issues', 'reasons', 'before', 'after'], properties: {
      status: {type: 'string', enum: ['inspected', 'repaired', 'unchanged', 'refused', 'compared']},
      issues: {type: 'array', items: {type: 'object'}},
      reasons: {type: 'array', items: {type: 'string'}},
      before: {type: ['object', 'null'], description: 'Original playback metrics, if measurable.'},
      after: {type: ['object', 'null'], description: 'Saved or compared playback metrics, if measured.'}
    }}}
  }
};

function tool(command, description, extra = {}) {
  return {
    name: `motion_${command}`, description,
    inputSchema: {type: 'object', additionalProperties: false, properties: {...common, ...extra}, required: ['input', ...Object.keys(extra)]},
    outputSchema,
    annotations: {readOnlyHint: command !== 'fix', destructiveHint: false, openWorldHint: false}
  };
}
const tools = [
  tool('inspect', 'Inspect foot slide and support in an animated GLB without writing files.'),
  tool('fix', 'Repair foot slide into a new GLB. Check each clip status and reasons before using the result.', {output: {...file, description: `New file only, in an existing directory. ${file.description}`}}),
  tool('compare', 'Compare the original input to another GLB on the same playback conditions, without writing files.', {other: file})
];

// Check each component, including links pointing back into the workspace and
// dangling output links. execute also creates the final file exclusively.
function glb(root, path, output = false) {
  if (typeof path !== 'string' || !/\.glb$/i.test(path) || /[\\:\0]/.test(path)) throw Error(file.description);
  const parts = path.split('/');
  if (parts.includes('') || parts.includes('..')) throw Error(file.description);
  let current = root;
  for (const [index, part] of parts.entries()) {
    current = join(current, part);
    const stat = lstatSync(current, {throwIfNoEntry: false});
    if (stat?.isSymbolicLink()) throw Error('Symbolic links are not allowed.');
    if (index < parts.length - 1) {
      if (!stat?.isDirectory()) throw Error('Expected an existing directory.');
    } else if (output) {
      if (stat) throw Error('Output already exists. Choose a new file.');
    } else if (!stat?.isFile()) throw Error('Expected an existing GLB file.');
  }
  return current;
}

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
function checkKeys(value, schema) {
  if (!object(value)) throw Error('Expected an object.');
  for (const key of schema.required) if (!Object.hasOwn(value, key)) throw Error(`Missing ${key}.`);
  for (const key of Object.keys(value)) if (!Object.hasOwn(schema.properties, key)) throw Error(`Unexpected argument: ${key}.`);
}

function options(root, tool, args) {
  checkKeys(args, tool.inputSchema);
  const {clip, speed, floor, looped, issues} = args;
  if (clip !== undefined && !(typeof clip === 'string' && clip.length || Number.isSafeInteger(clip) && clip >= 0)) throw Error(common.clip.description);
  if (speed !== undefined && !Number.isFinite(speed)) throw Error(common.speed.description);
  if (floor !== undefined && !Number.isFinite(floor)) throw Error(common.floor.description);
  if (looped !== undefined && typeof looped !== 'boolean') throw Error('looped must be a boolean.');
  if (issues !== undefined) {
    if (!Array.isArray(issues) || issues.length < common.issues.minItems || issues.length > common.issues.maxItems) throw Error('Expected 1–128 contact intervals.');
    for (const item of issues) {
      checkKeys(item, issue);
      const {side, start, end, marker} = item;
      if (!issue.properties.side.enum.includes(side)) throw Error('side must be left or right.');
      if (!Number.isFinite(start) || start < 0 || !Number.isFinite(end) || end <= start) throw Error('Expected 0 <= start < end in seconds.');
      if (marker !== undefined && !issue.properties.marker.enum.includes(marker)) throw Error('marker must be toe, heel or ankle.');
    }
  }
  if (!lstatSync(root).isDirectory()) throw Error('Workspace is no longer a directory.');
  const request = {...args, command: tool.name.slice('motion_'.length), input: glb(root, args.input)};
  if (request.command === 'compare') request.other = glb(root, args.other);
  if (request.command === 'fix') request.output = glb(root, args.output, true);
  return request;
}

const failure = (id, code, message) => ({jsonrpc: '2.0', id, error: {code, message}});
const text = value => [{type: 'text', text: value}];

export async function serve(root) {
  if (!root || !lstatSync(root).isDirectory()) throw Error('MCP requires a directory root, not a link.');
  root = realpathSync.native(root);
  let initialized = false;
  async function handle(line) {
    let message;
    try { message = JSON.parse(line); } catch { return failure(null, -32700, 'Parse error'); }
    if (!object(message) || message.jsonrpc !== '2.0' || typeof message.method !== 'string') return failure(null, -32600, 'Invalid request');
    const {id, method, params = {}} = message;
    if (id === undefined) return; // Notifications, including notifications/initialized, never invoke tools.
    if (typeof id !== 'string' && !Number.isSafeInteger(id)) return failure(null, -32600, 'Invalid request id');
    if (!object(params)) return failure(id, -32602, 'Invalid params');
    const reply = result => ({jsonrpc: '2.0', id, result});
    if (method === 'ping') return reply({});
    if (method === 'initialize') {
      if (initialized) return failure(id, -32600, 'Already initialized');
      if (typeof params.protocolVersion !== 'string') return failure(id, -32602, 'Expected protocolVersion');
      initialized = true;
      return reply({
        protocolVersion: versions.includes(params.protocolVersion) ? params.protocolVersion : versions[0],
        capabilities: {tools: {}}, serverInfo: {name: 'motion-ground-mcp', version: '1.0.0'}
      });
    }
    if (!initialized) return failure(id, -32002, 'Initialize first');
    if (method === 'tools/list') return reply({tools});
    if (method !== 'tools/call') return failure(id, -32601, 'Method not found');
    const selected = tools.find(tool => tool.name === params.name);
    if (!selected) return failure(id, -32602, 'Unknown tool');
    try {
      const report = await execute(options(root, selected, params.arguments));
      return reply({content: text(JSON.stringify(report)), structuredContent: report});
    } catch (error) {
      return reply({isError: true, content: text(error.message)});
    }
  }

  // Serialize calls so a comparison can immediately follow a bake in one stream.
  const input = createInterface({input: process.stdin, crlfDelay: Infinity});
  for await (const line of input) {
    const response = await handle(line);
    if (response && !process.stdout.write(JSON.stringify(response) + '\n')) await once(process.stdout, 'drain');
  }
}
