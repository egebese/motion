// The Courier's skin: a small modelling kit, and every part of the character
// modelled with it. The kit lofts tubes through keyed cross-sections, lays
// raised panels, straps and seams on their surfaces, sweeps cords along paths
// and cuts a helmet shell around a visor. Each part is made in the rest pose
// and bound to the bones as it is added; the parts are merged into one
// geometry with a group per finish. No file, texture or image is loaded.
import {BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, Euler, Float32BufferAttribute, Matrix4, MeshBasicMaterial,
  MeshStandardMaterial, Quaternion, SphereGeometry, TorusGeometry, Vector3} from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {mergeGeometries, mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js';

const TAU = 2 * Math.PI, X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);
const fade = (value, low, high) => Math.min(1, Math.max(0, (value - low) / (high - low)));
const mix = (a, b, t) => a + (b - a) * t;
const power = (c, e) => Math.sign(c) * Math.abs(c) ** e;

/** How each finish answers light. `glow` is unlit: the visor's eyes and the lamps. */
const finishes = {
  cloth: {roughness: .92, metalness: 0},
  leather: {roughness: .48, metalness: 0},
  shell: {roughness: .34, metalness: 0},
  rubber: {roughness: .86, metalness: 0},
  metal: {roughness: .36, metalness: .9},
  glass: {roughness: .1, metalness: .25},
  glow: null,
};

/**
 * The fingers. Each row: name, where its knuckle rests from the hand joint (x is away from the body's midline),
 * the direction it points at rest, the lengths of its three bones, its radius, and the degrees each bone curls
 * in the walk. The left hand is written; the right mirrors it.
 */
export const digits = [
  ['Thumb', [-.005, -.024, .04], [-.3, -.72, .63], [.024, .02, .018], .0108, [10, 16, 12]],
  ['Index', [.002, -.078, .032], [0, -1, 0], [.028, .02, .017], .0094, [22, 30, 18]],
  ['Middle', [.002, -.08, .0135], [0, -1, 0], [.031, .022, .018], .0097, [26, 34, 20]],
  ['Ring', [.002, -.078, -.005], [0, -1, 0], [.028, .02, .017], .0092, [30, 38, 22]],
  ['Little', [.002, -.074, -.0225], [0, -1, 0], [.022, .016, .015], .0084, [34, 40, 24]],
];

/** A smooth curve through `(ts[i], vs[i])` that never overshoots a key. */
function curve(ts, vs) {
  const n = ts.length, slope = [], tangent = [];
  for (let i = 0; i < n - 1; i++) slope.push((vs[i + 1] - vs[i]) / (ts[i + 1] - ts[i]));
  for (let i = 0; i < n; i++) {
    const a = slope[Math.max(0, i - 1)], b = slope[Math.min(n - 2, i)];
    tangent.push(a * b <= 0 ? 0 : 2 * a * b / (a + b));
  }
  return t => {
    let i = 0;
    while (i < n - 2 && t > ts[i + 1]) i++;
    const h = ts[i + 1] - ts[i], u = Math.min(1, Math.max(0, (t - ts[i]) / h)), u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * vs[i] + (u3 - 2 * u2 + u) * h * tangent[i] + (3 * u2 - 2 * u3) * vs[i + 1] + (u3 - u2) * h * tangent[i + 1];
  };
}

/**
 * Joins rows of points into one smooth surface. A row of one point is a pole.
 * @param wrap each row closes on itself
 * @param loop the last row joins the first
 * @param cuts rows that start a new sheet: a hard edge
 * @param cores for each row, a point inside the surface; the row's own centre when not given
 */
function stitch(rows, {wrap = true, loop = false, cuts = [], cores} = {}) {
  const position = [], index = [], first = [];
  for (const row of rows) {
    first.push(position.length / 3);
    for (const p of row) position.push(p.x, p.y, p.z);
  }
  const join = (r0, r1) => {
    const A = rows[r0].length, B = rows[r1].length, a = first[r0], b = first[r1], n = Math.max(A, B);
    for (let j = 0, last = wrap ? n : n - 1; j < last; j++) {
      const k = (j + 1) % n;
      if (A === 1) index.push(a, b + j, b + k);
      else if (B === 1) index.push(a + j, b, a + k);
      else index.push(a + j, b + j, a + k, a + k, b + j, b + k);
    }
  };
  for (let r = 1; r < rows.length; r++) if (!cuts.includes(r)) join(r - 1, r);
  if (loop) join(rows.length - 1, 0);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  // Faces look away from the inside.
  const normal = geometry.getAttribute('normal'), core = new Vector3(), n = new Vector3();
  let out = 0;
  rows.forEach((row, r) => {
    if (cores) core.copy(cores[r]);
    else {
      core.set(0, 0, 0);
      for (const p of row) core.addScaledVector(p, 1 / row.length);
    }
    row.forEach((p, j) => { out += n.fromBufferAttribute(normal, first[r] + j).dot(p) - n.dot(core); });
  });
  if (out < 0) {
    for (let i = 0; i < index.length; i += 3) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]];
    geometry.setIndex(index);
    geometry.computeVertexNormals();
  }
  return geometry;
}

/**
 * The surface of a tube lofted through keyed cross-sections.
 * @param keys `[x, y, z, w, f, b, n]` each: the centre, the half width along `u`, the depth towards `v` and away
 *   from it (`b` defaults to `f`), and how square the section is (2 is an ellipse)
 * @param bump extra thickness in metres at `(s, a, centre)`: folds and wrinkles
 * @returns `at(s, a, h)`: the point `h` above the surface, `s` along the keys and `a` around, both 0 to 1 with
 *   `a = 0` on `+u` and `a = .25` on `+v`; `normal`, `centre`, `radii`, `where(axis, value)`: the `s` at which
 *   the centre has that coordinate; and `atX(s, x, front)`: the `a` at which the surface has that x
 */
function tubeSurface(keys, {u = X, v = Z, bump} = {}) {
  const ts = [0];
  for (let i = 1; i < keys.length; i++) ts.push(ts[i - 1] + Math.max(1e-4, Math.hypot(keys[i][0] - keys[i - 1][0], keys[i][1] - keys[i - 1][1], keys[i][2] - keys[i - 1][2])));
  ts.forEach((t, i) => { ts[i] = t / ts.at(-1); });
  const column = (k, other) => curve(ts, keys.map(key => key[k] ?? (other === undefined ? 2 : key[other])));
  const line = [column(0), column(1), column(2)], w = column(3), f = column(4), b = column(5, 4), n = column(6);
  const r = new Vector3(), p0 = new Vector3(), p1 = new Vector3(), p2 = new Vector3(), p3 = new Vector3(), c = new Vector3();
  const centre = (s, target = new Vector3()) => target.set(line[0](s), line[1](s), line[2](s));
  function raw(s, a, target) {
    const angle = TAU * a, e = 2 / n(s), side = power(Math.cos(angle), e), out = power(Math.sin(angle), e);
    r.copy(u).multiplyScalar(w(s) * side).addScaledVector(v, (out >= 0 ? f(s) : b(s)) * out);
    centre(s, target);
    return target.addScaledVector(r, 1 + (bump ? bump(s, a, target) : 0) / (r.length() || 1));
  }
  function normal(s, a, target = new Vector3()) {
    const e = 2e-3;
    raw(Math.min(1, s + e), a, p1).sub(raw(Math.max(0, s - e), a, p0));
    raw(s, a + e, p2).sub(raw(s, a - e, p3));
    target.crossVectors(p2, p1).normalize();
    return target.dot(raw(s, a, p0).sub(centre(s, c))) < 0 ? target.negate() : target;
  }
  function at(s, a, h = 0, target = new Vector3()) {
    raw(s, a, target);
    return h ? target.addScaledVector(normal(s, a, p3), h) : target;
  }
  function where(axis, value) {
    let low = 0, high = 1;
    const rising = line[axis](1) > line[axis](0);
    for (let i = 0; i < 28; i++) {
      const mid = (low + high) / 2;
      if (line[axis](mid) < value === rising) low = mid;
      else high = mid;
    }
    return (low + high) / 2;
  }
  function atX(s, x, front = true) {
    const reach = Math.min(.999, Math.max(-.999, (x - line[0](s)) / w(s))), angle = Math.acos(power(reach, n(s) / 2)) / TAU;
    return front ? angle : 1 - angle;
  }
  return {at, normal, centre, where, atX, radii: s => [w(s), f(s), b(s)]};
}

