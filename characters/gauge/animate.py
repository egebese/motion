"""Bake original in-place performances for GAUGE. Run on rig.blend in Blender 5.2."""
from dataclasses import dataclass
from math import cos, sin, tau, sqrt, radians
from pathlib import Path
import json
import bpy
from mathutils import Quaternion, Vector

HERE = Path(__file__).resolve().parent
STUDY = HERE.parents[1] / 'studies/11-escort'
FPS = 60
SIDES = ((1, '.L'), (-1, '.R'))
DIGITS = ('Thumb', 'Index', 'Middle', 'Ring', 'Pinky')
X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))


@dataclass(frozen=True)
class Gait:
    name: str
    frames: int
    stance: int
    speed: float
    impact: float
    rise: float
    rock: float
    surge: float
    tilt: float
    swing: float
    bend: float
    lean: float


# Duration and footfall positions are specified independently of the test speeds.
GAITS = [Gait('Patrol', 72, 43, 1.10, .859, .053, .033, .012, 31, 24, 21, 4),
         Gait('Caution', 90, 57, .78, .818, .046, .044, .017, 23, 16, 40, 13),
         Gait('March', 54, 31, 1.60, .844, .067, .026, .009, 38, 34, 52, 8)]


def smooth(x):
    x = min(1., max(0., x))
    return x*x*(3-2*x)


def rot(axis, degrees):
    return Quaternion(axis, radians(degrees))


def foot_target(g, p, left):
    """Plan the sole in the ground frame, then strip out the advancing pelvis.

    At load the physical heel is fixed. At push-off the metatarsal hinge
    moves over a flat toe, not a rigid boot rotating through the floor.
    """
    u = (p - (0 if left else .5)) % 1
    if u > .999999: u = 0
    h = g.stance / g.frames
    stride = g.speed * g.frames / FPS
    strike = stride * .26
    toe_up = -.43*g.tilt
    def loaded(t):
        if t < .13:
            angle = toe_up * (1-smooth(t/.13))
            ankle = Vector((0, .072, 0)) + rot(X, angle) @ Vector((0,-.072,.10))
            return ankle, angle, 0
        angle = g.tilt * smooth((t-.38)/(h-.38))
        ankle = Vector((0,-.145,.044)) + rot(X, angle) @ Vector((0,.145,.056))
        return ankle, angle, -angle

    if u <= h:
        foot, angle, toe = loaded(u)
    else:
        t = (u-h)/(1-h)
        off, _, _ = loaded(h)
        land, _, _ = loaded(0)
        land.y -= stride
        foot = off.lerp(land, smooth(t))
        foot.z += .063*sin(tau*.5*t)**2 + .029*sin(tau*t)
        angle = (g.tilt + 9*smooth(t/.21)) * (1-smooth((t-.21)/.65)) + toe_up*smooth((t-.53)/.41)
        toe = -g.tilt*(1-smooth(t/.40))
        # Toe unrolls while it clears the floor. Check both ends of the sole.
        hinge = rot(X, angle) @ Vector((0,-.145,-.056))
        tip = hinge + rot(X,angle+toe) @ Vector((0,-.061,-.044))
        heel = rot(X, angle) @ Vector((0,.072,-.10))
        foot.z = max(foot.z, .036*sin(tau*.5*t)**2 - min(tip.z,heel.z))
    # Fore/aft acceleration and left/right asymmetry survive stripping the
    # world track. The runtime sees only the baked in-place bone transforms.
    surge = g.surge * sin(2*tau*p) + .0035*sin(tau*p)
    foot.y += stride*u + surge - strike
    foot.x = (.085 if g.name != 'Caution' else .116) * (1 if left else -1)
    return foot, angle, toe


