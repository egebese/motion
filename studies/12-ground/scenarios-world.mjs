// The picture of a scenario: the lab's capture floor, one camera and two
// GAUGEs standing in the same spot of the same world, each drawn in its own
// half. Everything here is placed from the game state it is handed; it decides
// nothing. What stands along the lane is built once per scenario from that
// scenario's course and is shared by both halves; only the figure, its prop and
// the marks its own contacts leave on the floor belong to one half.
//
// Everything that stands up is on the far side of the lane or hangs over it
// from there, so nothing comes between the camera and the feet.
import * as THREE from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {buildArena, haze} from './arena.mjs';
import {createProp} from './props.mjs';
import {sensor, seconds} from './scenarios/logic.mjs';
import {strikeBand} from './scenarios/specs.mjs';

const SIDES = ['#c64a00', '#008456'], PIN = '#1b4fd8';
const tint = {graphite: '#262b30', steel: '#98a1a6', ochre: '#e7a421', umber: '#8f5d00', vermilion: '#d8401c', ivory: '#ece4cc', pass: '#17a06f', ink: '#15181a'};
const face = '"DIN Alternate", Bahnschrift, "Roboto Condensed", "Helvetica Neue", Arial, sans-serif';
const LANE = .8;           // metres from the middle of the lane to its painted edge
const FAR = 1.25;          // metres from the middle of the lane to what stands beside it
const GHOSTS = 14;         // finished stances that stay on the floor, per half
const clamp = THREE.MathUtils.clamp;

// Where the camera stands, for an upright character and for one on the floor. `from` is measured from the
// point looked at: across the lane (negative is the open side), up, and along it. `lead` moves that point ahead.
const views = {
  chase: {upright: {from: [-3.1, 1.05, -5.4], at: .78, lead: .7, fov: 30}, low: {from: [-2.7, 1.55, -3.3], at: .2, lead: .45, fov: 30}},
  side: {upright: {from: [-6.8, .45, 0], at: .86, lead: .25, fov: 24}, low: {from: [-4.6, .6, 0], at: .28, lead: .1, fov: 24}},
  feet: {upright: {from: [-2.6, .4, .55], at: .2, lead: .1, fov: 24}, low: {from: [-2.9, .75, .4], at: .14, lead: .05, fov: 24}},
};
export const viewNames = Object.keys(views);

// Text and hatching laid on the floor: canvas x runs along the lane, canvas up is the far side.
const turn = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0));
function paint(w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d'), w, h);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 16;
  return texture;
}
const decal = extra => new THREE.MeshBasicMaterial({transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, ...extra});

