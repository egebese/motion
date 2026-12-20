// 3D stage for the articulated-step instrument. The mannequin and lighting are
// those of Study 05; the floor is one flat plate. Each of the two trials is
// posed from the simulator's own samples: nothing is interpolated, smoothed or
// moved. A trial that the study stopped stays on its terminal sample, faded.
// Annotations are projected onto a 2D layer so they stay legible.
import * as THREE from 'three';
import {fmt, signed} from '../03-repair/labels.mjs';

export const angles = {quarter: [-.42, .24], side: [0, .02], front: [1.45, .12], top: [-.2, 1.3]};
// Fixed data colours: slot A (no step allowed), slot B (step allowed), and the
// capture point derived from the measured centre of mass.
export const colours = {trials: ['#8a5a12', '#00675e'], capture: '#475281'};
const paints = ['#c08a2e', '#008d7c'];

const forceScale = .00055; // metres of arrow per newton, as in Studies 02, 03 and 05
const pad = .012;          // heel and toe contact spheres: radius and height of their centres
const depth = .27;         // half depth of the drawn floor strip
const gravity = 9.81;
const ink = '#18292d', paper = '#fcfdfb', alert = '#cb3915', shove = '#ac4b16', quiet = '#6f8a86';
const up = new THREE.Vector3(0, 1, 0);
const clamp = THREE.MathUtils.clamp;

