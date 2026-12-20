// Program documents are declarative data, never executable source.
import {resolve, schedule} from './program.mjs';

export function validated(program) {
  const options = resolve(program);
  schedule(options, 121);
  return options;
}
const storeKey = 'motion.study03.programs';
const maxBytes = 2 * 1024 * 1024;

// Each example is a partial program; omitted fields keep the study defaults.
// Labels describe the request, never the outcome: the solver decides that.
export const examples = [
  {key: 'default', name: 'Default · Study 02 counterexample', program: {}},
  {key: 'shove', name: 'Shove · +60 N over frames 45–75',
    program: {events: [{from: 45, to: 75, push: 60}]}},
  {key: 'carry', name: 'Pickup · 12 kg from frame 40 on',
    program: {offset: .24, events: [{from: 40, to: 120, payload: 12}]}},
  {key: 'mixed', name: 'Reverse push, then load · two events',
    program: {events: [{from: 0, to: 50, push: -100}, {from: 60, to: 120, push: 20, payload: 8}]}},
  {key: 'tight', name: 'Tight margin · 1% L, finest grid', program: {budget: .01, step: .00125}},
  {key: 'own', name: 'Independent starting path', program: {mode: 'independent'}},
  {key: 'motion', name: 'Accelerated motion · default program', program: {objective: 'motion'}},
  {key: 'carriage', name: 'Sliding body · default program, separate anatomy', program: {objective: 'carriage'}},
];

const inline = record => Array.isArray(record) || !record || typeof record !== 'object' ? JSON.stringify(record)
  : `{${Object.entries(record).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(', ')}}`;

// One field per line; an event or a body stays on a single readable line.
export function format(program) {
  const lines = Object.entries(program).map(([key, value]) => {
    const name = `  ${JSON.stringify(key)}: `;
    if (!Array.isArray(value) || !value.length) return name + JSON.stringify(value);
    return `${name}[\n${value.map(item => '    ' + inline(item)).join(',\n')}\n  ]`;
  });
  return `{\n${lines.join(',\n')}\n}`;
}

// Accepts a program document or an exported trace, whose `program` is reopened.
export function parse(text) {
  let data;
  try { data = JSON.parse(text); }
  catch (err) {
    if (!(err instanceof SyntaxError)) throw err;
    throw new Error('Could not read the JSON. Check the quotes, commas and brackets.');
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('The program must be a JSON object.');
  if (data.format === 'motion.trace/1' || data.format === 'motion.carriage/1') {
    if (!data.program || typeof data.program !== 'object') throw new Error('This trace file contains no program.');
    return {program: data.program, source: 'trace'};
  }
  return {program: data, source: 'program'};
}

export async function readFile(file) {
  if (file.size > maxBytes) throw new Error('The file exceeds the 2 MB limit.');
  return {...parse(await file.text()), file: file.name};
}

export function download(name, text) {
  const link = document.createElement('a');
  link.download = name;
  link.href = URL.createObjectURL(new Blob([text], {type: 'application/json'}));
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

// localStorage may be blocked or hold foreign data; both read as an empty list.
export function saved() {
  try {
    const list = JSON.parse(localStorage.getItem(storeKey) ?? '[]');
    if (!Array.isArray(list)) return [];
    return list.filter(e => e && typeof e.name === 'string' && e.name && e.program && typeof e.program === 'object');
  } catch { return []; }
}
function write(list) {
  try { localStorage.setItem(storeKey, JSON.stringify(list)); return true; }
  catch { return false; }
}
export function store(name, program) {
  const entry = {name, saved: new Date().toISOString(), program};
  return write([entry, ...saved().filter(e => e.name !== name)]);
}
export function remove(name) {
  return write(saved().filter(e => e.name !== name));
}
export function forkName(name) {
  const taken = new Set(saved().map(e => e.name));
  const stem = name.replace(/ · fork( \d+)?$/, '').slice(0, 65);
  for (let n = 1; ; n++) {
    const candidate = `${stem} · fork${n > 1 ? ' ' + n : ''}`;
    if (!taken.has(candidate)) return candidate;
  }
}

// `?solver=motion` or `?solver=carriage` asks for an opt-in solver. It only fills
// in a program that names no objective of its own; without it the static study
// is unchanged.
export function withSolver(program, search) {
  const solver = new URLSearchParams(search).get('solver');
  if (solver === null || solver === 'static') return program;
  if (solver !== 'motion' && solver !== 'carriage') throw new Error('solver: expected static, motion or carriage.');
  return Object.hasOwn(program, 'objective') ? program : {...program, objective: solver};
}

// Replay links carry the program in the fragment; it never reaches the server.
export function fromHash(hash) {
  const fields = new URLSearchParams(hash.replace(/^#/, ''));
  const text = fields.get('program'), at = fields.get('frame');
  if (at !== null && (!/^\d{1,3}$/.test(at) || Number(at) > 120)) throw new Error('The frame must be between 0 and 120.');
  return {program: text === null ? null : parse(text).program, frame: at === null ? null : Number(at)};
}
export const toHash = (program, frame) =>
  `#program=${encodeURIComponent(JSON.stringify(program))}&frame=${frame}`;
