"""Bake Motion Ground onto a new action on the active GAUGE armature (Blender 5.2)."""

import ctypes as C
from dataclasses import dataclass
from itertools import combinations
import json
from math import dist, hypot, isfinite
import os
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

bl_info = {
    'name': 'Motion Ground · GAUGE', 'version': (1, 0, 0), 'blender': (5, 2, 0),
    'category': 'Animation', 'location': 'F3 > Motion Ground: Bake GAUGE Contacts',
}

SIDES = ('.L', '.R')
LINKS = ('Thigh', 'Shin', 'Foot')
REPORT_KEY = 'motion_ground_report'


def solve(library, frames, chains, looped, blend, max_root, max_limb, samples, *,
          detect_hz=None, floor=0., pivots=None, preserve_roll=False, velocity_delta=None, path_delta=None, pivot_offset=None):
    """Send the 17 input fields of each frame-major row; return detached fields 17..31."""
    path = Path(library)
    if not path.is_absolute():
        raise ValueError('Specify an absolute Motion Ground library path or set MG_LIB')
    if not (2 <= frames <= 8192 and 1 <= chains <= 8):
        raise ValueError('Invalid Motion Ground dimensions')
    lib = C.CDLL(str(path))
    uint = C.c_uint32
    lib.mg_version.argtypes, lib.mg_version.restype = (), uint
    if lib.mg_version() != 1:
        raise ValueError('Expected Motion Ground ABI 1')
    lib.mg_buffer.argtypes, lib.mg_buffer.restype = (uint, uint), C.c_void_p
    lib.mg_solve.argtypes = (uint, uint, uint, uint, uint, C.c_double, C.c_double)
    lib.mg_solve.restype = uint
    address = lib.mg_buffer(frames, chains)
    if not address:
        raise RuntimeError('mg_buffer failed')
    slab = ((C.c_double * 32) * (frames * chains)).from_address(address)
    for row, sample in zip(slab, samples, strict=True):
        row[:17] = sample
    if detect_hz is not None:
        lib.mg_detect.argtypes = (uint, uint, uint, C.c_double, C.c_double)
        lib.mg_detect.restype = uint
        status = lib.mg_detect(frames, chains, looped, detect_hz, floor)
        if status:
            raise RuntimeError(f'mg_detect failed with ABI status {status}')
        if pivots is not None:
            pivots.extend(int(row[17]) for row in slab)
    if preserve_roll or velocity_delta is not None or path_delta is not None or pivot_offset is not None:
        if pivot_offset is not None and (velocity_delta is not None or path_delta is not None):
            raise ValueError('Expected pivot_offset without other travel hints')
        if detect_hz is None or (looped and velocity_delta is None and path_delta is None):
            raise ValueError('Roll repair needs detect_hz and an explicit change on loops')
        flags = 8 if velocity_delta is None else (3 if looped else 1)
        if path_delta is not None:
            if velocity_delta is not None or len(path_delta) != 2 * frames:
                raise ValueError('Expected one XZ displacement per frame and no velocity_delta')
            flags = 6 if looped else 4
            for f in range(frames):
                slab[f * chains][18] = path_delta[2*f]
                slab[f * chains][19] = path_delta[2*f+1]
        vx, vz = (0., 0.) if velocity_delta is None else velocity_delta
        if pivot_offset is not None:
            flags, vx = 16, pivot_offset
        lib.mg_solve_walk.argtypes = (uint,) * 5 + (C.c_double,) * 5
        lib.mg_solve_walk.restype = uint
        code = lib.mg_solve_walk(frames, chains, flags, 1, blend, max_root, max_limb, detect_hz, vx, vz)
        if code == 5:
            raise ValueError('Insufficient walk evidence; keep the original take')
    else:
        code = lib.mg_solve(frames, chains, looped, 1, blend, max_root, max_limb)
    if code:
        raise RuntimeError(f'Motion Ground solve failed with ABI status {code}')
    output = [row[17:] for row in slab]
    if not all(isfinite(x) for row in output for x in row):
        raise RuntimeError('Nonfinite Motion Ground output')
    return output


def blender(point):
    return Vector((point[0], -point[2], point[1]))


