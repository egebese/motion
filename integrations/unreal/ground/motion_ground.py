"""Motion Ground ABI 1 and UE 5.9 Sequencer adapter. See transfer.mjs for the commandlet."""

import ctypes as c
from hashlib import sha256
import json
from math import atan2, degrees, dist, hypot, isfinite, remainder
import os
from pathlib import Path

import unreal as ue


class Ground:
    """One native module. solve() accepts frame-major rows of 17 world-metre inputs."""

    def __init__(self, path):
        self.lib = c.CDLL(str(Path(path).resolve(strict=True)))
        self.lib.mg_version.argtypes = []
        self.lib.mg_version.restype = c.c_uint32
        if self.lib.mg_version() != 1:
            raise ValueError('Expected Motion Ground ABI 1')
        self.lib.mg_buffer.argtypes = [c.c_uint32] * 2
        self.lib.mg_buffer.restype = c.POINTER(c.c_double)
        self.lib.mg_solve.argtypes = [c.c_uint32] * 5 + [c.c_double] * 2
        self.lib.mg_solve.restype = c.c_uint32

    def solve(self, rows, chains, looped, blend, max_root, max_limb, mode=1, *, detect_hz=None,
              floor=0., preserve_roll=False, velocity_delta=None, path_delta=None, pivot_offset=None):
        """Return 15 output doubles per row, copied before the next TLS buffer request."""
        require(1 <= chains <= 8 and len(rows) % chains == 0, 'Invalid chain count')
        frames = len(rows) // chains
        require(2 <= frames <= 8192 and looped in (0, 1) and mode in (0, 1, 2)
                and 0 <= blend <= 120 and 0 <= max_root <= 1 and 0 <= max_limb <= 2,
                'Invalid solve options')
        slab = self.lib.mg_buffer(frames, chains)
        require(slab, 'mg_buffer failed')
        for i, row in enumerate(rows):
            require(len(row) == 17, f'Invalid input width at row {i}')
            for k, value in enumerate(row):
                slab[32*i+k] = value
            # Never seed a reference result; fail if native code leaves a slot unwritten.
            for k in range(17, 32):
                slab[32*i+k] = float('nan')
        if detect_hz is not None:
            detect = self.lib.mg_detect
            detect.argtypes = [c.c_uint32] * 3 + [c.c_double] * 2
            detect.restype = c.c_uint32
            status = detect(frames, chains, looped, detect_hz, floor)
            require(status == 0, f'mg_detect returned {status}')
        if preserve_roll or velocity_delta is not None or path_delta is not None or pivot_offset is not None:
            require(pivot_offset is None or (velocity_delta is None and path_delta is None),
                    'Expected pivot_offset without other travel hints')
            require(detect_hz is not None and (not looped or velocity_delta is not None or path_delta is not None),
                    'Roll repair needs detect_hz and an explicit change on loops')
            flags = 8 if velocity_delta is None else (3 if looped else 1)
            if path_delta is not None:
                require(velocity_delta is None and len(path_delta) == 2 * frames,
                        'Expected one XZ displacement per frame and no velocity_delta')
                flags = 6 if looped else 4
                for f in range(frames):
                    slab[32*f*chains+18] = path_delta[2*f]
                    slab[32*f*chains+19] = path_delta[2*f+1]
            vx, vz = (0., 0.) if velocity_delta is None else velocity_delta
            if pivot_offset is not None:
                flags, vx = 16, pivot_offset
            walk = self.lib.mg_solve_walk
            walk.argtypes = [c.c_uint32] * 5 + [c.c_double] * 5
            walk.restype = c.c_uint32
            code = walk(frames, chains, flags, mode, blend, max_root, max_limb, detect_hz, vx, vz)
            require(code != 5, 'Insufficient walk evidence; keep the original take')
        else:
            code = self.lib.mg_solve(frames, chains, looped, mode, blend, max_root, max_limb)
        require(code == 0, f'Motion Ground solve returned {code}')
        result = [slab[32*i+17:32*i+32] for i in range(len(rows))]
        require(all(all(map(isfinite, r)) for r in result), 'Invalid native output')
        return result


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def cm(p):
    # Ground +X left, +Y up, +Z forward; UE +X forward, +Y right, +Z up.
    return ue.Vector(100*p[2], -100*p[0], 100*p[1])


