// 3D stage of the stride instrument. Two slots replay ONE clip: the same joint
// angles on the same rig, sample for sample. They differ only in the forward
// travel of the root: slot A moves at the constant game speed, slot B adds the
// compiled correction. The camera rides at the game speed, so a planted foot
// should move back with the floor lines; what it does instead is drawn on the
// floor at true scale. A contract without a body is drawn as markers only.
import * as THREE from 'three';
import {fmt, signed} from '../03-repair/labels.mjs';
import {fk, between} from './gait.mjs';

export const angles = {quarter: [-.5, .2], side: [0, .03], front: [1.42, .12], top: [-.15, 1.3]};
export const colours = {slots: ['#8a5a12', '#00675e'], refused: '#aa3518'};
const paints = ['#c08a2e', '#008d7c'];

const depth = .3;        // half depth of the drawn floor strip
const hipHalf = .09;     // half distance between the hip joints
const ink = '#18292d', paper = '#fcfdfb', alert = '#cb3915', quiet = '#6f8a86';
const up = new THREE.Vector3(0, 1, 0);
const clamp = THREE.MathUtils.clamp;

export function createStage(viewport, canvas, overlay) {
  const ctx = overlay.getContext('2d');
  const context = canvas.getContext('webgl2', {alpha: true, antialias: true});
  const renderer = context && new THREE.WebGLRenderer({canvas, context, alpha: true, antialias: true});
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, .01, 30);
  const v = new THREE.Vector3(), point = new THREE.Vector3();
  const focus = new THREE.Vector3(), shift = new THREE.Vector3();
  const unitBox = new THREE.BoxGeometry(), sphere = new THREE.SphereGeometry(1, 24, 16);
  const tile = new THREE.PlaneGeometry().rotateX(-Math.PI / 2);
  const shell = new THREE.LatheGeometry([
    [0, -.5], [.58, -.5], [.78, -.43], [.98, .15], [1, .32], [.90, .43], [.66, .5], [0, .5],
  ].map(p => new THREE.Vector2(...p)), 24);
  const material = color => new THREE.MeshStandardMaterial({color, roughness: .48, metalness: .08});
  // Floor lines every 10 cm, fixed to the world: they pass under the camera.
  const lines = every => {
    const at = [];
    for (let k = -40; k <= 40; k++) if ((k % 5 === 0) === (every === 5)) at.push(k / 10, 0, -depth, k / 10, 0, depth);
    return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  };
  const fine = lines(1), coarse = lines(5);

  const view = {yaw: angles.quarter[0], pitch: angles.quarter[1], zoom: 1};
  // `feet` frames the floor and the legs below the knee instead of the whole body.
  const show = {joints: true, marks: true, trails: true, side: true, feet: false};
  const stage = {webgl: Boolean(renderer), view, show, onview: null};
  let width = 0, height = 0;
  let data = null, boxes = null, frame = 0, inspected = 1, pose = null, travel = 0, span = 1;

  function mesh(parent, shape, surface, x = 0, y = 0, z = 0, w = 1, h = 1, d = 1) {
    const item = new THREE.Mesh(shape, surface);
    item.scale.set(w, h, d);
    item.position.set(x, y, z);
    item.castShadow = item.receiveShadow = true;
    parent.add(item);
    return item;
  }
  // An original jointed figure: pelvis, torso and head on the hip, two arms and
  // two legs. Leg 0 is the left one, on the far side of the default camera.
  function mannequin(parent, color) {
    const mats = {paint: material(color), deep: material(new THREE.Color(color).multiplyScalar(.62)), dark: material('#26333e'), porcelain: material('#ebefec')};
    const body = [];
    const part = (...args) => { const item = mesh(...args); body.push(item); return item; };
    const rig = new THREE.Group(), upper = new THREE.Group();
    parent.add(rig);
    rig.add(upper);
    part(upper, sphere, mats.dark, 0, .027, 0, .103, .082, .156);
    part(upper, shell, mats.paint, 0, .065, 0, .116, .13, .166);
    part(upper, shell, mats.dark, .01, .16, 0, .081, .17, .112);
    part(upper, shell, mats.porcelain, .017, .302, 0, .124, .253, .189);
    part(upper, shell, mats.paint, .018, .373, 0, .129, .126, .192);
    part(upper, sphere, mats.dark, .031, .457, 0, .052, .087, .058);
    part(upper, sphere, mats.porcelain, .04, .57, 0, .108, .134, .104);
    part(upper, sphere, mats.dark, .078, .585, 0, .092, .062, .105);
    const arms = [-1, 1].map(side => ({z: side * .209,
      shoulder: part(upper, sphere, mats.dark, .02, .369, side * .209, .066, .066, .061),
      top: part(upper, shell, mats.paint), elbow: part(upper, sphere, mats.dark), fore: part(upper, shell, mats.porcelain),
      hand: part(upper, sphere, mats.dark)}));
    const legs = [0, 1].map(i => {
      const foot = new THREE.Group();
      rig.add(foot);
      return {thigh: part(rig, shell, i ? mats.paint : mats.deep), shin: part(rig, shell, mats.porcelain),
        joint: part(rig, sphere, mats.dark), foot, ankle: part(foot, sphere, mats.dark),
        shoe: part(foot, sphere, i ? mats.paint : mats.deep), sole: part(foot, unitBox, mats.dark)};
    });
    return {rig, upper, arms, legs, mats, body, opacity: 1};
  }
  // One slot per root: its floor strip and lines, its figure, the other slot's
  // figure as a shade for the shared view, and a tolerance band per contact.
  const slots = paints.map((color, i) => {
    const group = new THREE.Group();
    scene.add(group);
    const strip = new THREE.Mesh(tile, new THREE.MeshBasicMaterial({color: '#ffffff', transparent: true, opacity: .5, depthWrite: false}));
    strip.renderOrder = -4;
    const grid = new THREE.Group();
    for (const [shape, opacity] of [[fine, .22], [coarse, .5]]) {
      const item = new THREE.LineSegments(shape, new THREE.LineBasicMaterial({color: 0x839898, transparent: true, opacity, depthWrite: false}));
      item.renderOrder = -3;
      grid.add(item);
    }
    group.add(strip, grid);
    return {group, strip, grid, bands: [], color, sim: mannequin(group, color), shade: mannequin(group, paints[1 - i])};
  });
  const ground = new THREE.Group();
  if (renderer) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    scene.add(new THREE.HemisphereLight(0xf7fbff, 0xbac0ca, 1.62));
    const key = new THREE.DirectionalLight(0xfff7ec, 2.05);
    key.position.set(3, 6, 4);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, {left: -3, right: 3, top: 3, bottom: -3, near: .1, far: 16});
    key.shadow.camera.updateProjectionMatrix();
    key.shadow.normalBias = .003;
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xe2f4ff, 1.55);
    rim.position.set(-2, 3, -4);
    scene.add(rim);
    scene.add(ground);
    const floor = mesh(ground, tile, new THREE.ShadowMaterial({opacity: .13}), 0, 0, 0, 16, 1, 16);
    floor.castShadow = false;
    floor.material.depthWrite = false;
    floor.renderOrder = -2;
  }

  // A faded body is pushed back in depth so coincident surfaces resolve to the
  // solid one instead of flickering.
  function fade(figure, opacity) {
    if (figure.opacity === opacity) return;
    figure.opacity = opacity;
    const on = opacity < 1;
    for (const surface of Object.values(figure.mats)) {
      surface.transparent = on;
      surface.opacity = opacity;
      surface.polygonOffset = on;
      surface.polygonOffsetFactor = surface.polygonOffsetUnits = on ? 2 : 0;
      surface.needsUpdate = true;
    }
    for (const item of figure.body) item.castShadow = !on;
  }
  const split = () => show.side && Boolean(data?.slots[1]);
  const visible = i => Boolean(data.slots[i]) && (split() || i === inspected || !data.slots[inspected]);
  function link(item, a, b, radius) {
    item.position.set(a[0], a[1], a[2]);
    v.set(b[0], b[1], b[2]).sub(item.position);
    item.position.addScaledVector(v, .5);
    item.scale.set(radius, Math.max(.01, v.length() - .03), radius);
    item.quaternion.setFromUnitVectors(up, v.normalize().negate());
  }
  // Pose one figure from FK joint positions; `x` is the root's world travel.
  function place(figure, joints, x) {
    const {rig} = data, lean = -.05;
    figure.rig.position.x = x;
    figure.upper.position.set(joints.hip[0], joints.hip[1], 0);
    figure.upper.rotation.z = lean;
    figure.arms.forEach((arm, i) => {
      const a = pose.arms[i] - lean, bend = a + .28 + .5 * Math.max(0, pose.arms[i]);
      const top = [.02, .369, arm.z], elbow = [top[0] + .25 * Math.sin(a), top[1] - .25 * Math.cos(a), arm.z];
      const hand = [elbow[0] + .22 * Math.sin(bend), elbow[1] - .22 * Math.cos(bend), arm.z];
      link(arm.top, top, elbow, .056);
      link(arm.fore, elbow, hand, .044);
      arm.elbow.position.set(...elbow); arm.elbow.scale.setScalar(.047);
      arm.hand.position.set(...hand); arm.hand.scale.set(.046, .058, .04);
    });
    figure.legs.forEach((leg, i) => {
      const z = (i ? 1 : -1) * hipHalf, {knee, ankle, pitch} = joints.legs[i], long = rig.heel + rig.toe;
      link(leg.thigh, [joints.hip[0], joints.hip[1], z], [knee[0], knee[1], z], .073);
      link(leg.shin, [knee[0], knee[1], z], [ankle[0], ankle[1], z], .058);
      leg.joint.position.set(knee[0], knee[1], z);
      leg.joint.scale.setScalar(.057);
      leg.foot.position.set(ankle[0], ankle[1], z);
      leg.foot.rotation.z = pitch;
      leg.ankle.scale.setScalar(.044);
      // The sole runs from the heel marker to the toe marker of the contract.
      leg.sole.position.set((rig.toe - rig.heel) / 2, .011 - rig.ankle, 0);
      leg.sole.scale.set(long, .022, .084);
      leg.shoe.position.set((rig.toe - rig.heel) / 2 + .01, .034 - rig.ankle, 0);
      leg.shoe.scale.set(long / 2 - .008, .036, .041);
    });
  }

  // Analytic framing: the half extents of the content box along the camera's
  // right and up axes give the exact orthographic frustum for any orbit angle.
  // The box rides with the camera at the game speed.
  function aim() {
    if (!width || !height || !boxes) return;
    const box = show.feet ? boxes.feet : boxes.body;
    const {yaw, pitch, zoom} = view;
    const sy = Math.sin(yaw), cy = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch);
    const halfW = box.ex * Math.abs(cy) + box.ez * Math.abs(sy);
    const halfH = box.ex * Math.abs(sy * sp) + box.ey * cp + box.ez * Math.abs(cy * sp);
    const count = split() ? 2 : 1;
    const scale = zoom * Math.min(width * .94 / (2 * count * halfW), height * .9 / (2 * halfH));
    camera.right = width / (2 * scale);
    camera.left = -camera.right;
    camera.top = height / (2 * scale);
    camera.bottom = -camera.top;
    camera.position.set(sy * cp, sp, cy * cp).multiplyScalar(7);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    focus.set(travel + box.cx, box.cy, 0);
    shift.set(cy, 0, -sy).multiplyScalar(count === 2 ? camera.right / 2 : 0);
    slots[0].group.position.copy(focus).negate().sub(shift);
    slots[1].group.position.copy(focus).negate().add(shift);
    ground.position.y = -focus.y;
    // The floor strip runs as far as its slot's share of the view, not only
    // under the content box.
    span = Math.min(3.9, Math.max(box.ex, .86 * camera.right / count / Math.max(.3, Math.abs(cy))));
    for (const {strip, grid} of slots) {
      strip.position.set(focus.x, 0, 0);
      strip.scale.set(2 * span, 1, 2 * depth);
      grid.position.x = Math.round(focus.x * 2) / 2;
    }
  }

  function project(p, group, out = {}) {
    point.set(p[0], p[1], p[2] ?? 0).add(group.position).project(camera);
    out.x = (1 + point.x) * width / 2;
    out.y = (1 - point.y) * height / 2;
    return out;
  }
  function stroke(a, b, color, weight, dash) {
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
    if (dash) ctx.setLineDash(dash);
    ctx.strokeStyle = color; ctx.lineWidth = weight; ctx.stroke();
    if (dash) ctx.setLineDash([]);
  }
  function ring({x, y}, r, color, fill = '#ffffffde') {
    ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI);
    ctx.fillStyle = fill; ctx.fill();
    ctx.lineWidth = 1.8; ctx.strokeStyle = color; ctx.stroke();
  }
  // Labels are queued and placed by rank at the end of a draw: one that would
  // cover a more important label is left out rather than printed over it.
  const queue = [];
  function label(str, x, y, color, align = 'left', rank = 2) {
    queue.push({str, x, y, color, align, rank});
  }
  function print() {
    queue.sort((a, b) => a.rank - b.rank);
    const placed = [];
    ctx.textBaseline = 'middle';
    for (const {str, x, y, color, align} of queue) {
      const wide = ctx.measureText(str).width + 8;
      const left = (align === 'left' ? x : align === 'right' ? x - wide + 8 : x - wide / 2 + 4) - 4;
      if (left < 0 || left + wide > width || placed.some(([l, t, r, b]) => left < r && left + wide > l && y - 8 < b && y + 8 > t)) continue;
      placed.push([left, y - 8, left + wide, y + 8]);
      ctx.textAlign = align;
      ctx.strokeStyle = '#f6f9f8'; ctx.lineWidth = 4; ctx.strokeText(str, x, y);
      ctx.fillStyle = color; ctx.fillText(str, x, y);
    }
    queue.length = 0;
  }
  // Floor scale along the near edge of the strip, in world metres: a tick every
  // 10 cm, a number every half metre. It moves back as the camera rides on.
  function ruler(group, annotate) {
    const metre = width / (camera.right - camera.left) * Math.abs(Math.cos(view.yaw));
    if (metre * .1 < 5) return;
    const left = focus.x - span, right = focus.x + span;
    const from = Math.ceil(left * 10 - 1e-9), to = Math.floor(right * 10 + 1e-9);
    stroke(project([left, 0, depth], group), project([right, 0, depth], group), quiet, 1);
    for (let k = from; k <= to; k++) {
      const a = project([k / 10, 0, depth], group), marked = k % 5 === 0;
      stroke(a, {x: a.x, y: a.y + (marked ? 6 : 3)}, quiet, 1);
      if (annotate && marked) label(`${fmt(k / 10, 1)} m`, a.x, a.y + 14, quiet, 'center', 5);
    }
  }
  // Forward position of contact k in the clip at fractional frame j of its
  // window, before locomotion: from the drawn FK, or between marker samples.
  function local(k, j, joints) {
    const contact = data.contacts[k];
    if (joints) return joints.legs[contact.leg][contact.point];
    const row = data.rows[k], i = Math.min(Math.floor(j), row.length - 2);
    return [row[i] + (j - i) * (row[i + 1] - row[i]), 0];
  }
  // The plant contact k is in, or was last in, under one slot's root: how far
  // into its window the clip is, whether it is still planted, and the best
  // stationary anchor the study measured for it, carried to this repeat.
  function plantOf(k, run) {
    const contact = data.contacts[k], turnOf = Math.floor((frame - contact.start) / data.N);
    const j = frame - contact.start - turnOf * data.N;
    return {j, live: j <= contact.length - 1, anchor: run.anchors[k] + turnOf * data.speed * data.T};
  }
  // The tolerance band of every planted contact, as floor geometry so that a
  // foot standing on it covers it.
  function bandsOf(slot, i) {
    const run = data.slots[i];
    slot.bands.forEach((band, k) => {
      const plant = k < data.contacts.length && show.marks ? plantOf(k, run) : null;
      band.visible = Boolean(plant?.live);
      if (!band.visible) return;
      band.position.set(plant.anchor, .001, data.contacts[k].z);
      band.scale.set(2 * data.tolerance, 1, .13);
    });
  }
  // Contacts on the floor of one slot: the anchor of each plant, the stretch of
  // floor its marker has swept so far, and the marker itself.
  function contacts(slot, i, joints, annotate) {
    const {dt, tolerance} = data, run = data.slots[i], {group} = slot;
    const root = run.position(frame * dt);
    data.contacts.forEach((contact, k) => {
      const {j, live, anchor} = plantOf(k, run), z = contact.z;
      // Swept so far: the extremes of the samples passed, and the marker now.
      const upto = Math.min(contact.length - 1, Math.floor(j)), dev = run.dev[k];
      let low = Infinity, high = -Infinity;
      for (let s = 0; s <= upto; s++) { low = Math.min(low, dev[s]); high = Math.max(high, dev[s]); }
      let now = null;
      if (live) {
        const [x, y] = local(k, j, joints);
        now = {x: root + x, y, d: root + x - anchor};
        low = Math.min(low, now.d); high = Math.max(high, now.d);
      }
      const over = Math.max(high, -low) > tolerance + 1e-9;
      ctx.globalAlpha = live ? 1 : .4;
      if (show.marks) {
        const a = project([anchor, 0, z - .075], group), b = project([anchor, 0, z + .075], group);
        stroke(a, b, paper, 3.5); stroke(a, b, ink, 1.4);
      }
      if (show.trails && high > low) {
        const a = project([anchor + low, 0, z], group), b = project([anchor + high, 0, z], group);
        stroke(a, b, paper, 6); stroke(a, b, over ? alert : slot.color, 3.2);
      }
      ctx.globalAlpha = 1;
      if (!live) return;
      const at = project([now.x, now.y, z], group);
      ring(at, joints ? 4 : 6, Math.abs(now.d) > tolerance + 1e-9 ? alert : slot.color, paper);
      if (annotate) label(`${contact.label} ${signed(now.d * 1000, 0)} mm`, at.x + (contact.z > 0 ? 9 : -9), at.y + (joints ? 13 : -14), Math.abs(now.d) > tolerance + 1e-9 ? alert : ink, contact.z > 0 ? 'left' : 'right', 1 + (contact.z > 0 ? 0 : 1));
    });
  }
  function skeleton(joints, x, group, color) {
    const at = (p, z) => project([x + p[0], p[1], z], group);
    if (!renderer) {
      stroke(at(joints.hip, 0), at([joints.hip[0] + .03, joints.hip[1] + .46], 0), color, 8);
      ring(at([joints.hip[0] + .06, joints.hip[1] + .57], 0), 9, color);
    }
    joints.legs.forEach((leg, i) => {
      const z = (i ? 1 : -1) * hipHalf, hip = at(joints.hip, z), knee = at(leg.knee, z), end = at(leg.ankle, z);
      if (!renderer) {
        stroke(hip, knee, color, 10); stroke(knee, end, color, 7);
        stroke(at(leg.heel, z), at(leg.toe, z), color, 4);
      }
      if (show.joints) {
        stroke(hip, knee, '#ffffff95', 1); stroke(knee, end, '#ffffff95', 1);
        ring(hip, 3.5, color); ring(knee, 4, color); ring(end, 3, color);
      }
    });
  }

  function draw() {
    if (!width || !height) return;
    ctx.clearRect(0, 0, width, height);
    if (!data) {
      for (const {group} of slots) group.visible = false;
      renderer?.render(scene, camera);
      return;
    }
    const {N, dt, clip, rig} = data, t = frame * dt;
    travel = data.speed * t;
    aim();
    // One pose for both slots: the clip sample, or the linear blend of the two
    // samples around a time between them.
    let joints = null;
    if (clip) {
      const i = Math.floor(frame), a = clip[((i % N) + N) % N];
      pose = frame === i ? a : between(a, clip[(i + 1) % N], frame - i);
      joints = fk(pose, rig);
    }
    const two = split();
    slots.forEach((slot, i) => {
      slot.group.visible = visible(i);
      if (!slot.group.visible) return;
      const run = data.slots[i], other = data.slots[1 - i];
      bandsOf(slot, i);
      slot.sim.rig.visible = Boolean(joints);
      slot.shade.rig.visible = Boolean(joints) && !two && Boolean(other);
      if (!joints) return;
      place(slot.sim, joints, run.position(t));
      fade(slot.sim, 1);
      if (slot.shade.rig.visible) { place(slot.shade, joints, other.position(t)); fade(slot.shade, .3); }
    });
    renderer?.render(scene, camera);
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.font = `600 ${width < 500 ? 11 : 12}px ui-monospace, monospace`;
    const annotate = width >= (two ? 560 : 300) && height >= 200;
    slots.forEach((slot, i) => {
      if (!visible(i)) return;
      const run = data.slots[i];
      ruler(slot.group, annotate);
      contacts(slot, i, joints, annotate);
      if (joints) skeleton(joints, run.position(t), slot.group, colours.slots[i]);
      // The root itself: where the hip is now against the constant-speed ride.
      if (show.marks) {
        const x = run.position(t), base = project([x, 0, 0], slot.group), ride = project([travel, 0, 0], slot.group);
        stroke({x: ride.x, y: ride.y - 5}, {x: ride.x, y: ride.y + 5}, quiet, 1.4);
        if (Math.abs(base.x - ride.x) >= 1) stroke(ride, base, colours.slots[i], 2.4);
        ring(base, 3, colours.slots[i], colours.slots[i]);
        if (annotate && i === 1) label(`root ${signed((x - travel) * 1000, 0)} mm`, base.x, base.y + 13, colours.slots[i], 'center', 3);
      }
    });
    print();
  }

  // `next` is null (nothing to show) or {N, dt, T, speed, tolerance, clip, rig,
  // contacts: [{label, start, length, leg, point, z}], rows, extent: {back, front, top},
  // slots: [A, B]}. `clip` and `rig` are null for a contract without a body.
  // A slot is {position(seconds), anchors, dev} from the study's own measure, or
  // null when there is no root to replay.
  stage.set = next => {
    data = next;
    if (!data) { boxes = null; return draw(); }
    const {extent: {back, front, top}} = data, ex = Math.max(front, -back) + .16;
    const frameOf = (bottom, high) => ({cx: 0, cy: (high + bottom) / 2, ex, ey: (high - bottom) / 2, ez: .32});
    boxes = {body: frameOf(-.05, top + .03), feet: frameOf(-.09, Math.min(top + .03, .42))};
    slots.forEach((slot, i) => {
      while (slot.bands.length < data.contacts.length) {
        const band = new THREE.Mesh(tile, new THREE.MeshBasicMaterial({color: paints[i], transparent: true, opacity: .5, depthWrite: false}));
        band.renderOrder = -1;
        slot.group.add(band);
        slot.bands.push(band);
      }
    });
    draw();
  };
  // `at` is a frame of the timeline and may lie between two samples; `which`
  // selects the slot that is drawn solid when the two share one space.
  stage.seek = (at, which) => { frame = at; inspected = which; draw(); };
  stage.reframe = draw;
  stage.orbit = (yaw, pitch) => {
    view.yaw = clamp(yaw, -1.5, 1.5); view.pitch = clamp(pitch, 0, 1.35);
    draw(); stage.onview?.();
  };
  stage.zoom = factor => {
    view.zoom = clamp(factor, .4, 8);
    draw(); stage.onview?.();
  };
  stage.resize = () => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    width = viewport.clientWidth; height = viewport.clientHeight;
    overlay.width = Math.round(width * dpr); overlay.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    renderer?.setDrawingBufferSize(width, height, dpr);
    draw();
  };

  let drag = null;
  overlay.onpointerdown = e => {
    if (drag || e.button !== 0) return;
    overlay.setPointerCapture(e.pointerId);
    drag = {id: e.pointerId, x: e.clientX, y: e.clientY, yaw: view.yaw, pitch: view.pitch};
  };
  overlay.onpointermove = e => {
    if (e.pointerId === drag?.id) stage.orbit(drag.yaw - (e.clientX - drag.x) * .008, drag.pitch + (e.clientY - drag.y) * .006);
  };
  overlay.onlostpointercapture = () => { drag = null; };
  overlay.onkeydown = e => {
    const dx = (e.key === 'ArrowLeft') - (e.key === 'ArrowRight');
    const dy = (e.key === 'ArrowUp') - (e.key === 'ArrowDown');
    const dz = (e.key === '+' || e.key === '=') - (e.key === '-');
    if (!dx && !dy && !dz) return;
    e.preventDefault();
    if (dz) stage.zoom(view.zoom * (dz > 0 ? 1.25 : .8));
    else stage.orbit(view.yaw + dx * .08, view.pitch + dy * .05);
  };
  // A plain wheel scrolls the page whenever the page can scroll (narrow layout).
  overlay.addEventListener('wheel', e => {
    const page = document.scrollingElement;
    if (!e.ctrlKey && page.scrollHeight > page.clientHeight + 1) return;
    e.preventDefault();
    stage.zoom(view.zoom * Math.exp(-e.deltaY * .0015));
  }, {passive: false});
  return stage;
}