/** The tube itself: `around` points a ring, `along` rings, and each end `round`, `flat` or `open`. */
function tubeGeometry(surf, {around = 28, along = 24, caps = ['round', 'round'], dome = []} = {}) {
  const ring = s => Array.from({length: around}, (_, j) => surf.at(s, j / around)), rows = [], cuts = [];
  const cap = end => {
    const c = surf.centre(end), base = ring(end), made = [];
    if (caps[end] === 'open') return made;
    if (caps[end] === 'flat') return [base, [c]];
    const out = surf.centre(end ? 1 : 0).sub(surf.centre(end ? .97 : .03)).normalize(), h = dome[end] ?? .7 * Math.min(...surf.radii(end));
    for (let j = 1; j < 4; j++) {
      const lean = j / 4 * Math.PI / 2;
      made.push(base.map(p => p.clone().sub(c).multiplyScalar(Math.cos(lean)).add(c).addScaledVector(out, h * Math.sin(lean))));
    }
    made.push([c.clone().addScaledVector(out, h)]);
    return made;
  };
  rows.push(...cap(0).reverse());
  if (caps[0] === 'flat') cuts.push(rows.length);
  for (let i = 0; i <= along; i++) rows.push(ring(i / along));
  if (caps[1] === 'flat') cuts.push(rows.length);
  rows.push(...cap(1));
  return stitch(rows, {cuts});
}

/**
 * A raised patch lying on a surface: a plate, a pocket, a strap end, an eye.
 * @param map `(a, b)`, both 0 to 1, to the surface's own two coordinates
 * @param h height of the top above the surface; `sink` is how far the rim goes under it; `bevel` the rim's width
 *   in metres; `round` squares the outline off less (2 is an oval, 0 leaves the corners); `crown` swells the middle
 */
function panelGeometry(surf, map, {h = .004, sink = .002, na = 6, nb = 6, bevel = .003, round = 0, crown = 0} = {}) {
  const span = (a0, b0, a1, b1) => surf.at(...map(a0, b0)).distanceTo(surf.at(...map(a1, b1)));
  const steps = (n, e) => [0, ...Array.from({length: n + 1}, (_, i) => e + (1 - 2 * e) * i / n), 1];
  const as = steps(na, Math.min(.3, bevel / span(0, .5, 1, .5))), bs = steps(nb, Math.min(.3, bevel / span(.5, 0, .5, 1))), cores = [];
  const rows = as.map((a, i) => {
    const row = bs.map((b, j) => {
      let pa = a, pb = b;
      if (round) {
        const u = 2 * a - 1, v = 2 * b - 1, q = Math.max(Math.abs(u), Math.abs(v));
        if (q > 0) {
          const k = q / (Math.abs(u) ** round + Math.abs(v) ** round) ** (1 / round);
          pa = (u * k + 1) / 2;
          pb = (v * k + 1) / 2;
        }
      }
      const edge = !i || !j || i === as.length - 1 || j === bs.length - 1;
      return surf.at(...map(pa, pb), edge ? -sink : h * (1 + crown * Math.sin(Math.PI * a) * Math.sin(Math.PI * b)));
    });
    cores.push(surf.at(...map(a, .5), -.03));
    return row;
  });
  return stitch(rows, {wrap: false, cores});
}

/**
 * A cord, strap or rim swept along a path.
 * @param r half width across the path; `rh` half height along `normals` (the path's own bend when not given);
 *   `square` flattens the section; `taper(t)` scales it along the path; `pleats` is `[count, depth, turns]`:
 *   lengthwise folds
 */
function sweepGeometry(points, {r = .004, rh = r, sides = 8, square = 2, closed = false, normals, taper, pleats} = {}) {
  const n = points.length, rows = [], T = new Vector3(), N = new Vector3(), B = new Vector3(), e = 2 / square;
  let carried = null;
  for (let i = 0; i < n; i++) {
    T.subVectors(points[closed ? (i + 1) % n : Math.min(n - 1, i + 1)], points[closed ? (i + n - 1) % n : Math.max(0, i - 1)]).normalize();
    N.copy(normals ? normals[i] : carried ?? (Math.abs(T.y) < .9 ? Y : X));
    N.addScaledVector(T, -N.dot(T)).normalize();
    carried = N.clone();
    B.crossVectors(T, N);
    const k = taper ? taper(i / (closed ? n : n - 1)) : 1;
    rows.push(Array.from({length: sides}, (_, j) => {
      const angle = TAU * j / sides, fold = pleats ? 1 + pleats[1] * Math.sin(pleats[0] * angle + (pleats[2] ?? 0) * TAU * i / n) : 1;
      return points[i].clone().addScaledVector(B, r * k * fold * power(Math.cos(angle), e)).addScaledVector(N, rh * k * fold * power(Math.sin(angle), e));
    }));
  }
  if (!closed) {
    rows.unshift([points[0].clone()]);
    rows.push([points[n - 1].clone()]);
  }
  return stitch(rows, {loop: closed});
}

/** A smooth path of `n + 1` points through a few given ones. */
function path(points, n = 16) {
  const ts = points.map((_, i) => i / (points.length - 1)), line = [0, 1, 2].map(k => curve(ts, points.map(p => p[k])));
  return Array.from({length: n + 1}, (_, i) => new Vector3(line[0](i / n), line[1](i / n), line[2](i / n)));
}

/**
 * A surface around a centre with its pole towards +Z: `at(theta, phi, h)`, `theta` round the pole from +X towards
 * +Y and `phi` away from the pole. `radius` may be a number or a function of the direction and the two angles.
 */
function domeSurface([cx, cy, cz], [sx, sy, sz], radius) {
  const d = new Vector3(), m = new Vector3();
  const normal = (theta, phi, target = new Vector3()) => target.set(Math.sin(phi) * Math.cos(theta) / sx, Math.sin(phi) * Math.sin(theta) / sy, Math.cos(phi) / sz).normalize();
  function at(theta, phi, h = 0, target = new Vector3()) {
    d.set(Math.sin(phi) * Math.cos(theta), Math.sin(phi) * Math.sin(theta), Math.cos(phi));
    const r = typeof radius === 'function' ? radius(d, theta, phi) : radius;
    target.set(cx + sx * d.x * r, cy + sy * d.y * r, cz + sz * d.z * r);
    return h ? target.addScaledVector(normal(theta, phi, m), h) : target;
  }
  return {at, normal};
}
/** The part of a dome between two `phi`, each a number or a function of `theta`. */
function domeGeometry(surf, {from = 0, to = Math.PI, rings = 16, around = 40} = {}) {
  const edge = (limit, theta) => typeof limit === 'function' ? limit(theta) : limit, rows = [];
  for (let k = 0; k <= rings; k++) {
    if (!k && from === 0 || k === rings && to === Math.PI) rows.push([surf.at(0, k ? Math.PI : 0)]);
    else rows.push(Array.from({length: around}, (_, j) => {
      const theta = TAU * j / around, a = edge(from, theta), b = edge(to, theta);
      return surf.at(theta, a + (b - a) * k / rings);
    }));
  }
  return stitch(rows);
}

