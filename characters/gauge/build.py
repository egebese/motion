"""GAUGE / 11. Run in Blender, or import make_rig to pose the skeleton alone."""
from pathlib import Path
import sys
import bpy
from mathutils import Vector

HERE = Path(__file__).resolve().parent
X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))


def hand_frame(s):
    wrist = Vector((516*s, -52, 980))
    down = Vector((49*s, -15, -85)).normalized()
    dorsal = down.cross(Y).normalized() * s
    across = dorsal.cross(down) * s
    return wrist, down, across, dorsal


def fingers(s):
    wrist, down, across, dorsal = hand_frame(s)
    def p(l, w, h):
        return wrist + down*l + across*w + dorsal*h
    yield 'Thumb', (p(28, -29, -7), p(51, -50, -19), p(80, -57, -31), p(106, -56, -44))
    for name, length, offset, drift, segments in (
        ('Index', 94, -32, -4, (39, 24, 22)),
        ('Middle', 99, -10, -1, (43, 26, 23)),
        ('Ring', 96, 11, 3, (40, 25, 21)),
        ('Pinky', 88, 31, 7, (32, 20, 19)),
    ):
        a, b, c = segments
        yield name, (p(length, offset, 0), p(length+a, offset+drift*.5, -3),
                     p(length+a+b, offset+drift*.8, -9), p(length+a+b+c, offset+drift, -18))


def make_rig():
    data = bpy.data.armatures.new('Gauge')
    rig = bpy.data.objects.new('Gauge', data)
    bpy.context.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    rig.select_set(True)
    data.display_type = 'STICK'
    bpy.ops.object.mode_set(mode='EDIT')

    def bone(name, parent, start, end, normal=Y):
        b = data.edit_bones.new(name)
        b.head, b.tail = Vector(start)*.001, Vector(end)*.001
        if parent:
            b.parent = data.edit_bones[parent]
            b.use_connect = (b.head-b.parent.tail).length < .000001
        b.align_roll(normal)
        return b

    bone('Root', None, (0, 0, 0), (0, -150, 0), Z)
    bone('Pelvis', 'Root', (0, 0, 940), (0, 0, 1055))
    bone('Spine', 'Pelvis', (0, 0, 1055), (0, 0, 1185))
    bone('Spine2', 'Spine', (0, 0, 1185), (0, 0, 1315))
    bone('Chest', 'Spine2', (0, 0, 1315), (0, 0, 1525))
    bone('Neck', 'Chest', (0, 0, 1525), (0, -12, 1607))
    bone('Head', 'Neck', (0, -12, 1607), (0, -12, 1825))
    for s, side in ((1, '.L'), (-1, '.R')):
        hip, knee, ankle, toe = [(105*s, 0, z) for z in (940, 520, 100)] + [(105*s, -145, 44)]
        shoulder, elbow = (216*s, 0, 1470), (386*s, -12, 1207)
        wrist, down, _, dorsal = hand_frame(s)
        bone('Clavicle'+side, 'Chest', (32*s, 0, 1481), shoulder)
        for name, parent, start, end in (
            ('Thigh', 'Pelvis', hip, knee), ('Shin', 'Thigh'+side, knee, ankle),
            ('Arm', 'Clavicle'+side, shoulder, elbow), ('Forearm', 'Arm'+side, elbow, wrist),
        ):
            bone(name+side, parent, start, end)
            bone(name+'Twist'+side, name+side, Vector(start).lerp(Vector(end), .5), end)
        bone('Foot'+side, 'Shin'+side, ankle, toe, Z)
        bone('Toe'+side, 'Foot'+side, toe, (105*s, -214, 44), Z)
        for name, parent, y in (('Heel', 'Foot', 72), ('Ball', 'Toe', -145)):
            bone(name+side, parent+side, (105*s, y, 0), (105*s, y-30, 0), Z)
        bone('Hand'+side, 'Forearm'+side, wrist, wrist+down*99.2522)
        for finger, points in fingers(s):
            parent = 'Hand'+side
            for i, (start, end) in enumerate(zip(points, points[1:]), 1):
                name = f'{finger}{i}{side}'
                bone(name, parent, start, end, dorsal)
                parent = name
    bpy.ops.object.mode_set(mode='OBJECT')
    return rig


if __name__ == '__main__':
    sys.path.insert(0, str(HERE))
    sys.dont_write_bytecode = True
    from model import create
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version = 0
    gauge = make_rig()
    create(gauge, hand_frame)
    bpy.ops.wm.save_as_mainfile(filepath=str(HERE/'rig.blend'), compress=True)
