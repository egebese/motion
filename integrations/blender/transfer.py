"""Study 03 → editable Blender clip → glTF → measured Blender import."""

import hashlib
import json
from math import atan2, cos, degrees, dist, hypot, isfinite, sin, tau
from pathlib import Path
import sys

import bpy
from mathutils import Matrix, Quaternion, Vector


FPS, COUNT = 60, 121
SIDES = {'rear': 0.1, 'front': -0.1}  # Blender lateral Y, not wire Z
FORWARD, LEFT, UP = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))
LIMITS = {'endpointMm': 1, 'orientationDeg': 0.1, 'skinMm': 1, 'clockFrames': 0.0001}


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def unique_fields(pairs):
    obj = dict(pairs)
    require(len(obj) == len(pairs), 'Duplicate JSON field')
    return obj


def finite_number(token):
    value = float(token)
    require(isfinite(value), f'Non-finite number: {token}')
    return value


def point(value, label):
    require(isinstance(value, list) and len(value) == 3 and
            all(type(n) in (float, int) and -3 <= n <= 3 for n in value), f'Invalid {label}')
    x, y, z = value
    return Vector((x, -z, y))


def read_trace(raw):
    data = json.loads(raw, object_pairs_hook=unique_fields, parse_float=finite_number,
                      parse_constant=finite_number)
    require(isinstance(data, dict) and data.get('format') == 'motion.trace/1', 'Unknown trace')
    require(data.get('status') == 'ok' and 'diagnosis' in data and data['diagnosis'] is None,
            f"Not a successful trace: {data.get('status')} {data.get('diagnosis')}")
    require(data.get('units') == 'm' and data.get('basis') == 'X-forward Y-up Z-right',
            'Expected world metres, X-forward Y-up Z-right')
    frames, rig, program = data.get('frames'), data.get('rig'), data.get('program')
    require(data.get('fps') == FPS and isinstance(frames, list) and len(frames) == COUNT,
            'Expected 121 samples at 60 Hz')
    require(isinstance(rig, dict) and isinstance(rig.get('name'), str) and rig['name'].strip()
            and all(type(rig.get(k)) in (int, float) and .25 <= rig[k] <= .7
                    for k in ('thigh', 'shin')), 'Invalid rig')
    require(isinstance(program, dict) and type(program.get('stride')) in (int, float)
            and .25 <= program['stride'] <= .85 and type(program.get('rise')) in (int, float)
            and 0 <= program['rise'] <= .36, 'Invalid support program')
    selected, bodies = program.get('rig'), program.get('bodies')
    require(type(selected) is int and 0 <= selected < 3 and isinstance(bodies, list)
            and len(bodies) == 3 and bodies[selected] == rig, 'Trace rig differs from selected body')
    anchors = {'rear': (0, .1, 0), 'front': (program['stride'], -.1, program['rise'])}
    poses = []
    for i, frame in enumerate(frames):
        require(isinstance(frame, dict) and type(frame.get('index')) is int and frame['index'] == i
                and frame.get('contacts') == ['rear', 'front'], f'Bad clock or contacts at {i}')
        pelvis = point(frame.get('hip'), f'{i} hip')
        require(abs(pelvis.y) < 1e-6, f'Non-planar pelvis at {i}')
        pose = {'pelvis': (pelvis, pelvis + UP * .1)}
        for side, lateral in SIDES.items():
            leg = frame.get(side)
            require(isinstance(leg, dict), f'Missing {side} at {i}')
            hip, knee, ankle = (point(leg.get(k), f'{i} {side} {k}') for k in ('hip', 'knee', 'ankle'))
            require(dist(hip, (pelvis.x, lateral, pelvis.z)) < 1e-6 and abs(knee.y - lateral) < 1e-6
                    and dist(ankle, anchors[side]) < 1e-6, f'Bad {side} plane or anchor at {i}')
            require(abs(dist(hip, knee) - rig['thigh']) < 1e-6 and
                    abs(dist(knee, ankle) - rig['shin']) < 1e-6, f'Bad {side} length at {i}')
            pose[side + '.thigh'] = hip, knee
            pose[side + '.shin'] = knee, ankle
            pose[side + '.foot'] = ankle, ankle + FORWARD * .1
        poses.append(pose)
    return rig, poses


def empty_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = 'METRIC'
    scene.unit_settings.scale_length = 1
    scene.render.fps, scene.render.fps_base = FPS, 1
    scene.frame_start, scene.frame_end = 0, COUNT - 1
    scene.frame_set(0)
    return scene


