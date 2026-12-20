import {AnimationClip, AnimationMixer, Group, Matrix4, PropertyBinding, Vector3} from 'three';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {compilePace, compileStride} from '../../runtime/stride.mjs';
import {fitRoll, fitRollPace} from '../../runtime/roll.mjs';

function point(value) {
  const v = value?.isVector3 ? value.clone() : Array.isArray(value) && value.length === 3 && new Vector3().fromArray(value);
  if (!v || !Number.isFinite(v.lengthSq())) throw new RangeError('Expected a finite XYZ vector');
  return v;
}

// Snapshot the parent's coordinate system without updating any source matrix.
function basis(parent) {
  const world = new Matrix4(), local = new Matrix4();
  for (let p = parent; p; p = p.parent) {
    if (!p.matrixWorldAutoUpdate) return world.premultiply(p.matrixWorld);
    world.premultiply(p.matrixAutoUpdate ? local.compose(p.position, p.quaternion, p.scale) : p.matrix);
  }
  return world;
}

function supported(node, key, index) {
  if (!node) return false;
  if (key === 'morphTargetInfluences') {
    const weights = node.morphTargetInfluences;
    return weights && (index === undefined || weights[index] !== undefined || node.morphTargetDictionary?.[index] !== undefined);
  }
  if (!node.matrixAutoUpdate) return false;
  if (index === undefined) return ['position','quaternion','scale'].includes(key);
  return ['position','rotation','scale'].includes(key) && ['x','y','z'].includes(index);
}

// SkeletonUtils rebinds skinning but assigns fresh UUIDs. Map unambiguous
// bindings to their cloned targets, borrowing key buffers and interpolants.
// Never let an action write through to a shared material or texture.
function rig({scene: source, clip}, duration, markers) {
  if (!source?.isObject3D || clip?.duration !== duration || !clip.tracks?.length)
    throw new RangeError('Expected a scene and nonempty clip with matching duration');
  const root = new Group(), scene = clone(source);
  if (source.parent) {
    const parent = new Group();
    parent.matrixAutoUpdate = false;
    parent.matrix.copy(basis(source.parent));
    root.add(parent);
    parent.add(scene);
  } else root.add(scene);

  const nodes = new Map();
  function pair(a, b) {
    if (!b.matrixWorldAutoUpdate || (b.isSkinnedMesh && b.skeleton.bones.includes(undefined)))
      throw new Error('Require automatic world matrices and a self-contained skeleton');
    nodes.set(a.uuid, b);
    if (a.name) nodes.set(a.name, nodes.has(a.name) ? null : b);
    for (let i = 0; i < a.children.length; i++) pair(a.children[i], b.children[i]);
  }
  pair(source, scene);
  function resolve(name) {
    const node = nodes.get(name);
    if (!node) throw new Error(`Missing or ambiguous node: ${name}`);
    return node;
  }
  const targets = markers.map(m => resolve(m.node));
  const tracks = clip.tracks.map(track => {
    const {nodeName, objectName, objectIndex, propertyName: key, propertyIndex: index} = PropertyBinding.parseTrackName(track.name);
    let target = nodeName && nodeName !== '.' ? resolve(nodeName) : scene;
    if (objectName === 'bones') target = target.skeleton?.getBoneByName(objectIndex) ?? target.skeleton?.bones[objectIndex];
    else if (objectName) target = null;
    if (!supported(target, key, index)) throw new Error(`Unsupported animation binding: ${track.name}`);
    const binding = Object.create(track);
    binding.name = `${target.uuid}.${key}${index === undefined ? '' : `[${index}]`}`;
    return binding;
  });
  const mixer = new AnimationMixer(scene);
  mixer.clipAction(new AnimationClip(clip.name, duration, tracks, clip.blendMode)).play();
  mixer.setTime(duration); // Use repeating, not first-play, tangents for smooth tracks.
  function pose(phase) {
    mixer.setTime(phase);
    root.updateMatrixWorld(true);
  }
  return {root, scene, targets, pose};
}

