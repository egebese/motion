// The split picture. There is ONE scene: one floor, one grid, one set of
// lights. The two figures stand at the same world position on separate
// layers, and one camera renders the scene twice, once per layer. Whatever
// differs between the halves is therefore the method and nothing else.
//
// Nothing here scores anything. Pins, trails and readouts are the contact
// points the engine reports for the pose that is actually on screen.
import * as THREE from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {LineSegments2} from 'three/addons/lines/LineSegments2.js';
import {LineSegmentsGeometry} from 'three/addons/lines/LineSegmentsGeometry.js';
import {LineMaterial} from 'three/addons/lines/LineMaterial.js';
import {buildArena, haze} from './arena.mjs';
import {createProp} from './props.mjs';

/** A live contact farther than this from its pin is drawn as sliding. A reading aid, not a pass mark. */
export const HOLD_MM = 1;
const HELD = '#0b7a57', SLID = '#e2371a', PIN = '#1b4fd8', INK = '#15181a', FLOOR = '#b9bdbc';
const RAIL = .17;        // metres a mark is drawn beside its contact, clear of the shoe
const GHOSTS = 10;       // finished plants that stay on the floor
const clamp = THREE.MathUtils.clamp, UP = new THREE.Vector3(0, 1, 0);

// Every view is cropped to the bounds of the take that is loaded: `body` to
// the whole figure over the take, `feet` to its marked contact points.
const views = {
  body: {az: .62, el: .16, fov: 27, box: 'body'},
  side: {az: 0, el: .07, fov: 24, box: 'body'},
  feet: {az: .42, el: .34, fov: 17, box: 'feet'},
  plan: {az: 0, el: 1.45, fov: 20, box: 'feet'},
};
export const viewNames = Object.keys(views);

const planar = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

