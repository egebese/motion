"""Section lofts, rolled edges, embossing and skin assembly. Dimensions in mm."""
from collections import defaultdict
from math import cos, sin, pi, tau, copysign
from mathutils import Vector
import bpy

X, Y, Z = Vector((1,0,0)), Vector((0,1,0)), Vector((0,0,1))
GOLD, LIP, RUBBER, INK, ALLOY, WHITE, SIGNAL, CLOTH, BIND = range(9)
SWATCHES = (
    ('Impact urethane', 'edaa32', .37, 0), ('Edge resin', 'b76819', .42, 0),
    ('EPDM', '171a20', .65, 0), ('Graphite', '323840', .33, .45),
    ('Blasted steel', 'a4acb1', .35, .9), ('Ivory', 'f7f2db', .44, 0),
    ('Vermilion', 'f34b23', .4, 0), ('Ballistic twill', '444d56', .84, 0),
    ('Binding', '68737a', .72, 0),
)


def palette():
    result = []
    for name, hexcode, rough, metal in SWATCHES:
        mat = bpy.data.materials.new(name)
        rgba = tuple(((v/255+.055)/1.055)**2.4 for v in bytes.fromhex(hexcode)) + (1.,)
        mat.diffuse_color, mat.roughness, mat.metallic = rgba, rough, metal
        mat.use_nodes = True
        p = mat.node_tree.nodes.get('Principled BSDF')
        for socket, val in [('Base Color',rgba), ('Roughness',rough), ('Metallic',metal)]:
            p.inputs[socket].default_value = val
        result.append(mat)
    return result


def orient(axis, ref=X):
    n = Vector(axis).normalized()
    if abs(n.dot(ref)) > .97:
        ref = Y if abs(n.y) < .97 else X
    v = n.cross(ref).normalized()
    return v.cross(n), v, n


def sp(x, power):
    return copysign(abs(x)**power, x)


def interpolate(rows, value):
    for a,b in zip(rows, rows[1:]):
        if b[0] >= value:
            t = max(0, (value-a[0])/(b[0]-a[0]))
            return tuple(x + t*(y-x) for x,y in zip(a[1:], b[1:]))
    return rows[-1][1:]


def mix(a, b, t):
    return a if t<=0 else b if t>=1 else ((a, 1-t), (b, t))


