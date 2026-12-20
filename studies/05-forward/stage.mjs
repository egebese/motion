// 3D stage for the forward-physics instrument. It keeps the mannequin, platforms
// and lighting of Study 03, but poses the whole body from simulator output: the
// pelvis and upper assembly turn by the torso pitch, the upper assembly rides the
// waist rail, and each sole turns about its ankle. The plan is a ghost in the
// simulated figure's space. Everything is drawn at true scale; annotations are
// projected onto a 2D layer so they stay legible.
import * as THREE from 'three';
import {fmt, signed} from '../03-repair/labels.mjs';

export const angles = {quarter: [-.42, .24], side: [0, .02], front: [1.45, .12], top: [-.2, 1.3]};
// Fixed data colours: the plan, then slot A (PD only) and slot B (feedforward).
export const colours = {plan: '#475281', trials: ['#8a5a12', '#00675e']};
const paints = {plan: '#6878b0', trials: ['#c08a2e', '#008d7c']};

const forceScale = .00055; // metres of arrow per newton, as in Studies 02 and 03
const railReach = .18, railHeight = .135, shoe = .06;
const kickHeight = .36;    // the unplanned force acts here above the hip, on the upper assembly
const pad = .012;          // heel and toe contact spheres: radius and height of their centres
const tolerance = {hip: .03, ankle: .01}; // gate radii in metres
const gate = {hipMm: 30, driftMm: 10, pitchDeg: 5};
const ink = '#18292d', paper = '#fcfdfb', alert = '#cb3915', shove = '#ac4b16', quiet = '#6f8a86';
const up = new THREE.Vector3(0, 1, 0);
const clamp = THREE.MathUtils.clamp;
const degrees = 180 / Math.PI;

