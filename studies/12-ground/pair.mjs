// The paired picture of the "your GLB" page: the lab's floor, lights and
// split, without its pins and scores, because a file from outside has no
// authored labels to measure against. One scene, one camera, two layers:
// the raw clip on the left, the repaired one on the right, on one clock and
// one path. The rings under the limbs are the detector's spans, nothing more.
import * as THREE from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {buildArena, haze} from './arena.mjs';

const PIN = '#1b4fd8', INK = '#15181a', SAMPLES = 32;
const clamp = THREE.MathUtils.clamp, UP = new THREE.Vector3(0, 1, 0);
// The lab's own angles; `feet` is cropped to the ends of the leg chains.
const views = {
  body: {az: .62, el: .16, fov: 27, box: 'body'},
  side: {az: 0, el: .07, fov: 24, box: 'body'},
  feet: {az: .42, el: .34, fov: 17, box: 'feet'},
};
export const viewNames = Object.keys(views);

/** `overhead: false` leaves out the light rig above the floor, for a picture with words and figures along its top. */
export function createPair(host, canvas, pad, {overhead = true} = {}) {
  const renderer = new THREE.WebGLRenderer({canvas, antialias: true, powerPreference: 'high-performance'});
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setScissorTest(true);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(haze);
  scene.fog = new THREE.Fog(haze, 16, 58);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), .035).texture;
  scene.environmentIntensity = .5;
  pmrem.dispose();
  const arena = buildArena();
  arena.rig.visible = overhead;
  scene.add(arena.world);

  const key = new THREE.DirectionalLight('#fff2de', 3.1), rim = new THREE.DirectionalLight('#d6e4ff', 1.6);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -.00025;
  key.shadow.normalBias = .018;
  key.shadow.radius = 2.8;
  scene.add(key, key.target, rim, rim.target, new THREE.HemisphereLight('#ffffff', '#c9ccc9', .5));

  const ring = new THREE.RingGeometry(.046, .058, 48).rotateX(-Math.PI / 2);
  const paint = new THREE.MeshBasicMaterial({color: PIN, transparent: true, opacity: .95, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4});
  const halves = [1, 2].map(layer => {
    const carrier = new THREE.Group(), rings = Array.from({length: 8}, () => {
      const mesh = new THREE.Mesh(ring, paint);
      mesh.layers.set(layer);
      mesh.renderOrder = 4;
      mesh.visible = false;
      scene.add(mesh);
      return mesh;
    });
    scene.add(carrier);
    return {layer, carrier, rings, trails: [], root: null, mixer: null, action: null, ends: [], marks: [], skeleton: null};
  });

  const camera = new THREE.PerspectiveCamera(27, 1, .05, 400);
  const boxes = {body: new THREE.Box3(), feet: new THREE.Box3()};
  const room = {left: 12, right: 12, top: 76, bottom: 16};
  const show = {bones: false, marks: true};
  const fresh = () => ({az: 0, el: 0, zoom: 1, x: 0, y: 0, z: 0});
  const p = new THREE.Vector3(), dir = new THREE.Vector3(), right = new THREE.Vector3(), upward = new THREE.Vector3();
  const centre = new THREE.Vector3(), corner = new THREE.Vector3(), travel = new THREE.Vector3(), start = new THREE.Vector3(), span = new THREE.Vector3();
  let take = null, track = null, size = 1, view = 'body', orbit = fresh(), pose = null, snap = true, frame = {w: 1, h: 1};
  let changed = () => {}, stale = () => {};

  // Distance at which `box` fills the free part of a w × h view from (az, el).
  function fit(box, az, el, fov, w, h) {
    const ce = Math.cos(el), t = Math.tan(THREE.MathUtils.degToRad(fov) / 2);
    dir.set(Math.cos(az) * ce, -Math.sin(el), -Math.sin(az) * ce);
    right.crossVectors(dir, UP).normalize();
    upward.crossVectors(right, dir);
    const tv = t * Math.max(.2, (h - room.top - room.bottom) / h), th = t * w / h * Math.max(.2, (w - room.left - room.right) / w);
    box.getCenter(centre);
    let d = 0;
    for (let i = 0; i < 8; i++) {
      corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).sub(centre);
      const depth = corner.dot(dir);
      d = Math.max(d, Math.abs(corner.dot(right)) / th - depth, Math.abs(corner.dot(upward)) / tv - depth);
    }
    return d;
  }

  function resize() {
    frame = {w: Math.max(1, host.clientWidth), h: Math.max(1, host.clientHeight)};
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(frame.w, frame.h, false);
    stale();
  }
  new ResizeObserver(resize).observe(host);
  resize();

  function aim(dt) {
    const v = views[view], w = frame.w / 2, h = frame.h, box = boxes[v.box];
    const az = v.az + orbit.az, el = clamp(v.el + orbit.el, .03, 1.5);
    box.getCenter(centre);
    const goal = {az, el, fov: v.fov, dist: 1.05 * fit(box, az, el, v.fov, w, h) / orbit.zoom, x: centre.x + orbit.x, y: centre.y + orbit.y, z: centre.z + orbit.z};
    if (!pose || snap || dt === 0) pose = goal;
    else {
      const k = 1 - Math.exp(-dt * 11);
      for (const name in goal) pose[name] += (goal[name] - pose[name]) * k;
    }
    snap = false;
    const flat = Math.cos(pose.el) * pose.dist, x = pose.x + travel.x, z = pose.z + travel.z;
    // A figure in other units than metres is still framed, lit and in front of the haze.
    const reach = Math.max(1, size);
    camera.fov = pose.fov;
    camera.aspect = w / h;
    camera.near = .05 * size;
    camera.far = 400 * reach;
    scene.fog.near = 16 * reach;
    scene.fog.far = 58 * reach;
    camera.position.set(x - Math.cos(pose.az) * flat, pose.y + Math.sin(pose.el) * pose.dist, z + Math.sin(pose.az) * flat);
    camera.lookAt(x, pose.y, z);
    camera.setViewOffset(w, h, 0, -(room.top - room.bottom) / 2, w, h);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    key.shadow.camera.left = key.shadow.camera.bottom = -2.2 * size;
    key.shadow.camera.right = key.shadow.camera.top = 2.2 * size;
    key.shadow.camera.near = size;
    key.shadow.camera.far = 30 * size;
    key.shadow.camera.updateProjectionMatrix();
    key.target.position.set(x, 0, z + .1 * size);
    key.position.set(x - 3.1 * size, 7.2 * size, z + 4.9 * size);
    rim.target.position.set(x, size, z);
    rim.position.set(x + 4.4 * size, 3.4 * size, z - 4.6 * size);
    arena.update(x, z);
  }

  function draw() {
    const {w, h} = frame;
    for (let i = 0; i < 2; i++) {
      renderer.setViewport(i * w / 2, 0, w / 2, h);
      renderer.setScissor(i * w / 2, 0, w / 2, h);
      camera.layers.set(0);
      camera.layers.enable(i + 1);
      renderer.render(scene, camera);
    }
  }

  // The action's own time is set, so the last key of a one-shot is its last
  // pose and not the first of a new lap.
  function put(h, seconds, lap) {
    h.action.time = seconds;
    h.mixer.update(0);
    h.carrier.position.copy(take.stride).multiplyScalar(lap);
    h.carrier.updateMatrixWorld(true);
  }

  // Where the camera rides: a straight line from the first pose to the last,
  // and one stride further per lap. Both figures are framed around it. A take
  // that was surveyed is followed along its own track instead.
  const ride = (u, lap, target) => {
    if (!track) return target.copy(start).addScaledVector(span, u).addScaledVector(take.stride, lap);
    const last = track.length / 2 - 1, at = u * last, i = Math.min(Math.floor(at), last - 1), f = at - i;
    return target.set(track[2 * i] + (track[2 * i + 2] - track[2 * i]) * f, 0, track[2 * i + 1] + (track[2 * i + 3] - track[2 * i + 1]) * f);
  };

  // A take that speeds up, brakes or turns leaves a straight line behind, and
  // a box drawn around that line is mostly empty floor. Such a take is followed
  // at its pelvis, the midpoint of the two hips with the gait averaged out over
  // a second, and framed by its skin as posed around that point. Hidden meshes
  // are left out, and a dense skin is read at every few vertices.
  function survey() {
    const h = halves[0], hips = take.chains.slice(0, 2).map(names => h.root.getObjectByName(names[0])), legs = h.ends.slice(0, take.legs ?? 2);
    const n = clamp(Math.round(take.duration * 30), SAMPLES, 900), raw = new Float32Array(2 * n + 2), reach = Math.round(n / take.duration / 2);
    for (let k = 0; k <= n; k++) {
      put(h, k / n * take.duration, 0);
      p.setFromMatrixPosition(hips[0].matrixWorld).add(corner.setFromMatrixPosition(hips[1].matrixWorld));
      raw[2 * k] = p.x / 2;
      raw[2 * k + 1] = p.z / 2;
    }
    track = new Float32Array(raw.length);
    for (let k = 0; k <= n; k++) {
      // Near either end the average narrows, so the track neither lags nor leads there.
      const r = Math.min(reach, k, n - k);
      for (let j = k - r; j <= k + r; j++) {
        track[2 * k] += raw[2 * j] / (2 * r + 1);
        track[2 * k + 1] += raw[2 * j + 1] / (2 * r + 1);
      }
    }
    const shells = [];
    let vertices = 0;
    h.root.traverseVisible(node => {
      if (!node.isMesh || !node.geometry.getAttribute('position')) return;
      shells.push(node);
      vertices += node.geometry.getAttribute('position').count;
    });
    const step = Math.ceil(vertices / 6000), body = boxes.body.makeEmpty(), feet = boxes.feet.makeEmpty();
    for (let k = 0; k <= SAMPLES; k++) {
      put(h, k / SAMPLES * take.duration, 0);
      ride(k / SAMPLES, 0, travel);
      for (const mesh of shells) {
        const count = mesh.geometry.getAttribute('position').count;
        for (let i = 0; i < count; i += step) body.expandByPoint(mesh.getVertexPosition(i, p).applyMatrix4(mesh.matrixWorld).sub(travel));
      }
      legs.forEach((leg, i) => feet.expandByPoint(p.setFromMatrixPosition(leg.matrixWorld).sub(travel).setY(take.chains[i].length > 1 ? p.y : 0)));
    }
    const tall = body.max.y - body.min.y;
    size = clamp(tall / 1.75, .05, 200);
    body.expandByScalar(.07 * size);
    body.min.y = Math.min(body.min.y, -.03 * size);
    feet.min.x -= .27 * size;
    feet.max.x += .27 * size;
    feet.min.z -= .27 * size;
    feet.max.z += .27 * size;
    feet.min.y = Math.min(feet.min.y, -.02 * size);
    feet.max.y += .26 * size;
    return tall;
  }

  // Bounds of the raw clip around that line, read from the posed skeleton.
  function measure() {
    const h = halves[0], joints = [], spots = [], middles = [], legs = h.ends.slice(0, take.legs ?? 2);
    h.root.traverse(node => node.isBone && joints.push(node));
    if (!joints.length) h.root.traverse(node => node.isMesh || joints.push(node));
    // The end of a leg is framed whatever kind of node it is: on a rig of plain nodes it need not be a bone.
    for (const leg of legs) if (leg && !joints.includes(leg)) joints.push(leg);
    const one = new THREE.Box3();
    // Field models are small and have bulky helmets well beyond the head
    // bone. Frame their visible envelope, excluding hidden equipment. Keep
    // the joint-only path for arbitrary uploads with unbounded vertex counts.
    const shells = [], bounds = new THREE.Box3();
    if (take.fitSurface) h.root.traverseVisible(node => { if (node.isMesh) shells.push(node); });
    const body = boxes.body.makeEmpty(), feet = boxes.feet.makeEmpty();
    for (let k = 0; k <= SAMPLES; k++) {
      put(h, k / SAMPLES * take.duration, 0);
      one.makeEmpty();
      const at = joints.map(joint => one.expandByPoint(p.setFromMatrixPosition(joint.matrixWorld)) && p.clone());
      spots.push(at);
      if (shells.length) {
        one.makeEmpty();
        for (const mesh of shells) one.union(bounds.setFromObject(mesh, true));
        if (k === 0) start.copy(one.getCenter(centre)).setY(0);
        body.union(one.translate(travel.copy(start).addScaledVector(take.stride, k / SAMPLES).negate()));
      } else middles.push(one.getCenter(new THREE.Vector3()).setY(0));
    }
    if (!shells.length) start.copy(middles[0]);
    if (take.looped || shells.length) span.copy(take.stride);
    else span.subVectors(middles[SAMPLES], start);
    spots.forEach((at, k) => {
      ride(k / SAMPLES, 0, travel);
      at.forEach((spot, j) => {
        spot.sub(travel);
        if (!shells.length) body.expandByPoint(spot);
        // A leg of one joint ends at its own hip: its foot is on the floor beneath that.
        const leg = legs.indexOf(joints[j]);
        if (leg >= 0) feet.expandByPoint(take.chains[leg].length > 1 ? spot : spot.setY(0));
      });
    });
    const tall = body.max.y - body.min.y;
    size = clamp(tall / 1.75, .05, 200);
    if (feet.isEmpty()) feet.copy(body);
    body.expandByScalar(.13 * size);
    if (!shells.length) body.max.y += .15 * size;
    body.min.y = Math.min(body.min.y, -.03 * size);
    feet.min.x -= .27 * size;
    feet.max.x += .27 * size;
    feet.min.z -= .27 * size;
    feet.max.z += .27 * size;
    feet.min.y = Math.min(feet.min.y, -.02 * size);
    feet.max.y += .26 * size;
    return tall;
  }

  function clear() {
    for (const h of halves) {
      if (h.mixer) h.mixer.stopAllAction();
      if (h.root) h.carrier.remove(h.root);
      if (h.skeleton) {
        scene.remove(h.skeleton);
        h.skeleton.dispose();
      }
      for (const mesh of h.rings) mesh.visible = false;
      for (const trail of h.trails) {
        scene.remove(trail);
        trail.geometry.dispose();
        trail.material.dispose();
      }
      h.trails.length = 0;
      Object.assign(h, {root: null, mixer: null, action: null, ends: [], marks: [], skeleton: null});
    }
    take = track = null;
  }

  // Drag orbits both halves together; Shift or the right button pans; a pinch
  // or Ctrl/⌘ + wheel zooms. A one-finger vertical drag is left to the page.
  const pointers = new Map();
  let pinch = 0;
  function pan(dx, dy) {
    if (!pose) return;
    const metres = 2 * pose.dist * Math.tan(THREE.MathUtils.degToRad(pose.fov) / 2) / frame.h;
    right.setFromMatrixColumn(camera.matrixWorld, 0);
    upward.setFromMatrixColumn(camera.matrixWorld, 1);
    orbit.x += (-dx * right.x + dy * upward.x) * metres;
    orbit.y += (-dx * right.y + dy * upward.y) * metres;
    orbit.z += (-dx * right.z + dy * upward.z) * metres;
  }
  const zoom = factor => { orbit.zoom = clamp(orbit.zoom * factor, .35, 8); };
  pad.addEventListener('pointerdown', event => {
    if (event.button > 2) return;
    pointers.set(event.pointerId, {x: event.clientX, y: event.clientY, pan: event.button !== 0 || event.shiftKey, touch: event.pointerType === 'touch'});
    pad.setPointerCapture(event.pointerId);
    pinch = 0;
  });
  pad.addEventListener('pointermove', event => {
    const at = pointers.get(event.pointerId);
    if (!at) return;
    const dx = event.clientX - at.x, dy = event.clientY - at.y;
    at.x = event.clientX;
    at.y = event.clientY;
    if (pointers.size === 2) {
      const [m, n] = [...pointers.values()], gap = Math.hypot(m.x - n.x, m.y - n.y);
      if (pinch > 0 && gap > 0) zoom(gap / pinch);
      pinch = gap;
      pan(dx / 2, dy / 2);
    } else if (at.pan) pan(dx, dy);
    else {
      orbit.az += dx * .006;
      if (!at.touch) orbit.el += dy * .005;
    }
    changed();
  });
  for (const type of ['pointerup', 'pointercancel']) pad.addEventListener(type, event => {
    pointers.delete(event.pointerId);
    pinch = 0;
  });
  pad.addEventListener('contextmenu', event => event.preventDefault());
  pad.addEventListener('wheel', event => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    zoom(Math.exp(-event.deltaY * .01));
    changed();
  }, {passive: false});
  pad.addEventListener('dblclick', () => {
    orbit = fresh();
    changed(true);
  });
  pad.addEventListener('keydown', event => {
    const turn = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1]}[event.key];
    if (turn && event.shiftKey) pan(-turn[0] * 24, turn[1] * 24);
    else if (turn) {
      orbit.az += turn[0] * .08;
      orbit.el += turn[1] * .05;
    } else if (event.key === '+' || event.key === '=') zoom(1.15);
    else if (event.key === '-') zoom(1 / 1.15);
    else if (event.key === '0') orbit = fresh();
    else return;
    event.preventDefault();
    changed(event.key === '0');
  });

  return {
    /** Called when the camera was moved by hand; `true` when it was put back. */
    set onmove(listener) { changed = listener; },
    set onstale(listener) { stale = listener; },
    clear,
    /**
     * Shows a repaired clip beside its source.
     * @param next `{figures: [{root, clip}, {root, clip}], chains, spans, frames, duration, looped, stride}`:
     *   raw first, repaired second; `chains`, `spans` and `frames` as in the detection report. A chain's
     *   last joint is where its ring is drawn, and the first `legs` chains (2 unless given) frame the feet;
     *   a chain may be a single joint.
     *   A figure with `spans` of its own shows those rings instead; `hold` keeps a pan set by hand,
     *   for another take of the clip already shown. `follow` surveys a one-shot take: the camera
     *   rides its own track and frames its skin, where the travel is not a straight line.
     * @returns `run` seconds before the clock restarts, the number of `laps` in it, and how `tall` the figure stands in the file's units.
     */
    load(next) {
      clear();
      take = next;
      halves.forEach((h, i) => {
        const {root, clip, spans = next.spans} = next.figures[i];
        h.marks = next.chains.map(() => new Uint8Array(next.frames));
        for (const s of spans) h.marks[s.chain].fill(1, s.first, s.last + 1);
        // Optional field-study overlay: the same sole vertex throughout
        // each external scoring interval, projected onto the common floor.
        for (const samples of next.figures[i].traces ?? []) {
          const geometry = new THREE.BufferGeometry().setFromPoints(samples);
          const positions = geometry.attributes.position;
          for (let j = 0; j < positions.count; j++) positions.setY(j, .004);
          const trail = new THREE.Points(geometry, new THREE.PointsMaterial({
            color: i ? '#008456' : '#c64a00', size: 6, sizeAttenuation: false,
            toneMapped: false, depthTest: false, depthWrite: false, transparent: true,
          }));
          trail.layers.set(h.layer);
          trail.renderOrder = 5;
          h.trails.push(trail);
          scene.add(trail);
        }
        root.traverse(node => {
          node.layers.set(h.layer);
          if (node.isMesh) node.castShadow = node.receiveShadow = true;
          if (node.isSkinnedMesh) node.frustumCulled = false;
          // The stage has its own lights; a lamp from the file would light one half only.
          if (node.isLight) node.visible = false;
        });
        h.root = root;
        h.carrier.add(root);
        h.mixer = new THREE.AnimationMixer(root);
        h.action = h.mixer.clipAction(clip).play();
        h.ends = next.chains.map(names => root.getObjectByName(names.at(-1)));
        h.skeleton = new THREE.SkeletonHelper(root);
        h.skeleton.setColors(new THREE.Color(INK), new THREE.Color(INK));
        Object.assign(h.skeleton.material, {depthTest: false, transparent: true, opacity: .8});
        h.skeleton.layers.set(h.layer);
        h.skeleton.renderOrder = 6;
        h.skeleton.visible = show.bones;
        scene.add(h.skeleton);
      });
      const tall = next.follow && !next.looped ? survey() : measure(), laps = next.looped ? clamp(Math.round(6 / next.duration), 2, 10) : 1;
      if (!next.hold) orbit.x = orbit.y = orbit.z = 0;
      snap = true;
      return {run: next.looped ? next.duration * laps : next.duration + .7, laps, tall};
    },
    setView(name) {
      view = name;
      orbit = fresh();
      snap = true;
    },
    home() { orbit = fresh(); },
    zoom,
    /** Pixels along the top of each half that the figures are kept clear of: the height of what is written there. */
    headroom(pixels) { room.top = pixels; },
    show(flags) {
      Object.assign(show, flags);
      for (const h of halves) if (h.skeleton) h.skeleton.visible = show.bones;
    },
    /** Draws both figures at `seconds` on the shared clock. `dt` only eases the camera; 0 snaps it. Returns the place in the clip, 0 to 1. */
    frame(seconds, dt = 0) {
      if (!take) {
        travel.set(0, 0, 0);
        size = 1;
        boxes.body.set(p.set(-.5, 0, -.5), corner.set(.5, 1.9, .5));
        boxes.feet.copy(boxes.body);
        aim(dt);
        draw();
        return 0;
      }
      const cycle = seconds / take.duration, lap = take.looped ? Math.floor(cycle) : 0, u = clamp(cycle - lap, 0, 1);
      const sample = Math.round(u * (take.frames - 1));
      for (const h of halves) {
        put(h, u * take.duration, lap);
        h.trails.forEach((trail, i) => {
          const {from, to} = take.windows[i];
          const wrap = u < from && to > 1;
          const phase = wrap ? u + 1 : u;
          trail.visible = show.trails && phase >= from && phase <= to;
          if (trail.visible) trail.position.copy(take.stride).multiplyScalar(lap - Number(wrap));
        });
        h.rings.forEach((mesh, i) => {
          const end = h.ends[i];
          mesh.visible = show.marks && !!end && h.marks[i][sample] === 1;
          if (!mesh.visible) return;
          p.setFromMatrixPosition(end.matrixWorld);
          mesh.position.set(p.x, .004 * size, p.z);
          mesh.scale.setScalar(size);
        });
      }
      ride(u, lap, travel);
      aim(dt);
      draw();
      return u;
    },
  };
}