def link(name, data):
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def skeleton(rig):
    arm = link('Motion', bpy.data.armatures.new('Double support'))
    arm.data.display_type = 'STICK'
    bpy.context.view_layer.objects.active = arm
    arm.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')

    def bone(name, head, tail, parent=None, connected=False):
        b = arm.data.edit_bones.new(name)
        b.head, b.tail, b.parent = head, tail, parent
        b.use_connect = connected
        b.align_roll(LEFT)  # Local +Z is the common hinge, +Y points down the link.
        return b

    length = rig['thigh'] + rig['shin']
    root = bone('pelvis', (0, 0, length), (0, 0, length + .1))
    for side, y in SIDES.items():
        thigh = bone(side + '.thigh', (0, y, length), (0, y, rig['shin']), root)
        shin = bone(side + '.shin', thigh.tail, (0, y, 0), thigh, True)
        bone(side + '.foot', shin.tail, (.1, y, 0), shin, True)
    bpy.ops.object.mode_set(mode='OBJECT')
    return arm


def curves(arm):
    anim = arm.animation_data
    require(anim and anim.action and anim.action_slot, 'Missing active armature action')
    return anim.action.layers[0].strips[0].channelbag(anim.action_slot).fcurves


def animate(arm, poses):
    bones = arm.pose.bones
    root = bones['pelvis']
    for b in bones:
        b.rotation_mode = 'QUATERNION'
    to_local = root.bone.matrix_local.inverted()
    for i, pose in enumerate(poses):
        root.location = to_local @ pose['pelvis'][0]
        root.keyframe_insert('location', frame=i, group=root.name)
        for side in SIDES:
            parent_pitch = 0
            for role in ('thigh', 'shin', 'foot'):
                b = bones[side + '.' + role]
                start, end = pose[b.name]
                delta = end - start
                # The shoe stays level. Both links are vertical in the bind pose.
                pitch = 0 if role == 'foot' else atan2(-delta.x, -delta.z)
                q = Quaternion((0, 0, 1), pitch - parent_pitch)
                if q.dot(b.rotation_quaternion) < 0:
                    q.negate()
                b.rotation_quaternion = q
                b.keyframe_insert('rotation_quaternion', frame=i, group=b.name)
                parent_pitch = pitch
    arm.animation_data.action.name = 'Weight shift · 60 Hz'
    for curve in curves(arm):
        for key in curve.keyframe_points:
            key.interpolation = 'LINEAR'
        curve.update()


def material(name, color):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1)
    shader = mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = mat.diffuse_color
    shader.inputs['Roughness'].default_value = .42
    return mat


class Modules:
    """Closed tapered shells in bind space. Each rigid part belongs to one bone."""

    def __init__(self):
        self.vertices, self.faces, self.colors, self.groups = [], [], [], {}

    def shell(self, bone, color, center, radii, height, *, axle=False, corners=20):
        first = len(self.vertices)
        face_start = len(self.faces)
        rx, ry = radii
        # Chamfered ends; square sections use four corners on the diagonals.
        for level, scale in ((-.5, .76), (-.38, 1), (.31, 1), (.5, .82)):
            indices = []
            for i in range(corners):
                angle = tau * (i + .5) / corners
                x, y, z = rx * scale * cos(angle), ry * scale * sin(angle), height * level
                indices.append(len(self.vertices))
                self.vertices.append(Vector(center) + Vector((x, z, -y) if axle else (x, y, z)))
            if level == -.5:
                self.faces.append(indices[::-1])
            else:
                for i, v in enumerate(indices):
                    u = indices[i - 1]
                    self.faces.append((u - corners, v - corners, v, u))
        self.faces.append(indices)
        self.colors.extend([color] * (len(self.faces) - face_start))
        if bone:
            self.groups.setdefault(bone, []).extend(range(first, len(self.vertices)))

    def finish(self, name, materials, arm=None):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.vertices, [], self.faces)
        require(not mesh.validate(), f'Invalid geometry: {name}')
        for mat in materials:
            mesh.materials.append(mat)
        mesh.polygons.foreach_set('material_index', self.colors)
        mesh.update()
        obj = link(name, mesh)
        if arm:
            for bone, indices in self.groups.items():
                obj.vertex_groups.new(name=bone).add(indices, 1.0, 'REPLACE')
            obj.parent = arm
            obj.modifiers.new('Rigid modules', 'ARMATURE').object = arm
        return obj


def shin_clearance(poses, name, radius):
    # At axial distance s from the ankle the entire circular cross-section
    # clears the plane if s*dz - radius*abs(dx) >= .001*length. Fit one rigid
    # shell to the whole action, without changing any joint or the collider.
    start = .03
    for pose in poses:
        knee, ankle = pose[name]
        link = knee - ankle
        require(link.z > 0, f'{name} below support; cannot fit shell')
        start = max(start, (radius * abs(link.x) + .001 * link.length) / link.z)
    return start


