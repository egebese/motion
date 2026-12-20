"""Procedural geometry for GroundCompare: the field explorer suit and its stage set.

Pure Python, so Unreal's interpreter runs it unchanged. Units are centimetres in
Unreal axes (+X forward, +Y right, +Z up). Every solid is closed and wound so that
(b - a) x (c - a) points outward; compare.py reverses that order for Unreal.
Limb meshes are modelled for the right side and mirrored across Y for the left.
"""
from math import asin, copysign, cos, hypot, pi, radians, sin


def _sub(a, b):
    return (a[0]-b[0], a[1]-b[1], a[2]-b[2])


def _dot(a, b):
    return a[0]*b[0] + a[1]*b[1] + a[2]*b[2]


def _cross(a, b):
    return (a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0])


def _unit(a):
    d = hypot(*a) or 1.
    return (a[0]/d, a[1]/d, a[2]/d)


def _basis(w):
    """Two unit vectors that complete w to a right-handed frame (u x v = w)."""
    u = _unit(_cross((0, 0, 1) if abs(w[2]) < .9 else (1, 0, 0), w))
    return u, _cross(w, u)


def _lerp(a, b, t):
    return tuple(p + (q-p)*t for p, q in zip(a, b))


def frame(pos=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
    """Scale, rotate about X then Y then Z (degrees, right-handed maths), translate."""
    (sx, cx), (sy, cy), (sz, cz) = ((sin(radians(a)), cos(radians(a))) for a in rot)

    def apply(p):
        x, y, z = p[0]*scale[0], p[1]*scale[1], p[2]*scale[2]
        y, z = y*cx - z*sx, y*sx + z*cx
        x, z = x*cy + z*sy, -x*sy + z*cy
        x, y = x*cz - y*sz, x*sz + y*cz
        return (x+pos[0], y+pos[1], z+pos[2])
    return apply


def section(a, b, n=2., seg=20, a2=None, b2=None, n2=None):
    """Superellipse outline in (u, v). a2 and b2 size the negative sides; n2 squares v < 0."""
    pts = []
    for i in range(seg):
        c, s = cos(2*pi*i/seg), sin(2*pi*i/seg)
        e = 2. / ((n2 or n) if s < 0 else n)
        pts.append((copysign(abs(c)**e, c) * (a if c >= 0 or a2 is None else a2),
                    copysign(abs(s)**e, s) * (b if s >= 0 or b2 is None else b2)))
    return pts


def rrect(a, b, r, k=3):
    """Rounded rectangle outline with half sizes a, b and corner radius r."""
    pts = []
    for q, (sx, sy) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))):
        for i in range(k+1):
            t = pi/2 * (q + i/k)
            pts.append((sx*(a-r) + r*cos(t), sy*(b-r) + r*sin(t)))
    return pts


def ring(outline, o, u=(1, 0, 0), v=(0, 1, 0)):
    return [(o[0]+p*u[0]+q*v[0], o[1]+p*u[1]+q*v[1], o[2]+p*u[2]+q*v[2]) for p, q in outline]


def spline(pts, n=5):
    """Catmull-Rom resampling of a polyline; works for points and for normals."""
    out = []
    for i in range(len(pts)-1):
        p0, p1, p2, p3 = pts[max(i-1, 0)], pts[i], pts[i+1], pts[min(i+2, len(pts)-1)]
        for k in range(n):
            t = k/n
            out.append(tuple(.5*(2*b + (c-a)*t + (2*a-5*b+4*c-d)*t*t + (3*b-a-3*c+d)*t**3)
                             for a, b, c, d in zip(p0, p1, p2, p3)))
    return out + [pts[-1]]


def ribs(rows, pitch=1.6, depth=.35):
    """Resample (z, a, b, ...) rows into an accordion of alternating radii."""
    out, z, k = [], rows[0][0], 0
    step = copysign(pitch/2, rows[-1][0]-rows[0][0])
    while (z - rows[-1][0]) * step <= 1e-9:
        i = next((j for j in range(len(rows)-1) if (rows[j+1][0]-z)*step >= 0), len(rows)-2)
        t = (z-rows[i][0]) / (rows[i+1][0]-rows[i][0])
        row = list(_lerp(rows[i][1:], rows[i+1][1:], min(max(t, 0), 1)))
        d = depth if k % 2 else -depth
        out.append((z, row[0]+d, row[1]+d, *row[2:]))
        z, k = z+step, k+1
    return out