/**
 * Collects parts. Every maker takes, last, a colour, what the part is bound to (a bone's name, or a function of a
 * rest point giving `[bone, weight]` pairs that sum to 1), a finish, and for some a `shade(point)` that may
 * return another colour for that point.
 */
function createKit(index) {
  const parts = [], point = new Vector3(), tint = new Color();
  function add(name, made, colour, bind, finish = 'cloth', shade) {
    made.deleteAttribute('uv');
    const geometry = made.index ? made : mergeVertices(made), position = geometry.getAttribute('position'), n = position.count;
    const colours = new Float32Array(3 * n), skinIndex = new Uint16Array(4 * n), skinWeight = new Float32Array(4 * n);
    for (let i = 0; i < n; i++) {
      point.fromBufferAttribute(position, i);
      tint.set(shade?.(point) ?? colour).toArray(colours, 3 * i);
      let k = 0;
      for (const [who, weight] of typeof bind === 'function' ? bind(point) : [[bind, 1]]) {
        if (!(weight > 0)) continue;
        if (!index.has(who)) throw Error(`${name} is bound to ${who}, which is not a bone`);
        skinIndex[4 * i + k] = index.get(who);
        skinWeight[4 * i + k++] = weight;
      }
    }
    geometry.setAttribute('color', new BufferAttribute(colours, 3));
    geometry.setAttribute('skinIndex', new BufferAttribute(skinIndex, 4));
    geometry.setAttribute('skinWeight', new BufferAttribute(skinWeight, 4));
    parts.push({name, geometry, finish});
  }
  return {
    /** A ready geometry, placed. */
    solid(name, geometry, at, colour, bind, finish, {turn = [0, 0, 0], scale = [1, 1, 1], shade} = {}) {
      add(name, geometry.applyMatrix4(new Matrix4().compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(...turn)), new Vector3(...scale))), colour, bind, finish, shade);
    },
    /** A ready geometry stood on a surface: its +Z along the surface's normal, its +Y as near to up as that allows. */
    stick(name, geometry, surf, s, a, colour, bind, finish, {h = 0, scale = [1, 1, 1]} = {}) {
      const z = surf.normal(s, a), y = Y.clone().addScaledVector(z, -z.y).normalize(), x = new Vector3().crossVectors(y, z);
      add(name, geometry.applyMatrix4(new Matrix4().makeBasis(x, y, z).scale(new Vector3(...scale)).setPosition(surf.at(s, a, h))), colour, bind, finish);
    },
    tube(name, keys, {u, v, bump, ...shape} = {}, colour, bind, finish, shade) {
      const surf = tubeSurface(keys, {u, v, bump});
      add(name, tubeGeometry(surf, shape), colour, bind, finish, shade);
      return surf;
    },
    panel(name, surf, map, shape, colour, bind, finish, shade) {
      add(name, panelGeometry(surf, map, shape), colour, bind, finish, shade);
    },
    sweep(name, points, shape, colour, bind, finish) {
      add(name, sweepGeometry(points, shape), colour, bind, finish);
    },
    /** A strap, seam or stripe that follows `route(t)` over a surface, `h` above it. */
    trace(name, surf, route, {n = 24, h = .002, closed = false, ...shape} = {}, colour, bind, finish) {
      const points = [], normals = [];
      for (let i = 0; i < (closed ? n : n + 1); i++) {
        const [s, a] = route(i / n);
        points.push(surf.at(s, a, h));
        normals.push(surf.normal(s, a));
      }
      add(name, sweepGeometry(points, {sides: 6, ...shape, closed, normals}), colour, bind, finish);
    },
    dome(name, surf, shape, colour, bind, finish, shade) {
      add(name, domeGeometry(surf, shape), colour, bind, finish, shade);
    },
    /** One geometry, drawn finish by finish, the materials in the same order, and where each part's vertices are. */
    finish() {
      const order = Object.keys(finishes).filter(key => parts.some(part => part.finish === key)), sorted = order.flatMap(key => parts.filter(part => part.finish === key));
      const geometry = mergeGeometries(sorted.map(part => part.geometry)), ranges = new Map();
      let vertex = 0, corner = 0;
      for (const [m, key] of order.entries()) {
        const from = corner;
        for (const part of sorted) {
          if (part.finish !== key) continue;
          ranges.set(part.name, [vertex, part.geometry.getAttribute('position').count]);
          vertex += part.geometry.getAttribute('position').count;
          corner += part.geometry.getIndex().count;
        }
        geometry.addGroup(from, corner - from, m);
      }
      const materials = order.map(key => Object.assign(key === 'glow' ? new MeshBasicMaterial({vertexColors: true, toneMapped: false}) : new MeshStandardMaterial({vertexColors: true, ...finishes[key]}), {name: key}));
      return {geometry, materials, ranges};
    },
  };
}

const ink = '#22272b', suit = '#35495c', navy = '#2a3a4a', coat = '#efe6d2', linen = '#dccfb3', seam = '#b9aa8a', ochre = '#e7a421', amber = '#c98a12';
const hide = '#7a5230', dark = '#5b3c22', sole = '#f7f3e8', rubber = '#2b2f33', grain = '#323941', pitch = '#454f59', thread = '#69727a', steel = '#b9b6ad', brass = '#c79a3c', lens = '#12161a', lit = '#ffe9a6';

const ball = (r, w = 16, h = 12) => new SphereGeometry(r, w, h);
const box = (w, h, d, r = .25 * Math.min(w, h, d)) => new RoundedBoxGeometry(w, h, d, 2, r);
const rod = (top, bottom, h, n = 12) => new CylinderGeometry(top, bottom, h, n);
const hoop = (R, r, n = 24, m = 8) => new TorusGeometry(R, r, m, n);
/** A disc lying flat on whatever it is stuck to. */
const stud = (r, h, n = 10) => rod(r, r, h, n).rotateX(Math.PI / 2);

/**
 * Models the Courier in the rest pose.
 * @param index bone name → its place in the skeleton
 * @param rest bone name → where it rests
 * @returns the merged `geometry` with a group per finish, its `materials` in group order, and `ranges`: part
 *   name → `[first vertex, count]`. The tread blocks under the boots are the parts named `lug…`.
 */
