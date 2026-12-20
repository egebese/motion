"""Run with UnrealEditor-Cmd -run=pythonscript in a GroundCompare project."""
import json
import math
import os
from pathlib import Path
import sys

import unreal as ue

HERE = Path(__file__).resolve().parent
ROOT = Path(os.environ.get('MG_ROOT', HERE.parents[1]))
sys.dont_write_bytecode = True
sys.path[:0] = [str(ROOT / 'integrations/unreal/ground'), str(HERE)]
from explorer import STAGE, STAGE_MESHES, SUIT, SUIT_MESHES
from motion_ground import (Ground, SIDES, PARENTS, DISPLAY, CHANNELS, SCALE,
                           contact_ranges, local_pose, joints, require)

V = ue.Vector
R = ue.Rotator
T = ue.Transform
EDITOR = ue.EditorLoadingAndSavingUtils
ACTORS = ue.get_editor_subsystem(ue.EditorActorSubsystem)
TOOLS = ue.AssetToolsHelpers.get_asset_tools()
MATERIALS = ue.MaterialEditingLibrary
MOVABLE = ue.ComponentMobility.MOVABLE
KEEP = ue.AttachmentRule.KEEP_RELATIVE
MAP = '/Game/Comparison'
SEQUENCE = '/Game/GroundCompare'
CAMERA = 'Comparison camera'
# The input has 73 measured poses, including the final one, not 73 intervals.
CLIP = json.loads((ROOT / 'ground/fixture.json').read_text())
COUNT = CLIP['frames']
ROWS = [CLIP['rows'][i:i+17] for i in range(0, len(CLIP['rows']), 32)]
require(CLIP['chains'] == 2 and CLIP['fps'] == 60 and len(ROWS) == COUNT * 2, 'Wrong fixture format')
LIB = Path(os.environ.get('MG_LIB', ROOT / 'ground/libmotion_ground.dylib'))
SOLVED = Ground(LIB).solve(ROWS, 2, CLIP['looped'], CLIP['blend'], CLIP['maxRoot'], CLIP['maxLimb'])
LANES = [('RAW', -112, None), ('GROUND', 112, SOLVED)]
PARENT = dict(PARENTS, Spine='Pelvis', Head='Spine')
for side in SIDES:
    PARENT[side+'Arm'] = 'Spine'
    PARENT[side+'Forearm'] = side+'Arm'

# Local X forward, Y right, Z up. Scale stays on render pieces, never joint pivots.
def pose(frame, lane, output):
    controls = dict(local_pose(ROWS, frame, output))
    pelvis = controls['Pelvis']
    pelvis.translation += V(lane - 47.5, 0, 0)
    phase = 2 * math.pi * frame / (COUNT - 1)
    sway = math.cos(phase - .22)
    controls['Spine'] = T(location=V(0, 0, 5), rotation=R(pitch=-5, yaw=-6*sway))
    controls['Head'] = T(location=V(0, 0, 55), rotation=R(pitch=4, yaw=4*sway))
    for side, sign in zip(SIDES, (-1, 1)):
        controls[side+'Arm'] = T(location=V(0, sign*21, 43),
                                 rotation=R(pitch=sign*25*sway-8, roll=-sign*5))
        controls[side+'Forearm'] = T(location=V(0, 0, -29),
                                     rotation=R(pitch=23+sign*9*math.cos(phase-.55)))
    return controls


def actor(cls, name, pos=(0, 0, 0), rotation=None):
    a = ACTORS.spawn_actor_from_class(cls, V(*pos), rotation or R())
    a.set_actor_label(name)
    return a


def attach(child, parent):
    require(child.attach_to_actor(parent, 'None', KEEP, KEEP, KEEP, False),
            'Cannot attach ' + child.get_actor_label())


def create_asset(name, cls, factory):
    obj = TOOLS.create_asset(name, '/Game', cls, factory)
    require(obj, 'Use an empty project Content directory when authoring: ' + name)
    return obj


