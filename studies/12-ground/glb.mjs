// The loader only reads local selections. Never fetch a URL from the GLB.
// A companion image is resolved by its unique basename, never by its path.
import {AnimationClip, DataTexture, LoadingManager, PropertyBinding, RGBAFormat, UnsignedByteType} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';

const GLTF = 0x46546c67, JSON_CHUNK = 0x4e4f534a;
// Three r187 wraps even RGBA transcoder output in a CompressedTexture.
// Use the original pixels on export, without another GPU context or a
// readback, and don't mark the newly encoded PNG as image/ktx2.
function rgbaTexture(map) {
  const level = map.mipmaps[0];
  if (!level || map.format !== RGBAFormat || map.type !== UnsignedByteType)
    throw Error('The GLB writer needs a 2D RGBA8 texture. Export this material as PNG.');
  const texture = new DataTexture(level.data, level.width, level.height);
  texture.colorSpace = map.colorSpace;
  texture.flipY = map.flipY;
  texture.userData.mimeType = 'image/png';
  return texture;
}

/**
 * Parses binary glTF with embedded resources or explicitly selected images.
 * @param {ArrayBuffer} buffer
 * @param {File[]} [images]
 * @returns {Promise<{scene: import('three').Object3D, clips: AnimationClip[]}>}
 */
export async function readGlb(buffer, images = []) {
  const view = new DataView(buffer);
  if (buffer.byteLength < 20 || view.getUint32(0, true) !== GLTF) throw new Error('This is not a binary glTF file. Export the character as one self-contained .glb.');
  if (view.getUint32(4, true) !== 2) throw new Error('Only glTF 2.0 files can be read.');
  const size = view.getUint32(12, true);
  let doc;
  try {
    if (view.getUint32(16, true) !== JSON_CHUNK || 20 + size > buffer.byteLength) throw new RangeError('chunk');
    doc = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, size)));
  } catch {
    throw new Error('The GLB is damaged: its description could not be read.');
  }
  const companions = new Map();
  for (const image of images) {
    if (companions.has(image.name)) throw Error(`Choose only one file named ${image.name}.`);
    if (!/\.(png|jpe?g|webp)$/i.test(image.name)) throw Error('Choose PNG, JPEG or WebP companion images.');
    companions.set(image.name, image);
  }
  const sidecars = new Map();
  const refs = new Set(doc.images ?? []);
  const outside = [];
  (function walk(node) {
    if (Array.isArray(node)) node.forEach(walk);
    else if (node && typeof node === 'object') for (const [key, value] of Object.entries(node)) {
      if (key !== 'uri') { walk(value); continue; }
      if (typeof value !== 'string') throw Error('Invalid glTF resource URI.');
      if (value.startsWith('data:')) continue;
      if (!refs.has(node) || /[:\\?#%]|^\/|(?:^|\/)\.\.(?:\/|$)/.test(value)) {
        outside.push(value);
        continue;
      }
      const name = value.split('/').pop();
      const image = companions.get(name);
      if (!image) throw Error(`Choose the GLB and its image ${name} together. Images are read locally.`);
      if (sidecars.has(name) && sidecars.get(name) !== value) throw Error(`More than one image path ends with ${name}. Embed the images in the GLB.`);
      sidecars.set(name, value);
    }
  })(doc);
  if (outside.length) throw new Error(`This file points to ${outside.length === 1 ? 'a file' : `${outside.length} files`} outside itself (${outside[0].slice(0, 60)}${outside.length > 1 ? ', …' : ''}). This page fetches nothing a file asks for. Export one self-contained .glb with its buffers and textures embedded.`);
  const needs = doc.extensionsUsed ?? [];
  if (needs.includes('KHR_draco_mesh_compression')) throw new Error('This file needs Draco. Export it without Draco compression.');
  const urls = new Map();
  const manager = new LoadingManager().setURLModifier(uri => {
    if (urls.has(uri)) return urls.get(uri);
    if (/^(blob|data):/.test(uri)) return uri;
    throw Error('External resources cannot be fetched from a GLB.');
  });
  // GLTFLoader can otherwise resolve with a missing map on image failure.
  let failed = false;
  manager.onError = () => { failed = true; };
  const loader = new GLTFLoader(manager);
  if (needs.includes('EXT_meshopt_compression')) {
    const {MeshoptDecoder} = await import('three/addons/libs/meshopt_decoder.module.js');
    loader.setMeshoptDecoder(MeshoptDecoder);
  }
  let basis;
  if (needs.includes('KHR_texture_basisu')) {
    const {KTX2Loader} = await import('three/addons/loaders/KTX2Loader.js');
    // KTX2 also loads two trusted decoder files relative to its own module.
    const moduleURL = import.meta.resolve('three/addons/loaders/KTX2Loader.js');
    const scripts = new Set(['js', 'wasm'].map(ext => new URL(`../libs/basis/basis_transcoder.${ext}`, moduleURL).href));
    const decoder = new LoadingManager().setURLModifier(uri => scripts.has(uri) ? uri : manager.resolveURL(uri));
    decoder.onError = manager.onError;
    basis = new KTX2Loader(decoder).setWorkerLimit(1);
    // Request portable RGBA instead of a GPU-specific block format. This
    // loader serves an offline editor, not one particular WebGL renderer.
    basis.workerConfig = {};
    loader.setKTX2Loader(basis);
  }
  try {
    for (const [name, uri] of sidecars) urls.set(uri, URL.createObjectURL(companions.get(name)));
    const {scene, animations} = await loader.parseAsync(buffer, '');
    if (failed) throw Error('A GLB resource could not be decoded. Check the selected images and export settings.');
    if (typeof doc.asset?.copyright === 'string' && !scene.userData.attribution)
      scene.userData.attribution = doc.asset.copyright;
    return {scene, clips: animations};
  } finally {
    basis?.dispose();
    for (const url of urls.values()) URL.revokeObjectURL(url);
  }
}