function createMarks(scene, layer) {
  const ring = new THREE.RingGeometry(.021, .0265, 48).rotateX(-Math.PI / 2);
  const disc = new THREE.CircleGeometry(.005, 28).rotateX(-Math.PI / 2);
  const post = new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0);
  const head = new THREE.SphereGeometry(.0085, 16, 12);
  const spot = new THREE.CircleGeometry(.006, 20).rotateX(-Math.PI / 2);
  // Every live mark is drawn twice: solid where it is in plain sight, and
  // faintly through whatever stands in front of it, so a pin behind the
  // near leg can still be read.
  const flat = (color, opacity, through = false) => new THREE.MeshBasicMaterial({color, transparent: true, opacity: through ? opacity * .34 : opacity, depthTest: !through, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4});
  const upright = (color, through = false) => new THREE.MeshBasicMaterial({color, toneMapped: false, transparent: through, opacity: through ? .3 : 1, depthTest: !through, depthWrite: !through});
  const both = make => [make(false), make(true)];
  const paint = {
    ring: both(t => flat(PIN, .95, t)), zone: both(t => flat(PIN, .3, t)), spot: both(t => flat(INK, .7, t)), ghost: [flat(PIN, .4)],
    post: both(t => upright(PIN, t)), live: [both(t => upright(HELD, t)), both(t => upright(SLID, t))],
  };
  const part = (group, geometry, pair, order = 3) => {
    const node = new THREE.Group();
    pair.forEach((material, i) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.layers.set(layer);
      mesh.renderOrder = order + 8 * i;
      node.add(mesh);
    });
    group.add(node);
    return node;
  };
  const dress = (node, pair) => node.children.forEach((mesh, i) => { mesh.material = pair[i]; });
  const pins = new THREE.Group(), lines = new THREE.Group();
  scene.add(pins, lines);
  const items = Array.from({length: 8}, () => {
    const group = new THREE.Group();
    pins.add(group);
    return {group, ring: part(group, ring, paint.ring, 4), zone: part(group, disc, paint.zone), post: part(group, post, paint.post), cap: part(group, head, paint.post), live: part(group, post, paint.live[0]), tip: part(group, head, paint.live[0]), spot: part(group, spot, paint.spot, 4)};
  });
  const ghosts = Array.from({length: GHOSTS + 2}, () => part(pins, ring, paint.ghost));

  // Trails and leaders are two pools of fat line pieces, rewritten in place.
  const pool = (capacity, linewidth, more) => {
    const geometry = new LineSegmentsGeometry();
    geometry.setPositions(new Float32Array(capacity * 6));
    geometry.setColors(new Float32Array(capacity * 6));
    const where = geometry.attributes.instanceStart.data, tint = geometry.attributes.instanceColorStart.data;
    where.setUsage(THREE.DynamicDrawUsage);
    tint.setUsage(THREE.DynamicDrawUsage);
    const mesh = new LineSegments2(geometry, new LineMaterial({linewidth, vertexColors: true, depthWrite: false, toneMapped: false, ...more}));
    const through = new LineSegments2(geometry, new LineMaterial({linewidth, vertexColors: true, depthWrite: false, depthTest: false, toneMapped: false, transparent: true, opacity: .3}));
    for (const [line, order] of [[mesh, 3], [through, 11]]) {
      line.layers.set(layer);
      line.frustumCulled = false;
      line.renderOrder = order;
      lines.add(line);
    }
    let n = 0;
    return {
      reset() { n = 0; },
      add(ax, ay, az, bx, by, bz, c) {
        if (n === capacity) return;
        const xyz = where.array, rgb = tint.array, k = 6 * n++;
        xyz[k] = ax; xyz[k + 1] = ay; xyz[k + 2] = az; xyz[k + 3] = bx; xyz[k + 4] = by; xyz[k + 5] = bz;
        rgb[k] = rgb[k + 3] = c.r; rgb[k + 1] = rgb[k + 4] = c.g; rgb[k + 2] = rgb[k + 5] = c.b;
      },
      flush() {
        geometry.instanceCount = n;
        where.needsUpdate = tint.needsUpdate = true;
        mesh.visible = through.visible = n > 0;
      },
    };
  };
  const trail = pool(6000, 3.2), lead = pool(64, 1.3, {transparent: true, opacity: .5});
  let used = 0, old = 0;

  return {
    trail, lead,
    show(pinsOn, trailsOn) {
      pins.visible = pinsOn;
      lines.visible = trailsOn;
    },
    begin() {
      used = old = 0;
      trail.reset();
      lead.reset();
    },
    /**
     * An active plant: `anchor` and `live` are already moved onto the rail,
     * `foot` is the true point. Positions are true to scale; `k` only grows
     * the glyphs when the camera is far, and never the 10 mm disc.
     */
    pin(anchor, live, foot, sliding, k) {
      if (used === items.length) return;
      const m = items[used++];
      m.group.visible = true;
      m.ring.position.set(anchor.x, anchor.y + .0032, anchor.z);
      m.ring.scale.set(k, 1, k);
      m.zone.position.set(anchor.x, anchor.y + .0028, anchor.z);
      m.post.position.copy(anchor);
      m.post.scale.set(.0036 * k, .11 * k, .0036 * k);
      m.cap.position.set(anchor.x, anchor.y + .11 * k, anchor.z);
      m.cap.scale.setScalar(k);
      dress(m.live, paint.live[sliding ? 1 : 0]);
      dress(m.tip, paint.live[sliding ? 1 : 0]);
      m.live.position.copy(live);
      m.live.scale.set(.0046 * k, .07 * k, .0046 * k);
      m.tip.position.set(live.x, live.y + .07 * k, live.z);
      m.tip.scale.setScalar(k);
      m.spot.position.set(foot.x, foot.y + .003, foot.z);
    },
    ghost(anchor, k) {
      if (old === ghosts.length) return;
      const m = ghosts[old++];
      m.visible = true;
      m.position.set(anchor.x, anchor.y + .003, anchor.z);
      m.scale.set(k, 1, k);
    },
    end() {
      for (let i = used; i < items.length; i++) items[i].group.visible = false;
      for (let i = old; i < ghosts.length; i++) ghosts[i].visible = false;
      trail.flush();
      lead.flush();
    },
  };
}