def character(arm, rig, poses):
    mats = [material('Graphite', (.027, .045, .059)), material('Ceramic', (.81, .86, .82)),
            material('Enamel', (.008, .29, .23)), material('Datum', (1, .32, .025)),
            material('Steel', (.32, .43, .46))]
    skin = Modules()
    add = skin.shell
    h = rig['thigh'] + rig['shin']
    # Compact survey mannequin with a fixed torso, shoulder pods and forward visor.
    for color, x, z, rx, ry, height in (
        (2, 0, .025, .107, .166, .13), (0, 0, .14, .074, .1, .16),
        (1, .01, .28, .12, .176, .225), (2, .01, .37, .125, .184, .082),
        (0, .025, .44, .047, .052, .094), (1, .035, .55, .108, .108, .19),
        (0, .083, .56, .092, .106, .084), (3, .173, .56, .005, .029, .011),
    ):
        add('pelvis', color, (x, 0, h + z), (rx, ry), height)
    for side, y in SIDES.items():
        add('pelvis', 0, (0, 2 * y, h + .33), (.056, .055), .092)
        add('pelvis', 2, (0, 2.15 * y, h + .208), (.05, .047), .18)
        add('pelvis', 1, (0, 2.15 * y, h + .047), (.045, .043), .15)
        add('pelvis', 0, (.01, 2.15 * y, h - .046), (.04, .039), .072)
        for role, base, size, color, radius in (
            ('thigh', rig['shin'], rig['thigh'], 2, .069), ('shin', 0, rig['shin'], 1, .054),
        ):
            name = side + '.' + role
            start = shin_clearance(poses, name, radius) if role == 'shin' else .03
            length = size - start - .03
            require(length > 0, f'{name} lacks room for a rigid shell')
            add(name, color, (0, y, base + start + .5 * length), (radius, radius * .9), length)
            add(name, 0, (0, y, base + size), (.052, .052), .135, axle=True)
            add(name, 3, (0, 1.7 * y, base + size), (.024, .024), .012, axle=True)
        foot = side + '.foot'
        add(foot, 0, (.026, y, .021), (.126, .056), .042)
        add(foot, 2, (.008, y, .049), (.095, .052), .044)
        add(foot, 3, (0, 1.53 * y, .028), (.014, .014), .014, axle=True)
        x, _, z = poses[0][foot][0]
        plate = Modules()
        plate.shell(None, 4, (x, y, z - .023), (.264, .135), .046, corners=4)
        for sign in (-1, 1):
            plate.shell(None, 3, (x, y + sign * .069, z + .001), (.006, .025), .002, corners=4)
        plate.finish('Support · ' + side, mats)
    return skin.finish('Surveyor', mats, arm)


def check_skin(mesh, arm, pose, probes):
    require(any(m.type == 'ARMATURE' and m.object == arm for m in mesh.modifiers), 'Unbound skin')
    # Follow the same bind-space vertex through glTF, even when hard edges split.
    authored = not probes
    markers = {}
    for v in mesh.data.vertices:
        weights = [g for g in v.groups if g.weight != 0]
        require(len(weights) == 1 and abs(weights[0].weight - 1) < 1e-6, f'Bad weight at {v.index}')
        name = mesh.vertex_groups[weights[0].group].name
        require(name in pose, f'Unknown deform group: {name}')
        if name in markers:
            continue
        position = mesh.matrix_world @ v.co
        if authored:
            rest = arm.matrix_world @ arm.data.bones[name].matrix_local
            probes[name] = position, rest.inverted() @ position
        original, local = probes[name]
        if dist(position, original) < 1e-6:
            markers[name] = v.index, local
    require(markers.keys() == pose.keys(), 'Missing skin groups')
    return markers


def check_clock(arm, pose):
    expected = set()
    for name in pose:
        prop, components = ('location', 3) if name == 'pelvis' else ('rotation_quaternion', 4)
        path = arm.pose.bones[name].path_from_id(prop)
        expected.update((path, i) for i in range(components))
    worst = 0
    for curve in curves(arm):
        points = curve.keyframe_points
        require(len(points) == COUNT, f'Incomplete sampling: {curve.data_path}')
        expected.discard((curve.data_path, curve.array_index))
        for i, key in enumerate(points):
            error = abs(key.co.x - i)
            require(isfinite(error), 'Non-finite key time')
            worst = max(worst, error)
    require(not expected, f'Missing keyed bones: {expected}')
    return worst


