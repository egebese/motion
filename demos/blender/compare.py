"""Build the native comparison or remeasure it in a fresh background Blender 5.2."""

import json
import math
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile

import bpy
from mathutils import Vector

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
SOURCE = REPO / 'characters/gauge/gauge.blend'
BLEND = HERE / 'GroundCompare.blend'
sys.dont_write_bytecode = True
sys.path.insert(0, str(REPO / 'integrations/blender/ground'))
import motion_ground as ground

CLIP = next(c for c in json.loads((REPO / 'studies/11-escort/clips.json').read_text()) if c['id'] == 'Caution')
PERIOD, STANCE = CLIP['frames'], CLIP['stance']
PIVOT = (STANCE + 1) // 2
SPEED = .60
FPS = 60
STRIDE = SPEED * PERIOD / FPS
OPEN_FRAME = 10
NAMES = ('Raw', 'Motion Ground')
# The lanes are one metre apart across the floor and two strides apart along it.
# A tracking orthographic camera sees both in identical registration.
BASELINE = Vector((1, -2 * STRIDE, 0))
SCENE = bpy.context.scene


def collection(name):
    group = bpy.data.collections.new(name)
    SCENE.collection.children.link(group)
    return group


def add(group, name, data, location=(0, 0, 0), parent=None):
    obj = bpy.data.objects.new(name, data)
    group.objects.link(obj)
    obj.parent = parent
    obj.location = location
    return obj


def linear(obj):
    anim = obj.animation_data
    for curve in anim.action.layers[0].strips[0].channelbag(anim.action_slot).fcurves:
        for key in curve.keyframe_points:
            key.interpolation = 'LINEAR'
        curve.update()


def take(rig):
    # Both actions now contain travel, so no extra displacement on readback.
    poses = ground.read_take(bpy.context, rig, PERIOD, 0.)
    return poses, ground.measure(poses, STRIDE, STANCE, PIVOT)


def actors():
    ctx = bpy.context
    baked = bpy.data.objects['Gauge']
    source = bpy.data.actions[CLIP['id']]
    skins = list(baked.children)
    for mesh in skins:
        mesh.hide_viewport = True  # Don't reskin the wardrobe for bone sampling.
    ctx.view_layer.objects.active = baked
    anim = baked.animation_data
    anim.action = source
    anim.action_slot = source.slots[0]
    for action in list(bpy.data.actions):
        if action != source:
            bpy.data.actions.remove(action)
    SCENE.frame_set(0)
    library = os.getenv('MG_LIB', str(REPO / 'ground/libmotion_ground.dylib'))
    report = ground.bake(ctx, library, SPEED)
    if report['fps'] != FPS or report['stride'] != STRIDE or not report['automatic']:
        raise ValueError('Expected GAUGE Caution at 60 Hz with automatic detection')

    raw = baked.copy()
    raw.data = baked.data.copy()
    raw.animation_data.action = action = source.copy()
    raw.animation_data.action_slot = action.slots[0]
    action.name = 'Caution · Raw travel 0.600 m/s'
    root = raw.pose.bones['Root']
    inverse = root.bone.matrix_local.inverted()
    for frame, distance in ((0, 0.), (PERIOD, STRIDE)):
        root.location = inverse @ Vector((0, -distance, 0))
        root.keyframe_insert('location', frame=frame, group=root.name)
    linear(raw)

    for name, rig, side in zip(NAMES, (raw, baked), (-1, 1)):
        group = collection(name)
        if rig == baked:
            SCENE.collection.objects.unlink(rig)
        group.objects.link(rig)
        rig.name = rig.data.name = 'GAUGE · ' + name
        rig.location = BASELINE * (.5 * side)
        for mesh in skins:
            if rig == raw:
                mesh = mesh.copy()  # Share mesh data, but not the deformation target.
                mesh.parent = raw
                mesh.modifiers['Gauge'].object = raw
            else:
                SCENE.collection.objects.unlink(mesh)
            group.objects.link(mesh)
            mesh.name = mesh.data.name + ' · ' + name
    ctx.view_layer.update()
    result = [take(rig) for rig in (raw, baked)]
    for rig in (raw, baked):
        for mesh in rig.children:
            mesh.hide_viewport = False
    return result


def material(name, color, *, ink=False):
    rgba = tuple(((v / 255 + .055) / 1.055) ** 2.4 for v in bytes.fromhex(color)) + (1.,)
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = rgba
    bsdf = mat.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = rgba
    bsdf.inputs['Roughness'].default_value = .82
    if ink:
        emission = mat.node_tree.nodes.new('ShaderNodeEmission')
        emission.inputs['Color'].default_value = rgba
        mat.node_tree.links.new(emission.outputs[0], mat.node_tree.nodes['Material Output'].inputs[0])
    return mat


def panel(group, name, mat, rectangles, parent=None):
    vertices = []
    faces = []
    for x, y, z, w, h in rectangles:
        i = len(vertices)
        faces.append((i, i+1, i+2, i+3))
        vertices.extend((x + u*w/2, y + v*h/2, z) for u, v in ((-1,-1), (1,-1), (1,1), (-1,1)))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.materials.append(mat)
    obj = add(group, name, mesh, parent=parent)
    obj.visible_shadow = False
    return obj