export function modelCourier(index, rest) {
  const kit = createKit(index), {solid, stick, tube, panel, sweep, trace, dome} = kit;

  // ── Trunk: a tailored jacket over the hips, spine and chest ───────────────
  const trunk = ({y}) => {
    const upper = fade(y, .94, 1.04), middle = fade(y, .84, .93);
    return upper > 0 ? [['Chest', upper], ['Spine', 1 - upper]] : [['Spine', middle], ['Hips', 1 - middle]];
  };
  const jacket = tube('jacket', [
    [0, .796, 0, .172, .12, .13, 2.5],
    [0, .84, 0, .162, .113, .121, 2.4],
    [0, .888, 0, .144, .102, .104, 2.3],
    [0, .95, .002, .147, .11, .104, 2.3],
    [0, 1.02, .004, .152, .122, .107, 2.3],
    [0, 1.08, .006, .159, .127, .11, 2.3],
    [0, 1.13, .004, .16, .117, .108, 2.3],
    [0, 1.166, 0, .138, .094, .098, 2.2],
    [0, 1.192, 0, .084, .068, .074, 2],
  ], {around: 48, along: 40, caps: ['flat', 'round']}, coat, trunk, 'cloth', ({y}) => y > 1.128 || y < .82 ? linen : null);
  const J = y => jacket.where(1, y);
  // Seams where the colour changes, the front closure and its pull.
  trace('yokeSeam', jacket, t => [J(1.128), t], {n: 56, closed: true, h: .0006, r: .0022, rh: .0016}, amber, trunk);
  trace('hemSeam', jacket, t => [J(.82), t], {n: 56, closed: true, h: .0006, r: .0022, rh: .0016}, amber, trunk);
  for (const k of [1, -1]) panel(`sidePanel${k}`, jacket, (a, b) => [J(mix(.905, 1.1, a)), (k > 0 ? 0 : .5) + (b - .5) * .21], {h: .0018, na: 12, nb: 10, bevel: .003}, suit, trunk);
  panel('placket', jacket, (a, b) => [J(mix(.8, 1.172, a)), .25 + (b - .5) * .036], {h: .003, na: 24, nb: 2, bevel: .004}, linen, trunk);
  trace('zip', jacket, t => [J(mix(.9, 1.165, t)), .25], {n: 22, h: .0036, r: .0032, rh: .0016, square: 4}, steel, trunk, 'metal');
  stick('zipPull', box(.009, .022, .005), jacket, J(1.118), .25, brass, trunk, 'metal', {h: .007});
  // A pocket with a flap on the left of the chest, the route badge on the right.
  panel('pocket', jacket, (a, b) => [J(mix(.985, 1.05, a)), jacket.atX(J(1.02), mix(.045, .108, b))], {h: .004, bevel: .004, round: 6, crown: .3}, linen, trunk);
  panel('pocketFlap', jacket, (a, b) => [J(mix(1.035, 1.062, a)), jacket.atX(J(1.05), mix(.042, .111, b))], {h: .007, bevel: .003, round: 6}, suit, trunk);
  stick('pocketStud', stud(.0048, .003), jacket, J(1.043), jacket.atX(J(1.043), .0765), brass, trunk, 'metal', {h: .0078});
  panel('badge', jacket, (a, b) => [J(mix(1.018, 1.07, a)), jacket.atX(J(1.045), mix(-.103, -.055, b))], {h: .003, na: 8, nb: 8, bevel: .003, round: 2}, navy, trunk, 'leather');
  panel('badgeMark', jacket, (a, b) => [J(mix(1.026, 1.062, a)), jacket.atX(J(1.045), mix(-.095, -.063, b))], {h: .0052, bevel: .002, round: 1.2}, ochre, trunk, 'shell');

  // Belt, buckle and two pouches.
  trace('belt', jacket, t => [J(.888), t + .25], {n: 56, closed: true, h: .003, r: .019, rh: .0052, sides: 8, square: 4}, dark, trunk, 'leather');
  stick('buckle', box(.054, .046, .009, .003), jacket, J(.888), .25, brass, trunk, 'metal', {h: .009});
  stick('buckleFace', box(.034, .027, .006, .002), jacket, J(.888), .25, dark, trunk, 'leather', {h: .0112});
  stick('prong', box(.03, .005, .004, .0015), jacket, J(.888), .25, steel, trunk, 'metal', {h: .0148});
  for (const [k, a] of [[1, .135], [-1, .365]]) {
    stick(`pouch${k}`, box(.056, .066, .034, .01), jacket, J(.858), a, hide, trunk, 'leather', {h: .013});
    stick(`pouchFlap${k}`, box(.06, .03, .038, .01), jacket, J(.874), a, dark, trunk, 'leather', {h: .015});
    stick(`pouchStud${k}`, stud(.005, .004), jacket, J(.866), a, brass, trunk, 'metal', {h: .0345});
  }
  stick('loop', box(.012, .046, .006, .002), jacket, J(.888), .31, dark, trunk, 'leather', {h: .0075});

  // Harness: two shoulder straps from the belt, over the shoulders and down to the pack, and a strap across the chest.
  for (const k of [1, -1]) {
    trace(`strap${k}`, jacket, t => {
      const front = t < .62, q = front ? t / .62 : (t - .62) / .38, y = front ? mix(.9, 1.187, q) : mix(1.187, 1.03, q), s = J(y);
      return [s, jacket.atX(s, k * (front ? mix(.064, .1, q) : mix(.1, .082, q)), front)];
    }, {n: 46, h: .0034, r: .0125, rh: .0038, sides: 8, square: 4}, dark, trunk, 'leather');
    stick(`slide${k}`, box(.034, .02, .007, .002), jacket, J(1.0), jacket.atX(J(1.0), k * .0765), steel, trunk, 'metal', {h: .0072});
    stick(`ring${k}`, hoop(.011, .003, 14, 6), jacket, J(1.108), jacket.atX(J(1.108), k * .0905), steel, trunk, 'metal', {h: .0075});
  }
  trace('chestStrap', jacket, t => [J(1.076), jacket.atX(J(1.076), mix(-.078, .078, t))], {n: 16, h: .0052, r: .0085, rh: .0028, sides: 8, square: 4}, dark, trunk, 'leather');
  stick('chestClip', box(.03, .024, .008, .003), jacket, J(1.076), .25, ink, trunk, 'shell', {h: .0085});

  tube('hips', [
    [0, .9, 0, .142, .1, .102, 2.3],
    [0, .84, 0, .15, .104, .116, 2.3],
    [0, .78, 0, .146, .092, .112, 2.3],
    [0, .73, 0, .096, .066, .084, 2.2],
    [0, .705, 0, .046, .04, .046, 2],
  ], {around: 32, along: 14}, suit, 'Hips');

  // ── Neck and scarf ────────────────────────────────────────────────────────
  tube('gaiter', [[0, 1.185, 0, .058, .056, .058], [0, 1.235, .002, .052, .052, .054], [0, 1.29, .004, .06, .06, .06]], {around: 20, along: 8, caps: ['open', 'open']}, navy,
    ({y}) => [['Neck', 1 - fade(y, 1.22, 1.27)], ['Head', fade(y, 1.22, 1.27)]]);
  // Two turns of cloth, the upper one lying askew, a corner hanging on the chest and a knot behind.
  const wrap = (y, rx, rz, drop, skew = 0, n = 44) => Array.from({length: n}, (_, i) => new Vector3(rx * Math.cos(TAU * i / n), y - drop * Math.sin(TAU * i / n) + skew * Math.cos(TAU * i / n), .004 + rz * Math.sin(TAU * i / n)));
  sweep('scarf', wrap(1.198, .094, .075, .016), {r: .035, rh: .039, sides: 24, closed: true, pleats: [6, .15, 2]}, ochre, 'Chest');
  sweep('scarfOver', wrap(1.238, .079, .063, .004, .012), {r: .027, rh: .023, sides: 20, closed: true, pleats: [5, .17, 3]}, amber, 'Chest');
  panel('scarfCorner', jacket, (a, b) => [J(mix(1.186, 1.1, a)), .25 + (b - .5) * .23 * (1 - .94 * a)], {h: .0085, na: 8, nb: 8, bevel: .004, crown: .25}, ochre, trunk);
  solid('knot', ball(.034), [.012, 1.208, -.088], ochre, 'Chest', 'cloth', {scale: [1.2, .8, .85]});
  solid('knotTurn', hoop(.026, .009, 14, 6), [.012, 1.208, -.088], amber, 'Chest', 'cloth', {turn: [0, .5, 0], scale: [.8, 1, 1]});
  const tail = ({z}) => {
    const b = fade(-z, .165, .215), c = fade(-z, .25, .3);
    return [['ScarfA', 1 - b], ['ScarfB', b - c], ['ScarfC', c]];
  };
  const folds = (depth, count) => (s, a) => depth * Math.sin(TAU * count * a) * Math.sin(Math.PI * Math.min(1, 1.6 * s));
  tube('scarfTail', [
    [0, 1.203, -.09, .022, .018], [-.003, 1.176, -.185, .029, .014], [-.007, 1.134, -.275, .033, .011], [-.01, 1.09, -.338, .03, .009], [-.011, 1.066, -.364, .008, .005],
  ], {u: X, v: Y, around: 24, along: 30, bump: folds(.003, 3), dome: [.01, .008]}, ochre, tail);
  tube('scarfTailUnder', [
    [.02, 1.194, -.09, .02, .014], [.026, 1.158, -.17, .026, .012], [.031, 1.118, -.236, .027, .009], [.034, 1.084, -.276, .008, .005],
  ], {u: X, v: Y, around: 20, along: 22, bump: folds(.003, 2), dome: [.01, .007]}, amber, tail);

  // ── Head: a helmet shell cut around a visor, with eyes ────────────────────
  const R = .158, head = [0, 1.39, 0];
  const brow = theta => {
    const c = Math.abs(Math.cos(theta)) / 1.27, s = Math.abs(Math.sin(theta)) / (Math.sin(theta) > 0 ? .39 : .45);
    return 1 / (c ** 3.2 + s ** 3.2) ** (1 / 3.2);
  };
  const shell = domeSurface(head, [1, .985, 1.03], (d, theta, phi) => {
    const near = Math.exp(-(((phi - brow(theta)) / .16) ** 2)), up = Math.sin(theta);
    // A peak over the visor, a guard under it and a low crest from brow to nape.
    const r = R * (1 + (up > 0 ? .085 * up : -.045 * up) * near + .028 * Math.exp(-((d.x / .2) ** 2)) * fade(d.y, -.35, .25));
    return d.y * r < -.119 ? -.119 / d.y : r;
  });
  dome('helmet', shell, {from: brow, rings: 26, around: 64}, coat, 'Head', 'shell', ({y, z}) => y < 1.31 && z < .03 ? linen : null);
  const visor = domeSurface(head, [1, .985, 1.03], (d, theta, phi) => R - .009 + .013 * Math.max(0, 1 - (phi / brow(theta)) ** 2));
  dome('visor', visor, {to: theta => 1.07 * brow(theta), rings: 12, around: 48}, lens, 'Head', 'glass');
  const rim = Array.from({length: 72}, (_, i) => shell.at(TAU * i / 72, brow(TAU * i / 72), .001));
  sweep('visorRim', rim, {r: .0085, sides: 8, closed: true}, ink, 'Head', 'rubber');
  trace('visorTrim', shell, t => [TAU * t, brow(TAU * t) + .085], {n: 72, closed: true, h: .0008, r: .003, rh: .002}, ochre, 'Head', 'shell');
  // The eyes are lit patches on the visor: upright, with the lid cut a little towards the middle.
  const glass = {
    aim: (x, y) => [Math.atan2(y, x), Math.acos(Math.sqrt(Math.max(0, R * R - x * x - y * y)) / R)],
    at: (x, y, h, target) => visor.at(...glass.aim(x, y), h, target),
    normal: (x, y) => visor.normal(...glass.aim(x, y)),
  };
  for (const k of [1, -1]) {
    panel(`eye${k}`, glass, (a, b) => {
      const x = (2 * a - 1) * .0175, y = Math.min((2 * b - 1) * .03, .023 + .2 * k * x);
      return [.052 * k + x, .005 + y];
    }, {h: .0012, sink: 0, na: 8, nb: 10, bevel: .001, round: 2.6}, lit, 'Head', 'glow');
    panel(`cheek${k}`, glass, (a, b) => [k * mix(.083, .1, a), mix(-.036, -.03, b)], {h: .001, sink: 0, na: 2, nb: 2, bevel: .001, round: 2}, ochre, 'Head', 'glow');
  }
  sweep('crest', Array.from({length: 25}, (_, i) => shell.at(Math.PI / 2, mix(.6, 2.55, i / 24), .002)), {r: .017, rh: .007, sides: 8, square: 3, taper: t => .35 + .65 * Math.sin(Math.PI * t) ** .5,
    normals: Array.from({length: 25}, (_, i) => shell.normal(Math.PI / 2, mix(.6, 2.55, i / 24)))}, linen, 'Head', 'shell');
  solid('knobSeat', hoop(.02, .007, 16, 8), [0, 1.542, -.012], ink, 'Head', 'rubber', {turn: [Math.PI / 2, 0, 0]});
  solid('knob', ball(.027), [0, 1.556, -.012], ochre, 'Head', 'shell');
  solid('helmetRoll', hoop(.103, .0125, 36, 8), [0, 1.273, 0], ink, 'Head', 'rubber', {turn: [Math.PI / 2, 0, 0], scale: [1, 1.03, 1]});
  for (const k of [1, -1]) {
    // A panel line from each temple to the nape, and two vents behind the crown.
    const temple = Math.PI / 2 - k * .62;
    trace(`helmetSeam${k}`, shell, t => [temple, mix(brow(temple) + .11, 2.72, t)], {n: 26, h: .0002, r: .0024, rh: .0012}, seam, 'Head', 'shell');
    for (const i of [1, 2]) panel(`vent${k}${i}`, shell, (a, b) => [Math.PI / 2 - k * (.02 + .2 * i) + (a - .5) * .11, 2.12 + (b - .5) * .24], {h: .0012, sink: .001, na: 2, nb: 6, bevel: .002, round: 3}, ink, 'Head', 'rubber');
    trace(`helmetStripe${k}`, shell, t => [k > 0 ? 0 : Math.PI, mix(1.75, 2.75, t)], {n: 16, h: .0008, r: .0075, rh: .002, square: 4}, ochre, 'Head', 'shell');
    stick(`browBolt${k}`, stud(.006, .004), shell, k > 0 ? .62 : Math.PI - .62, brow(.62) + .1, steel, 'Head', 'metal', {h: .001});
    // Ear pieces: a seat, a ring, a cap and its bolt.
    const ear = (name, geometry, x, colour, finish) => solid(`${name}${k}`, geometry, [k * x, 1.385, .004], colour, 'Head', finish, {turn: [0, 0, -k * Math.PI / 2]});
    ear('earSeat', rod(.05, .054, .016, 24), .158, ink, 'rubber');
    ear('earRing', rod(.043, .046, .014, 24), .17, ochre, 'shell');
    ear('earCap', rod(.027, .034, .012, 20), .18, coat, 'shell');
    ear('earBolt', rod(.009, .009, .008, 8), .187, steel, 'metal');
  }
  // On the right ear, the side the cameras see: a microphone on a boom and a short aerial.
  sweep('boom', path([[-.176, 1.372, .02], [-.172, 1.335, .08], [-.14, 1.316, .14], [-.094, 1.314, .172]], 14), {r: .0042, sides: 6}, ink, 'Head', 'rubber');
  solid('microphone', ball(.0125, 12, 8), [-.09, 1.314, .174], navy, 'Head', 'cloth', {scale: [1.2, 1, 1]});
  solid('aerial', rod(.003, .0045, .085, 6), [-.18, 1.45, -.022], ink, 'Head', 'rubber', {turn: [-.2, 0, 0]});
  solid('aerialTip', ball(.007, 8, 6), [-.18, 1.492, -.0305], ochre, 'Head', 'shell');
  // At the nape, a radio with its lamp and the lead down to the pack.
  solid('radio', box(.07, .044, .028, .008), [0, 1.312, -.157], pitch, 'Head', 'shell', {turn: [.32, 0, 0]});
  solid('radioLamp', ball(.0055, 8, 6), [.02, 1.318, -.172], lit, 'Head', 'glow');
  sweep('lead', path([[-.022, 1.298, -.166], [-.05, 1.262, -.15], [-.058, 1.218, -.128], [-.045, 1.172, -.134]], 16), {r: .0045, sides: 6}, ink, ({y}) => [['Head', fade(y, 1.2, 1.28)], ['Chest', 1 - fade(y, 1.2, 1.28)]], 'rubber');

  // ── Pack: a satchel, a bedroll, letters, and a signal mast that sways ─────
  solid('pack', box(.23, .25, .12, .032), [0, 1.045, -.168], hide, 'Chest', 'leather');
  solid('flap', box(.238, .11, .128, .032), [0, 1.122, -.168], dark, 'Chest', 'leather');
  solid('frontPocket', box(.15, .09, .03, .012), [0, .99, -.235], dark, 'Chest', 'leather');
  solid('handle', hoop(.03, .0055, 14, 6), [0, 1.176, -.168], dark, 'Chest', 'leather', {scale: [1, .6, 1]});
  for (const k of [1, -1]) {
    solid(`packStrap${k}`, box(.022, .16, .008, .002), [.062 * k, 1.1, -.2335], hide, 'Chest', 'leather');
    solid(`packBuckle${k}`, box(.03, .024, .008, .002), [.062 * k, 1.06, -.238], brass, 'Chest', 'metal');
    solid(`sidePocket${k}`, box(.036, .12, .084, .014), [.126 * k, 1.0, -.168], hide, 'Chest', 'leather');
    solid(`rollStrap${k}`, hoop(.0535, .008, 20, 6), [.066 * k, .885, -.178], dark, 'Chest', 'leather', {turn: [0, Math.PI / 2, 0]});
    solid(`rollBuckle${k}`, box(.02, .024, .008, .002), [.066 * k, .885, -.2365], brass, 'Chest', 'metal');
    solid(`rollEnd${k}`, hoop(.022, .012, 16, 6), [.136 * k, .885, -.178], linen, 'Chest', 'cloth', {turn: [0, Math.PI / 2, 0]});
  }
  const roll = tube('roll', [[-.136, .885, -.178, .049, .049], [0, .885, -.178, .052, .052], [.136, .885, -.178, .049, .049]], {u: Y, v: Z, around: 24, along: 16, dome: [.012, .012]}, coat, 'Chest');
  for (const s of [.1, .9]) trace(`rollBand${s}`, roll, t => [s, t], {n: 24, closed: true, h: .0006, r: .011, rh: .0016, square: 4}, ochre, 'Chest');
  // Letters in the right pocket, one sealed.
  solid('letter', box(.006, .075, .058, .002), [-.134, 1.086, -.172], sole, 'Chest', 'cloth', {turn: [0, 0, .1]});
  solid('letterBehind', box(.006, .07, .058, .002), [-.124, 1.078, -.16], linen, 'Chest', 'cloth', {turn: [.12, 0, .04]});
  solid('seal', stud(.008, .004), [-.1375, 1.096, -.172], amber, 'Chest', 'shell', {turn: [0, Math.PI / 2, 0]});
  solid('mastFoot', box(.03, .06, .03, .006), [-.085, 1.13, -.196], steel, 'Chest', 'metal');
  solid('mast', rod(.0055, .008, .44, 10), [-.085, 1.32, -.19], ink, 'Mast', 'rubber');
  for (const y of [1.22, 1.36]) solid(`mastJoint${y}`, rod(.0095, .0095, .014, 10), [-.085, y, -.19], steel, 'Mast', 'metal');
  solid('lampSeat', rod(.014, .009, .016, 12), [-.085, 1.53, -.19], steel, 'Mast', 'metal');
  solid('lamp', ball(.024, 16, 12), [-.085, 1.556, -.19], lit, 'Mast', 'glow');
  for (const turn of [[0, 0, 0], [0, Math.PI / 2, 0]]) solid(`lampCage${turn[1]}`, hoop(.0265, .0025, 20, 5), [-.085, 1.556, -.19], steel, 'Mast', 'metal', {turn});
  solid('lampBand', hoop(.0265, .0025, 20, 5), [-.085, 1.556, -.19], steel, 'Mast', 'metal', {turn: [Math.PI / 2, 0, 0]});
  // The pennant narrows to its fly; a band near the hoist.
  const pennant = new BoxGeometry(.005, .07, .13, 1, 4, 10), flag = pennant.getAttribute('position');
  for (let i = 0; i < flag.count; i++) {
    const along = .5 - flag.getZ(i) / .13;
    flag.setXYZ(i, flag.getX(i) + .006 * Math.sin(5 * along) * along, flag.getY(i) * (1 - .86 * along), flag.getZ(i));
  }
  pennant.computeVertexNormals();
  solid('pennant', pennant, [-.085, 1.465, -.26], suit, 'Mast', 'cloth', {shade: ({z}) => z > -.228 && z < -.212 ? ochre : null});

  for (const [side, k] of [['L', 1], ['R', -1]]) {
    const outer = k > 0 ? 0 : .5, arm = ({y}) => [[`UpperArm${side}`, fade(y, .875, .93)], [`ForeArm${side}`, 1 - fade(y, .875, .93)]];

    // ── Arm: a sleeve from the shoulder to the cuff ─────────────────────────
    // The upper arm swells at the shoulder and thins to the elbow; the forearm is fullest below it.
    const sleeve = tube(`sleeve${side}`, [
      [.184 * k, 1.176, 0, .036, .042, .042],
      [.19 * k, 1.14, 0, .05, .056, .054],
      [.196 * k, 1.07, .002, .047, .053, .049],
      [.203 * k, .99, .002, .042, .047, .045],
      [.209 * k, .905, 0, .039, .041, .044],
      [.213 * k, .85, .003, .041, .044, .043],
      [.217 * k, .77, .006, .036, .038, .038],
      [.219 * k, .72, .008, .032, .034, .034],
    ], {around: 28, along: 38, dome: [.014, .004]}, coat, arm);
    const A = y => sleeve.where(1, y);
    solid(`shoulder${side}`, ball(.054, 20, 14), [.168 * k, 1.146, 0], linen, 'Chest', 'cloth', {scale: [1, .96, 1]});
    panel(`elbow${side}`, sleeve, (a, b) => [A(mix(.95, .86, a)), .75 + (b - .5) * .3], {h: .0035, na: 8, nb: 6, bevel: .004, round: 4}, hide, arm, 'leather');
    trace(`sleeveHem${side}`, sleeve, t => [A(.758), t], {n: 24, closed: true, h: .002, r: .0075, rh: .0036, square: 3}, suit, `ForeArm${side}`);
    if (k < 0) {
      // Right: a shoulder guard of three overlapping plates, each edged, strapped round the arm; and a buckled bracer.
      for (const [name, from, to, wide, h, colour] of [['guardLow', A(1.092), A(1.04), .4, .0065, coat], ['guardMid', A(1.134), A(1.08), .45, .0105, linen], ['guardTop', 0, A(1.122), .5, .015, coat]]) {
        panel(name, sleeve, (a, b) => [mix(from, to, a), outer + (b - .5) * wide], {h, na: 6, nb: 14, bevel: .005, round: 5, crown: .2}, colour, 'UpperArmR', 'shell');
        trace(`${name}Edge`, sleeve, t => [mix(from, to, .88), outer + (t - .5) * .8 * wide], {n: 16, h: h + .0008, r: .0028, rh: .0018}, ochre, 'UpperArmR', 'shell');
      }
      stick('guardBoss', ball(.012, 12, 8), sleeve, A(1.152), outer, ochre, 'UpperArmR', 'shell', {h: .0165, scale: [1, 1, .6]});
      trace('guardStrap', sleeve, t => [A(1.03), t], {n: 24, closed: true, h: .003, r: .007, rh: .003, square: 4}, dark, 'UpperArmR', 'leather');
      const bracer = tube('bracer', [[.213 * k, .85, .003, .046, .049], [.215 * k, .8, .0045, .043, .045], [.217 * k, .762, .006, .04, .042]], {around: 24, along: 8, caps: ['flat', 'flat']}, hide, 'ForeArmR', 'leather');
      for (const s of [.24, .76]) {
        trace(`bracerStrap${s}`, bracer, t => [s, t], {n: 24, closed: true, h: .0024, r: .0075, rh: .003, square: 4}, dark, 'ForeArmR', 'leather');
        stick(`bracerBuckle${s}`, box(.02, .022, .006, .002), bracer, s, outer, brass, 'ForeArmR', 'metal', {h: .0058});
      }
    } else {
      // Left: the route band and patch, and a wrist set with a lit face.
      trace('band', sleeve, t => [A(1.035), t], {n: 28, closed: true, h: .002, r: .017, rh: .003, sides: 8, square: 4}, ochre, 'UpperArmL');
      panel('patch', sleeve, (a, b) => [A(mix(1.125, 1.07, a)), outer + (b - .5) * .2], {h: .003, na: 6, nb: 6, bevel: .003, round: 2}, navy, 'UpperArmL', 'leather');
      panel('patchMark', sleeve, (a, b) => [A(mix(1.11, 1.085, a)), outer + (b - .5) * .09], {h: .005, bevel: .002, round: 1.2}, ochre, 'UpperArmL', 'shell');
      trace('wristStrap', sleeve, t => [A(.795), t], {n: 24, closed: true, h: .002, r: .012, rh: .003, square: 4}, dark, 'ForeArmL', 'leather');
      stick('wristSet', box(.044, .05, .016, .005), sleeve, A(.795), outer, pitch, 'ForeArmL', 'shell', {h: .008});
      stick('wristFace', box(.03, .028, .004, .0015), sleeve, A(.799), outer, lit, 'ForeArmL', 'glow', {h: .0158});
      stick('wristKey', stud(.004, .004, 8), sleeve, A(.778), outer, ochre, 'ForeArmL', 'shell', {h: .016});
    }

    // ── Hand: a glove with a gauntlet, a knuckle plate and jointed fingers ──
    const wrist = ({y}) => [[`ForeArm${side}`, fade(y, .668, .7)], [`Hand${side}`, 1 - fade(y, .668, .7)]];
    const gauntlet = tube(`gauntlet${side}`, [[.2185 * k, .746, .0072, .043, .045], [.219 * k, .722, .008, .042, .044], [.22 * k, .692, .009, .034, .039], [.221 * k, .672, .011, .027, .034]],
      {around: 22, along: 12, caps: ['flat', 'open']}, grain, wrist, 'leather');
    trace(`gauntletTrim${side}`, gauntlet, t => [.05, t], {n: 24, closed: true, h: .0012, r: .0045, rh: .0026}, ochre, `ForeArm${side}`, 'leather');
    trace(`gauntletSeam${side}`, gauntlet, t => [mix(.1, .95, t), .75], {n: 8, h: .0006, r: .0018, rh: .0014}, pitch, wrist, 'leather');
    const palm = tube(`palm${side}`, [
      [.2205 * k, .694, .011, .022, .03, .03, 2.4],
      [.221 * k, .665, .013, .0195, .041, .036, 2.8],
      [.2215 * k, .635, .014, .018, .044, .038, 3],
      [.222 * k, .606, .014, .0155, .041, .036, 3],
    ], {around: 24, along: 12, dome: [.004, .005]}, grain, `Hand${side}`, 'leather');
    panel(`knuckles${side}`, palm, (a, b) => [mix(.5, .97, a), outer + (b - .5) * .3], {h: .0045, bevel: .003, round: 4, crown: .25}, ochre, `Hand${side}`, 'shell');
    panel(`handBack${side}`, palm, (a, b) => [mix(.08, .44, a), outer + (b - .5) * .26], {h: .0025, bevel: .003, round: 4}, pitch, `Hand${side}`, 'leather');
    for (const [name, , [dx, dy, dz], lengths, radius] of digits) {
      const from = rest.get(`${name}1${side}`), dir = new Vector3(dx * k, dy, dz).normalize(), [l1, l2, l3] = lengths, reach = l1 + l2 + l3;
      const u = X.clone().addScaledVector(dir, -dir.x).normalize(), v = new Vector3().crossVectors(dir, u);
      const key = (t, scale) => [...from.clone().addScaledVector(dir, t).toArray(), .93 * radius * scale, radius * scale];
      tube(`${name}${side}`, [key(-.012, 1), key(.003, 1.07), key(.55 * l1, .96), key(l1, 1.04), key(l1 + .55 * l2, .9), key(l1 + l2, .96), key(l1 + l2 + .55 * l3, .86), key(reach - .5 * radius, .74)],
        {u, v, around: 12, along: 22, caps: ['open', 'round'], dome: [0, .6 * radius]}, grain, p => {
          const t = p.clone().sub(from).dot(dir), far = fade(t, l1 + l2 - .005, l1 + l2 + .005), mid = fade(t, l1 - .005, l1 + .005) - far;
          return [[`${name}1${side}`, 1 - mid - far], [`${name}2${side}`, mid], [`${name}3${side}`, far]];
        }, 'leather', p => {
          const t = p.clone().sub(from).dot(dir);
          return Math.abs(t - l1) < .004 || Math.abs(t - l1 - l2) < .0035 ? pitch : null;
        });
    }

    // ── Leg: trousers bloused into the boot, a knee guard, a pocket ─────────
    const x = .095 * k, leg = ({y}) => [[`Thigh${side}`, fade(y, .395, .465)], [`Shin${side}`, 1 - fade(y, .395, .465)]];
    const trouser = tube(`trouser${side}`, [
      [x, .815, 0, .058, .08, .088, 2.2],
      [x, .73, .004, .079, .09, .088, 2.2],
      [x, .62, .006, .074, .084, .078, 2.2],
      [x, .52, .004, .064, .072, .066, 2.2],
      [x, .45, .002, .057, .066, .06, 2.2],
      [x, .41, 0, .055, .058, .064, 2.2],
      [x, .345, -.004, .059, .056, .075, 2.2],
      [x, .306, -.004, .066, .066, .074, 2.2],
      [x, .278, -.004, .058, .058, .062, 2.2],
      [x, .25, -.004, .046, .046, .05, 2.2],
    ], {around: 32, along: 46, caps: ['round', 'flat'], dome: [.02, 0], bump: (s, a, {y}) => .0035 * Math.exp(-(((y - .306) / .022) ** 2)) * Math.sin(TAU * 8 * a)}, suit, leg);
    const T = y => trouser.where(1, y);
    trace(`stripe${side}`, trouser, t => [T(mix(.79, .31, t)), outer], {n: 30, h: .0008, r: .008, rh: .0018, square: 4}, ochre, leg);
    panel(`cargo${side}`, trouser, (a, b) => [T(mix(.665, .555, a)), outer + k * .075 + (b - .5) * .19], {h: .009, na: 8, nb: 8, bevel: .005, round: 5, crown: .3}, navy, `Thigh${side}`);
    panel(`cargoFlap${side}`, trouser, (a, b) => [T(mix(.678, .636, a)), outer + k * .075 + (b - .5) * .2], {h: .013, na: 4, nb: 8, bevel: .004, round: 6}, suit, `Thigh${side}`);
    stick(`cargoStud${side}`, stud(.005, .004), trouser, T(.648), outer + k * .075, brass, `Thigh${side}`, 'metal', {h: .013});
    panel(`knee${side}`, trouser, (a, b) => [T(mix(.492, .378, a)), .25 + (b - .5) * .3], {h: .013, na: 10, nb: 10, bevel: .006, round: 3.4, crown: .4}, coat, `Shin${side}`, 'shell');
    panel(`kneeMark${side}`, trouser, (a, b) => [T(mix(.458, .412, a)), .25 + (b - .5) * .1], {h: .0205, na: 4, nb: 4, bevel: .003, round: 2.5}, ochre, `Shin${side}`, 'shell');
    trace(`kneeStrap${side}`, trouser, t => [T(.402), t], {n: 28, closed: true, h: .003, r: .009, rh: .003, square: 4}, dark, `Shin${side}`, 'leather');

    // ── Boot: a laced shaft, a shaped upper, a welted midsole and a lugged outsole ──
    // The boot breaks at the ball of the foot and hinges at the ankle.
    const boot = ({y, z}) => {
      const shin = fade(y - .5 * Math.max(0, z), .075, .165), toe = (1 - shin) * fade(z, .09, .12);
      return [[`Shin${side}`, shin], [`Foot${side}`, 1 - shin - toe], [`Toe${side}`, toe]];
    };
    const flex = ({z}) => [[`Foot${side}`, 1 - fade(z, .09, .12)], [`Toe${side}`, fade(z, .09, .12)]];
    const shaft = tube(`shaft${side}`, [
      [x, .292, -.004, .06, .062, .066],
      [x, .268, -.004, .061, .063, .067],
      [x, .2, -.007, .055, .057, .062],
      [x, .13, -.01, .049, .054, .058],
      [x, .085, -.01, .049, .06, .058],
      [x, .05, -.01, .047, .058, .054],
    ], {around: 28, along: 22, caps: ['flat', 'open']}, grain, boot, 'leather');
    const upper = tube(`upper${side}`, [
      [x, .05, -.062, .04, .058, .022, 2.5],
      [x, .05, -.03, .047, .078, .022, 2.5],
      [x, .05, 0, .05, .082, .022, 2.5],
      [x, .05, .03, .05, .074, .022, 2.5],
      [x, .05, .06, .053, .052, .022, 2.5],
      [x, .05, .09, .057, .037, .022, 2.5],
      [x, .05, .12, .059, .029, .022, 2.6],
      [x, .05, .155, .056, .026, .022, 2.6],
      [x, .05, .186, .045, .021, .022, 2.6],
    ], {u: X, v: Y, around: 28, along: 30, dome: [.01, .015]}, grain, boot, 'leather', ({y, z}) => z > .142 || z < -.018 && y < .1 ? pitch : null);
    const H = y => shaft.where(1, y), U = z => upper.where(2, z);
    // Seams: the toe cap, the heel counter and the stay up the back.
    trace(`capSeam${side}`, upper, t => [U(.142), mix(.02, .48, t)], {n: 16, h: .0005, r: .0017, rh: .0013}, thread, `Toe${side}`, 'leather');
    trace(`capSeamTwo${side}`, upper, t => [U(.136), mix(.02, .48, t)], {n: 16, h: .0005, r: .0013, rh: .0011}, thread, `Toe${side}`, 'leather');
    trace(`counterSeam${side}`, upper, t => [U(mix(-.018, -.05, Math.abs(2 * t - 1) ** 2)), mix(.03, .47, t)], {n: 18, h: .0005, r: .0017, rh: .0013}, thread, `Foot${side}`, 'leather');
    trace(`stay${side}`, shaft, t => [H(mix(.285, .1, t)), .75], {n: 14, h: .0016, r: .009, rh: .0022, square: 4}, pitch, boot, 'leather');
    stick(`tab${side}`, hoop(.011, .0042, 12, 6), shaft, H(.296), .75, ochre, `Shin${side}`, 'cloth', {h: .002, scale: [1, 1.4, .7]});
    // The padded cuff is the tell between the feet: pale on the left boot, ochre on the right.
    trace(`bootCuff${side}`, shaft, t => [H(.287), t], {n: 28, closed: true, h: .003, r: .015, rh: .0095, sides: 10}, k > 0 ? coat : ochre, `Shin${side}`, 'cloth');
    panel(`tongue${side}`, shaft, (a, b) => [H(mix(.29, .1, a)), .25 + (b - .5) * .15], {h: .0035, na: 12, nb: 4, bevel: .004}, pitch, boot, 'leather');
    trace(`ankleStrap${side}`, shaft, t => [H(.098), t + .75], {n: 28, closed: true, h: .0035, r: .0085, rh: .003, square: 4}, hide, boot, 'leather');
    stick(`ankleBuckle${side}`, box(.022, .024, .007, .002), shaft, H(.098), outer, brass, `Foot${side}`, 'metal', {h: .007});
    // Seven rows of eyelets, two on the instep and five up the shaft, laced across with a bow at the top.
    const rows = [...[.09, .064].map(z => [upper, U(z), .095]), ...[.128, .162, .196, .23, .264].map(y => [shaft, H(y), .07])].map(([surf, s, half], r) => [1, -1].map(e => {
      stick(`eyelet${side}${r}${e}`, hoop(.0042, .0017, 8, 5), surf, s, .25 - e * half, brass, boot, 'metal', {h: .0012});
      return surf.at(s, .25 - e * half, .0045);
    }));
    const lace = (name, points) => sweep(`lace${side}${name}`, points, {r: .0027, sides: 5}, sole, boot, 'cloth');
    lace('bar', [rows[0][0], rows[0][0].clone().lerp(rows[0][1], .5).setY(rows[0][0].y + .0075), rows[0][1]]);
    for (let r = 0; r < rows.length - 1; r++) for (const e of [0, 1]) {
      const from = rows[r][e], to = rows[r + 1][1 - e], over = from.clone().lerp(to, .5), lift = r ? shaft.normal(H(over.y), .25) : Y;
      lace(`${r}${e}`, [from, over.addScaledVector(lift, e ? .0052 : .003), to]);
    }
    const bow = rows.at(-1)[0].clone().lerp(rows.at(-1)[1], .5).add(new Vector3(0, .006, .006));
    solid(`bowKnot${side}`, new SphereGeometry(.0068, 8, 6), bow.toArray(), sole, `Shin${side}`, 'cloth');
    for (const e of [1, -1]) {
      lace(`loop${e}`, path([[0, 0, 0], [.02 * e, .004, .006], [.034 * e, -.014, .006], [.02 * e, -.02, .004], [0, 0, 0]].map(([dx, dy, dz]) => [bow.x + dx, bow.y + dy, bow.z + dz]), 12));
      lace(`end${e}`, path([[0, 0, 0], [.012 * e, -.02, .008], [.016 * e, -.044, .004]].map(([dx, dy, dz]) => [bow.x + dx, bow.y + dy, bow.z + dz]), 6));
    }

    // The sole. Its outline is a footprint: narrow at the heel and the waist, widest at the ball. The outsole is
    // cut away under the arch and rises at the toe and the heel, so only the tread blocks reach the floor.
    const print = curve([-.07, -.05, -.02, .03, .08, .115, .15, .178, .192, .2], [.03, .043, .046, .042, .054, .059, .056, .048, .039, .028]);
    const along = [-.066, -.059, -.03, .001, .012, .036, .047, .09, .14, .192, .2];
    tube(`midsole${side}`, along.slice(0, -1).map(z => [x, .026, z, print(z) + .004, .008, .009, 5]), {u: X, v: Y, around: 28, along: 30, dome: [.006, .006]}, sole, flex, 'rubber');
    tube(`outsole${side}`, along.map(z => [x, z > .198 ? .02 : .0145, z, print(z) + .0055, z > .198 ? .0145 : z > .17 ? .02 : .0065, z < -.06 || z > .198 ? .0015 : z > .005 && z < .04 ? .0005 : .0065, 5]),
      {u: X, v: Y, around: 28, along: 40, dome: [.006, .006]}, rubber, flex, 'rubber');
    for (const [r, [z0, z1, bone]] of [[-.059, -.043, 'Foot'], [-.037, -.021, 'Foot'], [-.015, .001, 'Foot'], [.047, .065, 'Foot'], [.073, .095, 'Foot'],
      [.107, .125, 'Toe'], [.131, .147, 'Toe'], [.152, .168, 'Toe'], [.174, .192, 'Toe']].entries()) {
      const half = print((z0 + z1) / 2) - .007, columns = half > .04 ? 3 : 2, gap = .007, wide = (2 * half - gap * (columns - 1)) / columns;
      for (let c = 0; c < columns; c++)
        solid(`lug${side}${bone}${r}${c}`, new BoxGeometry(wide, .01, z1 - z0, 2, 1, 2), [x + (c - (columns - 1) / 2) * (wide + gap), .005, (z0 + z1) / 2], rubber, `${bone}${side}`, 'rubber');
    }
  }
  return kit.finish();
}