class Mesh:
    """Triangle soup grouped by material name; `frame` places whatever is added next."""

    def __init__(self):
        self.points, self.faces, self.frame = [], {}, None

    def at(self, pos=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
        self.frame = frame(pos, rot, scale)
        return self

    def home(self):
        self.frame = None
        return self

    def _add(self, pts):
        base = len(self.points)
        self.points.extend(map(self.frame, pts) if self.frame else pts)
        return list(range(base, base+len(pts)))

    def loft(self, mat, rings, closed=False):
        """Skin equal-length rings into a solid. A one-point ring is a smooth apex;
        open ends get flat caps with their own vertices so the rim stays crisp."""
        ids = [self._add(r) for r in rings]
        n = max(map(len, rings))
        tris = []
        for a, b in list(zip(ids, ids[1:])) + ([(ids[-1], ids[0])] if closed else []):
            for i in range(n):
                j = (i+1) % n
                if len(a) == 1:
                    tris.append((a[0], b[j], b[i]))
                elif len(b) == 1:
                    tris.append((a[i], a[j], b[0]))
                else:
                    tris += [(a[i], a[j], b[j]), (a[i], b[j], b[i])]
        if not closed:
            for end, first in ((rings[0], True), (rings[-1], False)):
                if len(end) > 1:
                    rim = self._add(end)
                    hub = self._add([tuple(sum(p[k] for p in end)/n for k in range(3))])[0]
                    for i in range(n):
                        j = (i+1) % n
                        tris.append((hub, rim[j], rim[i]) if first else (rim[i], rim[j], hub))
        p = self.points
        if sum(_dot(p[a], _cross(p[b], p[c])) for a, b, c in tris) < 0:
            tris = [(a, c, b) for a, b, c in tris]
        self.faces.setdefault(mat, []).extend(tris)

    def stack(self, mat, rows, n=2.4, seg=20):
        """Loft up Z. Rows are (z, half X, half Y, centre X = 0, rear half X = same)."""
        self.loft(mat, [ring(section(r[1], r[2], n, seg, a2=r[4] if len(r) > 4 else None),
                             (r[3] if len(r) > 3 else 0, 0, r[0])) for r in rows])

    def hull(self, mat, rows, n=2.3, n2=5., seg=20, nose=None, tail=None):
        """Loft along X. Rows are (x, half width, centre Z, height above, depth below)."""
        rings = [ring(section(r[1], r[3], n, seg, b2=r[4], n2=n2), (r[0], 0, r[2]),
                      (0, 1, 0), (0, 0, 1)) for r in rows]
        self.loft(mat, ([[tail]] if tail else []) + rings + ([[nose]] if nose else []))

    def dome(self, mat, c, r, axis=(0, 0, 1), h0=-1., h1=1., seg=20, stacks=8):
        """Slice of an ellipsoid between two parallel planes (normalised heights along
        axis). Returns the last and first ring so trims can follow the cut edges."""
        m = _unit((axis[0]*r[0], axis[1]*r[1], axis[2]*r[2]))
        e1, e2 = _basis(m)
        t0, t1 = asin(max(h0, -1.)), asin(min(h1, 1.))
        rings = []
        for j in range(stacks+1):
            t = t0 + (t1-t0)*j/stacks
            h, rho = sin(t), cos(t)
            turn = [(cos(2*pi*i/seg), sin(2*pi*i/seg)) for i in range(seg if rho > 1e-6 else 1)]
            rings.append([tuple(c[k] + r[k]*(m[k]*h + rho*(e1[k]*ca + e2[k]*sa)) for k in range(3))
                          for ca, sa in turn])
        self.loft(mat, rings)
        return rings[-1], rings[0]

    def ball(self, mat, c, r, seg=14, stacks=8):
        self.dome(mat, c, (r, r, r) if isinstance(r, (int, float)) else r, seg=seg, stacks=stacks)

    def box(self, mat, c, size, r=.5, k=2):
        """Rounded box: rounded corners in XY and a chamfer on the top and bottom edges."""
        a, b, h = size[0]/2, size[1]/2, size[2]/2
        r = min(r, .9*a, .9*b, .9*h)
        rows = ((-h, .6*r), (-h+.6*r, 0), (h-.6*r, 0), (h, .6*r))
        self.loft(mat, [ring(rrect(a-d, b-d, max(r-d, .02), k), (c[0], c[1], c[2]+z)) for z, d in rows])

    def cyl(self, mat, p0, p1, r, r1=None, seg=14, bevel=0.):
        """Cylinder or cone between two points, optionally with chamfered ends."""
        w = _unit(_sub(p1, p0))
        u, v = _basis(w)
        r1 = r if r1 is None else r1
        rows = [(0, r), (1, r1)]
        if bevel:
            t = bevel / hypot(*_sub(p1, p0))
            rows = [(0, r-bevel), (t, r), (1-t, r1), (1, r1-bevel)]
        self.loft(mat, [ring(section(q, q, 2., seg), _lerp(p0, p1, t), u, v) for t, q in rows])

    def capsule(self, mat, p0, p1, r, r1=None, seg=10, stacks=3):
        """Round-ended limb segment; radii may differ at the two ends."""
        w = _unit(_sub(p1, p0))
        u, v = _basis(w)
        r1 = r if r1 is None else r1
        rings = [[tuple(p0[k]-w[k]*r for k in range(3))]]
        for end, q, sign in ((p0, r, -1), (p1, r1, 1)):
            for j in range(stacks):
                t = pi/2 * ((stacks-j)/stacks if sign < 0 else j/stacks)
                o = tuple(end[k] + sign*w[k]*q*sin(t) for k in range(3))
                if cos(t) > 1e-6:
                    rings.append(ring(section(q*cos(t), q*cos(t), 2., seg), o, u, v))
        rings.append([tuple(p1[k]+w[k]*r1 for k in range(3))])
        self.loft(mat, rings)

    def tube(self, mat, pts, r, rv=None, seg=8, out=None, closed=False):
        """Sweep an ellipse (r across, rv along the outward normal) down a polyline.
        `out` is one outward vector or one per point; r may be one radius per point."""
        n, rings, v = len(pts), [], None
        for i, p in enumerate(pts):
            a = pts[i-1] if closed or i else p
            b = pts[(i+1) % n] if closed or i < n-1 else p
            t = _unit(_sub(b, a))
            o = (out[i] if isinstance(out, list) else out) if out is not None else (v or _basis(t)[0])
            v = _unit(_sub(o, tuple(t[k]*_dot(o, t) for k in range(3))))
            q = r[i] if isinstance(r, list) else r
            rings.append(ring(section(q, q if rv is None else rv, 2., seg), p, _cross(v, t), v))
        self.loft(mat, rings, closed=closed)

    def hoop(self, mat, c, rx, ry, r, rv=None, seg=28, tseg=8):
        """Elliptical ring lying in the XY plane, e.g. a seal, strap or trim band."""
        turn = [(cos(2*pi*i/seg), sin(2*pi*i/seg)) for i in range(seg)]
        self.tube(mat, [(c[0]+rx*ca, c[1]+ry*sa, c[2]) for ca, sa in turn], r, rv, tseg,
                  [_unit((ca*ry, sa*rx, 0)) for ca, sa in turn], closed=True)


# --- Suit -------------------------------------------------------------------

def helmet():
    """Head pivot at the neck base. Shell, gold visor, respirator, comm pods, lamp."""
    m = Mesh()
    c, lean = (.5, 0, 15), (cos(radians(24)), 0, -sin(radians(24)))
    m.stack('Suit', ribs([(-5, 7.4, 7.4), (3.6, 8.2, 8.2)], 1.5, .3), 2., 18)
    m.hoop('Metal', (0, 0, 1.6), 8.7, 8.7, 1.25, 1.05)
    edge, _ = m.dome('Shell', c, (13.6, 12.6, 14.2), lean, -1, .27, 28, 12)
    m.tube('Rubber', edge, .8, seg=6, closed=True)
    m.dome('Plate', c, (14.25, 13.25, 14.85), lean, .0, .245, 28, 3)
    m.dome('Visor', c, (13.05, 12.05, 13.65), lean, .2, 1, 28, 9)
    for s in (-1, 1):  # Head-up display marks that read as eyes behind the gold visor.
        mark = [(c[0]+13.15*cos(radians(e))*cos(radians(27)), s*12.15*cos(radians(e))*sin(radians(27)),
                 c[2]+13.75*sin(radians(e))) for e in (-3, 3, 9)]
        m.tube('Glow', mark, .6, .22, 6, (1, s*.5, 0))
    # Sensor crest running from the brow over the crown, with a forward lamp.
    arc = [(c[0]+13.75*cos(radians(a)), 0, c[2]+14.35*sin(radians(a))) for a in range(52, 181, 8)]
    m.tube('Plate', arc, 2.3, .75, 8, [_unit((cos(radians(a))/13.6, 0, sin(radians(a))/14.2))
                                      for a in range(52, 181, 8)])
    m.at((9.4, 0, 26.6), (0, 38, 0)).box('Plate', (0, 0, 0), (4.4, 6.4, 2.8), .7)
    m.box('Lamp', (2.25, 0, 0), (.5, 4.6, 1.5), .2)
    m.home()
    # Respirator with twin filter canisters, braced back to the comm pods.
    m.at((10.9, 0, 5.2), (0, 24, 0)).box('Plate', (0, 0, 0), (6.4, 9.6, 6.2), 1.4)
    for z in (-1.5, 0, 1.5):
        m.box('Rubber', (3.15, 0, z), (.5, 5.6, .7), .15)
    m.home()
    for s in (-1, 1):
        m.cyl('Metal', (9.4, s*4.4, 4.4), (8.2, s*9.3, 3.5), 2.45, seg=14, bevel=.4)
        m.cyl('Strap', (8.4, s*8.4, 3.65), (8.1, s*9.65, 3.42), 1.75, seg=12)
        m.tube('Plate', spline([(1.2, s*12.3, 10.4), (5.4, s*10.6, 6.6), (8.8, s*5.8, 4.2)], 4), 1.55, 1.1)
        m.cyl('Plate', (.5, s*11.6, 14), (.5, s*14.3, 14), 4.7, seg=18, bevel=.6)
        m.cyl('Glow', (.5, s*14.1, 14), (.5, s*14.55, 14), 3.5, seg=18)
        m.cyl('Metal', (.5, s*14.2, 14), (.5, s*15.1, 14), 2.7, seg=16, bevel=.35)
        m.cyl('Metal', (-11.2, s*4.6, 8.2), (-13.4, s*4.9, 6.2), 1.9, seg=10, bevel=.3)
    m.dome('Rubber', c, (13.68, 12.68, 14.28), lean, -.34, -.3, 28, 1)
    m.cyl('Metal', (-2.2, 13.2, 17.6), (-3.6, 13.6, 23.4), .42, .26, seg=6)
    m.ball('Glow', (-3.6, 13.6, 23.6), .62, 8, 4)
    return m


def torso():
    """Spine pivot at the waist. Ribbed core, chest plate, harness and controls."""
    m = Mesh()
    m.stack('Suit', ribs([(-3, 9.2, 13.), (9, 9.6, 13.8), (22, 10.2, 15.)], 1.7, .32), 2.5, 22)
    m.stack('Shell', [(18.6, 9.9, 15., .3, 8.9), (20.2, 11.3, 16.4, .4, 10.), (28, 12.6, 18.2, .9, 10.6),
                      (36, 13.3, 19.6, 1.3, 10.9), (43, 12.5, 20.5, .8, 10.5), (48.6, 10.6, 18.4, .2, 9.4),
                      (52, 8.9, 13.4, 0, 8.4), (53.6, 7.7, 10.4, 0, 7.6)], 2.5, 26)
    m.hoop('Metal', (0, 0, 54.), 8.9, 8.9, 1.55, 1.2)
    m.stack('Rubber', [(26.4, 12.42, 17.9, .8, 10.55), (26.9, 12.5, 18., .82, 10.6)], 2.5, 26)
    for s in (-1, 1):
        m.box('Plate', (.4, s*18.2, 31.4), (8.6, 2.6, 6.6), .8)
        for x in (-2.2, 0, 2.2):
            m.box('Rubber', (.4+x, s*19.4, 31.4), (1., .5, 4.6), .15)
    m.at((10.4, 0, 12.6), (0, -4, 0)).box('Shell', (0, 0, 0), (2.4, 12.4, 9.4), 1.1)
    m.at((13.5, 0, 35.4), (0, -5, 0)).box('Plate', (0, 0, 0), (2.8, 11., 7.8), .8)
    m.box('Glow', (1.45, -2., .9), (.3, 5.4, 3.4), .1)
    m.box('Rubber', (1.45, -2., -2.2), (.3, 5.4, 1.), .1)
    for y, z, mat in ((2.6, 1.6, 'Lamp'), (4.2, 1.6, 'Metal'), (2.6, -.9, 'Metal'), (4.2, -.9, 'Strap')):
        m.cyl(mat, (1.2, y, z), (1.85, y, z), .62, seg=8)
    m.home()
    m.cyl('Metal', (10.9, 8.8, 45.2), (12.6, 9., 45.6), 1.75, seg=12, bevel=.3)
    m.cyl('Lamp', (12.5, 9., 45.6), (12.85, 9.05, 45.68), 1.2, seg=12)
    for s in (-1, 1):
        path = [(12.2, s*9.4, 24.5), (13.6, s*10.2, 33), (12.9, s*10.9, 42.5), (9.6, s*11.3, 49.6),
                (2.5, s*11.4, 53.2), (-5.5, s*11., 51.2), (-10.4, s*10.2, 44), (-11.2, s*9.6, 34)]
        normal = [(1, 0, -.1), (1, 0, 0), (1, 0, .35), (.7, 0, .75), (.1, 0, 1), (-.5, 0, .85), (-1, 0, .3),
                  (-1, 0, 0)]
        m.tube('Strap', spline(path, 4), 1.75, .5, 6, spline(normal, 4))
        m.at((13.95, s*10.3, 36.5), (0, -8, 0)).box('Metal', (0, 0, 0), (.9, 4.1, 2.3), .3)
        m.home()
    return m


def pack():
    """Spine pivot. Life-support pack with rear tanks, sample case, mast and helmet hoses."""
    m = Mesh()
    m.box('Shell', (-15.6, 0, 34.5), (11., 23.6, 33), 3., 3)
    m.box('Plate', (-21.3, 0, 36.5), (1.6, 7.2, 21), .7)
    m.box('Glow', (-22.15, 0, 44.2), (.3, 4.8, 1.3), .1)
    for i in range(4):
        m.box('Rubber', (-22.15, 0, 29.4+2.5*i), (.3, 5.2, 1.), .1)
    for s in (-1, 1):
        m.capsule('Plate', (-21.6, s*8., 25), (-21.6, s*8., 46), 3.9, seg=14, stacks=4)
        m.hoop('Strap', (-21.6, s*8., 41.5), 4., 4., .9, .3, 16, 6)
        m.hoop('Metal', (-21.6, s*8., 28.), 4., 4., .7, .3, 16, 6)
        m.cyl('Metal', (-21.6, s*8., 49.6), (-21.6, s*8., 52.), 1.2, seg=8, bevel=.2)
        m.box('Plate', (-15.4, s*12., 37), (6.8, 1.3, 17), .6)
        m.box('Strap', (-15.4, s*12.5, 43.6), (6.8, .5, 1.4), .2)
        m.cyl('Glow', (-15.4, s*12.5, 31.5), (-15.4, s*12.95, 31.5), .9, seg=8)
        hose = spline([(-13.4, s*5.6, 50), (-15.6, s*5.8, 55.2), (-15.2, s*5.4, 59.6), (-12.6, s*4.8, 62.4)], 7)
        m.tube('Rubber', hose, [1.62 if i % 2 else 1.3 for i in range(len(hose))], seg=8)
        m.cyl('Metal', (-13.4, s*5.6, 49.6), (-13.6, s*5.6, 51.8), 2.2, seg=10, bevel=.3)
        # Sample case slung under the pack on two webbing straps.
        m.box('Rubber', (-16.2, s*6.2, 16.6), (9.9, 2.2, 5.2), .4)
        m.box('Metal', (-21.15, s*5., 14.7), (.8, 2.4, 2.6), .25)
        m.box('Metal', (-16.2, s*10.75, 13.2), (4.6, .8, 1.7), .3)
    m.box('Strap', (-16.2, 0, 13.2), (9.6, 21., 8.6), 1.7)
    m.box('Rubber', (-16.2, 0, 15.3), (9.8, 21.2, .5), 1.7, 3)
    m.tube('Metal', spline([(-15.6, -5.4, 50.6), (-15.6, -5., 54.), (-15.6, 5., 54.), (-15.6, 5.4, 50.6)], 4),
           .62, seg=6)
    m.cyl('Metal', (-18.6, -9.2, 50.4), (-18.6, -9.2, 53.), 1.1, seg=8, bevel=.2)
    m.cyl('Metal', (-18.6, -9.2, 52.6), (-19.4, -9.4, 73.5), .36, .2, seg=6)
    m.ball('Glow', (-19.4, -9.4, 73.8), .7, 8, 4)
    return m


def hips():
    """Pelvis pivot between the hip joints, which sit at Y = +-10."""
    m = Mesh()
    m.stack('Suit', [(-10.4, 4.6, 6.), (-8.4, 7.6, 11.), (-3, 9.9, 14.9), (3, 10.2, 15.2), (9.5, 9.5, 13.6)],
            2.5, 22)
    m.stack('Rubber', [(5.4, 10.1, 14.3), (6., 10.7, 14.9), (9., 10.5, 14.5), (9.6, 9.9, 13.9)], 2.5, 24)
    m.box('Metal', (10.9, 0, 7.5), (1.3, 5.8, 3.9), .5)
    m.box('Glow', (11.6, 0, 7.5), (.25, 2.2, 1.), .1)
    m.at((9.2, 0, -1.6), (0, -9, 0)).box('Shell', (0, 0, 0), (3.6, 9.8, 9.6), 1.5)
    m.home()
    for s in (-1, 1):
        m.ball('Suit', (0, s*10, 0), 7.9, 14, 8)
        m.at((.6, s*18.9, -2.6), (s*-6, 0, 0)).box('Shell', (0, 0, 0), (10.4, 1.9, 11.), 1.6)
        m.box('Plate', (0, s*.9, -2.6), (6.2, .7, 3.), .3)
        m.cyl('Metal', (0, s*.6, 2.4), (0, s*1.6, 2.4), 1.9, seg=12, bevel=.3)
        m.home()
        m.at((7.3, s*10.4, 3.2), (0, 0, s*38)).box('Plate', (0, 0, 0), (4.6, 6., 7.4), 1.)
        m.box('Shell', (.1, 0, 2.6), (4.9, 6.3, 2.4), .8)
        m.cyl('Metal', (2.4, 0, 2.1), (2.8, 0, 2.1), .6, seg=8)
        m.home()
    return m


def upper_arm():
    """Arm pivot at the shoulder; the elbow is 29 below."""
    m = Mesh()
    m.ball('Suit', (0, 0, 0), 6.7, 14, 8)
    m.stack('Suit', [(-2, 5.9, 5.7), (-10, 5.7, 5.5), (-21.6, 5.1, 4.9)], 2.2, 16)
    m.stack('Suit', ribs([(-21.6, 5.15, 4.95), (-28.2, 4.75, 4.6)], 1.5, .28), 2.2, 16)
    _, edge = m.dome('Shell', (0, 1.4, .4), (9.3, 8.7, 9.3), (0, .34, .94), -.12, 1, 22, 8)
    m.tube('Strap', edge, .62, seg=6, closed=True)
    m.dome('Plate', (0, 1.4, .4), (9.8, 9.2, 9.8), (0, .34, .94), -.36, -.1, 22, 3)
    m.dome('Rubber', (0, 1.4, .4), (9.36, 8.76, 9.36), (0, .34, .94), .42, .46, 22, 1)
    m.cyl('Glow', (0, 8.9, 3.1), (0, 9.75, 3.4), 1.15, seg=10)
    m.cyl('Metal', (0, 8.7, 3.), (0, 9.55, 3.3), 1.6, seg=10)
    m.stack('Shell', [(-22.6, 5.5, 5.4), (-21.6, 6.2, 6.), (-16, 6.8, 6.5), (-10.6, 6.9, 6.7), (-9.6, 6.2, 6.1)],
            2.6, 20)
    m.stack('Strap', [(-13.7, 6.95, 6.7), (-12.1, 7., 6.8)], 2.6, 20)
    m.box('Plate', (0, 6.75, -17.6), (4.8, .8, 4.8), .35)
    return m


def forearm():
    """Forearm pivot at the elbow; the wrist is 24 below. Gauntlet and wrist console."""
    m = Mesh()
    m.cyl('Metal', (0, -5.7, 0), (0, 5.7, 0), 4.5, seg=16, bevel=.55)
    m.cyl('Plate', (0, -6.2, 0), (0, 6.2, 0), 2.7, seg=12, bevel=.3)
    m.dome('Shell', (-1.4, 0, 0), (6.4, 5.7, 6.7), (-1, 0, .12), .12, 1, 18, 6)
    m.stack('Suit', [(-23.2, 3.7, 3.5), (-10, 4.9, 4.6), (-2, 4.9, 4.8)], 2.2, 16)
    m.stack('Shell', [(-21.6, 4.3, 4.1), (-20.6, 4.9, 4.6), (-13, 6., 5.5), (-7.6, 6.3, 5.9), (-6.6, 5.6, 5.3)],
            2.6, 20)
    m.stack('Strap', [(-20.3, 5., 4.7), (-19., 5.2, 4.85)], 2.6, 20)
    m.hoop('Metal', (0, 0, -22.7), 4.35, 4.15, .95, .8, 18, 8)
    m.box('Plate', (.2, 5.7, -13.4), (6.4, 1.7, 8.4), .6)
    m.at((.2, 6.6, -12.5), (90, 0, 0)).box('Glow', (0, 0, 0), (4.6, 4.2, .3), .1)
    m.home()
    for x, mat in ((-1.2, 'Lamp'), (1.6, 'Metal')):
        m.cyl(mat, (x, 6.4, -16.3), (x, 6.95, -16.3), .62, seg=8)
    return m


def hand():
    """Glove on the wrist: palm toward -Y, thumb toward +X, fingers curled in a rest pose."""
    m = Mesh()
    m.stack('Rubber', [(-2.8, 3.6, 2.5), (-.6, 3.9, 3.2), (.6, 3.9, 3.3)], 2.4, 14)
    m.stack('Glove', [(-11., 4.6, 1.75, .1), (-8.6, 4.85, 2.05, .1), (-4.6, 4.45, 2.1, .1), (-2.2, 3.6, 1.95, .1)],
            3., 14)
    m.at((.1, 2., -6.4), (90, 0, 0)).box('Shell', (0, 0, 0), (6.8, 4.8, 1.1), .6)
    m.home()
    m.capsule('Plate', (-3.6, 1.3, -10.7), (3.8, 1.3, -10.7), 1.3, seg=8, stacks=2)
    for i, (x, size, curl) in enumerate(((3.45, .95, 1.), (1.2, 1., 1.1), (-1.1, .93, 1.25), (-3.3, .78, 1.45))):
        p, bend = (x, .15, -10.9), 0
        for length, r, flex in ((4., 1.34, 14), (2.9, 1.24, 26), (2.3, 1.12, 20)):
            bend += flex*curl
            d = _unit((.05*(1.5-i), -sin(radians(bend)), -cos(radians(bend))))
            q = tuple(p[k] + d[k]*length*size for k in range(3))
            m.ball('Shell', p, r*(.86+.14*size)*1.06, 8, 4)
            m.capsule('Glove', p, q, r*(.86+.14*size)*.94, r*(.86+.14*size)*.86, seg=8, stacks=2)
            p = q
    p = (4., -.5, -4.8)
    for d, length, r in (((.62, -.25, -.74), 3.4, 1.55), ((.34, -.36, -.87), 2.8, 1.32)):
        d = _unit(d)
        q = tuple(p[k] + d[k]*length for k in range(3))
        m.ball('Shell', p, r*1.1, 8, 4)
        m.capsule('Glove', p, q, r, r*.88, seg=8, stacks=2)
        p = q
    return m


def thigh():
    """Thigh pivot at the hip; the knee is 42 below. Cuisse plate and cargo pocket."""
    m = Mesh()
    m.stack('Suit', [(-34.6, 6.2, 6.), (-20, 7.6, 7.2, .4), (-6, 8.8, 8.3, .3), (2, 8.6, 8.2)], 2.3, 20)
    m.stack('Suit', ribs([(-41.2, 5.7, 5.6), (-34.6, 6.25, 6.05)], 1.6, .3), 2.3, 18)
    m.stack('Shell', [(-33.6, 6.5, 6.3, .5, 6.1), (-30, 7.5, 7.1, .7, 6.9), (-18, 8.9, 8.3, 1., 8.2),
                      (-8, 9.6, 9., .9, 8.8), (-6.4, 8.7, 8.2, .8, 8.)], 2.5, 24)
    m.stack('Strap', [(-12.4, 9.5, 8.85, 1., 8.7), (-10.6, 9.72, 9.1, .9, 8.9)], 2.5, 24)
    m.stack('Rubber', [(-26.2, 8.1, 7.6, .8, 7.5), (-24.4, 8.35, 7.8, .85, 7.7)], 2.5, 24)
    m.stack('Rubber', [(-29.6, 7.6, 7.2, .7, 7.), (-29.2, 7.68, 7.26, .7, 7.06)], 2.5, 24)
    m.box('Plate', (.6, 9.1, -19.6), (7.6, 2.8, 10.8), .9)
    m.box('Shell', (.6, 9.4, -15.9), (8., 2.6, 3.4), .8)
    m.cyl('Metal', (.6, 10.5, -16.8), (.6, 11., -16.8), .65, seg=8)
    return m


def shin():
    """Shin pivot at the knee; the ankle is 42 below. Knee hinge, cap and greave."""
    m = Mesh()
    m.cyl('Metal', (0, -6.8, 0), (0, 6.8, 0), 5.5, seg=18, bevel=.6)
    for s in (-1, 1):
        m.cyl('Plate', (0, s*6.6, 0), (0, s*7.4, 0), 3.5, seg=14, bevel=.3)
        m.cyl('Glow', (0, s*7.3, 0), (0, s*7.62, 0), 2.1, seg=12)
        m.cyl('Metal', (0, s*7.4, 0), (0, s*7.9, 0), 1.3, seg=8)
    m.dome('Shell', (1.6, 0, .4), (7.6, 7., 8.4), (1, 0, .14), .08, 1, 20, 7)
    arc = range(-62, 71, 12)
    m.tube('Plate', [(1.6+7.7*cos(radians(a)), 0, .4+8.5*sin(radians(a))) for a in arc], 1.7, .5, 8,
           [(cos(radians(a)), 0, sin(radians(a))) for a in arc])
    m.stack('Suit', [(-39.5, 4.5, 4.4), (-26, 5.2, 4.9), (-12, 6.3, 5.8, -.6), (-2, 6., 5.8)], 2.2, 18)
    m.stack('Shell', [(-34.2, 5., 4.9, .1, 4.9), (-32.6, 5.6, 5.4, .1, 5.5), (-25, 6.2, 6., 0, 6.6),
                      (-15, 7., 7., -.2, 8.3), (-9.4, 7.3, 6.9, .3, 7.4), (-7.8, 6.5, 6.2, .4, 6.3)], 2.5, 24)
    m.stack('Strap', [(-29.8, 5.95, 5.75, .05, 6.05), (-28.2, 6.1, 5.9, .03, 6.3)], 2.5, 24)
    m.tube('Plate', [(7.65, 0, -10.2), (6.9, 0, -15), (6.3, 0, -25), (5.75, 0, -32)], 1.6, .55, 8, (1, 0, 0))
    m.hoop('Metal', (0, 0, -35.4), 5.1, 5., .9, .7, 18, 8)
    m.stack('Rubber', [(-12.6, 7.22, 7.02, .05, 7.92), (-12.2, 7.28, 7.04, .08, 7.86)], 2.5, 24)
    m.at((-8.3, 0, -18.4), (0, -6, 0)).box('Plate', (0, 0, 0), (2.8, 6.4, 9.6), 1.)
    m.box('Glow', (-1.45, 0, 2.2), (.3, 3.2, .9), .1)
    m.home()
    for s in (-1, 1):
        m.box('Plate', (.4, s*6.6, -21), (4.2, .9, 7.4), .4)
    return m


def boot():
    """Foot pivot at the ankle; the ground is 10 below. The outsole splits around the
    shank at X = 3 so the contact marker bar stays visible from both sides."""
    m = Mesh()
    m.ball('Suit', (0, 0, .6), (6.2, 5.9, 6.2), 14, 8)
    m.hull('Plate', [(-10., 2.8, -4.6, 2.2, 2.3), (-9.2, 4.1, -4.4, 4., 2.8), (-7.6, 5., -4.2, 6., 3.1),
                     (-4.6, 5.9, -4., 7.4, 3.3), (-1, 6.7, -4., 7.8, 3.3), (2.6, 6.9, -4., 6.6, 3.3),
                     (6, 7.2, -4.2, 4.5, 3.1), (10, 7.5, -4.6, 2.9, 2.7), (14, 7., -4.9, 2.3, 2.4),
                     (17, 5.7, -5.1, 1.8, 2.2), (18.8, 3.6, -5.3, 1.2, 1.9)], nose=(19.5, 0, -5.4),
           tail=(-10.5, 0, -4.7))
    m.stack('Shell', [(-1.3, 6.6, 6.5, .3, 6.6), (-.5, 7.2, 7., .2, 7.1), (4, 6.5, 6.2, -.2, 6.6),
                      (6.3, 6.3, 6., -.3, 6.5), (7., 5.7, 5.5, -.3, 5.9)], 2.4, 22)
    m.stack('Rubber', [(5.6, 5.4, 5.2, -.3, 5.6), (8., 5.3, 5.1, -.3, 5.5), (8.5, 4.8, 4.7, -.3, 5.)], 2.2, 18)
    m.hoop('Rubber', (0, 0, 2.9), 6.95, 6.6, 1.1, .35, 24, 6)
    m.box('Metal', (1.6, 6.75, 2.9), (2.9, 1., 2.1), .3)
    # Toe cap, heel counter and instep armour layered over the upper.
    m.dome('Shell', (11.4, 0, -5.2), (8.8, 8.1, 3.5), (1, 0, .3), .24, 1, 22, 7)
    m.dome('Shell', (-3.2, 0, -4.2), (7.8, 7.5, 5.), (-1, 0, .2), .3, 1, 22, 6)
    m.at((6.2, 0, 1.2), (0, 32, 0)).box('Shell', (0, 0, 0), (7.6, 7.4, 1.4), .6)
    m.home()
    arch = [(8.7, 7.85*cos(radians(a)), -4.45 + 3.85*sin(radians(a))) for a in range(-28, 209, 12)]
    m.tube('Rubber', arch, 1.35, .42, 6, [(0, cos(radians(a)), sin(radians(a))) for a in range(-28, 209, 12)])
    m.box('Metal', (8.7, 7.45, -3.3), (3., 1.1, 2.3), .3)
    m.cyl('Metal', (-1, 6.2, -2.2), (-1, 7.7, -2.2), 2.35, seg=14, bevel=.35)
    m.cyl('Glow', (-1, 7.6, -2.2), (-1, 7.95, -2.2), 1., seg=10)
    m.tube('Strap', spline([(-8.8, -1.7, .6), (-11.4, -1.3, 2.4), (-11.4, 1.3, 2.4), (-8.8, 1.7, .6)], 4), .48,
           seg=6)
    m.box('Glow', (-10.85, 0, -3.7), (.7, 3.6, 1.), .25)
    # Midsole, then heel and forefoot outsole blocks with side lugs.
    m.hull('Shell', [(-9.9, 6.3, -7.8, .9, .9), (-5, 7.2, -7.8, .9, .9), (.8, 7., -7.8, .9, .9),
                     (3, 6.5, -7.8, .9, .9), (5.2, 7., -7.8, .9, .9), (10, 8., -7.8, .9, .9),
                     (15, 7.7, -7.6, .9, .9), (18.5, 5.8, -7.2, .9, .9), (20., 3.2, -6.9, .8, .8)],
           4., 4., 20, nose=(20.5, 0, -6.8), tail=(-10.8, 0, -7.8))
    m.hull('Rubber', [(-10.5, 4.6, -9.3, .7, .7), (-9.6, 6.5, -9.3, .7, .7), (-5, 7.3, -9.3, .7, .7),
                      (0, 7.1, -9.3, .7, .7), (.7, 6.9, -9.3, .7, .7)], 5., 5., 20)
    m.hull('Rubber', [(5.3, 6.9, -9.3, .7, .7), (6., 7.2, -9.3, .7, .7), (10, 8.1, -9.3, .7, .7),
                      (14, 7.9, -9.3, .7, .7), (16.5, 7., -9.1, .7, .7), (18.8, 5.6, -8.6, .7, .7),
                      (20.3, 3., -8., .7, .7)], 5., 5., 20)
    for x, w in ((-8.4, 6.8), (-5.6, 7.2), (-2.8, 7.2), (6.9, 7.4), (9.5, 7.95), (12.1, 8.), (14.7, 7.6)):
        for s in (-1, 1):
            m.box('Rubber', (x+1, s*w, -9.3), (1.9, 1.1, 1.4), .2, 1)
    return m


# Pieces of one explorer: (pivot, mesh name, offset from the pivot). `{}` is Left or Right.
SUIT = (('Pelvis', 'Hips', (0, 0, 0)), ('Spine', 'Torso', (0, 0, 0)), ('Spine', 'Pack', (0, 0, 0)),
        ('Head', 'Helmet', (0, 0, 0)), ('{}Arm', 'UpperArm', (0, 0, 0)), ('{}Forearm', 'Forearm', (0, 0, 0)),
        ('{}Forearm', 'Hand', (0, 0, -23.6)), ('{}Thigh', 'Thigh', (0, 0, 0)), ('{}Shin', 'Shin', (0, 0, 0)),
        ('{}Foot', 'Boot', (0, 0, 0)))


# --- Stage ------------------------------------------------------------------

def _noise(i, seed):
    """Deterministic value in 0..1; keeps regenerated assets identical between runs."""
    return ((i*7919 + seed*104729 + 12345) * 2654435761 % 4294967296) / 4294967296


def ridge(seed, peaks, width=1500., floor=-40., step=6.):
    """Mesa skyline silhouette: a thin slab in the XZ plane. Peaks are (centre X, half
    width, height, flat top fraction); the tallest one wins at every X."""
    def height(x):
        h = 4.
        for cx, half, top, flat in peaks:
            h = max(h, top * min(1., max(0., 1 - abs(x-cx)/half) / (1-flat)))
        return h
    m = Mesh()
    count = int(width/step)
    xs = [-width/2 + step*i for i in range(count+1)]
    tops = [height(x) * (.93 + .14*_noise(i, seed)) + 2.5*_noise(i//3, seed+1) for i, x in enumerate(xs)]
    m.loft('Paint', [[(x, -1, floor), (x, 1, floor), (x, 1, z), (x, -1, z)] for x, z in zip(xs, tops)])
    return m


def ridge_far():
    return ridge(1, ((-520, 210, 62, .45), (-180, 150, 88, .55), (90, 120, 54, .3), (330, 190, 96, .6),
                     (640, 160, 70, .4)))


def ridge_mid():
    return ridge(2, ((-640, 170, 52, .5), (-330, 140, 34, .35), (-40, 110, 26, .5), (215, 130, 58, .55),
                     (520, 200, 44, .45)))


def ridge_near():
    return ridge(3, ((-560, 130, 22, .4), (-250, 90, 30, .5), (70, 60, 12, .3), (380, 110, 27, .45),
                     (650, 120, 18, .4)), step=4.)


def backdrop():
    """Painted sky flat behind the plateau; its material grades it by world height."""
    m = Mesh()
    m.loft('Paint', [[(x, -1, -40), (x, 1, -40), (x, 1, 240), (x, -1, 240)] for x in (-800, 800)])
    return m


def dome():
    """Environment shell around the whole set: seen by the sky light, and at the frame edges."""
    m = Mesh()
    m.ball('Paint', (0, 0, 0), 5200., 32, 16)
    for mat in m.faces:  # Viewed from inside, so face inward.
        m.faces[mat] = [(a, c, b) for a, b, c in m.faces[mat]]
    return m


def planet():
    """Ringed giant on the sky flat: a shallow disc and a tilted ring, both unlit."""
    m = Mesh()
    m.dome('Paint', (0, 0, 0), (50, 3, 50), seg=48, stacks=10)
    tilt = (sin(radians(-17)), 0, cos(radians(-17)))
    for low, high in ((-.62, -.44), (-.2, -.1), (.08, .3), (.56, .64)):
        m.dome('Band', (0, 0, 0), (50.15, 3.3, 50.15), tilt, low, high, 48, 2)
    m.at(rot=(13, -17, 0)).hoop('Ring', (0, 0, 0), 78, 78, .25, 7.5, 64, 6)
    m.hoop('Ring', (0, 0, 0), 92, 92, .25, 2.6, 64, 6)
    return m.home()


def stars():
    m = Mesh()
    for i in range(90):
        size = .35 + .9*_noise(i, 7)**3
        m.box('Paint', (-760 + 1520*_noise(i, 5), 0, 78 + 150*_noise(i, 6)), (size, .4, size), .1, 1)
    return m


def rock(seed=0):
    """Weathered boulder: a ball pushed around by repeatable noise, sunk into the dust."""
    m = Mesh()
    m.ball('Rock', (0, 0, 0), (1., .8, .62), 12, 7)
    m.points = [(x*(.82+.36*_noise(i, seed)), y*(.82+.36*_noise(i, seed+9)), z*(.8+.4*_noise(i, seed+5)))
                for i, (x, y, z) in enumerate(m.points)]
    return m


def rock_slab():
    return rock(4)


def relay():
    """Field comms relay: tripod, mast, dish and a battery case with status lights."""
    m = Mesh()
    for a in (90, 210, 330):
        foot = (34*cos(radians(a)), 34*sin(radians(a)), 0)
        m.tube('Metal', [foot, (5*cos(radians(a)), 5*sin(radians(a)), 46)], 1.5, seg=8)
        m.cyl('Rubber', foot, (foot[0], foot[1], 1.6), 3.4, seg=10)
    m.cyl('Plate', (0, 0, 40), (0, 0, 104), 2.3, seg=12, bevel=.4)
    m.cyl('Metal', (0, 0, 44), (0, 0, 50), 5., seg=12, bevel=.8)
    m.box('Plate', (0, 9, 56), (15, 9, 12), 1.6)
    m.box('Glow', (0, 13.6, 58.5), (9, .4, 2.2), .15)
    m.box('Lamp', (-4, 13.6, 53.5), (1.6, .4, 1.6), .15)
    m.box('Strap', (4, 13.6, 53.5), (1.6, .4, 1.6), .15)
    m.at((0, 0, 104), (0, -48, -24)).dome('Shell', (0, 0, 0), (25, 25, 9), (0, 0, 1), .15, 1, 26, 5)
    m.dome('Plate', (0, 0, -.6), (26, 26, 8), (0, 0, 1), .05, .2, 26, 2)
    m.cyl('Metal', (0, 0, 8), (0, 0, 21), .7, seg=6)
    m.ball('Lamp', (0, 0, 21.6), 1.7, 10, 5)
    m.home()
    m.cyl('Metal', (0, 0, 104), (0, 0, 128), .6, .35, seg=6)
    m.ball('Signal', (0, 0, 128.6), 1.5, 10, 5)
    return m


def beacon():
    """Survey beacon: staked tripod, pole, caged lamp and a pennant."""
    m = Mesh()
    for a in (30, 150, 270):
        m.tube('Metal', [(17*cos(radians(a)), 17*sin(radians(a)), 0), (2*cos(radians(a)), 2*sin(radians(a)), 30)],
               1., seg=6)
    m.cyl('Plate', (0, 0, 26), (0, 0, 74), 1.5, seg=10, bevel=.3)
    m.cyl('Metal', (0, 0, 28), (0, 0, 33), 3.2, seg=10, bevel=.5)
    m.cyl('Metal', (0, 0, 72), (0, 0, 75), 4.2, seg=12, bevel=.5)
    m.cyl('Glow', (0, 0, 75), (0, 0, 85), 3.2, seg=12)
    for z in (77.5, 82.5):
        m.hoop('Metal', (0, 0, z), 3.5, 3.5, .5, .4, 14, 6)
    m.cyl('Metal', (0, 0, 85), (0, 0, 87.5), 4.2, 2.4, seg=12)
    m.cyl('Metal', (0, 0, 87), (0, 0, 104), .4, seg=6)
    m.loft('Strap', [[(0, -.15, 96), (0, .15, 96), (0, .15, 103.5), (0, -.15, 103.5)],
                     [(13, -.15, 98.6), (13, .15, 98.6), (13, .15, 100.9), (13, -.15, 100.9)]])
    return m


def crate():
    """Sample crate with a banded lid, latches, grips and a smaller case stacked on top."""
    m = Mesh()
    m.box('Plate', (0, 0, 14), (48, 34, 28), 2.5)
    m.box('Shell', (0, 0, 25.5), (49.2, 35.2, 6.), 2.5)
    for x in (-15, 15):
        m.box('Strap', (x, 0, 14), (4.5, 35., 28.6), 1.2)
        m.box('Metal', (x, 17.6, 21.5), (3., 1.2, 4.6), .4)
    m.tube('Metal', spline([(-7, 17.4, 11), (-7, 20, 11), (7, 20, 11), (7, 17.4, 11)], 4), .7, seg=6)
    m.at((6, -3, 28.5), (0, 0, 18)).box('Shell', (0, 0, 7), (26, 19, 14), 2.)
    m.box('Plate', (0, 0, 11.6), (26.8, 19.8, 3.4), 2.)
    m.box('Glow', (0, 9.7, 6), (7, .5, 1.6), .2)
    return m.home()


# Set dressing: (mesh, position, yaw in degrees, scale). Lit props stand on the dust at Z = -6.
STAGE = (('Relay', (6, -640, -6), 0, 1.), ('Beacon', (-268, -560, -6), 20, 1.), ('Beacon', (262, -760, -6), 70, 1.),
         ('Crate', (232, -470, -6), -14, 1.), ('Rock', (-196, -470, -4), 0, 26.), ('Rock', (-96, -820, -4), 140, 40.),
         ('RockSlab', (118, -560, -3), 60, 20.), ('RockSlab', (-300, -820, -4), 200, 34.),
         ('Rock', (310, -610, -4), 250, 17.), ('RockSlab', (150, -900, -4), 20, 46.), ('Rock', (-20, -440, -5), 80, 9.),
         ('Rock', (-330, -630, -5), 310, 12.), ('RidgeNear', (0, -1045, -6), 0, 1.), ('RidgeMid', (0, -1090, -6), 0, 1.),
         ('RidgeFar', (0, -1135, -6), 0, 1.), ('Planet', (14, -1160, 66), 0, 1.), ('Stars', (0, -1172, 0), 0, 1.),
         ('Backdrop', (0, -1180, 0), 0, 1.), ('Dome', (0, 0, 0), 0, 1.))
STAGE_MESHES = dict(Relay=relay, Beacon=beacon, Crate=crate, Rock=rock, RockSlab=rock_slab, RidgeNear=ridge_near,
                    RidgeMid=ridge_mid, RidgeFar=ridge_far, Planet=planet, Stars=stars, Backdrop=backdrop, Dome=dome)
SUIT_MESHES = dict(Hips=hips, Torso=torso, Pack=pack, Helmet=helmet, UpperArm=upper_arm, Forearm=forearm,
                   Hand=hand, Thigh=thigh, Shin=shin, Boot=boot)