def key_pose(rig, frame, p, g, previous):
    bones = rig.pose.bones
    def set_rotation(name, q):
        bone = bones[name]
        if name in previous and previous[name].dot(q) < 0: q.negate()
        previous[name] = q.copy()
        bone.rotation_quaternion = q
        bone.keyframe_insert('rotation_quaternion', frame=frame, group=name)

    # D is a rest-to-pose deflection in armature space, not a local rotation.
    def turn(name, d, parent):
        basis = bones[name].bone.matrix_local.to_quaternion()
        set_rotation(name, basis.inverted() @ parent.inverted() @ d @ basis)
        return d

    grip = g is None
    a = tau*p
    close = smooth((p-.11)/.33) * (1-smooth((p-.58)/.32)) if grip else 0
    if grip:
        pelvis, hip = Quaternion(), Vector((0,0,.931))
        chest = rot(Z,-4)
    else:
        hip = Vector((g.rock * sin(a-.10),0,g.impact+g.rise*(1-cos(2*a-.52))*.5))
        pelvis = rot(Z,-7*cos(a-.16)) @ rot(Y,-3*sin(a)) @ rot(X,2)
        chest = rot(X,g.lean+1.35*sin(2*a+.4)) @ rot(Z,9*cos(a-.28)) @ rot(Y,2.1*sin(a-.55))
    # Leave enough reach for the ankle path even at the last double-support frame.
    legs = []
    for side, suffix in SIDES:
        ankle, pitch, toe = (Vector((.105*side,0,.10)),0,0) if grip else foot_target(g,p,side==1)
        joint = pelvis @ Vector((side*.105,0,0))
        d = ankle - (hip+joint)
        limit = sqrt(.834**2 - d.x*d.x - d.y*d.y)
        hip.z = min(hip.z, ankle.z + limit - joint.z)
        legs.append((side,suffix,ankle,pitch,toe,joint))
    root = bones['Pelvis']
    root.location = root.bone.matrix_local.inverted() @ hip
    root.keyframe_insert('location', frame=frame, group='Pelvis')
    turn('Pelvis',pelvis,Quaternion())
    waist = turn('Spine',pelvis.slerp(chest,.34),pelvis)
    ribs = turn('Spine2',pelvis.slerp(chest,.70),waist)
    turn('Chest',chest,ribs)
    head = rot(Z,-9 if grip else 2*cos(a-.68)) @ rot(X,13 if grip else 1.5+g.lean*.32+sin(2*a-.45))
    neck = turn('Neck',chest.slerp(head,.55),chest)
    turn('Head',head,neck)
    for side, suffix, ankle, pitch, toe, joint in legs:
        start = hip + joint
        line = ankle-start
        pole = Vector((.105*side,-1,0))
        across = (pole - pole.project(line)).normalized()
        knee = start.lerp(ankle,.5) + across*sqrt(.42**2 - .25*line.length_squared)
        thigh = turn('Thigh'+suffix,(-Z).rotation_difference(knee-start),pelvis)
        shin = turn('Shin'+suffix,(-Z).rotation_difference(ankle-knee),thigh)
        sole = turn('Foot'+suffix,rot(X,pitch),shin)
        turn('Toe'+suffix,rot(X,pitch+toe),sole)
        wave = -side*cos(a-.22) if not grip else 0
        clavicle = turn('Clavicle'+suffix,chest @ rot(Z,-side*wave*4) @ rot(Y,-side*(3 if grip else wave*1.6)),chest)
        if grip:
            lift = 22 if side==1 else 12
            flex = 91 if side==1 else 79
        else:
            lift = g.swing*wave - 5
            flex = g.bend + 8*wave + 4*sin(2*a+.5)
        def limb(name, elevation, lateral):
            bone = bones[name+suffix].bone
            rest = (bone.tail_local-bone.head_local).normalized()
            direction = rot(X,-elevation) @ rot(Y,-side*lateral) @ -Z
            return rest.rotation_difference(direction)
        arm = turn('Arm'+suffix,limb('Arm',lift,14+2*wave),clavicle)
        lower = turn('Forearm'+suffix,limb('Forearm',lift+flex,1-4*wave),arm)
        hand = limb('Hand',lift+flex-5,3-4*wave)
        axis = hand @ (bones['Hand'+suffix].bone.tail_local-bones['Hand'+suffix].bone.head_local).normalized()
        hand = rot(axis,side*(15 if grip else 9)) @ hand
        turn('Hand'+suffix,hand,lower)
        for name, twist in [('Arm',-4*wave),('Forearm',10+4*wave),('Thigh',3*wave),('Shin',-2*wave)]:
            set_rotation(name+'Twist'+suffix,rot(Y,side*twist))
        for i, digit in enumerate(DIGITS):
            bend = (smooth((close-.032*(4-i))/.86) if grip else .24 + i*.027 + .03*wave + .07*(g.name=='March'))
            for seg in (1,2,3):
                angle = ((18,24,27) if i==0 else (59,73,43))[seg-1]*bend
                spread = ((2.5-i)*3.2 if i else -7) * (1-bend) if seg==1 else 0
                q = rot(X,-angle) @ rot(Z,side*spread)
                if i==0 and seg==1: q = rot(Z,side*36*bend) @ q
                set_rotation(f'{digit}{seg}{suffix}',q)