export function createStage(host, canvas, pad) {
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
  scene.add(arena.world);

  // Key from the camera's side and ahead, so the figure is lit where it is
  // looked at and its shadow falls away from the lens; a soft overhead light
  // pools a second shadow under each contact; a cool rim from behind
  // separates dark joints from the pale horizon.
  const key = new THREE.DirectionalLight('#fff2de', 3.1), over = new THREE.DirectionalLight('#eef3ff', .8), rim = new THREE.DirectionalLight('#d6e4ff', 1.6);
  const fill = new THREE.HemisphereLight('#ffffff', '#c9ccc9', .34);
  for (const [light, map, reach, radius] of [[key, 2048, 3.4, 2.8], [over, 1024, 2.8, 9]]) {
    light.castShadow = true;
    light.shadow.mapSize.set(map, map);
    Object.assign(light.shadow.camera, {left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 26});
    light.shadow.bias = -.00025;
    light.shadow.normalBias = .018;
    light.shadow.radius = radius;
  }
  scene.add(key, key.target, over, over.target, rim, rim.target, fill);

  const camera = new THREE.PerspectiveCamera(27, 1, .05, 400);
  const halves = [1, 2].map(layer => ({layer, actor: null, method: null, trace: null, marks: createMarks(scene, layer), props: new Map(), prop: null, skeleton: null}));
  const boxes = {body: new THREE.Box3(), feet: new THREE.Box3()};
  const show = {pins: true, trails: true, bones: false, props: true};
  const fresh = () => ({az: 0, el: 0, zoom: 1, x: 0, y: 0, z: 0});
  let take = null, step = 1 / 60, total = 0, run = 1;
  let view = 'body', orbit = fresh(), pose = null, snap = true, split = 'auto', size = {w: 1, h: 1, cols: true};
  let changed = () => {}, stale = () => {};

  const p = new THREE.Vector3(), q = new THREE.Vector3(), dir = new THREE.Vector3(), right = new THREE.Vector3(), upward = new THREE.Vector3();
  const centre = new THREE.Vector3(), corner = new THREE.Vector3(), rail = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const travel = new THREE.Vector3(), zero = new THREE.Vector3();
  const tones = {held: new THREE.Color(HELD), slid: new THREE.Color(SLID), ink: new THREE.Color(INK)};
  tones.heldOld = tones.held.clone().lerp(new THREE.Color(FLOOR), .45);
  tones.slidOld = tones.slid.clone().lerp(new THREE.Color(FLOOR), .3);

  // Room the labels need inside one half, in CSS pixels. The crop keeps the
  // subject out of it.
  const inset = (cols, w) => cols ? {left: 12, right: 12, top: 78, bottom: 108} : {left: w < 480 ? 142 : Math.min(214, w * .56), right: 14, top: 12, bottom: 12};
  const half = cols => cols ? [size.w / 2, size.h] : [size.w, size.h / 2];

  // Distance at which `box` fills the free part of a w × h view from (az, el).
  function fit(box, az, el, fov, w, h, room) {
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

  // Side by side or stacked: whichever draws the subject larger. A standing
  // figure gets two tall halves, a crawl gets two wide ones.
  function columns() {
    if (split !== 'auto') return split === 'cols';
    const {w, h} = size;
    if (!take || w < 560) return w / h > 1.12;
    const v = views[view], box = boxes[v.box], t = 2 * Math.tan(THREE.MathUtils.degToRad(v.fov) / 2);
    const cols = h / (t * fit(box, v.az, v.el, v.fov, w / 2, h, inset(true, w / 2)));
    const rows = h / 2 / (t * fit(box, v.az, v.el, v.fov, w, h / 2, inset(false, w)));
    return cols >= rows * .96;
  }

  function resize() {
    const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight);
    size = {w, h, cols: true};
    size.cols = columns();
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    host.dataset.split = size.cols ? 'cols' : 'rows';
    stale();
  }
  new ResizeObserver(resize).observe(host);
  resize();

  function aim(dt) {
    const v = views[view], [w, h] = half(size.cols), room = inset(size.cols, w), box = boxes[v.box];
    const az = v.az + orbit.az, el = clamp(v.el + orbit.el, .03, 1.5);
    const goal = {az, el, fov: v.fov, dist: 1.05 * fit(box, az, el, v.fov, w, h, room) / orbit.zoom, x: 0, y: 0, z: 0, ox: (room.left - room.right) / 2, oy: (room.top - room.bottom) / 2};
    box.getCenter(centre);
    goal.x = centre.x + orbit.x;
    goal.y = centre.y + orbit.y;
    goal.z = centre.z + orbit.z;
    if (!pose || snap || dt === 0) pose = goal;
    else {
      const k = 1 - Math.exp(-dt * 11);
      for (const name in goal) pose[name] += (goal[name] - pose[name]) * k;
    }
    snap = false;
    const flat = Math.cos(pose.el) * pose.dist, x = pose.x + travel.x, z = pose.z + travel.z;
    camera.fov = pose.fov;
    camera.aspect = w / h;
    camera.position.set(x - Math.cos(pose.az) * flat, pose.y + Math.sin(pose.el) * pose.dist, z + Math.sin(pose.az) * flat);
    camera.lookAt(x, pose.y, z);
    camera.setViewOffset(w, h, -pose.ox, -pose.oy, w, h);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    return h / (2 * Math.tan(THREE.MathUtils.degToRad(pose.fov) / 2) * pose.dist);
  }

  // Replays the take once on the drawn skeleton, a few samples per frame,
  // and keeps where every marked contact really was at each baked sample.
  function retrace(h) {
    h.trace = take && h.actor ? {segments: [], open: new Map(), k: 0} : null;
  }
  function advance(h, upto) {
    const t = h.trace, bones = h.actor.bones;
    for (upto = Math.min(upto, total); t.k <= upto; t.k++) {
      const cue = h.actor.seek(take, h.method, t.k * step);
      for (const contact of cue.contacts) {
        let s = t.open.get(contact.id);
        if (!s || s.k1 !== t.k - 1 || planar(s.anchor, contact.anchor) > 1e-4) {
          // The mark is drawn beside the limb, on the outside of the body.
          const L = bones.get('Thigh_L'), R = bones.get('Thigh_R');
          rail.set(1, 0, 0);
          if (L && R) {
            rail.setFromMatrixPosition(L.matrixWorld).sub(p.setFromMatrixPosition(R.matrixWorld)).setY(0);
            if (rail.lengthSq() < 1e-4) rail.set(1, 0, 0);
          }
          rail.normalize().multiplyScalar(contact.name.endsWith('_R') ? -RAIL : RAIL);
          s = {id: contact.id, name: contact.name, k0: t.k, k1: t.k, anchor: contact.anchor.clone(), rail: rail.clone(), pts: []};
          t.segments.push(s);
          t.open.set(contact.id, s);
        }
        s.k1 = t.k;
        s.pts.push(contact.position.x, contact.position.y, contact.position.z);
      }
    }
  }

  function mark(h, f, cue, tags, live, glyph) {
    const {marks, trace} = h, now = Math.floor(f + 1e-6);
    marks.begin();
    for (const contact of cue.contacts) live.push({id: contact.id, name: contact.name, mm: 1000 * planar(contact.position, contact.anchor), liftMm: 1000 * (contact.position.y - contact.anchor.y)});
    let ghosts = 0;
    for (let i = trace.segments.length - 1; i >= 0; i--) {
      const s = trace.segments[i];
      if (s.k0 > now) continue;
      // A plant is live only in its own lap: an in-place loop repeats the
      // same id on the same anchor, and those earlier laps are history.
      let contact = null;
      if (s.k1 >= now || s.k1 === total) for (const item of cue.contacts) if (item.id === s.id && planar(item.anchor, s.anchor) < 1e-4) contact = item;
      if (!contact && (s.k1 > now || ghosts++ >= GHOSTS)) continue;
      const count = Math.min(now, s.k1) - s.k0 + 1, {pts, anchor} = s, r = s.rail;
      const far = j => Math.hypot(pts[3 * j] - anchor.x, pts[3 * j + 2] - anchor.z) > HOLD_MM / 1000;
      // A long plant is drawn through every few of its samples, and always its last.
      const hop = Math.max(1, Math.ceil(count / 240));
      for (let from = 0; from < count - 1;) {
        const j = Math.min(from + hop, count - 1), tone = far(j) ? (contact ? tones.slid : tones.slidOld) : contact ? tones.held : tones.heldOld, k = 3 * j, o = 3 * from;
        marks.trail.add(pts[o] + r.x, pts[o + 1] + .003, pts[o + 2] + r.z, pts[k] + r.x, pts[k + 1] + .003, pts[k + 2] + r.z, tone);
        from = j;
      }
      a.copy(anchor).add(r);
      if (!contact) {
        marks.ghost(a, glyph);
        continue;
      }
      const sliding = planar(contact.position, anchor) > HOLD_MM / 1000, k = 3 * (count - 1);
      b.copy(contact.position).add(r);
      marks.trail.add(pts[k] + r.x, pts[k + 1] + .003, pts[k + 2] + r.z, b.x, b.y + .003, b.z, sliding ? tones.slid : tones.held);
      marks.lead.add(contact.position.x, contact.position.y + .003, contact.position.z, b.x, b.y + .003, b.z, tones.ink);
      marks.pin(a, b, contact.position, sliding, glyph);
      c.set(b.x, b.y + .078 * glyph, b.z).project(camera);
      if (c.z < 1 && Math.abs(c.x) < 1 && Math.abs(c.y) < 1) tags.push({id: contact.id, mm: 1000 * planar(contact.position, anchor), sliding, x: c.x * .5 + .5, y: .5 - c.y * .5});
    }
    marks.end();
  }

  function draw() {
    const {w, h, cols} = size;
    for (let i = 0; i < 2; i++) {
      const box = cols ? [i * w / 2, 0, w / 2, h] : [0, (1 - i) * h / 2, w, h / 2];
      renderer.setViewport(...box);
      renderer.setScissor(...box);
      camera.layers.set(0);
      camera.layers.enable(i + 1);
      renderer.render(scene, camera);
    }
  }

  // Bounds of the take relative to its own travel, from the corrected track.
  function measure() {
    const actor = halves[1].actor, body = boxes.body.makeEmpty(), feet = boxes.feet.makeEmpty(), soles = new THREE.Box3();
    const from = actor.seek(take, 'ground', 0).travel.clone();
    let end = from;
    for (let i = 0; i <= 24; i++) {
      const cue = actor.seek(take, 'ground', i / 24 * take.duration), t = cue.travel;
      end = t;
      actor.bones.forEach((bone, name) => {
        p.setFromMatrixPosition(bone.matrixWorld);
        p.x -= t.x;
        p.z -= t.z;
        body.expandByPoint(p);
        if (/^(Heel|Ball)_/.test(name)) soles.expandByPoint(p);
      });
      for (const contact of cue.contacts) feet.expandByPoint(p.copy(contact.position).setX(contact.position.x - t.x).setZ(contact.position.z - t.z));
    }
    if (feet.isEmpty()) feet.copy(soles);
    body.expandByScalar(.13);
    body.max.y += .15;
    body.min.y = -.03;
    feet.min.x -= .27;
    feet.max.x += .27;
    feet.min.z -= .27;
    feet.max.z += .27;
    feet.min.y = -.02;
    feet.max.y = Math.max(feet.max.y, 0) + .26;
    return Math.hypot(end.x - from.x, end.z - from.z);
  }

  // Drag orbits both halves together; Shift, the right button or two fingers
  // pan; a pinch or Ctrl/⌘ + wheel zooms. A one-finger vertical drag is left
  // to the page, so the picture never traps a scroll.
  const pointers = new Map();
  let pinch = 0;
  function pan(dx, dy) {
    if (!pose) return;
    const [, h] = half(size.cols), metres = 2 * pose.dist * Math.tan(THREE.MathUtils.degToRad(pose.fov) / 2) / h;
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
    get split() { return size.cols ? 'cols' : 'rows'; },
    mount(actors) {
      actors.forEach((actor, i) => {
        const h = halves[i];
        actor.root.traverse(node => node.layers.set(h.layer));
        scene.add(actor.root);
        h.actor = actor;
        h.skeleton = new THREE.SkeletonHelper(actor.scene);
        h.skeleton.setColors(new THREE.Color(INK), new THREE.Color(INK));
        Object.assign(h.skeleton.material, {depthTest: false, transparent: true, opacity: .8});
        h.skeleton.layers.set(h.layer);
        h.skeleton.renderOrder = 6;
        h.skeleton.visible = show.bones;
        scene.add(h.skeleton);
      });
    },
    /**
     * Shows `next` with one method per half. Returns how the take is
     * presented: `run` seconds before the clock restarts (several laps of a
     * loop, or a one-shot and a short hold), the sample `step`, and the
     * distance the pivot travels in one pass of the clip.
     */
    load(next, methods) {
      take = next;
      step = take.duration / take.frames;
      const laps = take.move.loop ? clamp(Math.round(6 / take.duration), 2, 10) : 1;
      total = take.frames * laps;
      run = take.move.loop ? take.duration * laps : take.duration + .7;
      halves.forEach((h, i) => {
        h.method = methods[i];
        retrace(h);
        const kind = take.move.prop;
        if (h.prop) h.prop.group.visible = false;
        if (!h.props.has(kind)) {
          const prop = createProp(kind, h.layer);
          if (prop) scene.add(prop.group);
          h.props.set(kind, prop);
        }
        h.prop = h.props.get(kind);
      });
      const distance = measure();
      // The angle and zoom chosen by hand carry over to the next movement;
      // a pan belongs to the take it was made on.
      orbit.x = orbit.y = orbit.z = 0;
      snap = true;
      const cols = columns();
      if (cols !== size.cols) {
        size.cols = cols;
        host.dataset.split = cols ? 'cols' : 'rows';
      }
      return {run, step, laps, distance};
    },
    setMethod(index, method) {
      halves[index].method = method;
      retrace(halves[index]);
    },
    setView(name) {
      view = name;
      orbit = fresh();
      if (take) {
        size.cols = columns();
        host.dataset.split = size.cols ? 'cols' : 'rows';
      }
    },
    /** `auto`, `cols` or `rows`. */
    setSplit(mode) {
      split = mode;
      size.cols = columns();
      host.dataset.split = size.cols ? 'cols' : 'rows';
      snap = true;
    },
    home() { orbit = fresh(); },
    zoom,
    show(flags) {
      Object.assign(show, flags);
      for (const h of halves) if (h.skeleton) h.skeleton.visible = show.bones;
    },
    /**
     * Draws the take at `seconds`. `dt` only eases the camera; 0 snaps it.
     * Returns, per half, the screen tags of the live contacts and their
     * distance from the pin, plus the picture scale in pixels per metre.
     */
    frame(seconds, dt = 0) {
      const out = {tags: [[], []], live: [[], []], scale: 0};
      if (!take) {
        travel.copy(zero);
        arena.update(0, 0);
        boxes.body.set(p.set(-.5, 0, -.5), q.set(.5, 1.9, .5));
        boxes.feet.copy(boxes.body);
        for (const h of halves) h.marks.begin(), h.marks.end();
        aim(dt);
        draw();
        return out;
      }
      const f = seconds / step, began = performance.now();
      for (const h of halves) advance(h, Math.ceil(f) + 2);
      // Spare milliseconds buy the rest of the take, so a scrub finds it traced.
      while (halves.some(h => h.trace.k <= total) && performance.now() - began < 3) for (const h of halves) advance(h, h.trace.k + 7);

      const cues = halves.map(h => h.actor.seek(take, h.method, seconds));
      travel.copy(cues[1].travel);
      out.scale = aim(dt);
      const x = pose.x + travel.x, z = pose.z + travel.z;
      arena.update(x, z);
      key.target.position.set(x, 0, z + .1);
      key.position.set(x - 3.1, 7.2, z + 4.9);
      over.target.position.set(x, 0, z);
      over.position.set(x - .3, 9, z + .4);
      rim.target.position.set(x, 1, z);
      rim.position.set(x + 4.4, 3.4, z - 4.6);
      // Far away, pins would be a pixel wide; their glyphs grow, their places do not.
      const glyph = clamp(540 / out.scale, 1, 3.2);
      halves.forEach((h, i) => {
        h.marks.show(show.pins, show.trails);
        mark(h, f, cues[i], out.tags[i], out.live[i], glyph);
        if (!h.prop) return;
        h.prop.group.visible = show.props;
        const hand = h.actor.bones.get('Hand_R');
        if (show.props && hand) h.prop.place(hand, cues[i]);
      });
      draw();
      return out;
    },
  };
}