def floor(group):
    panel(group, 'Studio floor', material('Chalk', 'd9dedf'), [(0, 0, -.002, 48, 48)])
    panel(group, 'Runways', material('Porcelain', 'eff1ee'),
          [(x, 0, 0, .91, 24) for x in (-.5, .5)])
    rulings = []
    for x in (-.5, .5):
        for sign in (-1, 1):
            rulings.append((x + sign*.405, 0, .0003, .006, 24))
            for n in range(-120, 121):
                length = .105 if n % 6 == 0 else .065 if n % 2 == 0 else .035
                rulings.append((x + sign*(.405 - length/2), n*.05, .0004, length, .012 if n % 6 == 0 else .006))
    panel(group, 'Graduations · 50 mm', material('Ruler', '77848c', ink=True), rulings)
    panel(group, 'Grid · 300 mm', material('Grid', 'c2cbcc'),
          [(x, n*.3, .0002, .59, .005) for x in (-.5, .5) for n in range(-20, 21)])


def witnesses(group, name, poses, stats, tint, ink, offset):
    # One graphite start mark and one moving projection per labelled support.
    # The right ball crosses the loop seam. Unwrap the preceding lap as well.
    for span in stats['spans']:
        marker, side = span['marker'].split('.')
        k = 0 if side == 'L' else 1
        sign = 1 - 2*k
        start, end = span['start'], span['end']
        def forward(f):
            lap, index = divmod(f, PERIOD)
            return getattr(poses[index].legs[k], marker.lower())[2] + lap * STRIDE
        for lap in ((-1, 0) if end >= PERIOD else (0,)):
            label = f"{name} · {span['marker']} · {start + lap*PERIOD}"
            anchor = panel(group, label, ink, [(sign*.365, 0, .001, .17, .020)])
            anchor.location = offset - Vector((0, forward(start) + lap*STRIDE, 0))
            mark = panel(group, label + ' · FK', tint,
                         [(sign*.258, 0, .002, .30, .021), (sign*.33, 0, .0021, .056, .046)], anchor)
            for f, size in ((start-1, 0), (start, 1), (end, 1), (end+1, 0)):
                anchor.scale = (size, size, size)
                anchor.keyframe_insert('scale', frame=f + lap*PERIOD)
            for f in range(start, end+1):
                mark.location.y = forward(start) - forward(f)
                mark.keyframe_insert('location', index=1, frame=f + lap*PERIOD)
            linear(anchor)
            linear(mark)


def label(group, camera, text, x, y, size, color):
    data = bpy.data.curves.new(text, 'FONT')
    data.body = text
    data.align_y = 'CENTER'
    data.size = size
    data.materials.append(color)
    obj = add(group, text, data, (x, y, -2), camera)
    obj.visible_shadow = obj.visible_glossy = obj.visible_diffuse = False


def photography(group, samples):
    camera = SCENE.camera = add(group, 'Tracking · comparison', bpy.data.cameras.new('Comparison'))
    camera.data.type = 'ORTHO'
    camera.data.ortho_scale = 4.12
    camera.data.passepartout_alpha = 1
    view = Vector((-2*STRIDE, -1, 0)).normalized()
    view.z = math.tan(math.radians(15))
    camera.rotation_euler = (-view).to_track_quat('-Z', 'Y').to_euler()
    for f, distance in ((0, 0.), (PERIOD, STRIDE)):
        camera.location = Vector((0, -distance, .96)) + view * 8
        camera.keyframe_insert('location', frame=f)
    linear(camera)
    ink = material('Charcoal', '15212b', ink=True)
    for i, (name, (poses, stats)) in enumerate(zip(NAMES, samples)):
        offset = BASELINE * (i - .5)
        tint = material(name, ('ca431c', '007765')[i], ink=True)
        witnesses(group, name, poses, stats, tint, ink, offset)
        x = (i - .5) * BASELINE.length - .78
        panel(group, name + ' · index', tint, [(x, .988, -2, .023, .195)], camera)
        label(group, camera, name, x+.062, 1.046, .137, ink)
        slide = stats['slideMm']
        value = '< 0.01' if slide < .01 else f'{slide:.1f}'
        label(group, camera, f'Peak slide   {value} mm', x+.065, .920, .078, tint)

    world = SCENE.world = bpy.data.worlds.new('Softbox')
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (.44, .51, .62, 1.)
    # Keep the same key and rim angles relative to the actors at the loop seam.
    bpy.context.view_layer.update()
    for name, position, power, size, color in (
        ('Key', (-3, -4, 5), 530, 3.2, (1., .92, .82)),
        ('Edge', (3, 1, 5), 440, 2.5, (.88, .94, 1.)),
    ):
        data = bpy.data.lights.new(name, 'AREA')
        data.energy, data.size, data.color = power, size, color
        lamp = add(group, name, data, position, camera)
        lamp.matrix_parent_inverse = camera.matrix_world.inverted()
        lamp.rotation_euler = (-Vector(position)).to_track_quat('-Z', 'Y').to_euler()
    SCENE.view_settings.view_transform = 'AgX'
    SCENE.view_settings.look = 'AgX - Medium High Contrast'
    SCENE.render.engine = 'CYCLES'
    SCENE.cycles.device = 'CPU'
    SCENE.cycles.samples = 8
    SCENE.cycles.max_bounces = 3
    SCENE.cycles.use_denoising = True
    SCENE.render.resolution_x, SCENE.render.resolution_y = 1440, 864
    SCENE.render.resolution_percentage = 100
    SCENE.render.filepath = '//preview.png'
    SCENE.render.image_settings.file_format = 'PNG'
    SCENE.render.image_settings.color_mode = 'RGB'


