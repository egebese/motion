// Reproduce the study copy from the pinned Khronos GLB. The motion, weights,
// bind matrices and mesh are unchanged. Do not redistribute the source texture.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync, writeFileSync} from 'node:fs';
import {appendAnimation} from '../ground/export.mjs';

const input = process.argv[2];
if (!input) throw Error('Usage: node workflows/ground-walker.mjs /path/to/CesiumMan.glb (see ground/FIELD.md)');
const data = readFileSync(input);
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
assert.equal(hash(data), 'b7001eaeea8254bd44773bcd247e78696d94169388fbb2a1800fc69434e777d9');
const chunk = 20 + data.readUInt32LE(12);
const original = JSON.parse(data.toString('utf8', 20, chunk));
const last = original.bufferViews.length - 1;
assert.equal(original.images.length, 1);
assert.equal(original.images[0].bufferView, last);
const {byteOffset, byteLength} = original.bufferViews[last];
assert.equal(byteOffset + ((byteLength + 3) & ~3), data.readUInt32LE(chunk));
assert(original.bufferViews.slice(0, last).every(v => (v.byteOffset ?? 0) + v.byteLength <= byteOffset));
assert(original.accessors.every(a => a.bufferView < last));
// Omit the JPEG bytes, not just the reference to them. appendAnimation writes
// fresh GLB chunk headers and copies the original binary prefix verbatim.
data.writeUInt32LE(byteOffset, chunk);
const {doc, finish} = appendAnimation(data.buffer.slice(data.byteOffset, data.byteOffset + chunk + 8 + byteOffset));
doc.bufferViews.pop();
delete doc.images;
delete doc.textures;
delete doc.samplers;
doc.materials = [{name: 'Slate', pbrMetallicRoughness: {baseColorFactor: [0.20, 0.39, 0.56, 1], metallicFactor: 0, roughnessFactor: 0.71}}];
const credit = 'Cesium Man © 2017 Cesium. CC BY 4.0 https://creativecommons.org/licenses/by/4.0/ · https://github.com/KhronosGroup/glTF-Sample-Assets/tree/6927e3f720516e33929f0361d564a2c075f4b3d2/Models/CesiumMan · Motion Ground replaced the texture with a solid material. No affiliation.';
doc.asset.copyright = credit;
const scene = doc.scenes[doc.scene ?? 0];
scene.extras = {...scene.extras, attribution: credit};
const result = finish();
const out = new URL('../studies/12-ground/field/walker.glb', import.meta.url);
writeFileSync(out, result);
console.log(hash(result), out.pathname);
