import {test} from 'node:test';
import assert from 'node:assert/strict';
import {AnimationMixer, Group, LoopRepeat, Vector3} from 'three';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {createFigure, authorWalk, KEYS, FPS} from '../studies/12-ground/native-figure.mjs';
import {prepare, ladder, HZ, LOW} from '../studies/12-ground/native-cast.mjs';
import {spread} from '../studies/12-ground/play-logic.mjs';

// The page's own figure, clip, bake and measurement. Nothing here is rendered.
const figure = createFigure(), clip = authorWalk(figure);
const {paces, cast, windows, estimate} = await prepare(figure, clip);

test('the Courier is one skinned mesh on its own bones, and its walk is a closed loop of keys', () => {
  const {scene, mesh, probes} = figure, {bones} = mesh.skeleton;
  assert(mesh.isSkinnedMesh && bones.length > 20 && bones.every(bone => bone.isBone && scene.getObjectByName(bone.name) === bone));
  const weight = mesh.geometry.getAttribute('skinWeight'), index = mesh.geometry.getAttribute('skinIndex');
  for (let i = 0; i < weight.count; i++) {
    assert(Math.abs(weight.getX(i) + weight.getY(i) + weight.getZ(i) + weight.getW(i) - 1) < 1e-6);
    assert(index.getX(i) < bones.length);
  }
  assert.equal(clip.duration, KEYS / FPS);
  for (const track of clip.tracks) {
    const size = track.getValueSize(), n = track.times.length;
    assert.equal(n, KEYS + 1, track.name);
    for (let k = 0; k < size; k++) assert.equal(track.values[(n - 1) * size + k], track.values[k], `${track.name} does not close`);
  }
  // Played by a mixer, the clip moves the skin: each pad swings through a step and comes back.
  const mixer = new AnimationMixer(scene), v = new Vector3();
  mixer.clipAction(clip).setLoop(LoopRepeat, Infinity).play();
  for (const {pad} of probes) {
    let near = Infinity, far = -Infinity;
    for (let i = 0; i <= 64; i++) {
      mixer.setTime(i / 64 * clip.duration);
      scene.updateMatrixWorld(true);
      const {z} = mesh.getVertexPosition(pad, v);
      near = Math.min(near, z);
      far = Math.max(far, z);
    }
    assert(far - near > .5 && far - near < .9, `a step of ${far - near} m`);
  }
  // Through the whole cycle the lower sole stays within a few millimetres of the floor, as the walk was keyed to.
  for (let i = 0; i < 128; i++) {
    mixer.setTime(i / 128 * clip.duration);
    scene.updateMatrixWorld(true);
    let low = Infinity;
    for (const {under} of probes) for (const j of under) low = Math.min(low, mesh.getVertexPosition(j, v).y);
    assert(Math.abs(low) < .005, `lowest sole at ${low} m`);
  }
  mixer.stopAllAction();
  mixer.uncacheRoot(scene);
});

test('every bone carries skin, each finger has three jointed bones that curl, and each finish draws its own triangles', () => {
  const {scene, mesh} = figure, {bones} = mesh.skeleton, {geometry} = mesh;
  const weight = geometry.getAttribute('skinWeight'), index = geometry.getAttribute('skinIndex'), used = new Set();
  for (let i = 0; i < weight.count; i++) for (let k = 0; k < 4; k++) if (weight.getComponent(i, k) > 0) used.add(index.getComponent(i, k));
  for (const [i, bone] of bones.entries()) assert(used.has(i), `${bone.name} moves no skin`);
  for (const side of 'LR') for (const name of ['Thumb', 'Index', 'Middle', 'Ring', 'Little']) {
    let parent = scene.getObjectByName(`Hand${side}`);
    for (let i = 1; i <= 3; i++) {
      const bone = scene.getObjectByName(`${name}${i}${side}`), track = clip.tracks.find(item => item.name === `${bone.name}.quaternion`);
      assert.equal(bone.parent, parent);
      // Keyed away from the straight rest pose.
      assert(Math.abs(track.values[3]) < .9999, `${bone.name} stays straight`);
      parent = bone;
    }
  }
  assert.equal(geometry.groups.length, mesh.material.length);
  assert.equal(geometry.groups.reduce((sum, group) => sum + group.count, 0), geometry.getIndex().count);
  assert(geometry.groups.every((group, i) => group.materialIndex === i && group.count > 0));
});