def metres(p):
    return [-p.y/100, p.z/100, p.x/100]


SIDES = ('Left', 'Right')
PARENTS = {'Pelvis': None}
for side in SIDES:
    PARENTS[side + 'Thigh'] = 'Pelvis'
    PARENTS[side + 'Shin'] = side + 'Thigh'
    PARENTS[side + 'Foot'] = side + 'Shin'
LINK_CM = 42.0
CHANNELS = ('Location.X', 'Location.Y', 'Location.Z', 'Rotation.X', 'Rotation.Y', 'Rotation.Z')
SCALE = ('Scale.X', 'Scale.Y', 'Scale.Z')
DISPLAY = ue.MovieSceneTimeUnit.DISPLAY_RATE
TICKS = ue.MovieSceneTimeUnit.TICK_RESOLUTION


def contact_ranges(rows):
    for i, side in enumerate(SIDES):
        start = None
        for f in range(len(rows)//2 + 1):
            planted = f < len(rows)//2 and rows[2*f+i][12] == 1
            if planted and start is None:
                start = f
            if not planted and start is not None:
                yield side + '.plant', start, f
                start = None


def link(start, end):
    # Align local -Z with the segment; standing vertical is zero pitch and roll.
    d = end - start
    require(abs(d.length() - LINK_CM) < 0.01, 'Expected 42 cm thigh and shin')
    rot = ue.Rotator(roll=degrees(atan2(-d.y, hypot(d.x, d.z))),
                     pitch=degrees(atan2(d.x, -d.z)), yaw=0.0)
    return ue.Transform(location=start, rotation=rot)


def joints(row, output):
    if output is None:
        return cm(row[:3]), cm(row[3:6]), cm(row[6:9])
    # Only the proximal point needs the common translation added to it.
    return cm(row[:3]) + cm(output[:3]), cm(output[3:6]), cm(output[6:9])


def local_pose(rows, frame, solved):
    pair = [joints(rows[i], solved[i] if solved is not None else None)
            for i in (2*frame, 2*frame+1)]
    pelvis = ue.Transform(location=(pair[0][0] + pair[1][0]) * 0.5)
    yield 'Pelvis', pelvis
    for side, (hip, knee, ankle) in zip(SIDES, pair):
        thigh = link(hip, knee)
        shin = link(knee, ankle)
        foot = ue.Transform(location=ankle)  # Flat foot, identity world orientation.
        yield side + 'Thigh', thigh.make_relative(pelvis)
        for label, child, parent in [('Shin', shin, thigh), ('Foot', foot, shin)]:
            local = child.make_relative(parent)
            local.translation = ue.Vector(0, 0, -LINK_CM)
            yield side + label, local


def author(rows, solved=None):
    count = len(rows)//2
    tools = ue.AssetToolsHelpers.get_asset_tools()
    suffix = 'Solved' if solved is not None else 'Source'
    _, name = tools.create_unique_asset_name('/Game/MotionGround' + suffix, '')
    sequence = tools.create_asset(name, '/Game', ue.LevelSequence, ue.LevelSequenceFactoryNew())
    require(sequence, 'Cannot create Level Sequence')
    sequence.set_display_rate(ue.FrameRate(60, 1))
    sequence.set_tick_resolution(ue.FrameRate(24000, 1))
    sequence.set_playback_start(0)
    sequence.set_playback_end(count)
    for label, start, end in contact_ranges(rows):
        ue.MovieSceneSequenceExtensions.add_marked_frame_range_to_sequence(
            sequence, ue.FrameNumber(start), ue.FrameNumber(end), DISPLAY, label)

    bindings, channels, angles = {}, {}, {}
    for role, parent in PARENTS.items():
        # Sequence-level spawning also works when there is no focused Sequencer tab.
        binding = sequence.add_spawnable_from_class(ue.TargetPoint)
        require(binding.is_valid(), f'Cannot add {role}')
        binding.set_name(role)
        bindings[role] = binding
        if parent:
            attach = binding.add_track(ue.MovieScene3DAttachTrack).add_section()
            attach.set_range(0, count)
            attach.set_constraint_binding_id(sequence.get_binding_id(bindings[parent]))
            for field in ('location', 'rotation', 'scale'):
                attach.set_editor_property('attachment_' + field + '_rule', ue.AttachmentRule.KEEP_RELATIVE)
        section = binding.add_track(ue.MovieScene3DTransformTrack).add_section()
        section.set_range(0, count)
        for axis in SCALE:
            section.get_channel(axis).set_default(1.0)
        channels[role] = [section.get_channel(axis) for axis in CHANNELS]
        angles[role] = (0, 0, 0)
    for f in range(count):
        time = ue.FrameNumber(f)
        for role, local in local_pose(rows, f, solved):
            p, r = local.translation, local.rotation.rotator()
            angles[role] = tuple(a + remainder(b-a, 360) for a, b in
                                 zip(angles[role], (r.roll, r.pitch, r.yaw)))
            for channel, value in zip(channels[role], (p.x, p.y, p.z) + angles[role]):
                channel.add_key(time, value, 0.0, DISPLAY, ue.MovieSceneKeyInterpolation.LINEAR)
    return sequence


def curves(sequence, rows):
    """Read native channels and check attachment graph and timing, including the final sample."""
    count = len(rows)//2
    rate, ticks = sequence.get_display_rate(), sequence.get_tick_resolution()
    require(rate.numerator == 60*rate.denominator and ticks.numerator == 24000*ticks.denominator
            and sequence.get_playback_start() == 0 and sequence.get_playback_end() == count,
            'Unexpected time base or playback range')
    marks = ue.MovieSceneSequenceExtensions.get_marked_frames_from_sequence(sequence, TICKS)
    actual = [(m.label, m.get_start_frame().value/400, m.get_end_frame().value/400) for m in marks]
    require(sorted(actual) == sorted(contact_ranges(rows)), 'Unexpected plant times')
    bindings = sequence.get_spawnables()
    require(sorted(b.get_name() for b in bindings) == sorted(PARENTS), 'Wrong articulated rig')
    channels = {}
    for binding in bindings:
        role = binding.get_name()
        parent = PARENTS[role]
        attachments = binding.find_tracks_by_type(ue.MovieScene3DAttachTrack)
        if parent:
            track, = attachments
            attach, = track.get_sections()
            target = sequence.resolve_binding_id(attach.get_constraint_binding_id())
            require(target.is_valid() and target.get_name() == parent and attach.get_start_frame() == 0
                    and attach.get_end_frame() == count, f'Invalid {role} attachment')
            for field in ('location', 'rotation', 'scale'):
                rule = attach.get_editor_property('attachment_' + field + '_rule')
                require(rule == ue.AttachmentRule.KEEP_RELATIVE, f'Invalid {role} {field} rule')
        else:
            require(not attachments, 'Pelvis cannot have a parent')
        track, = binding.find_tracks_by_type(ue.MovieScene3DTransformTrack)
        section, = track.get_sections()
        require(section.get_start_frame() == 0 and section.get_end_frame() == count, f'Bad {role} range')
        for axis in CHANNELS:
            keys = section.get_channel(axis).get_keys()
            require(len(keys) == count, f'Wrong key count: {role} {axis}')
            for f, key in enumerate(keys):
                time = key.get_time(TICKS)
                require(time.frame_number.value == 400*f and time.sub_frame == 0, f'Off-clock {role} key')
        values = [ue.MovieSceneSectionExtensions.evaluate_channel_keys(section, axis, 0, count)
                  for axis in CHANNELS + SCALE]
        require(all(len(v) == count for v in values), f'Incomplete {role} evaluation')
        channels[role] = zip(*values)
    return channels


def world_pose(channels):
    world = {}
    for role, parent in PARENTS.items():
        values = next(channels[role])
        require(all(map(isfinite, values)) and values[6:] == (1, 1, 1), f'Invalid transform: {role}')
        x, y, z, roll, pitch, yaw = values[:6]
        if role.endswith(('Shin', 'Foot')):
            require(dist((x, y, z), (0, 0, -LINK_CM)) < 1e-6, f'Stretched link: {role}')
        local = ue.Transform(location=ue.Vector(x, y, z), rotation=ue.Rotator(roll=roll, pitch=pitch, yaw=yaw))
        world[role] = local * world[parent] if parent else local
    return world


def measure(sequence, rows, expected=None):
    """FK from Sequencer only; recover actual native inputs or validate solved joint and marker paths."""
    channels = curves(sequence, rows)
    sampled = []
    previous = [None, None]
    max_joint = max_marker = max_angle = planted_path = 0.0
    for frame in range(len(rows)//2):
        world = world_pose(channels)
        for chain, side in enumerate(SIDES):
            i = 2*frame + chain
            row = rows[i]
            hip, knee, foot = (world[side + name] for name in ('Thigh', 'Shin', 'Foot'))
            positions = (hip.translation, knee.translation, foot.translation)
            target = joints(row, expected[i] if expected is not None else None)
            max_joint = max(max_joint, *((a-b).length() for a, b in zip(positions, target)))
            q = foot.rotation
            max_angle = max(max_angle, degrees(2*atan2(hypot(q.x, q.y, q.z), abs(q.w))))
            # Both switch-frame markers belong to this same flat foot. At the end
            # of a planted interval compare the previous marker, not its replacement.
            offset = cm(row[9:12]) - cm(row[6:9])
            old_offset = cm(row[13:16]) - cm(row[6:9])
            marker, old = foot.transform_location(offset), foot.transform_location(old_offset)
            max_marker = max(max_marker, (marker-target[2]-offset).length(), (old-target[2]-old_offset).length())
            if row[12] and previous[chain] is not None:
                planted_path += (old-previous[chain]).length()
            previous[chain] = marker if row[12] else None
            if expected is None:
                sampled.append(metres(positions[0]) + metres(positions[1]) + metres(positions[2])
                               + metres(marker) + [row[12]] + metres(old) + [row[16]])
    require(max(max_joint, max_marker) <= 0.025 and max_angle <= 0.05,
            f'FK mismatch: joint {max_joint} cm, marker {max_marker} cm, foot {max_angle} deg')
    return sampled, dict(asset=sequence.get_path_name().split('.')[0], maxJointMm=10*max_joint,
                         maxMarkerMm=10*max_marker, maxFootDeg=max_angle, plantedPathMm=10*planted_path)


def main():
    env = os.environ
    raw = Path(env['MG_FIXTURE']).read_bytes()
    digest = sha256(raw).hexdigest()
    require(digest == env['MG_DIGEST'], 'Fixture changed during run')
    data = json.loads(raw)
    flat = data['rows']
    require(data['fps'] == 60 and data['chains'] == 2 and len(flat) == 64*data['frames']
            and all(map(isfinite, flat)), 'Expected two finite 32-slot rows per 60 Hz frame')
    rows = [flat[i:i+17] for i in range(0, len(flat), 32)]
    solver = Ground(env['MG_LIB'])
    options = (2, data['looped'], data['blend'], data['maxRoot'], data['maxLimb'])
    reference = solver.solve(rows, *options)
    error = max(abs(v-flat[32*i+17+j]) for i, out in enumerate(reference) for j, v in enumerate(out))
    require(error <= 1e-8, f'Native result disagrees with ABI fixture: {error}')

    assets = ue.get_editor_subsystem(ue.EditorAssetSubsystem)
    reload = env['MG_STAGE'] == 'reload'
    source = assets.load_asset(env['MG_SOURCE']) if reload else author(rows)
    require(isinstance(source, ue.LevelSequence), 'Missing source Level Sequence')
    sampled, before = measure(source, rows)
    # Drive the actual correction from Unreal FK, not the precomputed fixture results.
    solved = solver.solve(sampled, *options)
    delta = max(abs(a-b) for ref, out in zip(reference, solved) for a, b in zip(ref[:13], out[:13]))
    require(delta <= 0.00025, f'UE-sampled solve differs from reference by {delta} metres')
    result = assets.load_asset(env['MG_SOLVED']) if reload else author(sampled, solved)
    require(isinstance(result, ue.LevelSequence), 'Missing corrected Level Sequence')
    _, after = measure(result, rows, reference)
    if not reload:
        for asset in (source, result):
            require(assets.save_loaded_asset(asset, False), 'Failed to save Level Sequence')
    report = dict(engine=ue.SystemLibrary.get_engine_version(), stage=env['MG_STAGE'], abi=1, mode=1,
                  fixtureSha256=digest, frames=data['frames'], fps=60, chains=2,
                  maxNativeError=error, maxSampledSolveMm=1000*delta,
                  source=before, corrected=after, asset=after['asset'])
    Path(env['MG_REPORT']).write_text(json.dumps(report, indent=2, allow_nan=False), encoding='utf-8')


if os.environ.get('MG_STAGE') in ('author', 'reload'):
    main()