def save(obj):
    require(EDITOR.save_packages([obj.get_outermost()], False), 'Failed saving ' + obj.get_path_name())


# Lit surfaces: color, metallic, roughness, glow, rim sheen. Signal is reserved for the sole markers.
SURFACES = {
    'Shell': ((.72, .74, .72), 0., .42, 0., .1), 'Plate': ((.15, .19, .23), .15, .5, 0., .06),
    'Suit': ((.032, .037, .046), 0., .82, 0., .04), 'Rubber': ((.011, .012, .014), 0., .9, 0., 0.),
    'Glove': ((.17, .2, .24), 0., .7, 0., .04), 'Metal': ((.36, .38, .4), .85, .36, 0., .05),
    'Strap': ((.015, .3, .33), 0., .6, .05, .05), 'Visor': ((.95, .5, .1), .7, .16, .1, .5),
    'Glow': ((.08, .8, 1.), 0., .4, 5., 0.), 'Lamp': ((1., .8, .52), 0., .4, 4., 0.),
    'Signal': ((1., .21, .018), 0., .5, .6, 0.), 'Deck': ((.024, .034, .046), 0., .55, 0., 0.),
    'Grid': ((.085, .13, .17), 0., .6, 0., 0.), 'Tick': ((.53, .68, .75), 0., .5, .15, 0.),
    'Dust': ((.03, .032, .04), 0., .95, 0., 0.), 'Rock': ((.022, .025, .032), 0., .9, 0., 0.),
}
# Unlit paint graded by world height: low color, high color, base Z, span.
PAINTS = {
    'Sky': ((.1, .21, .3), (.012, .022, .06), -6., 170.), 'Dome': ((.1, .19, .27), (.02, .04, .1), -200., 2600.),
    'RidgeFar': ((.085, .16, .23), (.05, .095, .15), -6., 100.),
    'RidgeMid': ((.06, .11, .165), (.028, .055, .095), -6., 70.),
    'RidgeNear': ((.035, .065, .1), (.012, .022, .04), -6., 40.),
    'Planet': ((.1, .2, .29), (.42, .36, .5), 16., 100.), 'Band': ((.1, .2, .29), (.3, .23, .4), 16., 100.),
    'Ring': ((.26, .28, .4), (.26, .28, .4), 0., 1.),
    'Star': ((1.4, 1.6, 2.), (1.4, 1.6, 2.), 0., 1.),
}
# Which paint covers the single 'Paint' slot of each backdrop mesh.
PAINTED = dict(Backdrop='Sky', Dome='Dome', RidgeFar='RidgeFar', RidgeMid='RidgeMid', RidgeNear='RidgeNear',
               Planet='Planet', Stars='Star')
MATERIALS_USED = [*SURFACES, *PAINTS]
MESHES = {**SUIT_MESHES, **STAGE_MESHES}


def node(material, kind, **properties):
    expression = MATERIALS.create_material_expression(material, getattr(ue, 'MaterialExpression' + kind))
    expression.set_editor_properties(properties)
    return expression


def wire(source, target, pin, output=''):
    require(MATERIALS.connect_material_expressions(source, output, target, pin), 'Cannot wire ' + pin)
    return target


def scalar(material, name):
    return node(material, 'ScalarParameter', parameter_name=name, default_value=0.)


def vector(material, name):
    return node(material, 'VectorParameter', parameter_name=name, default_value=ue.LinearColor(.5, .5, .5, 1))