export function createWorld(host, canvas, frames) {
  const renderer = new THREE.WebGLRenderer({canvas, antialias: true, powerPreference: 'high-performance'});
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setScissorTest(true);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(haze);
  scene.fog = new THREE.Fog(haze, 18, 64);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), .035).texture;
  scene.environmentIntensity = .5;
  pmrem.dispose();
  const arena = buildArena();
  scene.add(arena.world);

  // The lab's light: a key from the camera's side, a soft light from overhead, a cool rim from behind.
  const key = new THREE.DirectionalLight('#fff2de', 3.1), over = new THREE.DirectionalLight('#eef3ff', .8), rim = new THREE.DirectionalLight('#d6e4ff', 1.5);
  const fill = new THREE.HemisphereLight('#ffffff', '#c9ccc9', .36);
  for (const [light, map, reach, radius] of [[key, 2048, 4.2, 2.8], [over, 1024, 3.4, 9]]) {
    light.castShadow = true;
    light.shadow.mapSize.set(map, map);
    Object.assign(light.shadow.camera, {left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 30});
    light.shadow.bias = -.00025;
    light.shadow.normalBias = .018;
    light.shadow.radius = radius;
  }
  // A light only reaches what a camera draws if it shares a layer with that camera.
  for (const light of [key, over, rim, fill]) light.layers.enableAll();
  scene.add(key, key.target, over, over.target, rim, rim.target, fill);

  const camera = new THREE.PerspectiveCamera(30, 1, .05, 400);
  const flat = extra => decal({...extra});
  const ringShape = new THREE.RingGeometry(.03, .041, 40).rotateX(-Math.PI / 2), dotShape = new THREE.SphereGeometry(.014, 12, 8);
  const streakShape = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const halves = [0, 1].map(h => {
    const own = mesh => {
      mesh.layers.set(1 + h);
      mesh.visible = false;
      scene.add(mesh);
      return mesh;
    };
    const streak = opacity => own(Object.assign(new THREE.Mesh(streakShape, flat({color: SIDES[h], opacity})), {renderOrder: 3}));
    return {
      h, actor: null, prop: null,
      // One pin ring, one point and one streak for each of the four limbs; a pool of streaks for stances behind.
      rings: [0, 1, 2, 3].map(() => own(Object.assign(new THREE.Mesh(ringShape, flat({color: PIN, opacity: .95})), {renderOrder: 4}))),
      dots: [0, 1, 2, 3].map(() => own(Object.assign(new THREE.Mesh(dotShape, new THREE.MeshBasicMaterial({color: SIDES[h], toneMapped: false, depthTest: false, transparent: true})), {renderOrder: 7}))),
      lines: [0, 1, 2, 3].map(() => streak(.95)),
      ghosts: Array.from({length: GHOSTS}, () => streak(.6)), used: 0,
    };
  });

  const rects = [];
  let view = 'chase', made = null, set = null, stale = () => {}, focus = 0, low = false, marks = true;
  const hand = new THREE.Vector3(), cue = {aim: new THREE.Vector3(), aimed: false, fire: 0};

  function layout() {
    const frame = host.getBoundingClientRect(), w = Math.max(1, frame.width), h = Math.max(1, frame.height);
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    frames.halves.forEach((element, i) => {
      const r = element.getBoundingClientRect();
      rects[i] = r.width > 1 && r.height > 1 ? {x: r.left - frame.left, y: frame.bottom - r.bottom, w: r.width, h: r.height} : null;
    });
    stale();
  }
  const watcher = new ResizeObserver(layout);
  for (const element of [host, ...frames.halves]) watcher.observe(element);
  layout();

  // ── What stands along the lane ───────────────────────────────────────────

  function dress(spec, rules) {
    const group = new THREE.Group(), {course} = rules, live = [];
    const solid = new Map(), paintOf = (color, extra) => solid.get(color) ?? solid.set(color, new THREE.MeshStandardMaterial({color, roughness: .55, metalness: color === tint.steel ? .8 : .1, ...extra})).get(color);
    const add = (geometry, material, x, y, z, shadow = true) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.castShadow = mesh.receiveShadow = shadow;
      group.add(mesh);
      return mesh;
    };
    const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
    const post = (x, z, h, color = tint.graphite, r = .028) => add(new THREE.CylinderGeometry(r, r, h, 12), paintOf(color), x, h / 2, z);
    const glow = color => new THREE.MeshBasicMaterial({color, toneMapped: false});
    /** A sheet on the floor from `from` to `to` along the lane, `wide` across it. */
    const sheet = (material, from, to, wide = 2 * LANE, x = 0, lift = .003) => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(to - from, wide).applyMatrix4(turn), material);
      mesh.position.set(x, lift, (from + to) / 2);
      mesh.renderOrder = 2;
      group.add(mesh);
      return mesh;
    };
    const word = (text, z, {ink = 'rgba(22,26,29,.82)', size = .2, x = -LANE - .32} = {}) => {
      const long = size * (.62 * text.length + .4), map = paint(Math.round(256 * long / size), 256, (c, w, h) => {
        c.fillStyle = ink;
        c.font = `700 ${Math.round(h * .72)}px ${face}`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(text, w / 2, h * .54);
      });
      return sheet(decal({map}), z, z + long, size, x, .004);
    };
    const hatch = (color, alpha = .5) => {
      const map = paint(128, 128, (c, w, h) => {
        c.strokeStyle = color;
        c.globalAlpha = alpha;
        c.lineWidth = 22;
        for (let i = -2; i < 4; i++) {
          c.beginPath();
          c.moveTo(i * 64, h + 20);
          c.lineTo(i * 64 + h + 40, -20);
          c.stroke();
        }
      });
      map.wrapS = map.wrapT = THREE.RepeatWrapping;
      return map;
    };

    // The lane: two painted edges, and the pad it ends on.
    for (const x of [-LANE, LANE]) sheet(decal({color: tint.ink, opacity: .5}), -1.2, course.length + 1.6, .024, x);
    const padFrom = course.pad?.from ?? course.length, padTo = course.pad ? course.length : course.length + 1.3;
    const padMap = hatch(tint.ochre, .78);
    padMap.repeat.set((padTo - padFrom) / .4, 2 * LANE / .4);
    sheet(decal({map: padMap}), padFrom, padTo);
    sheet(decal({color: tint.ochre, opacity: .95}), padFrom - .03, padFrom + .03);
    word(course.pad ? 'SIGNAL PAD' : 'PAD', padFrom + .08, {size: .17});
    for (const z of [padFrom, padTo]) {
      post(FAR, z, 1.5);
      add(box(.07, .22, .07), paintOf(tint.ochre), FAR, 1.61, z);
    }

    for (const [index, item] of course.items.entries()) {
      if (item.kind === 'low') {
        // Lines across the lane at a height only a low pose passes under, each on an arm from the far side.
        const upright = item.height > 1, colour = upright ? '#ff5a36' : tint.ochre;
        sheet(decal({color: upright ? tint.vermilion : tint.ochre, opacity: .16}), item.from, item.to);
        for (const z of [item.from, item.to]) sheet(decal({color: upright ? tint.vermilion : tint.umber, opacity: .9}), z - .02, z + .02);
        word(`${item.name.toUpperCase()} · STAY LOW`, item.from + .08, {size: .15});
        const n = Math.max(2, Math.round((item.to - item.from) / .53));
        for (let i = 0; i <= n; i++) {
          const z = item.from + (item.to - item.from) * i / n, r = upright ? .004 : .008;
          post(FAR, z, item.height + .1, tint.graphite, .022);
          add(box(.06, .09, .06), paintOf(tint.graphite), FAR, item.height, z);
          add(new THREE.CylinderGeometry(r, r, FAR + LANE + .12, 10).rotateZ(Math.PI / 2), upright ? new THREE.MeshBasicMaterial({color: colour, toneMapped: false, transparent: true, opacity: .8}) : paintOf(tint.ochre), (FAR - LANE - .12) / 2, item.height, z, !upright);
        }
      } else if (item.kind === 'mark') {
        sheet(decal({color: tint.ink, opacity: .7}), item.z - .012, item.z + .012);
        post(FAR, item.z, 1.52);
        const disc = add(new THREE.CylinderGeometry(.15, .15, .03, 40).rotateZ(Math.PI / 2), glow(tint.ivory), FAR - .05, 1.42, item.z);
        add(new THREE.TorusGeometry(.165, .014, 10, 48).rotateY(Math.PI / 2), paintOf(tint.graphite), FAR - .05, 1.42, item.z);
        live.push(s => disc.material.color.set(s.done[index] > 0 ? tint.pass : s.done[index] < 0 ? tint.vermilion : tint.ivory));
      } else if (item.kind === 'ward') {
        // A ward hangs in the lane from an arm on the far side, and is gone once the blade has reached it.
        const lunge = rules.actions.find(action => action.strikes), band = strikeBand(item, lunge.reach, lunge.path[Math.round(lunge.hit / lunge.duration * (lunge.path.length - 1))] + .12);
        const stripes = hatch(tint.ochre, .85);
        stripes.repeat.set((band.to - band.from) / .3, 2 * LANE / .3);
        const strip = sheet(decal({map: stripes}), band.from, band.to);
        const text = word('LUNGE', band.from + .04, {size: .15});
        post(FAR, item.z, 2.05);
        add(box(FAR + .06, .05, .05), paintOf(tint.graphite), FAR / 2, 2.03, item.z);
        const hang = add(new THREE.CylinderGeometry(.008, .008, .5, 8), paintOf(tint.steel), 0, 1.76, item.z);
        const body = add(new THREE.OctahedronGeometry(.2, 0), new THREE.MeshStandardMaterial({color: tint.ivory, roughness: .35, metalness: .1, emissive: '#3a2a08', emissiveIntensity: .5, flatShading: true}), 0, 1.24, item.z);
        body.scale.set(1, 1.5, .5);
        const band2 = add(new THREE.TorusGeometry(.2, .016, 10, 40), paintOf(tint.ochre), 0, 1.24, item.z);
        const lamp = add(new THREE.SphereGeometry(.05, 16, 10), glow(tint.ochre), FAR, 2.12, item.z, false);
        live.push((s, t) => {
          const state = s.done[index], gone = state > 0;
          body.visible = band2.visible = hang.visible = !gone;
          body.rotation.y = t * .9 + index;
          body.material.emissive.set(state < 0 ? '#7a1404' : '#3a2a08');
          lamp.material.color.set(gone ? tint.pass : state < 0 ? tint.vermilion : tint.ochre);
          strip.material.opacity = text.material.opacity = gone ? .25 : 1;
        });
      }
    }
    if (course.listen) {
      // The sensor: a mast on the far side whose lamp says whether it is listening.
      const z = (course.items[0]?.to ?? 2) + .7;
      post(FAR + .15, z, 1.3, tint.graphite, .04);
      add(new THREE.ConeGeometry(.16, .22, 20, 1, true).rotateZ(Math.PI / 2), paintOf(tint.graphite, {side: THREE.DoubleSide}), FAR + .02, 1.3, z);
      const lamp = add(new THREE.SphereGeometry(.075, 20, 12), glow(tint.pass), FAR + .15, 1.44, z, false);
      const ring = sheet(decal({color: tint.vermilion, opacity: 0}), -1, course.length + 1, .06, LANE + .09);
      live.push(s => {
        const state = sensor(course, seconds(s));
        lamp.material.color.set(state === 'listen' ? '#ff3b1f' : state === 'warn' ? '#ffb020' : tint.pass);
        ring.material.opacity = state === 'listen' ? .85 : state === 'warn' ? .35 : 0;
      });
    }
    return {group, live};
  }

  // ── One frame ────────────────────────────────────────────────────────────

  // A streak runs from where a contact's point was when its stance opened to where it is now.
  function stretch(mesh, x0, z0, x1, z1) {
    const length = Math.hypot(x1 - x0, z1 - z0);
    mesh.position.set((x0 + x1) / 2, .006, (z0 + z1) / 2);
    mesh.rotation.y = Math.atan2(x1 - x0, z1 - z0);
    mesh.scale.set(.024, 1, Math.max(.024, length + .024));
    mesh.visible = true;
  }
  /** The run of a stance that is being read, or the last one read. */
  const reading = stance => stance.traces.findLast(trace => trace.points.length) ?? stance.traces[0];

  function draw(s, dt) {
    const v = views[view][low ? 'low' : 'upright'], t = seconds(s);
    const ahead = v.lead + .35 * clamp(s.v, 0, 1.6);
    focus += (s.z + ahead - focus) * (dt > 0 ? 1 - Math.exp(-dt * 6) : 1);
    arena.update(0, s.z);
    for (const act of set?.live ?? []) act(s, t);
    for (const [light, x, y, z] of [[key, -4.2, 8.5, -3.2], [over, .4, 11, .6], [rim, 5, 4, 6]]) {
      light.target.position.set(0, .6, s.z);
      light.position.set(x, y, s.z + z);
      light.target.updateMatrixWorld();
    }
    for (const half of halves) {
      const rect = rects[half.h];
      if (!rect) continue;
      // A narrow half moves the camera back until the figure fits; a wide one keeps its distance.
      const aspect = rect.w / rect.h, far = clamp(1.7 / aspect, 1, 2.1);
      camera.fov = v.fov;
      camera.aspect = aspect;
      camera.position.set(v.from[0] * far, v.at + v.from[1] * far, focus + v.from[2] * far);
      camera.lookAt(0, v.at, focus);
      camera.updateProjectionMatrix();
      camera.layers.set(0);
      camera.layers.enable(1 + half.h);
      renderer.setViewport(rect.x, rect.y, rect.w, rect.h);
      renderer.setScissor(rect.x, rect.y, rect.w, rect.h);
      renderer.shadowMap.needsUpdate = true;
      renderer.render(scene, camera);
    }
  }

  return {
    set onstale(listener) { stale = listener; },
    layout,
    viewNames,
    /** Puts a staged scenario on the floor: its two figures, their props and what stands along its lane. */
    load(next) {
      for (const half of halves) {
        if (half.actor) scene.remove(half.actor.root);
        if (half.prop) scene.remove(half.prop.group);
      }
      if (set) {
        scene.remove(set.group);
        set.group.traverse(node => {
          node.geometry?.dispose();
          node.material?.map?.dispose();
          node.material?.dispose();
        });
      }
      made = next;
      // A game played on the floor is framed closer to it.
      low = !!made.spec.floor;
      set = dress(made.spec, made.rules);
      scene.add(set.group);
      made.cast.actors.forEach((actor, h) => {
        actor.root.traverse(node => {
          node.layers.set(1 + h);
          if (node.isMesh) node.castShadow = node.receiveShadow = true;
          if (node.isSkinnedMesh) node.frustumCulled = false;
        });
        scene.add(actor.root);
        halves[h].actor = actor;
        halves[h].prop = createProp(made.spec.prop, 1 + h);
        if (halves[h].prop) {
          halves[h].prop.group.traverse(node => { if (node.isMesh) node.castShadow = true; });
          scene.add(halves[h].prop.group);
        }
      });
      focus = 0;
      this.wipe();
    },
    setView(name) { view = name; },
    setMarks(on) { marks = on; },
    wipe() {
      for (const half of halves) {
        for (const mesh of [...half.rings, ...half.dots, ...half.lines, ...half.ghosts]) mesh.visible = false;
        half.used = 0;
      }
    },
    /** A stance was scored: its streak stays on the floor in each half, as long as that half slid. */
    closed(stance) {
      for (const half of halves) {
        const trace = stance.traces.reduce((worst, item) => span(item, half.h) > span(worst, half.h) ? item : worst), a = trace.points[0], b = farthest(trace, half.h);
        stretch(half.ghosts[half.used++ % GHOSTS], a[2 * half.h], a[2 * half.h + 1], b[2 * half.h], b[2 * half.h + 1]);
      }
    },
    /**
     * Draws both halves at game state `s`, with the stances the meter is following. `dt` is real seconds
     * since the last frame and only eases the camera.
     */
    frame(s, live, dt = 0) {
      if (!made) return;
      const {cast} = made;
      cast.pose(s);
      for (const half of halves) {
        if (half.prop) {
          const bone = half.actor.bones.get('Hand_R');
          cue.fire = cast.cue.fire;
          cue.aimed = cast.cue.share > 0;
          // A hand prop follows the hand; where only part of the pose aims it, it turns by that part.
          hand.setFromMatrixColumn(bone.matrixWorld, 1).normalize();
          cue.aim.copy(cast.cue.aim);
          if (cue.aimed && cast.cue.share < 1) cue.aim.lerpVectors(hand, cast.cue.aim, cast.cue.share).normalize();
          half.prop.place(bone, cue);
        }
        const busy = new Set();
        for (const stance of marks ? live : []) {
          const trace = reading(stance), a = trace.points[0], b = trace.points.at(-1), i = stance.chain, o = 2 * half.h;
          if (!a) continue;
          busy.add(i);
          half.rings[i].position.set(a[o], .007, a[o + 1]);
          half.dots[i].position.set(b[o], b[4 + half.h] ?? 0, b[o + 1]);
          half.rings[i].visible = half.dots[i].visible = true;
          stretch(half.lines[i], a[o], a[o + 1], b[o], b[o + 1]);
        }
        for (let i = 0; i < 4; i++) if (!busy.has(i)) half.rings[i].visible = half.dots[i].visible = half.lines[i].visible = false;
        for (const mesh of half.ghosts) if (!marks) mesh.visible = false;
      }
      draw(s, dt);
    },
  };
}

const span = (trace, h) => {
  const a = trace.points[0], b = farthest(trace, h);
  return a ? Math.hypot(b[2 * h] - a[2 * h], b[2 * h + 1] - a[2 * h + 1]) : 0;
};
/** The reading of a run that lies farthest from its first one, in half `h`. */
function farthest(trace, h) {
  const a = trace.points[0];
  let best = a, peak = -1;
  for (const p of trace.points) {
    const d = (p[2 * h] - a[2 * h]) ** 2 + (p[2 * h + 1] - a[2 * h + 1]) ** 2;
    if (d > peak) [best, peak] = [p, d];
  }
  return best;
}