def bake(rig):
    scene = bpy.context.scene
    scene.render.fps, scene.render.fps_base = FPS, 1.
    scene.frame_start = 0
    scene.frame_end = 120
    rig.animation_data_create()
    actions = []
    for bone in rig.pose.bones: bone.rotation_mode = 'QUATERNION'
    for gait in [*GAITS,None]:
        name, n = (gait.name,gait.frames) if gait else ('Grip',120)
        action = bpy.data.actions.new(name)
        action.use_fake_user = True
        actions.append(action)
        rig.animation_data.action = action
        previous = {}
        for f in range(n+1):
            key_pose(rig, f, (f % n) / n, gait, previous)
        curves = action.layers[0].strips[0].channelbag(rig.animation_data.action_slot).fcurves
        for curve in curves:
            for key in curve.keyframe_points: key.interpolation = 'LINEAR'
            curve.update()
        action.use_frame_range = True
        action.frame_start, action.frame_end = 0, n
        if gait:
            # Measure the actual FK to ensure the bake preserves the authored contacts.
            peak = 0
            for f in range(n):
                scene.frame_set(f)
                for side,suffix in SIDES:
                    ankle, _, _ = foot_target(gait, f/n, side==1)
                    peak = max(peak,(rig.pose.bones['Foot'+suffix].head-ankle).length)
            if peak > 1e-5: raise ValueError(f'{name} FK error {peak} m')
            print(name, 'maximum ankle error in m:', peak)
    rig.animation_data.action = actions[0]
    scene.frame_end = GAITS[0].frames
    scene.frame_set(0)
    bpy.context.view_layer.objects.active = rig
    return actions


def main():
    rig = bpy.data.objects['Gauge']
    bpy.context.preferences.filepaths.save_version = 0
    bake(rig)
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == 'VIEW_3D':
                view = area.spaces.active
                view.shading.color_type = 'MATERIAL'
                view.overlay.show_overlays = False
                view.region_3d.view_distance = 3.05
                view.region_3d.view_location = (0,0,.92)
                view.region_3d.view_rotation = Vector((-.46,1,-.15)).to_track_quat('-Z','Y')
    bpy.ops.wm.save_as_mainfile(filepath=str(HERE/'gauge.blend'),compress=True)
    result = bpy.ops.export_scene.gltf(filepath=str(STUDY/'gauge.glb'), export_format='GLB',
        export_yup=True,export_skins=True,export_rest_position_armature=True,
        export_animations=True,export_animation_mode='ACTIONS',export_frame_range=False,
        export_force_sampling=True,export_frame_step=1,export_optimize_animation_size=True,
        export_extras=False,export_cameras=False,export_lights=False)
    if 'FINISHED' not in result: raise RuntimeError('Failed GLB export')
    data = [{'id':g.name,'frames':g.frames,'stance':g.stance,'native':g.speed} for g in GAITS]
    (STUDY/'clips.json').write_text(json.dumps(data,indent=2)+'\n')


if __name__ == '__main__':
    main()