def suit_material():
    """Lit parent: Color, Metallic, Roughness, plus emissive Color * (Glow + Rim * fresnel)."""
    m = create_asset('M_Suit', ue.Material, ue.MaterialFactoryNew())
    tint = vector(m, 'Color')
    sheen = wire(node(m, 'Fresnel'), wire(scalar(m, 'Rim'), node(m, 'Multiply'), 'A'), 'B')
    light = wire(sheen, wire(scalar(m, 'Glow'), node(m, 'Add'), 'A'), 'B')
    emissive = wire(light, wire(tint, node(m, 'Multiply'), 'A'), 'B')
    for source, target in ((tint, 'BASE_COLOR'), (scalar(m, 'Metallic'), 'METALLIC'),
                           (scalar(m, 'Roughness'), 'ROUGHNESS'), (emissive, 'EMISSIVE_COLOR')):
        require(MATERIALS.connect_material_property(source, '', getattr(ue.MaterialProperty, 'MP_' + target)),
                'Cannot connect ' + target)
    return m


def paint_material():
    """Unlit parent: lerp(Low, High, saturate((world Z - Base) / Span))."""
    m = create_asset('M_Paint', ue.Material, ue.MaterialFactoryNew())
    m.set_editor_property('shading_model', ue.MaterialShadingModel.MSM_UNLIT)
    height = wire(scalar(m, 'Base'), wire(node(m, 'WorldPosition'), node(m, 'Subtract'), 'A', 'Z'), 'B')
    grade = wire(wire(node(m, 'ScalarParameter', parameter_name='Span', default_value=100.),
                      wire(height, node(m, 'Divide'), 'A'), 'B'), node(m, 'Saturate'), '')
    blend = wire(grade, wire(vector(m, 'High'), wire(vector(m, 'Low'), node(m, 'LinearInterpolate'), 'A'), 'B'),
                 'Alpha')
    require(MATERIALS.connect_material_property(blend, '', ue.MaterialProperty.MP_EMISSIVE_COLOR),
            'Cannot connect paint')
    return m


def materials():
    result = {}
    for parent, table, vectors, scalars in (
            (suit_material(), SURFACES, ('Color',), ('Metallic', 'Roughness', 'Glow', 'Rim')),
            (paint_material(), PAINTS, ('Low', 'High'), ('Base', 'Span'))):
        MATERIALS.layout_material_expressions(parent)
        save(parent)
        for name, values in table.items():
            mi = create_asset('MI_' + name, ue.MaterialInstanceConstant, ue.MaterialInstanceConstantFactoryNew())
            MATERIALS.set_material_instance_parent(mi, parent)
            for key, rgb in zip(vectors, values):
                require(MATERIALS.set_material_instance_vector_parameter_value(
                    mi, key, ue.LinearColor(*rgb, 1)), key + ' parameter not found')
            for key, value in zip(scalars, values[len(vectors):]):
                require(MATERIALS.set_material_instance_scalar_parameter_value(mi, key, value),
                        key + ' parameter not found')
            MATERIALS.update_material_instance(mi)
            save(mi)
            result[name] = mi
    return result


def model(name, build):
    """Save one procedural mesh as a native Static Mesh with one material slot per surface."""
    source = build()
    mesh = create_asset('SM_' + name, ue.StaticMesh, None)
    description = ue.StaticMesh.create_static_mesh_description(mesh)
    description.reserve_new_vertices(len(source.points))
    vertices = []
    for point in source.points:
        vertices.append(description.create_vertex())
        description.set_vertex_position(vertices[-1], V(*point))
    slots = []
    for slot, triangles in source.faces.items():
        group = description.create_polygon_group()
        description.set_polygon_group_material_slot_name(group, slot)
        corners = {}
        for a, b, c in triangles:
            for i in (a, b, c):
                if i not in corners:
                    corners[i] = description.create_vertex_instance(vertices[i])
            # explorer.py winds outward faces the mathematical way; Unreal expects the reverse.
            description.create_triangle(group, [corners[a], corners[c], corners[b]])
        paint = paints[PAINTED[name] if slot == 'Paint' else slot]
        slots.append(ue.StaticMaterial(material_interface=paint, material_slot_name=slot))
    mesh.build_from_static_mesh_descriptions([description], False, False)
    # Sections take slots in polygon group order, so assign after the source model exists.
    mesh.set_editor_property('static_materials', slots)
    require(mesh.get_num_sections(0) == len(slots) and mesh.get_num_triangles(0) > 0
            and all(mesh.get_material_index(slot.material_slot_name) == i for i, slot in enumerate(slots)),
            'Bad mesh sections: ' + name)
    save(mesh)
    return mesh


