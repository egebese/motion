// The capture floor. Everything here is fixed in the world and shared by both
// halves of the comparison: one slab, one metric grid, one light rig. Nothing
// in this file knows which method is playing. Because a take may travel in
// any direction, the set repeats and is re-centred in whole periods, so a
// mark on the floor never moves relative to the world.
import * as THREE from 'three';

export const haze = '#e3e6e5';
const BASE = 4;       // metres: period of the slab texture
const RIG = 8;        // metres: period of the overhead light rig (a multiple of BASE)
const SPAN = 120;     // metres of floor drawn around the subject (a multiple of BASE)
const ink = '#161a1d', face = '"DIN Alternate", Bahnschrift, "Roboto Condensed", "Helvetica Neue", Arial, sans-serif';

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

// Poured resin, four metres to a tile: soft mottling that wraps on all sides.
function slab() {
  const rnd = random(23);
  const blots = (c, w, h, count, lo, hi, tone) => {
    for (let i = 0; i < count; i++) {
      const x = rnd() * w, y = rnd() * h, r = lo + rnd() * (hi - lo), fillStyle = tone(rnd());
      for (const [ox, oy] of [[0, 0], [w, 0], [-w, 0], [0, h], [0, -h], [w, h], [-w, -h], [w, -h], [-w, h]]) {
        const fill = c.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        fill.addColorStop(0, fillStyle);
        fill.addColorStop(1, 'rgba(128,128,128,0)');
        c.fillStyle = fill;
        c.fillRect(0, 0, w, h);
      }
    }
  };
  const map = paint(1024, 1024, (c, w, h) => {
    c.fillStyle = '#c4c8c7';
    c.fillRect(0, 0, w, h);
    blots(c, w, h, 52, 80, 300, v => v < .5 ? 'rgba(96,104,106,.06)' : 'rgba(255,255,255,.08)');
    for (let i = 0; i < 22000; i++) {
      c.fillStyle = rnd() < .5 ? 'rgba(50,58,60,.045)' : 'rgba(255,255,255,.08)';
      c.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 1.4, 1 + rnd() * 1.4);
    }
  });
  const sheen = paint(512, 512, (c, w, h) => {
    c.fillStyle = '#868686';
    c.fillRect(0, 0, w, h);
    blots(c, w, h, 60, 30, 150, v => v < .5 ? 'rgba(60,60,60,.15)' : 'rgba(196,196,196,.15)');
  }, {colour: false});
  return {map, sheen};
}

// One square metre of the measuring grid at about a millimetre per texel:
// 10 cm lines, heavier at 50 cm and at the metre, with centimetre ticks along
// the metre lines so a close view of a foot has a ruler under it.
function gridTexture() {
  return paint(1024, 1024, (c, w, h) => {
    const mm = w / 1000;
    c.clearRect(0, 0, w, h);
    const rule = (at, thick, alpha) => {
      c.fillStyle = `rgba(22,26,29,${alpha})`;
      for (const wrap of [0, 1000]) {
        c.fillRect(0, (at + wrap) * mm - thick * mm / 2, w, thick * mm);
        c.fillRect((at + wrap) * mm - thick * mm / 2, 0, thick * mm, h);
      }
    };
    for (let at = 100; at < 1000; at += 100) rule(at, at === 500 ? 3.6 : 2.6, at === 500 ? .5 : .34);
    rule(0, 7, .78);
    c.fillStyle = 'rgba(22,26,29,.62)';
    for (let at = 10; at < 1000; at += 10) {
      if (at % 100 === 0) continue;
      const long = at % 50 === 0 ? 20 : 11;
      for (const edge of [0, 1000]) {
        c.fillRect(at * mm - .6 * mm, edge * mm - long * mm, 1.2 * mm, 2 * long * mm);
        c.fillRect(edge * mm - long * mm, at * mm - .6 * mm, 2 * long * mm, 1.2 * mm);
      }
    }
  });
}