class Shell:
    def __init__(self, name):
        self.name = name
        self.points, self.faces, self.shades = [], [], []
        self.weights = defaultdict(list)
        self.bind = None

    def point(self, p):
        index = len(self.points)
        self.points.append(p*.001)
        w = self.bind(p) if callable(self.bind) else self.bind
        if isinstance(w, str):
            self.weights[w, 1].append(index)
        else:
            for name, influence in w:
                self.weights[name, influence].append(index)
        return index

    def face(self, ids, mat, smooth=False):
        self.faces.append(ids)
        self.shades.append((mat, smooth))

    def loft(self, loops, mat, smooth=True, caps=True, closed=True):
        prev = None
        for i, loop in enumerate(loops):
            ids = [self.point(p) for p in loop]
            if i==0 and caps:
                self.face(ids[::-1], mat)
            if prev:
                for j in range(len(ids) if closed else len(ids)-1):
                    k = (j+1)%len(ids)
                    self.face((prev[j],prev[k],ids[k],ids[j]), mat, smooth)
            prev = ids
        if caps:
            self.face(ids, mat)

    def profile(self, mat, origin, axis, rows, n=24, power=1, ref=X, warp=None, smooth=True):
        """Rows: station, horizontal radius, depth radius, horizontal shift, depth shift."""
        u,v,w = orient(axis, ref)
        o = Vector(origin)
        angles = [(sp(cos(t*tau/n),power), sp(sin(t*tau/n),power)) for t in range(n)]
        rings = []
        for row in rows:
            d, a = row[:2]
            b = row[2] if len(row)>2 else a
            center = o + w*d
            if len(row)>3: center += u*row[3] + v*row[4]
            ring = [center + u*(a*x) + v*(b*y) for x,y in angles]
            if warp: ring = [warp(p) for p in ring]
            rings.append(ring)
        self.loft(rings, mat, smooth)

    def disc(self, mat, origin, axis, r, depth, bevel=0, n=24):
        b=min(depth*.48, bevel)
        rows = [(0,r-b),(b,r),(depth-b,r),(depth,r-b)] if b else [(0,r),(depth,r)]
        self.profile(mat,origin,axis,rows,n,smooth=n>8)

    def pod(self, mat, p, a, b, c, axis=Z, ref=X, n=24, power=1, steps=10):
        rows = []
        for i in range(steps+1):
            t = (i/steps-.5)*3.02
            rows.append((sp(sin(t),power)*c, sp(cos(t),power)*a, sp(cos(t),power)*b))
        self.profile(mat,p,axis,rows,n,power,ref)

    def box(self, mat, p, axis, ref, width, height, depth, radius=2, bevel=1):
        u,v,w = orient(axis,ref)
        r = min(width*.48,height*.48,radius)
        b = min(bevel,depth*.45,r*.8)
        rings = []
        layers = [(-depth*.5,b),(-depth*.5+b,0),(depth*.5-b,0),(depth*.5,b)] if b else [(-depth*.5,0),(depth*.5,0)]
        for z, inset in layers:
            ring = []
            for q,(sx,sy) in enumerate(((1,1),(-1,1),(-1,-1),(1,-1))):
                for step in (0,1,2):
                    t=(q+step*.5)*pi*.5
                    ring.append(Vector(p)+w*z + u*(sx*(width*.5-r)+(r-inset)*cos(t)) + v*(sy*(height*.5-r)+(r-inset)*sin(t)))
            rings.append(ring)
        self.loft(rings,mat,False)

    def pipe(self, mat, path, r, n=6, closed=False):
        pts = list(map(Vector,path))
        u = min((X,Y,Z),key=lambda d:abs((pts[1]-pts[0]).dot(d)))
        loops = []
        for i, p in enumerate(pts):
            tangent = pts[(i+1)%len(pts) if closed else min(i+1,len(pts)-1)] - pts[i-1 if closed else max(i-1,0)]
            u,v,_ = orient(tangent,u)
            loops.append([p + u*(r*cos(j*tau/n)) + v*(r*sin(j*tau/n)) for j in range(n)])
        if closed: loops.append(loops[0])
        self.loft(loops,mat,caps=not closed)

    def decal(self, mat, p, normal, ref, text, height, warp=None):
        u,v,_ = orient(normal,ref)
        font = bpy.data.curves.new('Stamp',type='FONT')
        font.body = text
        font.resolution_u = 3
        obj = bpy.data.objects.new('Stamp', font)
        bpy.context.collection.objects.link(obj)
        deps = bpy.context.evaluated_depsgraph_get()
        ev = obj.evaluated_get(deps)
        geo = ev.to_mesh()
        pts = [vertex.co for vertex in geo.vertices]
        xmin,xmax = min(pt.x for pt in pts),max(pt.x for pt in pts)
        ymin,ymax = min(pt.y for pt in pts),max(pt.y for pt in pts)
        scale = height/(ymax-ymin)
        indices = []
        for pt in pts:
            pos = Vector(p) + u*((pt.x-(xmin+xmax)*.5)*scale) + v*((pt.y-(ymin+ymax)*.5)*scale)
            indices.append(self.point(warp(pos) if warp else pos))
        for poly in geo.polygons:
            self.face(tuple(indices[j] for j in poly.vertices),mat)
        ev.to_mesh_clear()
        bpy.data.objects.remove(obj,do_unlink=True)
        bpy.data.curves.remove(font)

    def attach(self, rig, materials):
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata(self.points, [], self.faces)
        used = sorted(set(mat for mat,_ in self.shades))
        for mat in used: mesh.materials.append(materials[mat])
        for polygon, (mat,smooth) in zip(mesh.polygons,self.shades):
            polygon.material_index = used.index(mat)
            polygon.use_smooth = smooth
        obj = bpy.data.objects.new(self.name,mesh)
        bpy.context.collection.objects.link(obj)
        for (bone, weight), ids in self.weights.items():
            assert bone in rig.data.bones
            group = obj.vertex_groups.get(bone) or obj.vertex_groups.new(name=bone)
            group.add(ids,weight,'REPLACE')
        obj.parent = rig
        obj.modifiers.new('Gauge', 'ARMATURE').object = rig
        tris = sum(len(f)-2 for f in self.faces)
        print(f'{obj.name}: {tris} triangles; {len(used)} materials')
        return tris, len(used)


def bolt(m,p,axis,r=3):
    p = Vector(p)
    m.disc(RUBBER,p-axis*.6,axis,r*1.25,1.1,n=12)
    m.disc(ALLOY,p,axis,r,1.1,.42,12)
    m.disc(INK,p+axis,axis,r*.53,.22,n=6)


def target(m,p,axis,r,ref=X):
    """Clocked fiducial on raised elastomer shoe."""
    u,v,w = orient(axis,ref)
    p = Vector(p)
    m.disc(RUBBER,p-w*5,w,r*1.12,6,1,32)
    m.disc(WHITE,p+w*.85,w,r,1,.42,40)
    p = p+w*1.95
    for s in (-1,1):
        loop = [m.point(p)]
        for i in range(11):
            t = pi*i/20
            loop.append(m.point(p + (u*cos(t)+v*sin(t))*(s*(r-.55))))
        m.face(loop,RUBBER)
