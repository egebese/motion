// The split picture. There is ONE scene: one floor, one cart, one set of
// lights. The two walkers stand at the same world position on separate
// layers, and one camera renders the scene twice, once per layer. Whatever
// differs between the halves is therefore the walker and nothing else.
import * as THREE from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {buildHall, buildDolly, haze} from './hall.mjs';

export const RUN = 12;            // seconds in one take
const PASS = '#0b7a57', FAIL = '#e2371a', INK = '#15181a', FIXED = '#1b4fd8';
const clamp = THREE.MathUtils.clamp;

// fit: metres of scene that must stay in frame at the target (width, height).
// shift: fraction of the half width the subject is moved right, clear of the labels.
const views = {
  wide: {az: .6, el: .15, fov: 27, at: [.52, .88, .42], fit: [3.5, 2.75], shift: .13},
  feet: {az: .0, el: .2, fov: 13, at: [0, .15, .02], fit: [1.3, .78], shift: 0},
  hand: {az: .5, el: .14, fov: 20, at: [-.3, .88, .1], fit: [.7, .7], shift: .12},
};

function floorMarks(scene, layer, count) {
  const tile = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const pin = new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0);
  const ring = new THREE.RingGeometry(.021, .0265, 48).rotateX(-Math.PI / 2);
  const head = new THREE.SphereGeometry(.0085, 16, 12);
  const basic = (color, opacity) => new THREE.MeshBasicMaterial({color, transparent: opacity < 1, opacity, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4});
  const upright = color => new THREE.MeshBasicMaterial({color, toneMapped: false});
  const paint = {
    zone: basic(PASS, .24), zoneGhost: basic(PASS, .12),
    streak: [basic(PASS, .95), basic(FAIL, .95)], streakGhost: [basic(PASS, .55), basic(FAIL, .7)],
    ink: basic(FIXED, .95), inkGhost: basic(FIXED, .45), leader: basic(INK, .32),
    post: upright(FIXED), live: [upright(PASS), upright(FAIL)],
  };
  const items = Array.from({length: count}, () => {
    const group = new THREE.Group();
    const part = (geometry, order = 2) => {
      const mesh = new THREE.Mesh(geometry, paint.ink);
      mesh.layers.set(layer);
      mesh.renderOrder = order;
      group.add(mesh);
      return mesh;
    };
    const item = {group, zone: part(tile), streak: part(tile, 3), tick: part(tile, 4), ring: part(ring, 4), post: part(pin), cap: part(head), live: part(pin), tip: part(head), leader: part(tile)};
    group.visible = false;
    scene.add(group);
    return item;
  });
  let used = 0;
  return {
    begin() { used = 0; },
    // All z are world metres. `live` is null for a finished stance; `bad`
    // is the verdict of the whole stance at its baked samples.
    put({rail, x, anchor, lo, hi, tolerance, live, bad}) {
      if (used === items.length) return;
      const m = items[used++], active = live !== null;
      m.group.visible = true;
      m.zone.material = active ? paint.zone : paint.zoneGhost;
      m.zone.position.set(rail, .002, anchor);
      m.zone.scale.set(.1, 1, 2 * tolerance);
      m.streak.material = (active ? paint.streak : paint.streakGhost)[bad];
      m.streak.position.set(rail, .0026, (lo + hi) / 2);
      m.streak.scale.set(.034, 1, Math.max(hi - lo, .003));
      m.tick.material = active ? paint.ink : paint.inkGhost;
      m.tick.position.set(rail, .003, anchor);
      m.tick.scale.set(.12, 1, .002);
      for (const part of [m.ring, m.post, m.cap, m.live, m.tip, m.leader]) part.visible = active;
      if (!active) return;
      m.ring.position.set(rail, .0032, anchor);
      m.post.material = paint.post;
      m.post.position.set(rail, 0, anchor);
      m.post.scale.set(.0036, .11, .0036);
      m.cap.material = paint.post;
      m.cap.position.set(rail, .11, anchor);
      m.live.material = m.tip.material = paint.live[bad];
      m.live.position.set(rail, 0, live);
      m.live.scale.set(.0046, .07, .0046);
      m.tip.position.set(rail, .07, live);
      m.leader.material = paint.leader;
      m.leader.position.set((rail + x) / 2, .0022, live);
      m.leader.scale.set(Math.abs(rail - x), 1, .0018);
    },
    end() { for (let i = used; i < items.length; i++) items[i].group.visible = false; },
  };
}

// Replays the returned track on the drawn skeleton and records where each
// locked sole point really is at every baked sample of its stance.
function trace(track, actor) {
  const point = new THREE.Vector3(), N = track.frames;
  return track.contacts.map(contact => {
    const span = contact.end - contact.start, z = new Float64Array(span + 1), lo = new Float64Array(span + 1), hi = new Float64Array(span + 1);
    let x = 0;
    for (let j = 0; j <= span; j++) {
      actor.seek(track, (contact.start + j) / N * track.duration);
      actor.marker(contact.marker, point);
      z[j] = point.z;
      x += point.x;
      lo[j] = j ? Math.min(lo[j - 1], point.z) : point.z;
      hi[j] = j ? Math.max(hi[j - 1], point.z) : point.z;
    }
    x /= span + 1;
    const bad = 1000 * (hi[span] - lo[span]) > 2 * track.toleranceMm + 1e-5 ? 1 : 0;
    return {marker: contact.marker, start: contact.start, span, anchor: contact.anchor, x, rail: x + (x < 0 ? -.13 : .13), z, lo, hi, bad};
  });
}