@dataclass(frozen=True)
class Leg:
    hip: tuple
    knee: tuple
    ankle: tuple
    heel: tuple
    ball: tuple
    rotations: tuple

    def sample(self, phase, pivot, stance):
        marker = self.heel if phase < pivot else self.ball
        previous = self.heel if phase == pivot else marker
        return (*self.hip, *self.knee, *self.ankle, *marker, phase <= stance, *previous, 0.)


@dataclass(frozen=True)
class Pose:
    root: tuple
    pelvis: object
    legs: tuple


def read_take(context, rig, period, stride):
    """Raw: add gameplay travel. Baked: pass zero; travel is already keyed on Root."""
    graph = context.evaluated_depsgraph_get()
    take = []
    for f in range(period + 1):
        context.scene.frame_set(f)
        bones = rig.evaluated_get(graph).pose.bones
        travel = stride * f / period

        def point(name):
            x, y, z = bones[name].head
            return x, z, travel - y

        def rotation(name):
            return bones[name].matrix.to_quaternion()

        legs = tuple(Leg(*(point(name + side) for name in (*LINKS, 'Heel', 'Ball')),
                         tuple(rotation(name + side) for name in LINKS)) for side in SIDES)
        take.append(Pose(point('Root'), rotation('Pelvis'), legs))
    return take


def detected_spans(period, k, pivots):
    # Score the material point selected on each edge. Split a rollover,
    # including the common endpoint in both adjacent spans.
    at = lambda f: pivots[(f % period) * 2 + k]
    start = next((f for f in range(period) if at(f) != at(f - 1)), 0)
    i = start
    while i < start + period:
        key, first = at(i), i
        i += 1
        while i < start + period and at(i) == key:
            i += 1
        if key:
            end = i if at(i) else i - 1
            if end > first:
                yield ('', 'heel', 'ball', 'flat')[key], first, end