// Where every take starts: both figures stand on this plate at time zero.
function originTexture() {
  return paint(1024, 1024, (c, w, h) => {
    const m = w / 1.8, cx = w / 2, cy = h / 2;
    c.clearRect(0, 0, w, h);
    c.strokeStyle = 'rgba(22,26,29,.78)';
    c.lineWidth = .012 * m;
    c.beginPath();
    c.arc(cx, cy, .62 * m, 0, 7);
    c.stroke();
    c.lineWidth = .004 * m;
    c.beginPath();
    c.arc(cx, cy, .7 * m, 0, 7);
    c.stroke();
    // Degree ticks every 15 degrees, long every 45.
    for (let a = 0; a < 360; a += 15) {
      const r0 = (a % 45 ? .655 : .64) * m, r1 = .7 * m, t = a * Math.PI / 180;
      c.beginPath();
      c.moveTo(cx + Math.cos(t) * r0, cy + Math.sin(t) * r0);
      c.lineTo(cx + Math.cos(t) * r1, cy + Math.sin(t) * r1);
      c.stroke();
    }
    // Canvas right is +Z (forward), canvas up is +X: the same turn as the
    // metre plates, so the text reads upright from the default camera.
    c.fillStyle = 'rgba(22,26,29,.8)';
    c.beginPath();
    c.moveTo(cx + .86 * m, cy);
    c.lineTo(cx + .74 * m, cy - .05 * m);
    c.lineTo(cx + .74 * m, cy + .05 * m);
    c.fill();
    c.font = `700 ${.07 * m}px ${face}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('START', cx, cy + .79 * m);
    c.fillStyle = 'rgba(22,26,29,.56)';
    c.font = `700 ${.045 * m}px ${face}`;
    c.fillText('FORWARD  +Z', cx + .5 * m, cy - .76 * m);
  }, {wrap: false});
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
function counted(count, make) {
  const slots = Array.from({length: count}, () => ({index: NaN, ...make()}));
  return (from, to, place) => {
    for (let i = from; i <= to; i++) {
      const slot = slots[(i % count + count) % count];
      if (slot.index === i) continue;
      slot.index = i;
      slot.plate.write(i);
      place(slot.mesh, i);
    }
  };
}

const decal = (map, more) => new THREE.MeshStandardMaterial({color: '#ffffff', map, transparent: true, depthWrite: false, roughness: .7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, ...more});

export function buildArena() {
  const world = new THREE.Group(), floor = new THREE.Group(), rig = new THREE.Group(), sky = new THREE.Group();
  world.add(floor, rig, sky);

  const {map, sheen} = slab();
  map.repeat.set(SPAN / BASE, SPAN / BASE);
  sheen.repeat.set(SPAN / BASE, SPAN / BASE);
  const plane = new THREE.PlaneGeometry(SPAN, SPAN).rotateX(-Math.PI / 2);
  const base = new THREE.Mesh(plane, new THREE.MeshStandardMaterial({color: '#aeb2b1', map, roughnessMap: sheen, roughness: .66, metalness: 0, envMapIntensity: 1.1}));
  base.receiveShadow = true;
  const lines = gridTexture();
  lines.repeat.set(SPAN, SPAN);
  const grid = new THREE.Mesh(plane, decal(lines));
  grid.position.y = .0008;
  grid.receiveShadow = true;
  grid.renderOrder = 1;
  floor.add(base, grid);

  // Text on the floor: x of the plane runs forward, y runs to the far side.
  const turn = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0));
  const start = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.8).applyMatrix4(turn), decal(originTexture()));
  start.position.y = .0014;
  start.receiveShadow = true;
  start.renderOrder = 1;
  world.add(start);

  const plateGeometry = new THREE.PlaneGeometry(.44, .22).applyMatrix4(turn);
  const plates = () => counted(36, () => {
    const plate = plaque(256, 128, (c, value, w, h) => {
      c.fillStyle = 'rgba(22,26,29,.84)';
      c.font = `700 92px ${face}`;
      c.textBaseline = 'alphabetic';
      c.textAlign = 'left';
      const text = String(value).replace('-', '−'), width = c.measureText(text).width;
      c.fillText(text, 6, h - 24);
      c.font = `700 42px ${face}`;
      c.fillStyle = 'rgba(22,26,29,.5)';
      c.fillText('m', 14 + width, h - 24);
    });
    const mesh = new THREE.Mesh(plateGeometry, decal(plate.texture));
    mesh.receiveShadow = true;
    mesh.renderOrder = 1;
    mesh.visible = false;
    world.add(mesh);
    return {plate, mesh};
  });
  const alongZ = plates(), alongX = plates();

  // Light rig, high above head height: a truss lattice with one soft panel
  // per bay. It is what the eye reads as "indoors" at the horizon.
  const steel = new THREE.MeshStandardMaterial({color: '#59626a', roughness: .6, metalness: .3});
  const lamp = new THREE.MeshBasicMaterial({color: '#fffdf6'});
  const bays = 7, reach = bays * RIG, height = 5.6, place = new THREE.Matrix4();
  const beamX = new THREE.InstancedMesh(new THREE.BoxGeometry(2 * reach + RIG, .1, .1), steel, 2 * bays + 1);
  const beamZ = new THREE.InstancedMesh(new THREE.BoxGeometry(.1, .1, 2 * reach + RIG), steel, 2 * bays + 1);
  const panels = new THREE.InstancedMesh(new THREE.BoxGeometry(1.5, .06, 3.2), lamp, (2 * bays + 1) ** 2);
  for (let i = -bays; i <= bays; i++) {
    beamX.setMatrixAt(i + bays, place.makeTranslation(RIG / 2, height + .14, i * RIG + RIG / 2));
    beamZ.setMatrixAt(i + bays, place.makeTranslation(i * RIG + RIG / 2, height + .24, RIG / 2));
    for (let j = -bays; j <= bays; j++) panels.setMatrixAt((i + bays) * (2 * bays + 1) + j + bays, place.makeTranslation(i * RIG + RIG / 2, height, j * RIG + RIG / 2));
  }
  for (const mesh of [beamX, beamZ, panels]) mesh.frustumCulled = false;
  rig.add(beamX, beamZ, panels);

  // A plain backdrop: haze at the horizon, a cooler tone overhead.
  const wash = paint(4, 256, (c, w, h) => {
    const fill = c.createLinearGradient(0, 0, 0, h);
    fill.addColorStop(0, '#aab4ba');
    fill.addColorStop(.34, '#cdd3d4');
    fill.addColorStop(.5, haze);
    fill.addColorStop(1, haze);
    c.fillStyle = fill;
    c.fillRect(0, 0, w, h);
  }, {wrap: false});
  const dome = new THREE.Mesh(new THREE.SphereGeometry(150, 24, 16), new THREE.MeshBasicMaterial({map: wash, side: THREE.BackSide, fog: false, depthWrite: false}));
  dome.renderOrder = -1;
  sky.add(dome);

  return {world, rig, update(x, z) {
    floor.position.set(Math.round(x / BASE) * BASE, 0, Math.round(z / BASE) * BASE);
    rig.position.set(Math.round(x / RIG) * RIG, 0, Math.round(z / RIG) * RIG);
    sky.position.set(x, 0, z);
    const mx = Math.round(x), mz = Math.round(z);
    alongZ(mz - 17, mz + 17, (mesh, i) => {
      mesh.visible = i !== 0;
      mesh.position.set(-.94, .0016, i + .245);
    });
    alongX(mx - 17, mx + 17, (mesh, i) => {
      mesh.visible = i !== 0;
      mesh.position.set(i + .13, .0016, -.94 + .22);
    });
  }};
}