test('the pad is tread that rests on the floor, no skin goes lower, and both figures wear the same skin', () => {
  const {scene, mesh, probes} = figure, {bones} = mesh.skeleton, position = mesh.geometry.getAttribute('position');
  const weight = mesh.geometry.getAttribute('skinWeight'), index = mesh.geometry.getAttribute('skinIndex'), v = new Vector3();
  // At rest each pad sits on the floor under the toe pad, the left the mirror of the right, and moves with its toe bone alone.
  probes.forEach(({pad, under}, f) => {
    assert(Math.abs(position.getX(pad) - (f ? -.095 : .095)) < 1e-6 && Math.abs(position.getY(pad)) < 1e-6 && Math.abs(position.getZ(pad) - .16) < 1e-6);
    assert.equal(bones[index.getX(pad)].name, `Toe${'LR'[f]}`);
    assert.equal(weight.getX(pad), 1);
    assert(under.includes(pad) && under.every(i => Math.abs(position.getY(i)) < 1e-6));
  });
  assert.equal(probes[0].under.length, probes[1].under.length);
  for (let i = 0; i < position.count; i++) assert(position.getY(i) > -1e-6, `vertex ${i} rests under the floor`);
  // Through the cycle the lowest skin of the whole figure is that tread: what is measured is what is seen to touch.
  const mixer = new AnimationMixer(scene);
  mixer.clipAction(clip).setLoop(LoopRepeat, Infinity).play();
  for (let k = 0; k < 32; k++) {
    mixer.setTime(k / 32 * clip.duration);
    scene.updateMatrixWorld(true);
    let tread = Infinity, any = Infinity;
    for (const {under} of probes) for (const j of under) tread = Math.min(tread, mesh.getVertexPosition(j, v).y);
    for (let i = 0; i < position.count; i++) any = Math.min(any, mesh.getVertexPosition(i, v).y);
    assert(tread - any < 1e-4, `key ${k}: skin ${1000 * (tread - any)} mm under the tread`);
  }
  mixer.stopAllAction();
  mixer.uncacheRoot(scene);
  // The untreated and the repaired figure are drawn from one geometry and one set of materials.
  for (const {mesh: drawn} of cast.figures) {
    assert.equal(drawn.geometry, mesh.geometry);
    assert(drawn.material.every((material, i) => material === mesh.material[i]));
  }
});

test('the planted windows come from the untouched clip: half a cycle each, half a cycle apart', () => {
  const [left, right] = windows;
  for (const {from, to} of windows) assert(to - from > .4 && to - from < .6);
  assert(Math.abs(right.from - left.from - .5) < 1 / (clip.duration * HZ) + 1e-9);
  assert(Math.abs(right.to - left.to - .5) < 1 / (clip.duration * HZ) + 1e-9);
});

test('at every speed the untreated pad slides by centimetres and the repaired one stays put', () => {
  assert.deepEqual(paces.map(pace => pace.speed), ladder.map(rung => rung.speed));
  for (const {key, speed, made, plants, apart} of paces) {
    assert.equal(made.detection.method, 'plant', key);
    assert.equal(made.detection.travel, 'provided');
    assert(Math.abs(made.stride.z - speed * clip.duration) < 1e-9 && Math.hypot(made.stride.x, made.stride.y) < 1e-6);
    for (const plant of plants) {
      assert(plant.mm[0] > 30, `${key} untreated: ${plant.mm[0]} mm`);
      assert(plant.mm[1] < 1, `${key} repaired: ${plant.mm[1]} mm`);
      // The reading on screen only grows through a plant, and ends at the plant's figure.
      for (const h of [0, 1]) {
        assert(plant.running[h].every((value, i, all) => !i || value >= all[i - 1]));
        assert(Math.abs(plant.running[h].at(-1) - plant.mm[h]) < 1e-9);
      }
      // The repair holds the pad still without lifting or sinking it: its height is the clip's.
      for (const [raw, fixed] of plant.heights) assert(Math.abs(raw - fixed) < .001);
      assert(plant.lift[1][0] > -1000 * LOW && plant.lift[1][1] < 1000 * LOW + .5);
    }
    assert(apart < 60, `${key}: hips ${apart} mm apart`);
  }
});