def shape(parent, name, mesh, color, pos, size, rotation=None):
    label = (parent.get_actor_label()+' ' if parent else '') + name
    a = actor(ue.StaticMeshActor, label, pos, rotation)
    c = a.static_mesh_component
    c.set_mobility(MOVABLE if parent else ue.ComponentMobility.STATIC)
    c.set_static_mesh(meshes[mesh])
    if color:
        c.set_material(0, paints[color])
    c.set_collision_enabled(ue.CollisionEnabled.NO_COLLISION)
    a.set_actor_scale3d(V(*size) / 100 if color else V(*size))
    if parent:
        attach(a, parent)
    else:
        a.set_folder_path('Stage')
    return a


def body(rig):
    for pivot, mesh, offset in SUIT:
        for side, mirror in (zip(SIDES, (-1, 1)) if '{}' in pivot else [('', 1)]):
            # Limb meshes are right-handed; the left side is the same asset mirrored across Y.
            shape(rig[pivot.format(side)], mesh, mesh, None, offset, (1, mirror, 1))
    for side in SIDES:
        # Bottom of this orange bar is the fixture contact at (+3, 0, -10) cm.
        shape(rig[side+'Foot'], 'Marker', 'Cube', 'Signal', (3, 0, -7.5), (2, 15.4, 5))


def animate(seq, lane_name, lane, output):
    rig, tracks = {}, {}
    first = pose(0, lane, output)
    for role, parent in PARENT.items():
        name = lane_name+' '+role
        a = actor(ue.Actor, name)
        a.root_component.set_mobility(MOVABLE)
        if parent:
            attach(a, rig[parent])
        a.root_component.set_relative_transform(first[role], False, False)
        rig[role] = a
        binding = seq.add_possessable(a)
        binding.set_name(name)
        section = binding.add_track(ue.MovieScene3DTransformTrack).add_section()
        section.set_range(0, COUNT)
        for axis in SCALE:
            section.get_channel(axis).set_default(1.)
        tracks[role] = [section.get_channel(axis) for axis in CHANNELS]
    body(rig)
    for f in range(COUNT):
        for role, value in pose(f, lane, output).items():
            p, r = value.translation, value.rotation.rotator()
            for channel, x in zip(tracks[role], (p.x, p.y, p.z, r.roll, r.pitch, r.yaw)):
                channel.add_key(ue.FrameNumber(f), x, 0., DISPLAY, ue.MovieSceneKeyInterpolation.LINEAR)