def measure(take, stride, stance, pivot, pivots=None):
    """Measure planar diameters on the two physical markers, not on IK targets."""
    period = len(take) - 1
    spans = []
    for k, side in enumerate(SIDES):
        strike = k * (period // 2)
        spans_to_score = (detected_spans(period, k, pivots) if pivots is not None else
                          (('heel', strike, strike + pivot), ('ball', strike + pivot, strike + stance)))
        for marker, start, end in spans_to_score:
            points = []
            for f in range(start, end + 1):
                cycle, i = divmod(f, period)
                # Both distinct FK evaluations at the seam must agree after unwrapping.
                indices = ((period, cycle - 1), (0, cycle)) if i == 0 else ((i, cycle),)
                for index, lap in indices:
                    leg = take[index].legs[k]
                    if marker == 'flat':
                        x, y, z = ((a + b) / 2 for a, b in zip(leg.heel, leg.ball))
                    else:
                        x, y, z = getattr(leg, marker)
                    points.append((x, y, z + lap * stride))
            diameter = max(hypot(a[0] - b[0], a[2] - b[2]) for a, b in combinations(points, 2))
            spans.append({'marker': marker.title() + side, 'start': start, 'end': end,
                          'samples': len(points), 'slideMm': 1000 * diameter,
                          'heightMm': 1000 * max(abs(p[1]) for p in points)})
    if not spans:
        raise ValueError('No sustained floor contact detected. Check the rig, speed and floor.')
    return {'spans': spans, 'slideMm': max(s['slideMm'] for s in spans),
            'heightMm': max(s['heightMm'] for s in spans)}


def bake_keys(rig, raw, solved):
    bones = rig.pose.bones
    root = bones['Root']
    root_inverse = root.bone.matrix_local.inverted()
    # With GAUGE's unscaled, rotation-inheriting bones, this converts a posed
    # parent-relative rotation to a local channel, including both bind rolls.
    inverse_bind = {}
    for side in SIDES:
        for name in LINKS:
            b = bones[name + side].bone
            inverse_bind[b.name] = b.matrix_local.to_quaternion().inverted() @ b.parent.matrix_local.to_quaternion()
    previous = {}
    for f, pose in enumerate(raw):
        root.location = root_inverse @ (blender(pose.root) + blender(solved[2*f]))
        root.keyframe_insert('location', frame=f, group=root.name)
        for k, side in enumerate(SIDES):
            leg = pose.legs[k]
            row = solved[2*f + k]
            hip = blender(leg.hip) + blender(row)
            knee, ankle = blender(row[3:6]), blender(row[6:9])
            upper = (blender(leg.knee) - blender(leg.hip)).rotation_difference(knee - hip)
            lower = (blender(leg.ankle) - blender(leg.knee)).rotation_difference(ankle - knee)
            # Restore the original world foot orientation. Toe articulation is
            # inherited unmodified from the source action, including at release.
            targets = (upper @ leg.rotations[0], lower @ leg.rotations[1], leg.rotations[2])
            parent = pose.pelvis
            for name, target in zip(LINKS, targets):
                bone = bones[name + side]
                q = inverse_bind[bone.name] @ parent.inverted() @ target
                q.normalize()
                if bone.name in previous and previous[bone.name].dot(q) < 0:
                    q.negate()
                previous[bone.name] = q
                bone.rotation_quaternion = q
                bone.keyframe_insert('rotation_quaternion', frame=f, group=bone.name)
                parent = target
    data = rig.animation_data
    curves = data.action.layers[0].strips[0].channelbag(data.action_slot).fcurves
    # GAUGE's original channels are linear already; only Root is new.
    path = root.path_from_id('location')
    for curve in curves:
        if curve.data_path == path:
            for key in curve.keyframe_points:
                key.interpolation = 'LINEAR'
            curve.update()


def readback_errors(raw, baked, solved):
    fk = length = marker = 0.
    for f, (before, after) in enumerate(zip(raw, baked, strict=True)):
        for k, (a, b) in enumerate(zip(before.legs, after.legs)):
            row = solved[2*f + k]
            root = tuple(x + dx for x, dx in zip(before.root, row))
            hip = tuple(x + dx for x, dx in zip(a.hip, row))
            fk = max(fk, dist(after.root, root), dist(b.hip, hip), dist(b.knee, row[3:6]),
                     dist(b.ankle, row[6:9]))
            length = max(length, abs(dist(a.hip, a.knee) - dist(b.hip, b.knee)),
                         abs(dist(a.knee, a.ankle) - dist(b.knee, b.ankle)))
            for p, q in ((a.heel, b.heel), (a.ball, b.ball)):
                expected = tuple(x - y + z for x, y, z in zip(p, a.ankle, b.ankle))
                marker = max(marker, dist(q, expected))
    return {'jointErrorMm': 1000 * fk, 'lengthChangeMm': 1000 * length,
            'markerOffsetErrorMm': 1000 * marker}


def bake(context, library, speed, stance=0, pivot=0, blend=6, max_root=.06, max_limb=.20):
    rig, scene = context.active_object, context.scene
    data = rig.animation_data
    source = data.action if data else None
    if not source or REPORT_KEY in source or len(source.slots) != 1:
        raise ValueError('Select an original GAUGE in-place gait action')
    first, last = source.frame_range
    period = int(last)
    automatic = stance == 0
    pivot = 0 if automatic else (pivot or (stance + 1) // 2)
    if first != 0 or period != last or period < 1 or period > 8191:
        raise ValueError('Expected an in-place 0..N cycle of up to 8192 samples')
    if not automatic and (period % 2 or not 0 < pivot < stance < period):
        raise ValueError('Expected an even cycle and 0 < pivot < stance < N in manual mode')
    if rig.matrix_world != Matrix.Identity(4) or rig.data.pose_position != 'POSE':
        raise ValueError('Use the GAUGE rest object transform in Pose Position')
    fps = scene.render.fps / scene.render.fps_base
    stride = speed * period / fps
    frame = scene.frame_current
    action = None
    success = False
    try:
        raw = read_take(context, rig, period, stride)
        if any(dist(p.root, (0., 0., stride * f / period)) > 1e-6 for f, p in enumerate(raw)):
            raise ValueError('Expected an in-place gait; reset the Root location first')
        pivots = [] if automatic else None
        if automatic:
            samples = ((*leg.hip, *leg.knee, *leg.ankle, *leg.heel, 0., *leg.ball, 0.)
                       for pose in raw for leg in pose.legs)
        else:
            samples = (leg.sample((f - k * (period // 2)) % period, pivot, stance)
                       for f, pose in enumerate(raw) for k, leg in enumerate(pose.legs))
        output = solve(library, len(raw), 2, 1, blend, max_root, max_limb, samples,
                       detect_hz=fps if automatic else None, pivots=pivots)
        before = measure(raw, stride, stance, pivot, pivots)
        action = source.copy()
        mode = 'Ground Auto' if automatic else 'Ground'
        action.name = f'{source.name} · {mode} {speed:.3f} m/s'
        action.use_fake_user = True
        data.action = action
        data.action_slot = action.slots[0]
        bake_keys(rig, raw, output)
        baked = read_take(context, rig, period, 0.)
        report = {'source': source.name, 'action': action.name, 'speed': speed,
                  'fps': fps, 'frames': len(raw), 'stride': stride, 'stance': stance,
                  'pivot': pivot, 'blend': blend, 'maxRoot': max_root, 'maxLimb': max_limb,
                  'clampedRows': sum(row[14] == 1 for row in output),
                  'automatic': automatic, 'raw': before,
                  'baked': measure(baked, stride, stance, pivot, pivots),
                  **readback_errors(raw, baked, output)}
        action[REPORT_KEY] = json.dumps(report, allow_nan=False)
        if not source.users:
            source.use_fake_user = True
        scene.frame_start, scene.frame_end = 0, period
        scene.frame_set(0)
        success = True
        return report
    finally:
        if not success:
            if action is not None:
                data.action = source
                rig.pose.bones['Root'].location.zero()
                bpy.data.actions.remove(action)
            scene.frame_set(frame)


class OBJECT_OT_motion_ground(bpy.types.Operator):
    """Measure heel/ball contacts and bake travel and two-link correction on a copy"""
    bl_idname = 'object.motion_ground'
    bl_label = 'Motion Ground: Bake GAUGE Contacts'
    bl_options = {'REGISTER', 'UNDO'}

    library: bpy.props.StringProperty(name='Native library', subtype='FILE_PATH')
    speed: bpy.props.FloatProperty(name='Speed (m/s)', default=.68, min=0., precision=3)
    stance: bpy.props.IntProperty(name='Last loaded phase (0 = automatic)', default=0, min=0)
    pivot: bpy.props.IntProperty(name='Manual handoff (0 = midpoint)', default=0, min=0)
    blend: bpy.props.IntProperty(name='Blend frames', default=6, min=0, max=120)
    max_root: bpy.props.FloatProperty(name='Root limit (m)', default=.06, min=0., max=1., precision=3)
    max_limb: bpy.props.FloatProperty(name='Limb limit (m)', default=.20, min=0., max=2., precision=3)

    @classmethod
    def poll(cls, context):
        obj = context.active_object
        return obj is not None and obj.type == 'ARMATURE' and context.mode in {'OBJECT', 'POSE'}

    def invoke(self, context, event):
        if not self.library:
            self.library = os.getenv('MG_LIB', '')
        return context.window_manager.invoke_props_dialog(self)

    def execute(self, context):
        try:
            result = bake(context, self.library or os.getenv('MG_LIB', ''), self.speed,
                          self.stance, self.pivot, self.blend, self.max_root, self.max_limb)
        except (ValueError, KeyError, OSError, RuntimeError) as error:
            self.report({'ERROR'}, str(error))
            return {'CANCELLED'}
        self.report({'INFO'}, f"{result['action']}: {result['raw']['slideMm']:.3f} → "
                              f"{result['baked']['slideMm']:.3f} mm (evaluated FK)")
        return {'FINISHED'}


def menu_item(self, context):
    self.layout.operator(OBJECT_OT_motion_ground.bl_idname)


def register():
    bpy.utils.register_class(OBJECT_OT_motion_ground)
    bpy.types.VIEW3D_MT_object.append(menu_item)


def unregister():
    bpy.types.VIEW3D_MT_object.remove(menu_item)
    bpy.utils.unregister_class(OBJECT_OT_motion_ground)


if __name__ == '__main__':
    register()