test('“best fit” is the speed at which the untreated clip slides least, and the library’s estimate is near it', () => {
  const fit = paces[1];
  // The untreated figure is the clip plus the game's travel, so another speed only shifts each reading along the path.
  const at = speed => Math.max(...fit.plants.map(plant => spread(plant.points.map(([x, z], i) => [x, z + (speed - fit.speed) * plant.times[i]]))));
  assert(Math.abs(at(fit.speed) - Math.max(...fit.plants.map(plant => plant.mm[0]))) < 1e-9);
  for (const other of [fit.speed - .05, fit.speed + .05]) assert(at(other) > at(fit.speed), `${other} m/s slides ${at(other)} mm`);
  assert(Math.abs(estimate - fit.speed) < .15 * fit.speed, `estimate ${estimate} m/s`);
});

test('one clock poses both figures: same place on the path, and the untreated one is the clip as keyed', () => {
  const source = clone(figure.scene), mixer = new AnimationMixer(source), a = new Vector3(), b = new Vector3();
  mixer.clipAction(clip).play();
  const [raw, fixed] = cast.figures;
  for (const [p, {speed}] of paces.entries()) for (const t of [0, .37, 1.9, 3.3333, 5.01, 6.4]) {
    cast.pose(p, t);
    mixer.setTime(t);
    source.position.set(0, 0, speed * t);
    source.updateMatrixWorld(true);
    for (const name of ['Hips', 'Head', 'HandL', 'ToeR']) {
      const drift = raw.root.getObjectByName(name).getWorldPosition(a).distanceTo(source.getObjectByName(name).getWorldPosition(b));
      assert(drift < 1e-5, `${name} at ${t} s: ${drift} m from the keyed clip`);
    }
    const hips = [raw, fixed].map(({root}) => root.getObjectByName('Hips').getWorldPosition(new Vector3()));
    assert(hips[0].distanceTo(hips[1]) < .06 && Math.abs(hips[0].z - speed * t) < .02);
    // Above the legs the repair leaves the keys alone: the head rides the hips as before.
    const head = [raw, fixed].map(({root}, h) => root.getObjectByName('Head').getWorldPosition(new Vector3()).sub(hips[h]));
    assert(head[0].distanceTo(head[1]) < 1e-4);
  }
});

test('a repaired clip plays on a fresh copy with a fresh mixer and holds its pad across the loop seam', () => {
  const {made, speed} = paces[1], root = clone(made.root), carrier = new Group().add(root), mixer = new AnimationMixer(root), v = new Vector3();
  let mesh;
  root.traverse(node => { if (node.isSkinnedMesh) mesh = node; });
  mixer.clipAction(made.clip).play();
  // The right pad's window runs over the end of the cycle; follow it there through two laps.
  const {from, to} = windows[1], points = [];
  for (let lap = 0; lap < 2; lap++) {
    const lapPoints = [];
    for (let i = 0; i <= 60; i++) {
      const u = lap + from + (to - from) * i / 60, whole = Math.floor(u);
      mixer.setTime((u - whole) * clip.duration);
      carrier.position.copy(made.stride).multiplyScalar(whole);
      carrier.updateMatrixWorld(true);
      const {x, z} = mesh.getVertexPosition(figure.probes[1].pad, v).applyMatrix4(mesh.matrixWorld);
      lapPoints.push([x, z]);
    }
    assert(spread(lapPoints) < 1, `lap ${lap}: ${spread(lapPoints)} mm`);
    points.push(lapPoints);
  }
  // One stride on, the pad lands one stride on.
  assert(Math.abs(points[1][0][1] - points[0][0][1] - speed * clip.duration) < .001);
});