def stage(seq):
    shape(None, 'Deck', 'Cube', 'Deck', (0, 0, -3), (800, 720, 6))
    shape(None, 'Deck rim', 'Cube', 'Metal', (0, -356, .4), (800, 8, .8))
    for i in range(-9, 10):
        shape(None, f'Deck stud {i}', 'Cube', 'Lamp', (40*i, -344, .3), (5, 5, .6))
    shape(None, 'Dust plain', 'Cube', 'Dust', (0, -710, -7), (1900, 700, 2))
    for i, (mesh, pos, yaw, scale) in enumerate(STAGE):
        prop = shape(None, f'{mesh} {i}', mesh, None, pos, (scale,)*3, R(yaw=yaw))
        prop.set_folder_path('Stage/Set')
        prop.static_mesh_component.set_cast_shadow(mesh not in PAINTED)
    for i in range(-12, 13):
        shape(None, f'Grid X {i}', 'Cube', 'Grid', (20*i, 0, .01), (.4, 400, .02))
    for i in range(-10, 9):
        shape(None, f'Grid Y {i}', 'Cube', 'Grid', (0, 20*i, .03), (500, .4, .02))
    for name, center, _ in LANES:
        for i in range(-18, 19):
            shape(None, f'{name} tick {i}', 'Cube', 'Tick', (center+5*i, 27, .06),
                  (1 if i%4 == 0 else .6, 12 if i%4 == 0 else 6, .02))
        label = actor(ue.TextRenderActor, name, (center, 0, 203), R(yaw=90))
        text = label.get_component_by_class(ue.TextRenderComponent)
        text.set_horizontal_alignment(ue.HorizTextAligment.EHTA_CENTER)
        text.set_text(name)
        text.set_world_size(17)
        text.set_text_render_color(ue.Color(220, 237, 255, 255))
    for name, pitch, yaw, intensity, tint in [
            ('Key', -48, -131, 3.8, (1., .92, .8)), ('Fill', -28, -35, .8, (.55, .7, 1.)),
            ('Edge', -32, 62, 2.2, (.5, .9, 1.)), ('Bounce', 40, 100, .3, (.6, .7, 1.))]:
        light = actor(ue.DirectionalLight, name, (0, 0, 300), R(pitch=pitch, yaw=yaw))
        c = light.get_component_by_class(ue.DirectionalLightComponent)
        c.set_mobility(MOVABLE)
        c.set_intensity(intensity)
        c.set_light_color(ue.LinearColor(*tint, 1))
        c.set_cast_shadows(name == 'Key')
        c.set_editor_property('dynamic_shadow_distance_movable_light', 3500.)
    # Ambient and reflections come from the painted environment shell, which lies past this threshold.
    sky = actor(ue.SkyLight, 'Sky light', (0, 0, 100)).get_component_by_class(ue.SkyLightComponent)
    sky.set_mobility(MOVABLE)
    sky.set_editor_property('source_type', ue.SkyLightSourceType.SLS_CAPTURED_SCENE)
    sky.set_editor_property('sky_distance_threshold', 3000.)
    sky.set_intensity(1.4)
    actor(ue.PlayerStart, 'Player start', (0, 2300, 250))
    cam = actor(ue.CameraActor, CAMERA, (0, 1890, 368), R(pitch=-8, yaw=-90))
    cam.camera_component.set_field_of_view(14.)
    cam.camera_component.set_editor_property('constrain_aspect_ratio', True)
    cut = seq.add_track(ue.MovieSceneCameraCutTrack).add_section()
    cut.set_range(0, COUNT)
    cut.set_camera_binding_id(seq.get_binding_id(seq.add_possessable(cam)))


def author():
    global meshes, paints
    world = EDITOR.new_blank_map(False)
    require(EDITOR.save_map(world, MAP), 'Cannot establish persistent level')
    paints = materials()
    meshes = {name: model(name, build) for name, build in MESHES.items()}
    meshes['Cube'] = ue.load_asset('/Engine/BasicShapes/Cube')
    seq = create_asset('GroundCompare', ue.LevelSequence, ue.LevelSequenceFactoryNew())
    seq.find_or_add_meta_data_by_class(ue.MovieSceneMetaData).set_author('Motion Ground')
    seq.set_display_rate(ue.FrameRate(60, 1))
    seq.set_tick_resolution(ue.FrameRate(24000, 1))
    seq.set_playback_start(0)
    seq.set_playback_end(COUNT)
    for label, start, end in contact_ranges(ROWS):
        ue.MovieSceneSequenceExtensions.add_marked_frame_range_to_sequence(
            seq, ue.FrameNumber(start), ue.FrameNumber(end), DISPLAY, label)
    for lane in LANES:
        animate(seq, *lane)
    stage(seq)
    controller = actor(ue.LevelSequenceActor, 'GroundCompare')
    controller.set_sequence(seq)
    settings = controller.get_editor_property('playback_settings')
    settings.auto_play = True
    settings.loop_count.value = -1
    settings.hide_player = True
    settings.hide_hud = True
    ACTORS.clear_actor_selection_set()
    save(seq)
    require(EDITOR.save_map(world, MAP), 'Level save failed')
    ue.log('GroundCompare: authored')


