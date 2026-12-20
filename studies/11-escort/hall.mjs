// The test hall and the powered dolly. Everything here is world-fixed set
// dressing shared by both halves of the comparison: one floor, one wall, one
// cart. Nothing in this file knows which controller is playing.
import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';

export const WALL = 4.7;        // far wall, metres to the walker's left
export const LANE = .6;         // half width of the walking lane
export const CART = {x: 1.28, lead: 1.02, wheel: .105};
export const haze = '#e9ebe9';

const BAY = 12, ink = '#1a1e21', face = '"DIN Alternate", Bahnschrift, "Roboto Condensed", "Helvetica Neue", Arial, sans-serif';

function random(seed) {
  return () => {
    seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

function paint(w, h, draw, {colour = true, wrap = true} = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d'), w, h);
  const texture = new THREE.CanvasTexture(canvas);
  if (colour) texture.colorSpace = THREE.SRGBColorSpace;
  if (wrap) texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 16;
  return texture;
}

// A floor rectangle whose texture repeats every `period` metres of travel.
// Canvas up is forward; canvas right is the camera side, so text drawn with a
// quarter turn reads upright from the usual camera.
function flat(x0, x1, z0, z1, period, y = 0) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z1], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([1, z0 / period, 0, z0 / period, 0, z1 / period, 1, z1 / period], 2));
  g.setIndex([0, 3, 2, 0, 2, 1]);
  return g;
}