function sampleClip({scene, clip, to, frames, axis = [1,0,0], contacts, speed, tolerance, offset, rate}) {
  const duration = clip?.duration, forward = point(axis);
  if (!(duration > 0) || !Number.isFinite(duration) || !Number.isSafeInteger(frames) || frames < 2 || !forward.lengthSq())
    throw new RangeError('Expected a positive clip duration, frame count >= 2 and nonzero axis');
  forward.normalize();
  const from = {scene, clip}, last = to && {scene: to.scene, clip: to.clip ?? clip};
  const markers = contacts.map(({name, node, start, end, offset = [0,0,0], toOffset = offset}) => {
    if (!Number.isInteger(start) || start < 0 || start >= frames || !Number.isInteger(end) || end <= start || end > start + frames)
      throw new RangeError(`Invalid inclusive contact window: ${name}`);
    return {name, node, start, end, a: point(offset), b: point(toOffset)};
  });
  const samples = markers.map(({name, start, end}) => ({name, start, x: new Array(end - start + 1)}));
  const dt = duration / frames;
  function measure(actor, blend, write) {
    const v = new Vector3();
    for (let f = 0; f < frames; f++) {
      let posed = false;
      for (let k = 0; k < markers.length; k++) {
        const {start, end, a, b} = markers[k];
        const i = f < start ? f + frames : f;
        if (i > end) continue;
        if (!posed) actor.pose(f * dt);
        posed = true;
        const p = v.lerpVectors(a, b, blend).applyMatrix4(actor.targets[k].matrixWorld).dot(forward);
        const s = samples[k], j = i - start;
        if (write) {
          s[write][j] = p;
          if (i + frames === end) s[write][frames] = p;
        } else {
          const expected = s.x[j] + blend * ((s.to ?? s.x)[j] - s.x[j]);
          if (!(Math.abs(p - expected) <= 1e-7))
            throw new RangeError(`Rig differs from compiled marker ${s.name} at frame ${i}`);
        }
      }
    }
  }
  const base = rig(from, duration, markers);
  measure(base, 0, 'x');
  if (last || markers.some(m => !m.a.equals(m.b))) {
    for (const s of samples) s.to = new Array(s.x.length);
    measure(last ? rig(last, duration, markers) : base, 1, 'to');
  }
  const input = {frames, duration, speed, tolerance, offset, rate, contacts: samples};
  function animate(solution, actual) {
    if (!solution) return null;
    const {blend, playback = 1} = solution;
    if (!actual && last && blend !== 0 && blend !== 1)
      throw new RangeError('Supply the actual intermediate rig as {scene, clip}');
    const selected = actual ?? (last && blend === 1 ? last : from);
    const actor = rig({scene: selected.scene, clip: selected.clip ?? clip}, duration, markers);
    measure(actor, blend); // Reject non-affine interiors and stale or changed sources.
    function seek(seconds) {
      actor.root.position.copy(forward).multiplyScalar(solution.position(seconds));
      const cycles = seconds * playback / duration, f = (cycles - Math.floor(cycles)) * frames;
      // Preserve exact discrete-key choices at grid instants after many wraps.
      const tick = Math.round(f), roundoff = 4 * Number.EPSILON * frames * Math.max(1, Math.abs(cycles));
      actor.pose(Math.abs(f - tick) <= roundoff ? (tick % frames) * dt : f * dt);
    }
    seek(0);
    return {root: actor.root, scene: actor.scene, solution, playback, seek};
  }
  return {input, animate};
}

/** Compile named FK markers. Contact end is inclusive and may cross frame N. */
export function compileClip(options) {
  const {input, animate} = sampleClip(options);
  const map = compileStride(input);
  function player(blend, speed, actual) {
    return animate(map.at(blend, speed), actual);
  }
  function pace(options) {
    const plan = compilePace(input, options);
    return {...plan, player: (speed, actual) => animate(plan.at(speed), actual)};
  }
  return {...map, input, player, pace};
}

/** Pick both pivots on the measured rig. Refusals include diagnostics, never an actor. */
export function fitRollingClip(options, speed) {
  if (options.to) throw new RangeError('Fit handoffs on one concrete rig at a time');
  const markers = options.contacts.flatMap(({name, start, end, heel, ball}) =>
    [heel, ball].map(({node, offset}, i) => ({name: `${name}:${i}`, start, end, node, offset})));
  const {input, animate} = sampleClip({...options, contacts: markers});
  const contacts = options.contacts.map(({name, start, window}, k) =>
    ({name, start, window, heel: input.contacts[2 * k].x, ball: input.contacts[2 * k + 1].x}));
  const request = {...input, contacts};
  const fit = options.playback === undefined ? fitRoll(request, speed) : fitRollPace(request, speed, options.playback);
  return {request, fit, actor: fit.accepted ? animate(fit) : null};
}