def workspace():
    SCENE.name = 'GroundCompare'
    SCENE.frame_start, SCENE.frame_end = 0, PERIOD-1
    SCENE.sync_mode = 'FRAME_DROP'
    SCENE.frame_set(OPEN_FRAME)
    for frame, name in ((0, 'L heel'), (PIVOT, 'L ball'), (PERIOD//2, 'R heel'), (PERIOD//2+PIVOT, 'R ball')):
        SCENE.timeline_markers.new(name, frame=frame)
    bpy.ops.object.select_all(action='DESELECT')
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type != 'VIEW_3D':
                continue
            space = area.spaces.active
            space.camera = SCENE.camera
            space.shading.type = 'SOLID'
            space.shading.light = 'STUDIO'
            space.shading.studio_light = 'paint.sl'
            space.shading.color_type = 'MATERIAL'
            space.shading.show_cavity = True
            space.shading.cavity_type = 'WORLD'
            space.shading.show_object_outline = False
            space.show_gizmo = space.overlay.show_overlays = False
            space.region_3d.view_perspective = 'CAMERA'
            space.region_3d.view_camera_zoom = 17
            space.region_3d.view_camera_offset = (0, 0)


def save():
    # Blender persists the last file browser directory. Strip standalone home
    # fields before compression, never rewriting links or changing block sizes.
    if bpy.data.libraries or bpy.utils.blend_paths(absolute=True):
        raise ValueError('Expected a fully local scene')
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / BLEND.name
        bpy.ops.wm.save_as_mainfile(filepath=str(path), compress=False, relative_remap=False)
        data = bytearray(path.read_bytes())
        for match in re.finditer(rb'/Users/[^/\x00]{1,240}/?\x00', data):
            data[match.start():match.end()] = bytes(len(match[0]))
        if b'/Users/' in data or b'/Volumes/' in data:
            raise ValueError('Review local paths in saved file')
        output = subprocess.check_output([shutil.which('zstd') or '/opt/homebrew/bin/zstd', '-q', '-T1', '-c'], input=data)
        BLEND.write_bytes(output)


def verify():
    if bpy.data.libraries or bpy.utils.blend_paths(absolute=True):
        raise ValueError('External assets in saved comparison')
    results = {}
    for i, name in enumerate(NAMES):
        rig = bpy.data.objects['GAUGE · ' + name]
        if len(rig.children) != 5 or any(m.modifiers['Gauge'].object != rig or m.hide_viewport or m.hide_render for m in rig.children):
            raise ValueError(f'Incomplete GAUGE: {name}')
        if rig.matrix_world != ground.Matrix.Translation(BASELINE * (i - .5)):
            raise ValueError('Only a constant horizontal lane translation is expected')
        poses, stats = take(rig)
        if math.dist(poses[0].root, (poses[-1].root[0], poses[-1].root[1], poses[-1].root[2] - STRIDE)) > 1e-5:
            raise ValueError('Incorrect stride at loop seam')
        results[name] = stats
    if not (results['Raw']['slideMm'] > 1 > results['Motion Ground']['slideMm'] and results['Motion Ground']['heightMm'] < 1):
        raise ValueError('Saved FK inspection failed')
    SCENE.frame_set(OPEN_FRAME)
    bpy.ops.render.render(write_still=True)
    report = {'file': BLEND.name, 'blender': bpy.app.version_string, 'source': CLIP, 'fps': FPS,
              'travelMps': SPEED, 'strideM': STRIDE, 'previewFrame': OPEN_FRAME,
              'detection': 'automatic', 'measurement': 'authored heel/ball windows on reloaded FK',
              'pivot': PIVOT, 'results': results}
    (HERE / 'result.json').write_text(json.dumps(report, indent=2, allow_nan=False) + '\n')
    print('Reloaded FK peak slide (mm):', [r['slideMm'] for r in results.values()])


if __name__ == '__main__':
    path = Path(bpy.data.filepath).resolve()
    if not bpy.app.background or path not in (SOURCE, BLEND):
        raise RuntimeError('Use a private background process on gauge.blend or GroundCompare.blend')
    if path == SOURCE:
        samples = actors()
        floor(collection('Stage · 50 mm ruler'))
        photography(collection('Comparison · camera and contact marks'), samples)
        workspace()
        save()
    else:
        verify()
