// 3D stage for the repair instrument: the same mannequin, platforms and lighting
// as Study 01, with a "before" figure that can sit in the "after" figure's space
// as a ghost. Every drawn point is a solver output at true scale; nothing is
// exaggerated. Annotations are projected onto a 2D layer so they stay legible.
import * as THREE from 'three';
import {fmt, signed} from './labels.mjs';

export const skins = {
  mannequin: {name: 'Mannequin', limb: 1, torso: 1, roughness: .48, metalness: .08},
  thin: {name: 'Thin rod', limb: .52, torso: .72, roughness: .62, metalness: .02},
  armoured: {name: 'Armoured', limb: 1.34, torso: 1.16, roughness: .3, metalness: .55},
};
export const tints = {teal: ['Teal', '#008d7c'], amber: ['Amber', '#b7791f'], violet: ['Violet', '#7b5fc4']};
export const angles = {quarter: [-.42, .24], side: [0, .02], front: [1.45, .12], top: [-.2, 1.3]};

const forceScale = .00055; // metres of arrow per newton, as in Study 02
// "Sliding body" only: rows with pose.carriage carry the upper assembly on a waist
// rail fixed to the pelvis. Travel limit and rail height above the hip, in metres.
const railReach = .18, railHeight = .135, shoe = .06;
const offsetOf = pose => pose.carriage ?? 0;
const ink = '#18292d', paper = '#fcfdfb', alert = '#cb3915', shove = '#ac4b16';
const marks = ['#475281', '#00675e']; // A before, B compared: fixed data colours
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
  const shell = new THREE.LatheGeometry([
    [0, -.5], [.58, -.5], [.78, -.43], [.98, .15], [1, .32], [.90, .43], [.66, .5], [0, .5],
  ].map(p => new THREE.Vector2(...p)), 24);
  const material = color => new THREE.MeshStandardMaterial({color, roughness: .48, metalness: .08});
  const platform = material('#b5c6ca'), lip = material('#eef3f0');

  const view = {yaw: angles.quarter[0], pitch: angles.quarter[1], zoom: 1};
  const show = {joints: true, forces: true, trails: true, side: false};
  const stage = {webgl: Boolean(renderer), view, show, onview: null};
  let width = 0, height = 0, skin = skins.mannequin;
  let data = null, box = null, frame = 0, inspected = 1;
  let hints = [null, null]; // per figure: {loads, assumed} drawn as contact reactions

  function mesh(parent, shape, surface, x = 0, y = 0, z = 0, w = 1, h = 1, d = 1) {
    const item = new THREE.Mesh(shape, surface);
    item.scale.set(w, h, d);
    item.position.set(x, y, z);
    item.castShadow = item.receiveShadow = true;
    parent.add(item);
    return item;
  }
  // Only the legs are solved. The rigid upper assembly follows the pelvis, or
  // rides its rail by the solved offset; the sole plate spans the modelled
  // contact and the crate marks the carried mass.
  function mannequin(color) {
    const group = new THREE.Group();
    scene.add(group);
    const mats = {paint: material(color), dark: material('#26333e'), porcelain: material('#ebefec'), crate: material('#c98a2b')};
    const body = [];
    const part = (...args) => { const item = mesh(...args); body.push(item); return item; };
    const rig = new THREE.Group(), pelvis = new THREE.Group(), torso = new THREE.Group();
    const rail = new THREE.Group(), slider = new THREE.Group();
    group.add(rig);
    rig.add(pelvis, torso, rail);
    rail.add(slider);
    part(pelvis, sphere, mats.dark, 0, .027, 0, .103, .082, .156);
    part(pelvis, shell, mats.paint, 0, .065, 0, .116, .13, .166);
    // The beam spans the whole travel: its stops meet the shoe at the ±18 cm
    // limit, at true scale. The saddle above it carries the upper assembly.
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
    const legs = [-1, 1].map(side => {
      const z = side * .209;
      part(torso, sphere, mats.dark, .02, .369, z, .066, .066, .061);
      part(torso, shell, mats.paint, -.021, .246, z, .056, .212, .057).rotation.z = -.34;
      part(torso, sphere, mats.dark, -.058, .135, z, .049, .048, .049);
      part(torso, shell, mats.porcelain, .01, .057, z, .044, .185, .044).rotation.z = .73;
      part(torso, sphere, mats.dark, .085, -.027, z, .048, .061, .04);
      return {thigh: part(rig, shell, mats.paint), shin: part(rig, shell, mats.porcelain),
        joint: part(rig, sphere, mats.dark), tip: part(rig, sphere, mats.paint), sole: part(rig, unitBox, mats.dark)};
    });
    const cargo = part(rig, unitBox, mats.crate);
    const blocks = [0, 1].map(() => [mesh(group, unitBox, platform), mesh(group, unitBox, lip)]);
    return {group, rig, pelvis, torso, rail, slider, legs, cargo, blocks, mats, body, ghost: false};
  }
  const figures = [mannequin('#6878b0'), mannequin(tints.teal[1])];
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
  const split = () => Boolean(show.side && data?.a && data?.b);
  function link(item, a, b, radius) {
    item.position.fromArray(a);
    v.fromArray(b).sub(item.position);
    item.position.addScaledVector(v, .5);
    item.scale.set(radius, Math.max(.01, v.length() - .035), radius);
    item.quaternion.setFromUnitVectors(up, v.normalize().negate());
  }
  function place(figure, {pose, payload = 0}) {
    const {sole, offset} = data.options, u = offsetOf(pose);
    // The hips never move with the carriage; only the skin widths are scaled.
    figure.pelvis.position.fromArray(pose.hip);
    figure.torso.position.fromArray(pose.hip).x += u;
    figure.pelvis.scale.set(skin.torso, 1, skin.torso);
    figure.torso.scale.set(skin.torso, 1, skin.torso);
    figure.rail.visible = pose.carriage !== undefined;
    figure.rail.position.fromArray(pose.hip);
    figure.slider.position.x = u;
    for (let i = 0; i < 2; i++) {
      const leg = i ? pose.front : pose.rear;
      const {thigh, shin, joint, tip, sole: plate} = figure.legs[i];
      link(thigh, leg.hip, leg.knee, .073 * skin.limb);
      link(shin, leg.knee, leg.ankle, .058 * skin.limb);
      joint.position.fromArray(leg.knee);
      joint.scale.setScalar(.057 * skin.limb);
      tip.position.fromArray(leg.ankle);
      tip.position.y += .023;
      tip.scale.set(.04, .023, .04);
      // The contact reaches sole/3 behind and 2·sole/3 ahead of the ankle target.
      plate.visible = sole > .004;
      plate.position.set(leg.target[0] + sole / 6, leg.target[1] + .005, leg.target[2]);
      plate.scale.set(Math.max(sole, .001), .01, .084);
    }
    figure.cargo.visible = payload > 0;
    if (payload > 0) {
      const size = .05 + .045 * Math.cbrt(payload);
      figure.cargo.position.set(pose.hip[0] + u + offset, pose.hip[1] + .24, 0);
      figure.cargo.scale.setScalar(size);
    }
  }

  // Analytic framing: the half extents of the content box along the camera's
  // right and up axes give the exact orthographic frustum for any orbit angle.
  function aim() {
    if (!width || !height || !box) return;
    const {yaw, pitch, zoom} = view;
    const sy = Math.sin(yaw), cy = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch);
    const halfW = box.ex * Math.abs(cy) + box.ez * Math.abs(sy);
    const halfH = box.ex * Math.abs(sy * sp) + box.ey * cp + box.ez * Math.abs(cy * sp);
    const slots = split() ? 2 : 1;
    const scale = zoom * Math.min(width * .9 / (2 * slots * halfW), height * .88 / (2 * halfH));
    camera.right = width / (2 * scale);
    camera.left = -camera.right;
    camera.top = height / (2 * scale);
    camera.bottom = -camera.top;
    camera.position.set(sy * cp, sp, cy * cp).multiplyScalar(7);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    // Past 1× the view centre slides from the whole motion to the pelvis.
    const hip = (data.b ?? data.a)?.[frame]?.pose.hip;
    focus.copy(box.center);
    if (hip && zoom > 1) focus.lerp(v.fromArray(hip), Math.min(1, zoom - 1));
    shift.set(cy, 0, -sy).multiplyScalar(slots === 2 ? camera.right / 2 : 0);
    figures[0].group.position.copy(focus).negate().sub(shift);
    figures[1].group.position.copy(focus).negate().add(shift);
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
  function label(str, x, y, color, align = 'left') {
    ctx.textAlign = align; ctx.textBaseline = 'middle';
    ctx.strokeStyle = '#f6f9f8'; ctx.lineWidth = 4; ctx.strokeText(str, x, y);
    ctx.fillStyle = color; ctx.fillText(str, x, y);
  }
  function arrow(a, b, color, dashed) {
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
    if (len < 1) return;
    const head = Math.min(10, len * .75);
    ctx.save(); ctx.translate(a.x, a.y); ctx.rotate(Math.atan2(dy, dx));
    const shaft = {x: len - head / 2, y: 0}, start = {x: 0, y: 0};
    stroke(start, shaft, paper, 5);
    stroke(start, shaft, color, 2.6, dashed ? [5, 4] : null);
    ctx.beginPath(); ctx.moveTo(len - head, -head * .43); ctx.lineTo(len, 0); ctx.lineTo(len - head, head * .43);
    if (dashed) { ctx.lineWidth = 2.2; ctx.stroke(); } else { ctx.fillStyle = color; ctx.fill(); }
    ctx.restore();
  }

  function trail(rows, group, color, dash, alpha = 1) {
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    const p = {};
    rows.forEach(({pose}, t) => {
      project(pose.hip, group, p);
      if (t) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y);
    });
    ctx.setLineDash(dash); ctx.strokeStyle = color; ctx.lineWidth = 1.7; ctx.stroke();
    ctx.setLineDash([]); ctx.globalAlpha = 1;
  }
  function targets({pose}, group) {
    for (const leg of [pose.rear, pose.front]) {
      const goal = project(leg.target, group), miss = leg.error > 1e-8;
      const color = miss ? alert : '#183b3e';
      if (!renderer) {
        const [x, y, z] = leg.target;
        stroke(project([x - .12, y, z], group), project([x + .12, y, z], group), '#557073', 3);
      }
      ring(goal, miss ? 8 : 6, color);
      stroke({x: goal.x - 3, y: goal.y}, {x: goal.x + 3, y: goal.y}, color, 1.7);
      stroke({x: goal.x, y: goal.y - 3}, {x: goal.x, y: goal.y + 3}, color, 1.7);
    }
  }
  function skeleton({pose}, group, color, faint) {
    ctx.globalAlpha = faint ? .7 : 1;
    if (!renderer) {
      const [x, y] = pose.hip, u = offsetOf(pose), railed = pose.carriage !== undefined;
      if (railed) stroke(project(pose.hip, group), project([x, y + railHeight, 0], group), color, 8);
      stroke(project([x + u, y + (railed ? railHeight : 0), 0], group), project([x + u, y + .46, 0], group), color, 8);
      ring(project([x + u + .04, y + .57, 0], group), 9, color);
    }
    for (const leg of [pose.rear, pose.front]) {
      const hip = project(leg.hip, group), knee = project(leg.knee, group), end = project(leg.ankle, group);
      if (!renderer) { stroke(hip, knee, color, 10); stroke(knee, end, color, 7); }
      if (show.joints) {
        stroke(hip, knee, '#ffffff95', 1); stroke(knee, end, '#ffffff95', 1);
        ring(hip, 3.5, color); ring(knee, 4, color); ring(end, 3, color);
      }
      if (leg.error > 1e-8) {
        const goal = project(leg.target, group);
        stroke(end, goal, '#fff', 5); stroke(end, goal, alert, 3, [4, 2]);
        ring(end, 4, alert);
      }
    }
    ctx.globalAlpha = 1;
  }
  // Rail travel at true scale: from the pelvis-fixed zero mark to the carriage.
  function carriage({pose}, group, color) {
    const [x, y] = pose.hip, h = y + railHeight;
    const zero = project([x, h, 0], group), now = project([x + pose.carriage, h, 0], group);
    if (!renderer) stroke(project([x - railReach, h, 0], group), project([x + railReach, h, 0], group), '#557073', 3);
    stroke(zero, now, paper, 5); stroke(zero, now, color, 2.6);
    ring(zero, 2.5, ink); ring(now, 3.5, color);
  }
  // Centre of mass with its plumb line to the drawn support level beneath it.
  function mass({com}, group, color, small) {
    const {stride, rise} = data.options;
    const c = project(com, group), r = small ? 4 : 6;
    stroke(c, project([com[0], com[0] < stride / 2 ? 0 : rise, 0], group), color, 1.2, [3, 3]);
    ring(c, r, color, paper);
    ctx.fillStyle = color;
    for (const start of [0, Math.PI]) {
      ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.arc(c.x, c.y, r, start, start + Math.PI / 2); ctx.fill();
    }
    return c;
  }
  function forces(row, group, hint) {
    const {pose, com, push = data.options.push, payload = 0} = row;
    const weight = 9.81 * (data.options.mass + payload);
    const annotate = width >= (split() ? 680 : 340) && height >= 220;
    const c = project(com, group);
    const down = project([com[0], com[1] - weight * forceScale, 0], group);
    arrow(c, down, ink);
    if (annotate) label(`${fmt(weight, 0)} N`, down.x + 8, down.y - 6, ink);
    // The applied force and the carried mass ride with the upper assembly.
    const u = offsetOf(pose);
    if (push) {
      const at = [pose.hip[0] + u, pose.hip[1] + .36, 0];
      const a = project(at, group), b = project([at[0] + push * forceScale, at[1], 0], group);
      arrow(a, b, shove);
      if (annotate) label(`Push ${signed(push, 0)} N`, b.x + (b.x >= a.x ? 8 : -8), b.y - 9, shove, b.x >= a.x ? 'left' : 'right');
    }
    if (payload > 0 && annotate) {
      const p = project([pose.hip[0] + u + data.options.offset, pose.hip[1] + .24, 0], group);
      label(`${fmt(payload, payload % 1 ? 1 : 0)} kg`, p.x, p.y - 20, '#7a4f0e', 'center');
    }
    if (!hint?.loads) return;
    let left = Infinity, right = -Infinity;
    const reactions = ['rear', 'front'].map(side => {
      const {normal, shear, cop} = hint.loads[side];
      const [x, y, z] = pose[side].target;
      const a = project([x + cop, y, z], group);
      const b = project([x + cop + shear * forceScale, y + normal * forceScale, z], group);
      arrow(a, b, ink, hint.assumed);
      ring(a, 3.5, paper, ink);
      const goal = project(pose[side].target, group);
      left = Math.min(left, goal.x, a.x, b.x);
      right = Math.max(right, goal.x, a.x, b.x);
      return {x: goal.x + a.x, y: b.y, normal, shear};
    });
    if (!annotate) return;
    // The projected foot order reverses in front view. Keep the labels outside
    // both contact clusters, even if a reaction is shorter than its marker.
    if (reactions[0].x > reactions[1].x) reactions.reverse();
    reactions.forEach(({normal, shear, y}, i) => {
      label(`${fmt(Math.hypot(normal, shear), 0)} N`, i ? right + 15 : left - 15, y, ink, i ? 'left' : 'right');
    });
  }
  // True-scale pelvis displacement between the two rows at this frame.
  function displacement(before, after, group) {
    const delta = after.pose.hip[1] - before.pose.hip[1];
    if (Math.abs(delta) < 1e-9) return;
    const [x, , z] = after.pose.hip;
    const a = project([x, before.pose.hip[1], z], group), b = project([x, after.pose.hip[1], z], group);
    const available = a.x - (split() ? width / 2 : 0);
    const dir = available >= 152 || available > width - a.x ? -1 : 1;
    const space = dir < 0 ? available : width - a.x;
    const rail = a.x + dir * Math.min(space * .55, 52);
    stroke({x: rail + dir * 5, y: a.y}, {x: a.x + dir * 10, y: a.y}, marks[0], 1.5, [3, 3]);
    stroke({x: rail + dir * 5, y: b.y}, {x: b.x + dir * 10, y: b.y}, marks[1], 1.5);
    stroke({x: rail, y: a.y}, {x: rail, y: b.y}, ink, 2);
    if (space >= 152) label(`Δ ${signed(delta * 100, 2)} cm`, rail + dir * 9, (a.y + b.y) / 2, ink, dir < 0 ? 'right' : 'left');
  }

  function draw() {
    if (!width || !height || !data) return 0;
    const started = performance.now();
    const rows = [data.a?.[frame], data.b?.[frame]];
    const apart = split(), both = Boolean(rows[0] && rows[1]);
    if (view.zoom > 1) aim();
    if (renderer) {
      const same = both && rows[0].pose.hip[1] === rows[1].pose.hip[1] && offsetOf(rows[0].pose) === offsetOf(rows[1].pose);
      ghost(figures[0], both && !apart);
      // Platforms belong to the second slot, so the requested terrain stays
      // visible even when no path exists; an unedited frame needs no ghost.
      figures.forEach((figure, i) => {
        figure.rig.visible = Boolean(rows[i]) && !(i === 0 && same && !apart);
        for (const block of figure.blocks.flat()) block.visible = apart || i === 1;
        if (rows[i]) place(figure, rows[i]);
      });
      renderer.render(scene, camera);
    }
    ctx.clearRect(0, 0, width, height);
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.font = `600 ${width < 500 ? 11 : 12}px ui-monospace, monospace`;
    const groups = figures.map(f => f.group);
    if (show.trails) {
      if (data.a) trail(data.a, groups[0], marks[0], [5, 4]);
      if (data.a && apart) trail(data.a, groups[1], marks[0], [5, 4], .45);
      if (data.b) trail(data.b, groups[1], marks[1], []);
    }
    rows.forEach((row, i) => {
      if (!row) return;
      const behind = both && !apart && i === 0;
      skeleton(row, groups[i], marks[i], behind);
      if (row.pose.carriage !== undefined) carriage(row, groups[i], marks[i]);
      const drawn = show.forces && (apart || !both || i === inspected);
      if (drawn) forces(row, groups[i], hints[i]);
      mass(row, groups[i], drawn || !both ? ink : marks[i], both && !drawn);
    });
    if (rows[1] ?? rows[0]) targets(rows[1] ?? rows[0], groups[rows[1] ? 1 : 0]);
    if (apart) targets(rows[0], groups[0]);
    if (both) displacement(rows[0], rows[1], groups[1]);
    return performance.now() - started;
  }

  stage.set = next => {
    data = next;
    const {options: {stride, rise, sole, offset}, a, b} = data;
    let top = rise + .4, bottom = -.08, left = -.26 - sole / 3, right = stride + .26 + 2 * sole / 3;
    for (const rows of new Set([a, b])) for (const {pose, push = 0, payload = 0} of rows ?? []) {
      const [x, y] = pose.hip, u = offsetOf(pose);
      // A rail is framed over its whole travel, not only the part this plan uses.
      const reach = pose.carriage === undefined ? .2 : railReach + shoe;
      top = Math.max(top, y + .71);
      bottom = Math.min(bottom, pose.rear.ankle[1], pose.front.ankle[1]);
      left = Math.min(left, x - reach, x + u - .2, pose.rear.knee[0] - .08, pose.front.knee[0] - .08, x + u + push * forceScale);
      right = Math.max(right, x + reach, x + u + .2, pose.rear.knee[0] + .08, pose.front.knee[0] + .08, x + u + push * forceScale);
      if (payload > 0) { left = Math.min(left, x + u + offset - .12); right = Math.max(right, x + u + offset + .12); }
    }
    box = {center: new THREE.Vector3((left + right) / 2, (top + bottom) / 2, 0),
      ex: (right - left) / 2, ey: (top - bottom) / 2, ez: .31};
    // Separate support plates when the two soles overlap in the sagittal view.
    const stagger = 2 * sole / 3 >= stride / 2;
    const reach = stagger ? sole + .12 : stride / 2 + Math.max(.22, 2 * sole / 3 + .04);
    for (const {blocks} of figures) {
      for (let i = 0; i < 2; i++) {
        const [base, cap] = blocks[i];
        const h = i * rise + .08;
        const x = stagger ? i * stride + sole / 6 : (stride + (2 * i - 1) * reach) / 2;
        const z = stagger ? (2 * i - 1) * .1 : 0;
        const depth = stagger ? .19 : .60;
        base.position.set(x, h / 2 - .09, z);
        base.scale.set(reach - .006, h - .02, depth);
        cap.position.set(x, i * rise - .01, z);
        cap.scale.set(reach - .003, .02, depth + .006);
      }
    }
    aim();
  };
  // `which` selects the figure whose forces are drawn when both share one space.
  stage.seek = (t, next, which) => { frame = t; hints = next; inspected = which; return draw(); };
  stage.reframe = aim;
  stage.orbit = (yaw, pitch) => {
    view.yaw = clamp(yaw, -1.5, 1.5); view.pitch = clamp(pitch, 0, 1.35);
    aim(); draw(); stage.onview?.();
  };
  stage.zoom = factor => {
    view.zoom = clamp(factor, 1, 6);
    aim(); draw(); stage.onview?.();
  };
  stage.reskin = (name, tint) => {
    skin = skins[name] ?? skins.mannequin;
    figures[1].mats.paint.color.set((tints[tint] ?? tints.teal)[1]);
    for (const {mats} of figures) for (const surface of Object.values(mats)) {
      surface.roughness = skin.roughness; surface.metalness = skin.metalness;
    }
    draw();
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