def measure(arm, mesh, poses, probes):
    scene = bpy.context.scene
    require(scene.render.fps / scene.render.fps_base == FPS, 'Wrong playback rate')
    markers = check_skin(mesh, arm, poses[0], probes)
    peaks = {'clockFrames': check_clock(arm, poses[0])}
    samples = []
    for i, pose in enumerate(poses):
        scene.frame_set(i)
        graph = bpy.context.evaluated_depsgraph_get()
        evaluated = arm.evaluated_get(graph)
        skin = mesh.evaluated_get(graph)
        endpoints, angles, surface = {}, {}, {}
        for name, (start, end) in pose.items():
            bone = evaluated.pose.bones[name]
            world = evaluated.matrix_world @ bone.matrix
            endpoints[name + '.head'] = 1000 * dist(world.translation, start)
            # glTF stores joints, not display lengths of terminal bones.
            if name.endswith(('.thigh', '.shin')):
                endpoints[name + '.tail'] = 1000 * dist(evaluated.matrix_world @ bone.tail, end)
            axis = (end - start).normalized()
            basis = Matrix((axis.cross(LEFT), axis, LEFT)).transposed()
            delta = basis.to_quaternion().rotation_difference(world.to_quaternion())
            angles[name] = degrees(2 * atan2(hypot(delta.x, delta.y, delta.z), abs(delta.w)))
            index, local = markers[name]
            actual = skin.matrix_world @ skin.data.vertices[index].co
            surface[name] = 1000 * dist(actual, start + basis @ local)
        errors = {'endpointMm': endpoints, 'orientationDeg': angles, 'skinMm': surface}
        for metric, values in errors.items():
            require(all(map(isfinite, values.values())), f'Invalid {metric} at {i}')
            peaks[metric] = max(peaks.get(metric, 0), max(values.values()))
        samples.append({'index': i, **errors})
    return {'vertices': len(mesh.data.vertices), 'max': peaks, 'samples': samples}


def main():
    split = sys.argv.index('--')
    require(bpy.app.background and '--factory-startup' in sys.argv[:split] and not bpy.data.filepath
            and not bpy.data.is_dirty, 'Run only in a fresh background factory process')
    require(len(sys.argv) == split + 3, 'Expected -- INPUT.json NEW_DIRECTORY')
    source, output = (Path(arg).absolute() for arg in sys.argv[split + 1:])
    raw = source.read_bytes()
    rig, poses = read_trace(raw)
    output.mkdir(mode=0o700, exist_ok=False)
    scene = empty_scene()
    arm = skeleton(rig)
    mesh = character(arm, rig, poses)
    animate(arm, poses)
    probes = {}
    authored = measure(arm, mesh, poses, probes)
    scene.frame_set(0)
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == 'VIEW_3D':
                space = area.spaces.active
                space.shading.color_type = 'MATERIAL'
                view = space.region_3d
                view.view_perspective = 'ORTHO'
                view.view_distance = 2.5
                view.view_location = (.5 * poses[0]['front.foot'][0].x, 0, .5 * (poses[0]['pelvis'][0].z + .6))
                view.view_rotation = Vector((-.36, 1, -.21)).to_track_quat('-Z', 'Y')
    blend, glb = output / 'motion.blend', output / 'motion.glb'
    require('FINISHED' in bpy.ops.wm.save_as_mainfile(filepath=str(blend), copy=True), 'Save failed')
    require('FINISHED' in bpy.ops.export_scene.gltf(
        filepath=str(glb), export_format='GLB', export_yup=True, export_skins=True,
        export_rest_position_armature=True, export_animations=True, export_animation_mode='ACTIVE_ACTIONS',
        export_force_sampling=True, export_frame_step=1, export_frame_range=True,
        export_optimize_animation_size=False, export_optimize_animation_keep_anim_armature=True,
    ), 'GLB export failed')

    imported = empty_scene()
    require('FINISHED' in bpy.ops.import_scene.gltf(filepath=str(glb), bone_heuristic='BLENDER',
                                                   disable_bone_shape=True), 'GLB import failed')
    arm, = (obj for obj in imported.objects if obj.type == 'ARMATURE')
    mesh, = (obj for obj in imported.objects if obj.type == 'MESH' and obj.vertex_groups)
    roundtrip = measure(arm, mesh, poses, probes)
    report = {'blender': bpy.app.version_string, 'traceSha256': hashlib.sha256(raw).hexdigest(),
              'rig': rig['name'], 'fps': FPS, 'count': COUNT, 'limits': LIMITS,
              'authored': authored, 'roundtrip': roundtrip}
    report['passed'] = all(value <= LIMITS[key] for run in (authored, roundtrip)
                           for key, value in run['max'].items())
    with (output / 'report.json').open('x') as file:
        json.dump(report, file, allow_nan=False, ensure_ascii=False)
    print('Authored maxima:', authored['max'], '\nRound-trip maxima:', roundtrip['max'])
    require(report['passed'], 'Transfer outside tolerance; see report.json')


if __name__ == '__main__':
    main()