export function createStage(host, canvas, pad) {
  const renderer = new THREE.WebGLRenderer({canvas, antialias: true, powerPreference: 'high-performance'});
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.setScissorTest(true);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(haze);
  scene.fog = new THREE.Fog(haze, 18, 56);
  const pmrem = new THREE.PMREMGenerator(renderer), room = new RoomEnvironment();
  scene.environment = pmrem.fromScene(room, .035).texture;
  scene.environmentIntensity = .4;
  pmrem.dispose();

  const hall = buildHall(), dolly = buildDolly();
  scene.add(hall.world, dolly.cart);

  // Key from the wall's light slots and ahead, so every shadow falls onto the
  // open floor on the camera side; a soft overhead light pools a second
  // shadow under each contact; a cool rim from behind the camera side
  // separates the dark joints from the pale wall.
  const key = new THREE.DirectionalLight('#fff1dc', 3.3), over = new THREE.DirectionalLight('#eef3ff', .75), rim = new THREE.DirectionalLight('#d8e6ff', 1.7);
  const sky = new THREE.HemisphereLight('#ffffff', '#cfd1cc', .24);
  for (const [light, size, reach, radius] of [[key, 2048, 3.3, 2.6], [over, 1024, 2.6, 9]]) {
    light.castShadow = true;
    light.shadow.mapSize.set(size, size);
    Object.assign(light.shadow.camera, {left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 26});
    light.shadow.bias = -.00025;
    light.shadow.normalBias = .018;
    light.shadow.radius = radius;
  }
  scene.add(key, key.target, over, over.target, rim, rim.target, sky);

  const camera = new THREE.PerspectiveCamera(27, 1, .1, 120);
  const marks = [floorMarks(scene, 1, 44), floorMarks(scene, 2, 44)];
  const halves = [{actor: null, track: null, segments: []}, {actor: null, track: null, segments: []}];
  const point = new THREE.Vector3(), reach = new THREE.Vector3();
  let speed = 0, view = 'wide', orbit = {az: 0, el: 0, zoom: 1}, pose = null, size = {w: 1, h: 1, cols: true}, hand = views.hand.at;
  let changed = () => {}, stale = () => {};

  function resize() {
    const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight);
    size = {w, h, cols: w / h > 1.12};
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    host.dataset.split = size.cols ? 'cols' : 'rows';
    stale();
  }
  new ResizeObserver(resize).observe(host);
  resize();

  function aim(dt, travel) {
    const v = views[view], width = size.cols ? size.w / 2 : size.w, aspect = width / (size.cols ? size.h : size.h / 2);
    const half = Math.tan(THREE.MathUtils.degToRad(v.fov) / 2);
    const at = view === 'hand' ? hand : v.at;
    const goal = {
      az: v.az + orbit.az, el: clamp(v.el + orbit.el, .02, 1.45), fov: v.fov,
      // The labels keep their size in pixels, so a narrow half shifts further;
      // a squat one has room to spare on the right.
      shift: v.shift && v.shift * clamp(720 / width, .85, 1.4) + .22 * Math.max(0, aspect - 1.2),
      dist: Math.max(v.fit[0] / (2 * half * aspect), v.fit[1] / (2 * half)) / orbit.zoom,
      x: at[0], y: at[1], z: at[2],
    };
    if (!pose || dt === 0) pose = goal;
    else {
      const k = 1 - Math.exp(-dt * 10);
      for (const name in goal) pose[name] += (goal[name] - pose[name]) * k;
    }
    const flat = Math.cos(pose.el) * pose.dist;
    camera.fov = pose.fov;
    camera.aspect = aspect;
    camera.position.set(pose.x - Math.cos(pose.az) * flat, pose.y + Math.sin(pose.el) * pose.dist, pose.z + travel + Math.sin(pose.az) * flat);
    camera.lookAt(pose.x, pose.y, pose.z + travel);
    // The subject steps aside for the labels.
    const w = size.cols ? size.w / 2 : size.w, h = size.cols ? size.h : size.h / 2;
    camera.setViewOffset(w, h, -pose.shift * w, 0, w, h);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  function mark(index, seconds, travel, tags) {
    const {actor, track, segments} = halves[index], pool = marks[index];
    pool.begin();
    if (!track) return pool.end();
    const N = track.frames, f = seconds / track.duration * N, stride = track.duration * track.velocity, tolerance = track.toleranceMm / 1000;
    for (const s of segments) {
      const u = f - s.start, now = Math.floor(u / N), local = u - now * N;
      for (let lap = now; lap >= -1; lap--) {
        const shift = lap * stride;
        if (s.anchor + shift < travel - 11) break;
        const first = Math.max(0, Math.ceil(-(s.start + lap * N) - 1e-9));
        if (first > s.span) continue;
        const active = lap === now && local <= s.span, last = active ? Math.floor(local + 1e-9) : s.span;
        let lo = Infinity, hi = -Infinity, live = null;
        if (first === 0) {
          lo = s.lo[last];
          hi = s.hi[last];
        } else {
          for (let j = first; j <= last; j++) {
            lo = Math.min(lo, s.z[j]);
            hi = Math.max(hi, s.z[j]);
          }
        }
        lo += shift;
        hi += shift;
        if (active) {
          live = actor.marker(s.marker, point).z;
          lo = Math.min(lo, live);
          hi = Math.max(hi, live);
          reach.set(s.rail, .07, live).project(camera);
          tags.push({marker: s.marker, mm: (live - s.anchor - shift) * 1000, bad: s.bad === 1, x: reach.x * .5 + .5, y: .5 - reach.y * .5});
        }
        pool.put({rail: s.rail, x: s.x, anchor: s.anchor + shift, lo, hi, tolerance, live, bad: s.bad});
      }
    }
    pool.end();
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

  // Drag to orbit both halves together; the vertical drag of a touch is left
  // to the page so the picture never traps a scroll.
  let grab = null;
  pad.addEventListener('pointerdown', event => {
    if (event.button) return;
    grab = {id: event.pointerId, x: event.clientX, y: event.clientY, touch: event.pointerType === 'touch'};
    pad.setPointerCapture(event.pointerId);
  });
  pad.addEventListener('pointermove', event => {
    if (!grab || grab.id !== event.pointerId) return;
    orbit.az += (event.clientX - grab.x) * .006;
    if (!grab.touch) orbit.el += (event.clientY - grab.y) * .005;
    grab.x = event.clientX;
    grab.y = event.clientY;
    changed();
  });
  for (const type of ['pointerup', 'pointercancel']) pad.addEventListener(type, () => { grab = null; });
  pad.addEventListener('wheel', event => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    orbit.zoom = clamp(orbit.zoom * Math.exp(-event.deltaY * .01), .45, 3.2);
    changed();
  }, {passive: false});
  pad.addEventListener('keydown', event => {
    const step = {ArrowLeft: ['az', -.08], ArrowRight: ['az', .08], ArrowUp: ['el', .05], ArrowDown: ['el', -.05]}[event.key];
    if (step) orbit[step[0]] += step[1];
    else if (event.key === '+' || event.key === '=') orbit.zoom = clamp(orbit.zoom * 1.15, .45, 3.2);
    else if (event.key === '-') orbit.zoom = clamp(orbit.zoom / 1.15, .45, 3.2);
    else return;
    event.preventDefault();
    changed();
  });

  return {
    // The camera was moved by hand; the picture needs another frame.
    set onmove(listener) { changed = listener; },
    set onstale(listener) { stale = listener; },
    mount(actors) {
      actors.forEach((actor, i) => {
        actor.root.traverse(node => node.layers.set(i + 1));
        scene.add(actor.root);
        halves[i].actor = actor;
      });
    },
    // Tracks of the left and right half at one commanded speed.
    load(tracks, command, text) {
      speed = command;
      dolly.label(text);
      tracks.forEach((track, i) => {
        halves[i].track = track;
        halves[i].segments = trace(track, halves[i].actor);
      });
      // The hand view rides at the commanded speed too: its target is the
      // mean position of the near wrist over one loop of the right half.
      const {actor, track} = halves[1], mean = new THREE.Vector3();
      for (let i = 0; i < 12; i++) {
        const seconds = i / 12 * track.duration;
        actor.seek(track, seconds);
        mean.add(actor.marker('Hand_R', point));
        mean.z -= command * seconds;
      }
      mean.divideScalar(12);
      hand = [mean.x, mean.y - .07, mean.z];
    },
    setView(name) {
      view = name;
      orbit = {az: 0, el: 0, zoom: 1};
    },
    home() { orbit = {az: 0, el: 0, zoom: 1}; },
    // Draws the take at `seconds`. `dt` only eases the camera; 0 snaps it.
    frame(seconds, dt = 0) {
      const travel = speed * seconds, tags = [[], []];
      for (const {actor, track} of halves) if (track) actor.seek(track, seconds);
      dolly.set(travel);
      hall.update(travel);
      key.target.position.set(.2, 0, travel + .2);
      key.position.set(2.3, 7.4, travel + 5.4);
      over.target.position.set(.4, 0, travel + .3);
      over.position.set(.1, 9, travel + .5);
      rim.target.position.set(0, 1, travel);
      rim.position.set(-4.6, 3.2, travel - 4.8);
      aim(dt, travel);
      mark(0, seconds, travel, tags[0]);
      mark(1, seconds, travel, tags[1]);
      draw();
      return tags;
    },
  };
}