def reload_and_measure():
    world = EDITOR.load_map(MAP)
    seq = ue.load_asset(SEQUENCE)
    actors = {a.get_actor_label(): a for a in ACTORS.get_all_level_actors()}
    controller = actors['GroundCompare']
    settings = controller.get_editor_property('playback_settings')
    require(controller.get_sequence() == seq and settings.auto_play and settings.loop_count.value == -1,
            'Missing playback link or loop')
    require(seq.get_playback_start() == 0 and seq.get_playback_end() == COUNT
            and seq.get_display_rate().numerator == 60 and seq.get_display_rate().denominator == 1,
            'Unexpected time base')
    bindings = seq.get_possessables()
    targets = {}
    for b in bindings:
        target, = seq.locate_bound_objects(b, world)
        targets[target.get_actor_label()] = target
    require(len(targets) == len(bindings) == 2 * len(PARENT) + 1, 'Missing or duplicate targets')
    track, = seq.find_tracks_by_type(ue.MovieSceneCameraCutTrack)
    cut, = track.get_sections()
    cam = seq.resolve_binding_id(cut.get_camera_binding_id())
    require(list(seq.locate_bound_objects(cam, world)) == [actors[CAMERA]], 'Broken camera binding')
    colors = [ue.load_asset('/Game/MI_'+key) for key in MATERIALS_USED]
    parents = [ue.load_asset('/Game/M_Suit')]*len(SURFACES) + [ue.load_asset('/Game/M_Paint')]*len(PAINTS)
    require(all(m and base and m.get_editor_property('parent') == base for m, base in zip(colors, parents)),
            'Missing material parent')
    models = {name: ue.load_asset('/Game/SM_'+name) for name in MESHES}
    for name, build in MESHES.items():
        # The saved asset must still be what explorer.py generates, slot for slot.
        source = build().faces
        require(models[name] and models[name].get_num_sections(0) == len(source)
                and models[name].get_num_triangles(0) == sum(map(len, source.values())),
                'Saved mesh differs from explorer.py: ' + name)
    geometry = [ue.load_asset('/Engine/BasicShapes/Cube'), *models.values()]
    pieces, dressing = [], 0
    for a in actors.values():
        if isinstance(a, ue.StaticMeshActor):
            c = a.static_mesh_component
            require(c.static_mesh in geometry and c.is_visible() and c.get_num_materials() > 0
                    and all(c.get_material(i) in colors for i in range(c.get_num_materials())), a.get_actor_label())
            if a.get_attach_parent_actor():
                require(a.get_attach_parent_actor() in targets.values(), 'Detached mesh')
                pieces.append(a)
            else:
                dressing += 1
    # One explorer is every SUIT entry (limb entries once per side) plus two sole markers.
    per_suit = sum(2 if '{}' in pivot else 1 for pivot, _, _ in SUIT) + 2
    require(len(pieces) == len(LANES) * per_suit, 'Unexpected render piece count')
    suits = {}
    for name, _, _ in LANES:
        mine = [a.static_mesh_component.static_mesh for a in pieces if a.get_actor_label().startswith(name+' ')]
        require(len(mine) == per_suit, 'Uneven lanes')
        suits[name] = sum(m.get_num_triangles(0) for m in mine)
    require(len(set(suits.values())) == 1, 'Lanes use different geometry')
    for name, _, _ in LANES:
        for role, parent in PARENT.items():
            a = targets[name+' '+role]
            if parent:
                require(a.get_attach_parent_actor() == targets[name+' '+parent], 'Broken rig: '+role)

    # Evaluate the saved possessables with ULevelSequencePlayer, not the source arrays.
    playback = ue.MovieSceneSequencePlaybackSettings()
    playback.disable_camera_cuts = True
    player, _ = ue.LevelSequencePlayer.create_level_sequence_player(world, seq, playback)
    params = ue.MovieSceneSequencePlaybackParams()
    params.position_type = ue.MovieScenePositionType.FRAME
    params.update_method = ue.UpdatePositionMethod.JUMP
    summary = {name: dict(plantedPathMm=0., maxJointErrorMm=0., maxMarkerErrorMm=0.)
               for name, _, _ in LANES}
    previous = {}
    camera = actors[CAMERA]
    transform = camera.get_actor_transform()
    aspect = camera.camera_component.get_editor_property('aspect_ratio')
    half_fov = math.radians(camera.camera_component.get_editor_property('field_of_view')) / 2
    tangent = math.tan(half_fov)
    max_extent = 0.
    for f in range(COUNT):
        params.frame = ue.FrameTime(ue.FrameNumber(f))
        player.set_playback_position(params)
        # Bound the full character AABBs in the shot; stage geometry may run off camera.
        for piece in pieces:
            center, extent = piece.get_actor_bounds(False)
            p = transform.inverse_transform_location(center)
            radius = extent.length()
            require(p.x > radius, 'Behind camera: '+piece.get_actor_label())
            width = (p.x-radius)*tangent
            max_extent = max(max_extent, (abs(p.y)+radius)/width, (abs(p.z)+radius)*aspect/width)
        for name, lane, output in LANES:
            stats = summary[name]
            for s, side in enumerate(SIDES):
                row = 2*f+s
                leg = name+' '+side
                hip, knee, ankle = joints(ROWS[row], output[row] if output else None)
                offset = V(lane-47.5, 0, 0)
                for role, expected in zip(('Thigh','Shin','Foot'), (hip,knee,ankle)):
                    p = targets[leg+role].get_actor_location()
                    err = (p-offset-expected).length()*10
                    stats['maxJointErrorMm'] = max(stats['maxJointErrorMm'], err)
                marker = actors[leg+'Foot Marker'].get_actor_location() - V(0, 0, 2.5)
                expected = offset + ankle + V(3, 0, -10)
                stats['maxMarkerErrorMm'] = max(stats['maxMarkerErrorMm'], (marker-expected).length()*10)
                if ROWS[row][12] and leg in previous:
                    stats['plantedPathMm'] += (marker - previous[leg]).length()*10
                if ROWS[row][12]:
                    previous[leg] = marker
                else:
                    previous.pop(leg, None)
    report = dict(engine=ue.SystemLibrary.get_engine_version(), map=MAP, sequence=SEQUENCE,
                  bindings=len(targets), pivotsPerExplorer=len(PARENT), attachedMeshes=len(pieces),
                  piecesPerExplorer=per_suit, trianglesPerExplorer=suits['RAW'], projectMeshes=len(models),
                  materialInstances=len(colors), stageMeshActors=dressing, frames=COUNT, fps=60,
                  maxCameraExtentFraction=max_extent, **summary)
    ue.log('GroundCompare: '+json.dumps(report))
    require(0 < max_extent < 1, 'Character outside camera framing')
    for stats in summary.values():
        require(max(stats['maxJointErrorMm'], stats['maxMarkerErrorMm']) < .01, 'Unexpected world-space pose')
    require(summary['RAW']['plantedPathMm'] > 100 and summary['GROUND']['plantedPathMm'] < .1,
            'No measurable plant repair')
    Path(os.environ['MG_REPORT']).write_text(json.dumps(report, indent=2, allow_nan=False)+'\n')


if os.environ.get('COMPARE_STAGE') == 'author':
    author()
elif os.environ.get('COMPARE_STAGE') == 'reload':
    reload_and_measure()