// A wall rectangle facing the walker; canvas right is forward, canvas up is up.
function upright(x, z0, z1, y0, y1, period) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([x, y0, z0, x, y0, z1, x, y1, z1, x, y1, z0], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([-1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([z0 / period, 0, z1 / period, 0, z1 / period, 1, z0 / period, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

const solid = (color, roughness, metalness = 0, more) => new THREE.MeshStandardMaterial({color, roughness, metalness, ...more});
const decal = map => new THREE.MeshStandardMaterial({color: '#c9cbc8', map, transparent: true, depthWrite: false, roughness: .6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2});

function epoxy() {
  const rnd = random(11);
  const map = paint(1024, 1024, (c, w, h) => {
    c.fillStyle = '#d3d5d2';
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 46; i++) {
      const x = rnd() * w, y = rnd() * h, r = 90 + rnd() * 260, dark = rnd() < .5;
      for (const [ox, oy] of [[0, 0], [w, 0], [-w, 0], [0, h], [0, -h]]) {
        const fill = c.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        fill.addColorStop(0, dark ? 'rgba(120,124,122,.05)' : 'rgba(255,255,255,.09)');
        fill.addColorStop(1, 'rgba(128,128,128,0)');
        c.fillStyle = fill;
        c.fillRect(0, 0, w, h);
      }
    }
    for (let i = 0; i < 26000; i++) {
      c.fillStyle = rnd() < .5 ? 'rgba(60,66,66,.05)' : 'rgba(255,255,255,.1)';
      c.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 1.6, 1 + rnd() * 1.6);
    }
    // Saw-cut joints of a 3 m slab.
    c.fillStyle = 'rgba(96,102,102,.34)';
    c.fillRect(0, 0, w, 2);
    c.fillRect(0, 0, 2, h);
    c.fillStyle = 'rgba(255,255,255,.4)';
    c.fillRect(0, 2, w, 1);
    c.fillRect(2, 0, 1, h);
  });
  const sheen = paint(512, 512, (c, w, h) => {
    c.fillStyle = '#7c7c7c';
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) {
      const x = rnd() * w, y = rnd() * h, r = 30 + rnd() * 150, v = rnd() < .5 ? 60 : 190;
      for (const [ox, oy] of [[0, 0], [w, 0], [-w, 0], [0, h], [0, -h]]) {
        const fill = c.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        fill.addColorStop(0, `rgba(${v},${v},${v},.16)`);
        fill.addColorStop(1, `rgba(${v},${v},${v},0)`);
        c.fillStyle = fill;
        c.fillRect(0, 0, w, h);
      }
    }
  }, {colour: false});
  return {map, sheen};
}

// One metre of the walking lane: a 10 cm grid across it, a centimetre scale
// on the camera edge and a checker strip on the far edge.
function laneTexture() {
  return paint(1024, 2048, (c, w, h) => {
    const mm = h / 1000, across = w / (2 * LANE * 1000);
    c.clearRect(0, 0, w, h);
    c.fillStyle = 'rgba(255,255,255,.62)';
    c.fillRect(0, 0, w, h);
    const line = (z, thick, alpha, x0 = 0, x1 = w) => {
      c.fillStyle = `rgba(26,30,33,${alpha})`;
      for (const wrap of [0, 1000]) c.fillRect(x0, h - (z + wrap) * mm - thick * mm / 2, x1 - x0, thick * mm);
    };
    for (let z = 0; z < 1000; z += 100) line(z, z ? (z === 500 ? 4 : 2.4) : 9, z ? (z === 500 ? .7 : .5) : .95, 44 * across, w - 70 * across);
    // Centimetre scale, camera side.
    for (let z = 0; z < 1000; z += 10) {
      const major = z % 100 === 0, mid = z % 50 === 0;
      line(z, major ? 2.4 : 1.4, major ? .95 : .7, w - (major ? 70 : mid ? 52 : 36) * across, w);
    }
    c.fillStyle = ink;
    c.font = `700 ${30 * mm}px ${face}`;
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    for (let z = 100; z < 1000; z += 100) {
      c.save();
      c.translate(w - 96 * across, h - z * mm - 5 * mm);
      c.rotate(-Math.PI / 2);
      c.fillText(String(z / 10), 0, 0);
      c.restore();
    }
    // Checker strip, far side: 50 mm squares.
    for (let z = 0; z < 1000; z += 50) {
      for (let k = 0; k < 2; k++) {
        c.fillStyle = (z / 50 + k) % 2 ? ink : '#f4f5f3';
        c.fillRect(k * 22 * across, h - (z + 50) * mm, 22 * across, 50 * mm);
      }
    }
    c.fillStyle = 'rgba(26,30,33,.9)';
    c.fillRect(w - 5 * across, 0, 5 * across, h);
  });
}

function cartLaneTexture() {
  return paint(512, 1024, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    c.fillStyle = 'rgba(98,110,118,.13)';
    c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(26,30,33,.72)';
    for (const x of [0, w - 12]) for (let y = 0; y < h; y += h / 4) c.fillRect(x, y, 12, h / 8);
    c.strokeStyle = 'rgba(26,30,33,.34)';
    c.lineWidth = 16;
    c.lineJoin = 'miter';
    for (const y of [h * .28, h * .4]) {
      c.beginPath();
      c.moveTo(w * .3, y + 70);
      c.lineTo(w * .5, y);
      c.lineTo(w * .7, y + 70);
      c.stroke();
    }
    c.save();
    c.translate(w * .5, h * .8);
    c.rotate(-Math.PI / 2);
    c.fillStyle = 'rgba(26,30,33,.42)';
    c.font = `700 92px ${face}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('CARGO LANE', 0, 8);
    c.restore();
  });
}

// Six metres of wall, 6.4 m tall: panel seams, a dado, crash-hall quadrant
// targets and a height scale that the 1.84 m figure can be read against.
function wallTexture() {
  const rnd = random(5);
  return paint(2048, 2048, (c, w, h) => {
    const px = w / 6, py = h / 6.4, Y = m => h - m * py;
    const fill = c.createLinearGradient(0, 0, 0, h);
    fill.addColorStop(0, '#c9cdcd');
    fill.addColorStop(.45, '#e2e4e2');
    fill.addColorStop(1, '#eceeec');
    c.fillStyle = fill;
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) {
      c.fillStyle = rnd() < .5 ? 'rgba(70,76,78,.035)' : 'rgba(255,255,255,.07)';
      c.fillRect(rnd() * w, rnd() * h, 2, 2 + rnd() * 5);
    }
    // Pools of the light banks standing every twelve metres are painted on
    // the floor side only; the wall keeps one soft wash per panel.
    for (const z of [1.5, 4.5]) {
      const wash = c.createRadialGradient(z * px, Y(3.1), 0, z * px, Y(3.1), 2.2 * px);
      wash.addColorStop(0, 'rgba(255,255,255,.5)');
      wash.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = wash;
      c.fillRect(0, 0, w, h);
    }
    c.fillStyle = 'rgba(70,78,82,.3)';
    for (let z = 0; z < 6; z += 1.5) c.fillRect(z * px - 1, 0, 3, h);
    for (const y of [2.4, 4.8]) c.fillRect(0, Y(y), w, 3);
    c.fillStyle = 'rgba(255,255,255,.55)';
    for (let z = 0; z < 6; z += 1.5) c.fillRect(z * px + 2, 0, 2, h);
    // Dado, with a slim hazard band along the skirting.
    c.fillStyle = '#c6cbcc';
    c.fillRect(0, Y(.92), w, .92 * py);
    c.fillStyle = '#3a4146';
    c.fillRect(0, Y(.92), w, .022 * py);
    c.save();
    c.beginPath();
    c.rect(0, Y(.075), w, .075 * py);
    c.clip();
    c.fillStyle = '#eeefec';
    c.fillRect(0, Y(.075), w, .075 * py);
    c.fillStyle = '#596166';
    const pitch = w / 48;
    for (let x = -pitch; x < w + pitch; x += pitch) {
      c.beginPath();
      c.moveTo(x, Y(0));
      c.lineTo(x + pitch / 2, Y(0));
      c.lineTo(x + pitch / 2 + .075 * py, Y(.075));
      c.lineTo(x + .075 * py, Y(.075));
      c.fill();
    }
    c.restore();
    // Service rail and conduit.
    c.fillStyle = '#9aa1a4';
    c.fillRect(0, Y(3.62), w, .05 * py);
    c.fillStyle = 'rgba(40,46,50,.18)';
    c.fillRect(0, Y(3.57), w, .03 * py);
    c.fillStyle = '#7f878b';
    c.fillRect(0, Y(3.78), w, .022 * py);
    // Quadrant targets.
    for (const z of [.75, 3.75]) {
      const x = z * px, y = Y(1.56), r = .15 * py;
      c.fillStyle = '#f5f6f4';
      c.beginPath();
      c.arc(x, y, r, 0, 7);
      c.fill();
      c.fillStyle = ink;
      for (const a of [0, Math.PI]) {
        c.beginPath();
        c.moveTo(x, y);
        c.arc(x, y, r, a, a + Math.PI / 2);
        c.fill();
      }
      c.strokeStyle = ink;
      c.lineWidth = 4;
      c.beginPath();
      c.arc(x, y, r + 9, 0, 7);
      c.stroke();
    }
    // Height scale.
    const sx = 2.25 * px;
    c.fillStyle = '#f5f6f4';
    c.fillRect(sx - 10, Y(2.22), .2 * px, 2.22 * py);
    c.fillStyle = ink;
    c.fillRect(sx - 10, Y(2.22), 4, 2.22 * py);
    c.font = `700 ${.085 * py}px ${face}`;
    c.textBaseline = 'middle';
    c.textAlign = 'left';
    for (let cm = 0; cm <= 220; cm += 10) {
      const major = cm % 50 === 0;
      c.fillRect(sx - 10, Y(cm / 100) - (major ? 3 : 1.5), (major ? .11 : .06) * px, major ? 6 : 3);
      if (major && cm) c.fillText(String(cm), sx + .12 * px - 10, Y(cm / 100 + .055));
    }
    // Stencils.
    c.fillStyle = 'rgba(26,30,33,.78)';
    c.font = `700 ${.2 * py}px ${face}`;
    c.fillText('TEST LANE 11', 4.38 * px, Y(2.92));
    c.fillStyle = 'rgba(26,30,33,.5)';
    c.font = `700 ${.078 * py}px ${face}`;
    c.fillText('FLOOR GRID 100 mm  ·  LEVEL  ·  SLOPE 0', 4.38 * px, Y(2.71));
    // Vent.
    c.fillStyle = '#b3b9bb';
    c.fillRect(5.0 * px, Y(4.5), .7 * px, .42 * py);
    c.fillStyle = 'rgba(40,46,50,.42)';
    for (let y = 4.14; y < 4.5; y += .05) c.fillRect(5.02 * px, Y(y), .66 * px, .02 * py);
  });
}

function plaque(w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 16;
  const context = canvas.getContext('2d');
  return {texture, write(value) {
    context.clearRect(0, 0, w, h);
    draw(context, value, w, h);
    texture.needsUpdate = true;
  }};
}

// Numbered marks that are fixed in the world but drawn from a small pool.
function counted(count, pitch, make) {
  const slots = Array.from({length: count}, () => ({index: NaN, ...make()}));
  return (from, to, place) => {
    for (let i = from; i <= to; i++) {
      const slot = slots[(i % count + count) % count];
      if (slot.index === i) continue;
      slot.index = i;
      slot.plate.write(i);
      place(slot.mesh, i * pitch);
    }
  };
}

export function buildHall() {
  const world = new THREE.Group(), bays = new THREE.Group(), slab = new THREE.Group();
  world.add(bays, slab);

  const {map, sheen} = epoxy();
  const W = 30, back = -66, front = 54;
  map.repeat.set(1, 1);
  const floorGeometry = flat(WALL - W, WALL, back, front, 3);
  floorGeometry.attributes.uv.array.set([W / 3, back / 3, 0, back / 3, 0, front / 3, W / 3, front / 3]);
  const floor = new THREE.Mesh(floorGeometry, new THREE.MeshStandardMaterial({color: '#b4b6b3', map, roughnessMap: sheen, roughness: .62, metalness: 0, envMapIntensity: 1.15}));
  floor.receiveShadow = true;
  slab.add(floor);

  const lane = new THREE.Mesh(flat(-LANE, LANE, back, front, 1, .0012), decal(laneTexture()));
  const cartLane = new THREE.Mesh(flat(CART.x - .5, CART.x + .5, back, front, 2, .001), decal(cartLaneTexture()));
  lane.receiveShadow = cartLane.receiveShadow = true;
  lane.renderOrder = cartLane.renderOrder = 1;
  slab.add(lane, cartLane);

  const wall = new THREE.Mesh(upright(WALL, back, front, 0, 6.4, 6), solid('#ffffff', .88, 0, {map: wallTexture()}));
  wall.receiveShadow = true;
  slab.add(wall);
  const upper = new THREE.Mesh(upright(WALL, back, front, 6.4, 11, 6), solid('#c9cdcd', .9));
  slab.add(upper);

  // Twelve-metre bay: two columns, a roof beam with a light line, a light
  // bank on a stand and a charging dock with parked cases.
  const steel = solid('#d6d9d8', .55, .2), dark = solid('#30363a', .5, .4), lamp = new THREE.MeshBasicMaterial({color: '#fffdf6'});
  const slate = solid('#5d6b77', .6, .05), pale = solid('#dfe1de', .55, .05), led = solid('#0b0d0e', .3, 0, {emissive: '#63e6b0', emissiveIntensity: 2.4});
  const column = new THREE.BoxGeometry(.26, 6.6, .32), boot = new RoundedBoxGeometry(.33, .7, .39, 3, .03), band = new THREE.BoxGeometry(.335, .06, .395);
  const beam = new THREE.BoxGeometry(W, .34, .22), tube = new THREE.BoxGeometry(5.2, .06, .14);
  const slot = new RoundedBoxGeometry(.07, 2.7, .2, 3, .03), glass = new THREE.BoxGeometry(.012, 2.56, .1);
  const dock = new RoundedBoxGeometry(.34, 1.15, .7, 4, .04), crate = new RoundedBoxGeometry(.6, .42, .8, 4, .035);
  for (let k = -5; k <= 4; k++) {
    const z = k * BAY, bay = new THREE.Group();
    bay.position.z = z;
    for (const at of [0, 6]) {
      const c = new THREE.Mesh(column, steel), b = new THREE.Mesh(boot, dark), stripe = new THREE.Mesh(band, pale);
      c.position.set(WALL - .16, 3.3, at);
      b.position.set(WALL - .17, .35, at);
      stripe.position.set(WALL - .17, .56, at);
      c.castShadow = c.receiveShadow = true;
      const roof = new THREE.Mesh(beam, steel), light = new THREE.Mesh(tube, lamp);
      roof.position.set(WALL - W / 2, 6.55, at);
      light.position.set(.4, 6.3, at);
      // A vertical light slot between the columns: the motivated source of the key.
      const frame = new THREE.Mesh(slot, steel), glow = new THREE.Mesh(glass, lamp);
      frame.position.set(WALL - .035, 2.55, at + 3);
      glow.position.set(WALL - .074, 2.55, at + 3);
      bay.add(c, b, stripe, roof, light, frame, glow);
    }
    // Dock and parked cases.
    const park = new THREE.Group();
    park.position.set(WALL - .5, 0, 9);
    const charger = new THREE.Mesh(dock, pale), eye = new THREE.Mesh(new THREE.BoxGeometry(.012, .03, .34), led);
    charger.position.y = .575;
    eye.position.set(-.172, .96, 0);
    const c1 = new THREE.Mesh(crate, slate), c2 = new THREE.Mesh(crate, slate), c3 = new THREE.Mesh(crate, pale);
    c1.position.set(-.25, .21, 1.25);
    c2.position.set(-.25, .63, 1.27);
    c2.rotation.y = .05;
    c3.position.set(-.22, .21, 2.2);
    c3.rotation.y = -.12;
    park.add(charger, eye, c1, c2, c3);
    for (const m of [charger, c1, c2, c3]) m.castShadow = m.receiveShadow = true;
    bay.add(park);
    bays.add(bay);
  }

  // Metre plates beside the lane and bay numbers on the wall.
  const plateGeometry = new THREE.PlaneGeometry(.5, .25), turn = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0));
  plateGeometry.applyMatrix4(turn);
  const metres = counted(40, 1, () => {
    const plate = plaque(256, 128, (c, value, w, h) => {
      c.fillStyle = 'rgba(26,30,33,.88)';
      c.font = `700 98px ${face}`;
      c.textBaseline = 'alphabetic';
      c.textAlign = 'left';
      const text = String(value), width = c.measureText(text).width;
      c.fillText(text, 6, h - 22);
      c.font = `700 44px ${face}`;
      c.fillStyle = 'rgba(26,30,33,.55)';
      c.fillText('m', 16 + width, h - 22);
    });
    const mesh = new THREE.Mesh(plateGeometry, decal(plate.texture));
    mesh.receiveShadow = true;
    mesh.renderOrder = 1;
    world.add(mesh);
    return {plate, mesh};
  });
  const numberGeometry = new THREE.PlaneGeometry(1.7, 1.02);
  numberGeometry.rotateY(-Math.PI / 2);
  const numbers = counted(16, 6, () => {
    const plate = plaque(512, 308, (c, value, w, h) => {
      c.fillStyle = 'rgba(26,30,33,.16)';
      c.font = `700 300px ${face}`;
      c.textBaseline = 'alphabetic';
      c.textAlign = 'left';
      c.fillText(String(Math.abs(value) % 100).padStart(2, '0'), 0, h - 34);
    });
    const mesh = new THREE.Mesh(numberGeometry, new THREE.MeshBasicMaterial({map: plate.texture, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2}));
    world.add(mesh);
    return {plate, mesh};
  });

  return {world, update(z) {
    slab.position.z = Math.floor(z / 6) * 6;
    bays.position.z = Math.floor(z / BAY) * BAY;
    const m = Math.floor(z);
    metres(m - 24, m + 14, (mesh, at) => mesh.position.set(-LANE - .36, .0016, at + .285));
    const b = Math.floor(z / 6);
    numbers(b - 9, b + 5, (mesh, at) => mesh.position.set(WALL - .012, 4.62, at + 1.5));
  }};
}

// The powered dolly. Its wheels turn by distance / radius and its side plate
// repeats the commanded speed; nothing on it reacts to the walker.
export function buildDolly() {
  const cart = new THREE.Group(), wheels = [];
  const body = solid('#2b2f33', .42, .6), deck = solid('#c2c6c8', .3, 1), rubber = solid('#121415', .86), hub = solid('#d9dcdc', .28, 1);
  const slate = solid('#566572', .58, .05), pale = solid('#e4e5e2', .5, .05), strap = solid('#16181a', .7), glass = solid('#090b0c', .06, .3);
  const led = solid('#0b0d0e', .3, 0, {emissive: '#63e6b0', emissiveIntensity: 2.6});
  const add = (geometry, material, x, y, z, parent = cart) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  add(new RoundedBoxGeometry(.6, .15, 1.24, 4, .045), body, 0, .2, 0);
  add(new RoundedBoxGeometry(.7, .028, 1.3, 3, .012), deck, 0, .292, 0);
  add(new RoundedBoxGeometry(.62, .05, .05, 3, .02), rubber, 0, .16, .64);
  add(new THREE.BoxGeometry(.4, .012, .012), led, 0, .225, .622);
  add(new THREE.CylinderGeometry(.055, .06, .05, 32), glass, 0, .33, .54);
  add(new THREE.CylinderGeometry(.062, .062, .012, 32), deck, 0, .312, .54);

  const tyre = new THREE.TorusGeometry(CART.wheel - .03, .03, 14, 44), rim = new THREE.CylinderGeometry(CART.wheel - .04, CART.wheel - .04, .058, 6);
  const tick = new THREE.BoxGeometry(.062, .05, .014), arch = new RoundedBoxGeometry(.09, .06, .3, 3, .025);
  tyre.rotateY(Math.PI / 2);
  rim.rotateZ(Math.PI / 2);
  for (const x of [-.36, .36]) {
    for (const z of [-.42, .42]) {
      const wheel = new THREE.Group();
      wheel.position.set(x, CART.wheel, z);
      add(tyre, rubber, 0, 0, 0, wheel);
      add(rim, hub, 0, 0, 0, wheel);
      add(tick, pale, 0, CART.wheel - .062, 0, wheel);
      cart.add(wheel);
      wheels.push(wheel);
      add(arch, body, x * .97, .245, z);
    }
  }

  // Cargo: two strapped cases.
  add(new RoundedBoxGeometry(.54, .32, .78, 4, .035), slate, 0, .466, .08);
  for (const z of [-.14, .3]) add(new RoundedBoxGeometry(.556, .336, .05, 2, .012), strap, 0, .466, z);
  const top = add(new RoundedBoxGeometry(.46, .2, .44, 4, .03), pale, .01, .727, .02);
  top.rotation.y = .07;
  add(new RoundedBoxGeometry(.05, .208, .456, 2, .01), strap, .01, .727, .02).rotation.y = .07;
  const tag = paint(256, 128, (c, w, h) => {
    c.fillStyle = '#f3f4f1';
    c.fillRect(0, 0, w, h);
    c.fillStyle = ink;
    c.font = `700 40px ${face}`;
    c.textBaseline = 'top';
    c.fillText('LOAD 48 kg', 14, 12);
    for (let x = 14, i = 0; x < w - 14; i++) {
      const bar = 2 + (i * 7 % 5) * 2;
      c.fillRect(x, 66, bar, 46);
      x += bar + 3 + i % 3;
    }
  }, {wrap: false});
  const sticker = add(new THREE.PlaneGeometry(.17, .085), solid('#ffffff', .7, 0, {map: tag}), -.272, .5, .3);
  sticker.rotation.y = -Math.PI / 2;
  sticker.castShadow = false;

  // Push bar.
  const rail = new THREE.CylinderGeometry(.014, .014, .78, 14), grip = new THREE.CylinderGeometry(.019, .019, .34, 16);
  for (const x of [-.25, .25]) add(rail, deck, x, .68, -.6).rotation.x = -.1;
  const bar = add(new THREE.CylinderGeometry(.014, .014, .5, 14), deck, 0, 1.068, -.639);
  bar.rotation.z = Math.PI / 2;
  add(grip, rubber, 0, 1.068, -.639).rotation.z = Math.PI / 2;

  // Commanded speed, on the flank that faces the walking lane.
  const readout = plaque(512, 144, (c, value, w, h) => {
    c.fillStyle = '#0c0f10';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#7df0c0';
    c.font = `700 30px ${face}`;
    c.textBaseline = 'top';
    c.textAlign = 'left';
    c.fillText('COMMAND', 24, 20);
    c.fillStyle = '#f4f6f3';
    c.font = `700 92px ${face}`;
    c.textBaseline = 'alphabetic';
    c.fillText(value, 24, h - 20);
    const width = c.measureText(value).width;
    c.font = `700 44px ${face}`;
    c.fillStyle = '#aab2b4';
    c.fillText('m/s', 40 + width, h - 20);
  });
  const screen = add(new THREE.PlaneGeometry(.36, .101), new THREE.MeshBasicMaterial({map: readout.texture}), -.3012, .2, -.02);
  screen.rotation.y = -Math.PI / 2;
  screen.castShadow = false;

  return {cart, set(z) {
    cart.position.set(CART.x, 0, z + CART.lead);
    for (const wheel of wheels) wheel.rotation.x = z / CART.wheel;
  }, label: text => readout.write(text)};
}