// Shared by the single-clip download and the three-take report study.
export function createExporter(credit) {
  const exporter = new GLTFExporter();
  exporter.setTextureUtils({decompress: rgbaTexture});
  if (typeof credit === 'string') {
    exporter.register(writer => ({afterParse() {
      writer.json.asset.copyright = `${credit} Motion Ground adjusted pose tracks and baked travel.`;
    }}));
  }
  return exporter;
}

/**
 * Writes `root` with the one animation `clip` as a binary glTF.
 *
 * `root` is the Group returned by `autoRepair`, at rest: its own `.position`
 * track carries the world travel and the body shift, so it is exported as a
 * node of its own, named `MotionGround`, with the source scene beneath it.
 * The loader replaced the file's node names by binding-safe ones; the names
 * of the file are put back, and the tracks are tied to their nodes by id
 * before that, so a name with a dot or a colon still finds its channel.
 * `note` is stored as the `extras.motionGround` of the animation.
 * @returns {Promise<ArrayBuffer>}
 */
export async function writeGlb(root, clip, note) {
  const copy = clone(root), byName = new Map();
  copy.traverse(node => { if (node !== copy && node.name && !byName.has(node.name)) byName.set(node.name, node); });
  const tracks = clip.tracks.map(track => {
    const {nodeName, objectName} = PropertyBinding.parseTrackName(track.name), node = nodeName && !objectName ? byName.get(nodeName) : null;
    if (!node || !track.name.startsWith(nodeName)) return track;
    const bound = track.clone();
    bound.name = node.uuid + track.name.slice(nodeName.length);
    return bound;
  });
  const names = new Set();
  copy.traverse(node => {
    const given = node.userData.name, safe = typeof given === 'string' ? PropertyBinding.sanitizeNodeName(given) : null;
    // Only a name the loader itself derived from the file's is taken back.
    if (node !== copy && safe && (node.name === safe || node.name.startsWith(`${safe}_`))) {
      node.name = given;
      delete node.userData.name;
    }
    names.add(node.name);
  });
  copy.name = 'MotionGround';
  for (let i = 2; names.has(copy.name); i++) copy.name = `MotionGround${i}`;
  const out = new AnimationClip(clip.name, clip.duration, tracks);
  out.userData = {motionGround: note};
  const exporter = createExporter(copy.children[0]?.userData.attribution);
  return exporter.parseAsync(copy, {binary: true, animations: [out], onlyVisible: false});
}