// How a foot meets the floor in one sample, by the study's own measures:
// 'air' has no reaction and a positive gap, 'light' touches but carries less
// than `minShare` of the total reaction, 'loaded' carries at least that.
export function contactOf({normal, gapMm}, side, minShare) {
  const total = normal[0] + normal[1];
  if (total > 0 && normal[side] >= minShare * total) return 'loaded';
  return normal[side] === 0 && gapMm[side] > 0 ? 'air' : 'light';
}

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

  const view = {yaw: angles.quarter[0], pitch: angles.quarter[1], zoom: 1};
  // `feet` frames the legs below the knee line instead of the whole body.
  const show = {joints: true, forces: true, trails: true, balance: true, side: true, feet: false};
  const stage = {webgl: Boolean(renderer), view, show, onview: null};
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
  // `upper` sits on the hip and carries the torso pitch; this body has no rail.
  function mannequin(parent, color) {
    const mats = {paint: material(color), dark: material('#26333e'), porcelain: material('#ebefec')};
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
    for (const side of [-1, 1]) {
      const z = side * .209;
      part(upper, sphere, mats.dark, .02, .369, z, .066, .066, .061);
      part(upper, shell, mats.paint, -.021, .246, z, .056, .212, .057).rotation.z = -.34;
      part(upper, sphere, mats.dark, -.058, .135, z, .049, .048, .049);
      part(upper, shell, mats.porcelain, .01, .057, z, .044, .185, .044).rotation.z = .73;
      part(upper, sphere, mats.dark, .085, -.027, z, .048, .061, .04);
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
    return {rig, upper, legs, mats, body, opacity: 1};
  }
  // One slot per trial: its floor strip, its body, the other trial's body as a
  // shade for the shared view, and a floor patch under each foot that carries load.
  const slots = paints.map((color, i) => {
    const group = new THREE.Group();
    scene.add(group);
    const strip = new THREE.Mesh(tile, new THREE.MeshBasicMaterial({color: '#ffffff', transparent: true, opacity: .5, depthWrite: false}));
    strip.renderOrder = -3;
    group.add(strip);
    const patches = [0, 1].map(() => {
      const patch = new THREE.Mesh(tile, new THREE.MeshBasicMaterial({color, transparent: true, depthWrite: false}));
      patch.renderOrder = -1;
      group.add(patch);
      return patch;
    });
    return {group, strip, patches, sim: mannequin(group, color), shade: mannequin(group, paints[1 - i])};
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
    // The floor plane of the model is y = 0. Nothing drawn on it writes depth,
    // so a pad that sinks into the plate stays visible through it.
    const grid = new THREE.GridHelper(16, 160, 0x839898, 0x839898);
    grid.material.transparent = true;
    grid.material.opacity = .18;
    grid.material.depthWrite = false;
    grid.renderOrder = -2;
    scene.add(ground);
    ground.add(grid);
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
  const split = () => show.side;
  const visible = i => split() || i === inspected;
  // The sample a trial shows at a timeline index: its own, or its terminal one.
  const rowOf = i => { const rows = data.trials[i]; return rows[Math.min(frame, rows.length - 1)]; };
  const stopped = i => data.stops[i] !== null && frame >= data.trials[i].length - 1;
  function link(item, a, b, radius) {
    item.position.fromArray(a);
    v.fromArray(b).sub(item.position);
    item.position.addScaledVector(v, .5);
    item.scale.set(radius, Math.max(.01, v.length() - .035), radius);
    item.quaternion.setFromUnitVectors(up, v.normalize().negate());
  }
  // A point fixed to the pitched pelvis frame, in world coordinates.
  function carried(pose, x, y) {
    const a = pose.pitch, c = Math.cos(a), s = Math.sin(a);
    return [pose.hip[0] + c * x - s * y, pose.hip[1] + s * x + c * y, 0];
  }
  // A point fixed to a foot: `x` along the sole from the ankle, `y` above it.
  function shod(leg, x, y = 0) {
    const a = leg.foot, c = Math.cos(a), s = Math.sin(a);
    return [leg.ankle[0] + c * x - s * y, leg.ankle[1] + s * x + c * y, leg.ankle[2]];
  }
  function place(figure, pose) {
    const {sole} = data;
    figure.upper.position.fromArray(pose.hip);
    figure.upper.rotation.z = pose.pitch;
    for (let i = 0; i < 2; i++) {
      const leg = i ? pose.front : pose.rear;
      const {thigh, shin, joint, foot, sole: plate, pads} = figure.legs[i];
      link(thigh, leg.hip, leg.knee, .073);
      link(shin, leg.knee, leg.ankle, .058);
      joint.position.fromArray(leg.knee);
      joint.scale.setScalar(.057);
      foot.position.fromArray(leg.ankle);
      foot.rotation.z = leg.foot;
      // Heel sole/3 behind and toe 2·sole/3 ahead of the ankle, as in the model.
      plate.position.set(sole / 6, pad + .003, 0);
      plate.scale.set(sole, .012, .084);
      pads.forEach((item, k) => {
        item.position.set(k ? 2 * sole / 3 : -sole / 3, pad, 0);
        item.scale.set(pad, pad, .04);
      });
    }
  }

  // Analytic framing: the half extents of the content box along the camera's
  // right and up axes give the exact orthographic frustum for any orbit angle.
  function aim() {
    if (!width || !height || !boxes) return;
    const box = show.feet ? boxes.feet : boxes.body;
    const {yaw, pitch, zoom} = view;
    const sy = Math.sin(yaw), cy = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch);
    const halfW = box.ex * Math.abs(cy) + box.ez * Math.abs(sy);
    const halfH = box.ex * Math.abs(sy * sp) + box.ey * cp + box.ez * Math.abs(cy * sp);
    const count = split() ? 2 : 1;
    const scale = zoom * Math.min(width * .92 / (2 * count * halfW), height * .86 / (2 * halfH));
    camera.right = width / (2 * scale);
    camera.left = -camera.right;
    camera.top = height / (2 * scale);
    camera.bottom = -camera.top;
    camera.position.set(sy * cp, sp, cy * cp).multiplyScalar(7);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    // Past 1× the view centre slides from the whole motion to the inspected
    // pelvis or, in the close-up, to the point between its ankles.
    focus.copy(box.center);
    if (zoom > 1) {
      const {hip, rear, front} = rowOf(inspected).pose;
      if (show.feet) v.set((rear.ankle[0] + front.ankle[0]) / 2, box.center.y, 0); else v.fromArray(hip);
      focus.lerp(v, Math.min(1, zoom - 1));
    }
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
  function cross(at, color, size = 5, dash) {
    ring(at, size, color);
    stroke({x: at.x - size + 2, y: at.y}, {x: at.x + size - 2, y: at.y}, color, 1.7, dash);
    stroke({x: at.x, y: at.y - size + 2}, {x: at.x, y: at.y + size - 2}, color, 1.7, dash);
  }
  function diamond({x, y}, r, color) {
    ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y); ctx.closePath();
    ctx.fillStyle = color; ctx.fill();
    ctx.lineWidth = 1.6; ctx.strokeStyle = paper; ctx.stroke();
  }
  // The centre-of-mass symbol: a quartered disc.
  function centre({x, y}, r) {
    ring({x, y}, r, ink, paper);
    ctx.fillStyle = ink;
    for (const turn of [0, Math.PI]) {
      ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y, r, turn, turn + Math.PI / 2); ctx.closePath(); ctx.fill();
    }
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
      if (placed.some(([l, t, r, b]) => left < r && left + wide > l && y - 8 < b && y + 8 > t)) continue;
      placed.push([left, y - 8, left + wide, y + 8]);
      ctx.textAlign = align;
      ctx.strokeStyle = '#f6f9f8'; ctx.lineWidth = 4; ctx.strokeText(str, x, y);
      ctx.fillStyle = color; ctx.fillText(str, x, y);
    }
    queue.length = 0;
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
  // A recorded path: the part already travelled is solid, the rest faint.
  function trail(rows, at, group, color, dash) {
    const p = {}, now = Math.min(frame, rows.length - 1);
    for (const [from, to, alpha] of [[now, rows.length - 1, .32], [0, now, 1]]) {
      if (to <= from) continue;
      ctx.beginPath();
      for (let t = from; t <= to; t++) {
        project(at(rows[t]), group, p);
        if (t === from) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
      }
      ctx.globalAlpha = alpha;
      ctx.setLineDash(dash); ctx.strokeStyle = color; ctx.lineWidth = 1.7; ctx.stroke();
    }
    ctx.setLineDash([]); ctx.globalAlpha = 1;
  }
  // Floor scale along the near edge of the strip: a tick every 10 cm, at true scale.
  function ruler(group, annotate) {
    const metre = width / (camera.right - camera.left) * Math.abs(Math.cos(view.yaw));
    if (metre * .1 < 6) return;
    const from = Math.ceil(boxes.left * 10 - 1e-9), to = Math.floor(boxes.right * 10 + 1e-9);
    stroke(project([from / 10, 0, depth], group), project([to / 10, 0, depth], group), quiet, 1);
    const every = metre * .1 >= 30 ? 1 : metre * .2 >= 30 ? 2 : 5;
    const unit = to - ((to % every) + every) % every; // the last numbered tick names the unit
    for (let k = from; k <= to; k++) {
      const a = project([k / 10, 0, depth], group), marked = k % every === 0;
      stroke(a, {x: a.x, y: a.y + (marked ? 6 : 3)}, quiet, 1);
      if (annotate && marked) label(`${fmt(k * 10, 0)}${k === unit ? ' cm' : ''}`, a.x, a.y + 14, quiet, 'center', 5);
    }
  }
  // Where the feet stood at the first sample, the commanded landing point once
  // the controller has chosen one, and the measured landing once it happened.
  function marks(row, i, group, color, annotate) {
    const {start, landings} = data, landing = landings[i];
    cross(project([start[0], 0, -.1], group), '#183b3e');
    cross(project([start[1], 0, .1], group), '#183b3e');
    if (landing && frame >= landing.frame) {
      const z = .1 + .09, a = project([start[1], 0, z], group), b = project([landing.x, 0, z], group);
      cross(project([landing.x, 0, .1], group), color, 6);
      stroke(a, b, paper, 4); stroke(a, b, color, 1.8);
      for (const end of [a, b]) stroke({x: end.x, y: end.y - 4}, {x: end.x, y: end.y + 4}, color, 1.8);
      if (annotate) label(`Step ${fmt(landing.stepMm, 0)} mm`, (a.x + b.x) / 2, Math.max(a.y, b.y) + 12, color, 'center', 1);
    } else if (row.target !== null && row.target !== undefined) {
      const at = project([row.target, 0, .1], group);
      cross(at, quiet, 6, [2, 2]);
      if (annotate) label('Target', at.x, at.y + 15, quiet, 'center', 4);
    }
  }
  function skeleton(pose, group, color) {
    const {sole} = data;
    if (!renderer) {
      stroke(project(pose.hip, group), project(carried(pose, 0, .46), group), color, 8);
      ring(project(carried(pose, .04, .57), group), 9, color);
    }
    for (const leg of [pose.rear, pose.front]) {
      const hip = project(leg.hip, group), knee = project(leg.knee, group), end = project(leg.ankle, group);
      if (!renderer) {
        stroke(hip, knee, color, 10); stroke(knee, end, color, 7);
        stroke(project(shod(leg, -sole / 3), group), project(shod(leg, 2 * sole / 3), group), color, 4);
      }
      if (show.joints) {
        stroke(hip, knee, '#ffffff95', 1); stroke(knee, end, '#ffffff95', 1);
        ring(hip, 3.5, color); ring(knee, 4, color); ring(end, 3, color);
      }
    }
  }
  // Measured centre of mass over the floor, the span of the feet that touch it,
  // and the capture point ξ = x + v·√(h/g) derived from that measurement.
  function balance(row, group, annotate) {
    const {sole, minShare} = data, [x, y] = row.com;
    let low = Infinity, high = -Infinity;
    ['rear', 'front'].forEach((side, k) => {
      if (contactOf(row, k, minShare) === 'air') return;
      for (const along of [-sole / 3, 2 * sole / 3]) {
        const at = shod(row.pose[side], along)[0];
        low = Math.min(low, at); high = Math.max(high, at);
      }
    });
    if (low <= high) stroke(project([low, 0, 0], group), project([high, 0, 0], group), '#18292d8c', 5);
    const top = project([x, y, 0], group), foot = project([x, 0, 0], group);
    stroke(top, foot, ink, 1.2, [3, 3]);
    ring(foot, 2.5, ink, ink);
    centre(top, 6);
    const xi = x + row.comVelocity[0] * Math.sqrt(Math.max(y, 0) / gravity);
    const outside = !(xi >= low && xi <= high), at = project([xi, 0, 0], group);
    diamond(at, 6, outside ? alert : colours.capture);
    if (annotate) {
      label('CoM', top.x - 11, top.y, ink, 'right', 3);
      label('ξ', at.x, at.y - 13, outside ? alert : colours.capture, 'center', 3);
    }
  }
  function forces(row, group, annotate) {
    const {pose, normal, kickN, gapMm} = row, {sole, minShare, kickHeight} = data;
    ['rear', 'front'].forEach((side, k) => {
      const base = shod(pose[side], sole / 6), state = contactOf(row, k, minShare);
      const a = project(base, group), b = project([base[0], base[1] + normal[k] * forceScale, base[2]], group);
      arrow(a, b, ink);
      ring(a, 3.5, state === 'loaded' ? ink : colours.capture, state === 'loaded' ? paper : '#ffffffde');
      if (!annotate) return;
      const str = state === 'air' ? `In the air · ${fmt(gapMm[k], 0)} mm` : state === 'light' ? `Unloaded · ${fmt(normal[k], 0)} N` : `${fmt(normal[k], 0)} N`;
      label(str, a.x + (k ? 12 : -12), Math.min(a.y, b.y) - 4, state === 'loaded' ? ink : colours.capture, k ? 'left' : 'right', 1);
    });
    if (!kickN) return;
    const at = carried(pose, 0, kickHeight);
    const a = project([at[0] - kickN * forceScale, at[1], 0], group), b = project(at, group);
    arrow(a, b, shove);
    if (annotate) label(`Push ${signed(kickN, Number.isInteger(kickN) ? 0 : 1)} N`, a.x + (a.x <= b.x ? -8 : 8), a.y - 9, shove, a.x <= b.x ? 'right' : 'left', 1);
  }

  function draw() {
    if (!width || !height) return;
    ctx.clearRect(0, 0, width, height);
    if (!data) {
      for (const {group} of slots) group.visible = false;
      renderer?.render(scene, camera);
      return;
    }
    if (view.zoom > 1) aim();
    const two = split();
    slots.forEach((slot, i) => {
      slot.group.visible = visible(i);
      if (!slot.group.visible) return;
      const row = rowOf(i);
      place(slot.sim, row.pose);
      fade(slot.sim, stopped(i) ? .55 : 1);
      slot.shade.rig.visible = !two;
      if (!two) { place(slot.shade, rowOf(1 - i).pose); fade(slot.shade, .3); }
      // The patch darkens with the share of body weight on that foot.
      slot.patches.forEach((patch, k) => {
        const leg = k ? row.pose.front : row.pose.rear;
        patch.visible = row.normal[k] > 0;
        if (!patch.visible) return;
        patch.position.set(shod(leg, data.sole / 6)[0], 0, leg.ankle[2]);
        patch.scale.set(data.sole + .05, 1, .12);
        patch.material.opacity = .14 + .5 * Math.min(1, row.normal[k] / data.weight);
      });
    });
    renderer?.render(scene, camera);
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.font = `600 ${width < 500 ? 11 : 12}px ui-monospace, monospace`;
    const annotate = width >= (two ? 620 : 320) && height >= 220;
    slots.forEach(({group}, i) => {
      if (!visible(i)) return;
      const color = colours.trials[i], row = rowOf(i), rows = data.trials[i];
      ruler(group, annotate);
      if (show.trails) {
        if (!two) trail(data.trials[1 - i], item => item.pose.hip, group, colours.trials[1 - i], [2, 4]);
        trail(rows, item => item.pose.hip, group, color, []);
        trail(rows, item => item.pose.front.ankle, group, color, []);
      }
      marks(row, i, group, color, annotate);
      skeleton(row.pose, group, color);
      if (show.balance) balance(row, group, annotate);
      if (show.forces) forces(row, group, annotate);
      if (stopped(i)) {
        const top = project(carried(row.pose, .04, .76), group);
        label(data.stops[i], top.x, top.y, alert, 'center', 0);
      }
    });
    print();
  }

  // `next` is null (nothing to show) or {sole, kickHeight, weight, minShare, start,
  // trials: [A, B], stops: [A, B], landings: [A, B]}. Each trial is the study's
  // sample list; `stops` holds the label of a trial that ended early, or null;
  // a landing is {frame, x, stepMm} or null; `start` the first ankle x of the feet.
  stage.set = next => {
    data = next;
    if (!data) { boxes = null; return draw(); }
    const {sole, kickHeight} = data;
    let left = Infinity, right = -Infinity, top = 0;
    const cover = (x, y) => {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      left = Math.min(left, x); right = Math.max(right, x); top = Math.max(top, y);
    };
    for (const rows of data.trials) for (const {pose, kickN, com} of rows) {
      for (const x of [-.2, .2]) cover(...carried(pose, x, 0));
      cover(...carried(pose, .04, .76));
      cover(...com);
      if (kickN) cover(...carried(pose, -kickN * forceScale, kickHeight));
      for (const leg of [pose.rear, pose.front]) {
        cover(leg.knee[0] - .08, leg.knee[1]); cover(leg.knee[0] + .08, leg.knee[1]);
        cover(shod(leg, -sole / 3)[0], 0); cover(shod(leg, 2 * sole / 3)[0], 0);
      }
    }
    left -= .14; right += .14;
    const frameOf = (bottom, high) => ({center: new THREE.Vector3((left + right) / 2, (high + bottom) / 2, 0),
      ex: (right - left) / 2, ey: (high - bottom) / 2, ez: .31});
    boxes = {left, right, body: frameOf(-.04, top + .03), feet: frameOf(-.1, .56)};
    for (const {strip} of slots) {
      strip.position.set((left + right) / 2, 0, 0);
      strip.scale.set(right - left, 1, 2 * depth);
    }
    aim();
  };
  // `which` selects the slot that is drawn solid when the two share one space.
  stage.seek = (t, which) => {
    const turned = which !== inspected;
    frame = t; inspected = which;
    if (turned && data) aim();
    draw();
  };
  stage.reframe = () => { aim(); draw(); };
  stage.orbit = (yaw, pitch) => {
    view.yaw = clamp(yaw, -1.5, 1.5); view.pitch = clamp(pitch, 0, 1.35);
    aim(); draw(); stage.onview?.();
  };
  stage.zoom = factor => {
    view.zoom = clamp(factor, .25, 12);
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