export function createStage(viewport, canvas, overlay) {
  const ctx = overlay.getContext('2d');
  const context = canvas.getContext('webgl2', {alpha: true, antialias: true});
  const renderer = context && new THREE.WebGLRenderer({canvas, context, alpha: true, antialias: true});
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, .01, 30);
  const v = new THREE.Vector3(), point = new THREE.Vector3();
  const focus = new THREE.Vector3(), shift = new THREE.Vector3();
  const unitBox = new THREE.BoxGeometry(), sphere = new THREE.SphereGeometry(1, 24, 16);
  const shell = new THREE.LatheGeometry([
    [0, -.5], [.58, -.5], [.78, -.43], [.98, .15], [1, .32], [.90, .43], [.66, .5], [0, .5],
  ].map(p => new THREE.Vector2(...p)), 24);
  const material = color => new THREE.MeshStandardMaterial({color, roughness: .48, metalness: .08});
  const platform = material('#b5c6ca'), lip = material('#eef3f0');

  const view = {yaw: angles.quarter[0], pitch: angles.quarter[1], zoom: 1};
  // `fit` frames every simulated pose of the drawn slots instead of the planned
  // motion: a failed run may leave the plan by metres and pass below the
  // platforms. `leaves` says, per slot, whether its run does.
  const show = {joints: true, forces: true, trails: true, side: false, fit: false};
  const stage = {webgl: Boolean(renderer), view, show, onview: null, leaves: [false, false]};
  let width = 0, height = 0;
  let data = null, boxes = null, frame = 0, inspected = 1;

  function mesh(parent, shape, surface, x = 0, y = 0, z = 0, w = 1, h = 1, d = 1) {
    const item = new THREE.Mesh(shape, surface);
    item.scale.set(w, h, d);
    item.position.set(x, y, z);
    item.castShadow = item.receiveShadow = true;
    parent.add(item);
    return item;
  }
  // `upper` sits on the hip and carries the torso pitch. Inside it the pelvis and
  // the rail are fixed; the torso and the rail shoe slide by the carriage offset.
  function mannequin(parent, color) {
    const mats = {paint: material(color), dark: material('#26333e'), porcelain: material('#ebefec')};
    const body = [];
    const part = (...args) => { const item = mesh(...args); body.push(item); return item; };
    const rig = new THREE.Group(), upper = new THREE.Group(), torso = new THREE.Group();
    const rail = new THREE.Group(), slider = new THREE.Group();
    parent.add(rig);
    rig.add(upper);
    upper.add(torso, rail);
    rail.add(slider);
    part(upper, sphere, mats.dark, 0, .027, 0, .103, .082, .156);
    part(upper, shell, mats.paint, 0, .065, 0, .116, .13, .166);
    part(rail, unitBox, mats.dark, 0, railHeight, 0, 2 * railReach + shoe, .014, .05);
    for (const end of [-1, 1]) part(rail, unitBox, mats.dark, end * (railReach + shoe / 2 + .005), railHeight + .006, 0, .01, .026, .075);
    part(slider, unitBox, mats.dark, 0, railHeight + .012, 0, shoe, .026, .075);
    part(slider, unitBox, mats.porcelain, 0, railHeight + .031, 0, .21, .012, .27);
    part(torso, shell, mats.dark, .01, .16, 0, .081, .17, .112);
    part(torso, shell, mats.porcelain, .017, .302, 0, .124, .253, .189);
    part(torso, shell, mats.paint, .018, .373, 0, .129, .126, .192);
    part(torso, sphere, mats.dark, .031, .457, 0, .052, .087, .058);
    part(torso, sphere, mats.porcelain, .04, .57, 0, .108, .134, .104);
    part(torso, sphere, mats.dark, .078, .585, 0, .092, .062, .105);
    for (const side of [-1, 1]) {
      const z = side * .209;
      part(torso, sphere, mats.dark, .02, .369, z, .066, .066, .061);
      part(torso, shell, mats.paint, -.021, .246, z, .056, .212, .057).rotation.z = -.34;
      part(torso, sphere, mats.dark, -.058, .135, z, .049, .048, .049);
      part(torso, shell, mats.porcelain, .01, .057, z, .044, .185, .044).rotation.z = .73;
      part(torso, sphere, mats.dark, .085, -.027, z, .048, .061, .04);
    }
    // The foot group sits on the ankle point, which lies in the sole plane. The
    // only colliding geometry of the model is the heel and toe pad of each foot.
    const legs = [0, 1].map(() => {
      const foot = new THREE.Group();
      rig.add(foot);
      return {thigh: part(rig, shell, mats.paint), shin: part(rig, shell, mats.porcelain),
        joint: part(rig, sphere, mats.dark), foot,
        tip: part(foot, sphere, mats.paint, 0, .03, 0, .04, .023, .04),
        sole: part(foot, unitBox, mats.dark),
        pads: [part(foot, sphere, mats.dark), part(foot, sphere, mats.dark)]};
    });
    return {rig, upper, torso, rail, slider, legs, mats, body, ghost: false};
  }
  // One slot per compared controller: its terrain, the plan and the simulation.
  const slots = paints.trials.map(color => {
    const group = new THREE.Group();
    scene.add(group);
    const blocks = [0, 1].map(() => [mesh(group, unitBox, platform), mesh(group, unitBox, lip)]);
    return {group, blocks, plan: mannequin(group, paints.plan), sim: mannequin(group, color)};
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
    const grid = new THREE.GridHelper(16, 160, 0x839898, 0x839898);
    grid.position.y = -.081;
    grid.material.transparent = true;
    grid.material.opacity = .18;
    scene.add(ground);
    ground.add(grid);
    const floor = mesh(ground, new THREE.PlaneGeometry(16, 16), new THREE.ShadowMaterial({opacity: .12}), 0, -.082);
    floor.rotation.x = -Math.PI / 2;
    floor.castShadow = false;
    // Only the pads collide: a failed body may sink below this plane and must
    // stay visible there.
    floor.material.depthWrite = false;
  }

  // The ghost is pushed back in depth so coincident surfaces resolve to the
  // solid figure instead of flickering.
  function ghost(figure, on) {
    if (figure.ghost === on) return;
    figure.ghost = on;
    for (const surface of Object.values(figure.mats)) {
      surface.transparent = on;
      surface.opacity = on ? .34 : 1;
      surface.polygonOffset = on;
      surface.polygonOffsetFactor = surface.polygonOffsetUnits = on ? 2 : 0;
      surface.needsUpdate = true;
    }
    for (const item of figure.body) item.castShadow = !on;
  }
  const split = () => Boolean(show.side && data?.trials[0] && data?.trials[1]);
  const lone = () => data?.trials[inspected] ? inspected : data?.trials[0] ? 0 : 1;
  const visible = i => split() || i === lone();
  function link(item, a, b, radius) {
    item.position.fromArray(a);
    v.fromArray(b).sub(item.position);
    item.position.addScaledVector(v, .5);
    item.scale.set(radius, Math.max(.01, v.length() - .035), radius);
    item.quaternion.setFromUnitVectors(up, v.normalize().negate());
  }
  // A point fixed to the pitched pelvis frame, in world coordinates.
  function carried(pose, x, y) {
    const a = pose.pitch ?? 0, c = Math.cos(a), s = Math.sin(a);
    return [pose.hip[0] + c * x - s * y, pose.hip[1] + s * x + c * y, 0];
  }
  // A point fixed to a foot: `x` along the sole from the ankle, `y` above it.
  function shod(leg, x, y = 0) {
    const a = leg.foot ?? 0, c = Math.cos(a), s = Math.sin(a);
    return [leg.ankle[0] + c * x - s * y, leg.ankle[1] + s * x + c * y, leg.ankle[2]];
  }
  function place(figure, pose) {
    const {sole} = data.options, u = pose.carriage ?? 0;
    figure.upper.position.fromArray(pose.hip);
    figure.upper.rotation.z = pose.pitch ?? 0;
    figure.torso.position.x = figure.slider.position.x = u;
    figure.rail.visible = data.railed;
    for (let i = 0; i < 2; i++) {
      const leg = i ? pose.front : pose.rear;
      const {thigh, shin, joint, foot, sole: plate, pads} = figure.legs[i];
      link(thigh, leg.hip, leg.knee, .073);
      link(shin, leg.knee, leg.ankle, .058);
      joint.position.fromArray(leg.knee);
      joint.scale.setScalar(.057);
      foot.position.fromArray(leg.ankle);
      foot.rotation.z = leg.foot ?? 0;
      // Heel sole/3 behind and toe 2·sole/3 ahead of the ankle, as in Study 02.
      const shown = sole > .004;
      plate.visible = shown;
      plate.position.set(sole / 6, pad + .003, 0);
      plate.scale.set(Math.max(sole, .001), .012, .084);
      pads.forEach((item, k) => {
        item.visible = shown;
        item.position.set(k ? 2 * sole / 3 : -sole / 3, pad, 0);
        item.scale.set(pad, pad, .04);
      });
    }
  }

  // Analytic framing: the half extents of the content box along the camera's
  // right and up axes give the exact orthographic frustum for any orbit angle.
  function aim() {
    if (!width || !height || !boxes) return;
    const box = !show.fit ? boxes.plan : split() ? boxes.all : boxes.each[lone()];
    const {yaw, pitch, zoom} = view;
    const sy = Math.sin(yaw), cy = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch);
    const halfW = box.ex * Math.abs(cy) + box.ez * Math.abs(sy);
    const halfH = box.ex * Math.abs(sy * sp) + box.ey * cp + box.ez * Math.abs(cy * sp);
    const count = split() ? 2 : 1;
    const scale = zoom * Math.min(width * .9 / (2 * count * halfW), height * .88 / (2 * halfH));
    camera.right = width / (2 * scale);
    camera.left = -camera.right;
    camera.top = height / (2 * scale);
    camera.bottom = -camera.top;
    camera.position.set(sy * cp, sp, cy * cp).multiplyScalar(7);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    // Past 1× the view centre slides from the whole motion to the pelvis: the
    // planned one, so a simulated body that leaves it visibly leaves the centre.
    const hip = data.plan?.[frame]?.hip ?? (data.trials[inspected] ?? data.trials[0] ?? data.trials[1])?.[frame]?.pose.hip;
    focus.copy(box.center);
    if (hip && zoom > 1 && hip.every(Number.isFinite)) focus.lerp(v.fromArray(hip), Math.min(1, zoom - 1));
    shift.set(cy, 0, -sy).multiplyScalar(count === 2 ? camera.right / 2 : 0);
    slots[0].group.position.copy(focus).negate().sub(shift);
    slots[1].group.position.copy(focus).negate().add(shift);
    ground.position.y = -focus.y;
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
  // A tolerance sphere at true scale; skipped while it is too small to read.
  function allowance({x, y}, r, color) {
    if (!(r >= 3)) return;
    ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI);
    ctx.setLineDash([3, 3]); ctx.lineWidth = 1.3; ctx.strokeStyle = color; ctx.stroke();
    ctx.setLineDash([]);
  }
  function label(str, x, y, color, align = 'left') {
    ctx.textAlign = align; ctx.textBaseline = 'middle';
    ctx.strokeStyle = '#f6f9f8'; ctx.lineWidth = 4; ctx.strokeText(str, x, y);
    ctx.fillStyle = color; ctx.fillText(str, x, y);
  }
  function arrow(a, b, color) {
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
    if (!(len >= 1)) return;
    const head = Math.min(10, len * .75);
    ctx.save(); ctx.translate(a.x, a.y); ctx.rotate(Math.atan2(dy, dx));
    const shaft = {x: len - head / 2, y: 0}, start = {x: 0, y: 0};
    stroke(start, shaft, paper, 5);
    stroke(start, shaft, color, 2.6);
    ctx.beginPath(); ctx.moveTo(len - head, -head * .43); ctx.lineTo(len, 0); ctx.lineTo(len - head, head * .43);
    ctx.fillStyle = color; ctx.fill();
    ctx.restore();
  }
  function trail(rows, hipOf, group, color, dash) {
    ctx.beginPath();
    const p = {};
    rows.forEach((row, t) => {
      project(hipOf(row), group, p);
      if (t) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y);
    });
    ctx.setLineDash(dash); ctx.strokeStyle = color; ctx.lineWidth = 1.7; ctx.stroke();
    ctx.setLineDash([]);
  }
  function targets(group) {
    const {stride, rise} = data.options;
    for (const target of [[0, 0, -.1], [stride, rise, .1]]) {
      const goal = project(target, group);
      if (!renderer) {
        const [x, y, z] = target;
        stroke(project([x - .16, y, z], group), project([x + .24, y, z], group), '#557073', 3);
      }
      ring(goal, 5, '#183b3e');
      stroke({x: goal.x - 3, y: goal.y}, {x: goal.x + 3, y: goal.y}, '#183b3e', 1.7);
      stroke({x: goal.x, y: goal.y - 3}, {x: goal.x, y: goal.y + 3}, '#183b3e', 1.7);
    }
  }
  function skeleton(pose, group, color, faint) {
    const {sole} = data.options, u = pose.carriage ?? 0;
    ctx.globalAlpha = faint ? .6 : 1;
    if (!renderer) {
      if (data.railed) stroke(project(pose.hip, group), project(carried(pose, 0, railHeight), group), color, 8);
      stroke(project(carried(pose, u, data.railed ? railHeight : 0), group), project(carried(pose, u, .46), group), color, 8);
      ring(project(carried(pose, u + .04, .57), group), 9, color);
    }
    for (const leg of [pose.rear, pose.front]) {
      const hip = project(leg.hip, group), knee = project(leg.knee, group), end = project(leg.ankle, group);
      if (!renderer) {
        stroke(hip, knee, color, 10); stroke(knee, end, color, 7);
        if (sole > .004) stroke(project(shod(leg, -sole / 3), group), project(shod(leg, 2 * sole / 3), group), color, 4);
      }
      if (show.joints) {
        stroke(hip, knee, '#ffffff95', 1); stroke(knee, end, '#ffffff95', 1);
        ring(hip, 3.5, color); ring(knee, 4, color); ring(end, 3, color);
      }
    }
    ctx.globalAlpha = 1;
  }
  // What the gates measure, at true scale: the dashed circles are the 30 mm and
  // 10 mm allowances around the planned hip and ankles; the connectors are the
  // simulated displacement. Past its gate a mark turns red.
  function errors(plan, row, group, color, annotate) {
    const {pose} = row, scale = width / (camera.right - camera.left);
    const u = pose.carriage ?? 0;
    const a = project(plan.hip, group), b = project(pose.hip, group);
    const hipBad = row.hipMm > gate.hipMm;
    allowance(a, tolerance.hip * scale, hipBad ? alert : quiet);
    stroke(a, b, paper, 5); stroke(a, b, hipBad ? alert : color, 2.4);
    if (annotate) label(`Kalça ${fmt(row.hipMm, 1)} mm`, Math.min(a.x, b.x) - Math.max(10, tolerance.hip * scale + 6), a.y, hipBad ? alert : ink, 'right');
    const driftBad = row.driftMm > gate.driftMm;
    let worst = null, most = -1;
    for (const side of ['rear', 'front']) {
      const from = project(plan[side].ankle, group), to = project(pose[side].ankle, group);
      allowance(from, tolerance.ankle * scale, driftBad ? alert : quiet);
      stroke(from, to, paper, 5); stroke(from, to, driftBad ? alert : color, 2.4);
      const moved = Math.abs(pose[side].ankle[0] - plan[side].ankle[0]);
      if (moved > most) { most = moved; worst = from; }
    }
    if (annotate && worst) label(`Kayma ${fmt(row.driftMm, 1)} mm`, worst.x, worst.y + Math.max(17, tolerance.ankle * scale + 9), driftBad ? alert : ink, 'center');
    // Torso axes: the planned one is upright unless the plan carries a pitch.
    const pitchBad = row.pitchDeg > gate.pitchDeg;
    stroke(project(carried(plan, plan.carriage ?? 0, .16), group), project(carried(plan, plan.carriage ?? 0, .66), group), colours.plan, 1.3, [4, 3]);
    stroke(project(carried(pose, u, .16), group), project(carried(pose, u, .66), group), pitchBad ? alert : color, 1.6);
    if (annotate) {
      const top = project(carried(pose, u + .04, .76), group);
      label(`Eğim ${signed((pose.pitch ?? 0) * degrees, 1)}°`, top.x, top.y, pitchBad ? alert : ink, 'center');
    }
    if (!data.railed) return;
    // Rail travel from the pelvis-fixed zero mark; the hollow mark is the plan's.
    const zero = project(carried(pose, 0, railHeight), group), now = project(carried(pose, u, railHeight), group);
    if (!renderer) stroke(project(carried(pose, -railReach, railHeight), group), project(carried(pose, railReach, railHeight), group), '#557073', 3);
    stroke(zero, now, paper, 5); stroke(zero, now, color, 2.6);
    ring(zero, 2.5, ink); ring(now, 3.5, color);
    ring(project(carried(pose, plan.carriage ?? 0, railHeight), group), 4.5, colours.plan, '#ffffff00');
  }
  function forces(row, group, annotate) {
    const {pose, normal, kickN} = row, {sole} = data.options;
    const total = normal[0] + normal[1];
    ['rear', 'front'].forEach((side, i) => {
      const base = shod(pose[side], sole / 6);
      const a = project(base, group), b = project([base[0], base[1] + normal[i] * forceScale, base[2]], group);
      // Below 2% of the total this foot counts as having lost contact.
      const lost = !(total > 0) || normal[i] < .02 * total;
      arrow(a, b, ink);
      ring(a, 3.5, lost ? alert : ink, lost ? '#ffffffde' : paper);
      if (annotate) label(lost ? `Temas yok · ${fmt(normal[i], 0)} N` : `${fmt(normal[i], 0)} N`, a.x + (i ? 12 : -12), Math.min(a.y, b.y) - 4, lost ? alert : ink, i ? 'left' : 'right');
    });
    if (!kickN) return;
    const at = carried(pose, pose.carriage ?? 0, kickHeight);
    const a = project(at, group), b = project([at[0] + kickN * forceScale, at[1], 0], group);
    arrow(a, b, shove);
    // A fractional force keeps its first decimal: 22.5 N is not drawn as 23 N.
    if (annotate) label(`Beklenmeyen ${signed(kickN, Number.isInteger(kickN) ? 0 : 1)} N`, b.x + (b.x >= a.x ? 8 : -8), b.y - 9, shove, b.x >= a.x ? 'left' : 'right');
  }

  function draw() {
    if (!width || !height) return 0;
    const started = performance.now();
    ctx.clearRect(0, 0, width, height);
    if (!data) {
      for (const {group} of slots) group.visible = false;
      renderer?.render(scene, camera);
      return 0;
    }
    if (view.zoom > 1) aim();
    const plan = data.plan?.[frame] ?? null;
    const rows = data.trials.map(frames => frames?.[frame] ?? null);
    slots.forEach((slot, i) => {
      slot.group.visible = visible(i);
      if (!slot.group.visible) return;
      slot.plan.rig.visible = Boolean(plan);
      slot.sim.rig.visible = Boolean(rows[i]);
      if (plan) place(slot.plan, plan);
      if (rows[i]) place(slot.sim, rows[i].pose);
      ghost(slot.plan, Boolean(rows[i]));
    });
    renderer?.render(scene, camera);
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.font = `600 ${width < 500 ? 11 : 12}px ui-monospace, monospace`;
    const annotate = width >= (split() ? 680 : 340) && height >= 220;
    slots.forEach(({group}, i) => {
      if (!visible(i)) return;
      const color = colours.trials[i], row = rows[i];
      if (show.trails) {
        if (data.plan) trail(data.plan, pose => pose.hip, group, colours.plan, [5, 4]);
        if (data.trials[i]) trail(data.trials[i], item => item.pose.hip, group, color, []);
      }
      targets(group);
      if (plan) skeleton(plan, group, colours.plan, Boolean(row));
      if (row) skeleton(row.pose, group, color, false);
      if (plan && row && show.joints) errors(plan, row, group, color, annotate);
      if (row && show.forces) forces(row, group, annotate);
    });
    return performance.now() - started;
  }

  // `next` is null (nothing to show) or {options, railed, plan, trials: [A, B]}:
  // `plan` is the reference pose list or null, each trial a row list or null.
  stage.set = next => {
    data = next;
    stage.leaves = [false, false];
    if (!data) { boxes = null; return draw(); }
    const {stride, rise, sole} = data.options;
    let top = rise + .4, bottom = -.08, left = -.26 - sole / 3, right = stride + .26 + 2 * sole / 3;
    const reach = data.railed ? railReach + shoe : .2;
    const frameOf = () => ({center: new THREE.Vector3((left + right) / 2, (top + bottom) / 2, 0),
      ex: (right - left) / 2, ey: (top - bottom) / 2, ez: .31});
    const cover = (x, y) => {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      left = Math.min(left, x); right = Math.max(right, x);
      bottom = Math.min(bottom, y); top = Math.max(top, y);
    };
    const include = pose => {
      const u = pose.carriage ?? 0;
      for (const x of [-reach, reach, u - .2, u + .2]) cover(...carried(pose, x, 0));
      cover(...carried(pose, u + .04, .71));
      for (const leg of [pose.rear, pose.front]) {
        cover(leg.knee[0] - .08, leg.knee[1]); cover(leg.knee[0] + .08, leg.knee[1]);
        cover(leg.ankle[0], leg.ankle[1]);
      }
    };
    // Two honest framings, neither of which moves a pose: the planned motion with
    // a margin wide enough for any run that tracks it, and every simulated pose.
    for (const pose of data.plan ?? []) include(pose);
    left -= .12; right += .12; top += .08; bottom -= .1;
    const edge = [left, right, bottom, top];
    // The force arrow is framed where the plan puts the torso, in either framing.
    const reachOf = (pose, {kickN}) => { if (kickN) cover(...carried(pose, (pose.carriage ?? 0) + kickN * forceScale, kickHeight)); };
    for (const frames of data.trials) (frames ?? []).forEach((row, t) => reachOf(data.plan?.[t] ?? row.pose, row));
    const near = frameOf();
    const whole = list => {
      [left, right, bottom, top] = edge;
      for (const frames of list) for (const row of frames ?? []) include(row.pose);
      const out = left < edge[0] || right > edge[1] || bottom < edge[2] || top > edge[3];
      for (const frames of list) for (const row of frames ?? []) reachOf(row.pose, row);
      return {box: frameOf(), out};
    };
    const each = data.trials.map(frames => whole([frames]));
    stage.leaves = each.map(({out}) => out);
    boxes = {plan: near, each: each.map(({box}) => box), all: whole(data.trials).box};
    // Separate support plates when the two soles overlap in the sagittal view.
    const stagger = 2 * sole / 3 >= stride / 2;
    const span = stagger ? sole + .12 : stride / 2 + Math.max(.22, 2 * sole / 3 + .04);
    for (const {blocks} of slots) {
      for (let i = 0; i < 2; i++) {
        const [base, cap] = blocks[i];
        const h = i * rise + .08;
        const x = stagger ? i * stride + sole / 6 : (stride + (2 * i - 1) * span) / 2;
        const z = stagger ? (2 * i - 1) * .1 : 0;
        const depth = stagger ? .19 : .60;
        base.position.set(x, h / 2 - .09, z);
        base.scale.set(span - .006, h - .02, depth);
        cap.position.set(x, i * rise - .01, z);
        cap.scale.set(span - .003, .02, depth + .006);
      }
    }
    aim();
  };
  // `which` selects the slot that is drawn when the two share one space.
  stage.seek = (t, which) => {
    const turned = which !== inspected;
    frame = t; inspected = which;
    if (turned) aim();
    return draw();
  };
  stage.reframe = () => { aim(); draw(); };
  stage.orbit = (yaw, pitch) => {
    view.yaw = clamp(yaw, -1.5, 1.5); view.pitch = clamp(pitch, 0, 1.35);
    aim(); draw(); stage.onview?.();
  };
  stage.zoom = factor => {
    view.zoom = clamp(factor, .08, 12);
    aim(); draw(); stage.onview?.();
  };
  stage.resize = () => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    width = viewport.clientWidth; height = viewport.clientHeight;
    overlay.width = Math.round(width * dpr); overlay.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    renderer?.setDrawingBufferSize(width, height, dpr);
    aim(); draw();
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
