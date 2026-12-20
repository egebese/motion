"""UE 5.9 Python commandlet; launch via transfer.mjs for program and geometry validation."""

import hashlib
import json
from math import acos, atan2, degrees, dist, isfinite, remainder
import os
from pathlib import Path

import unreal as ue


ROLES = {
    'pelvis': (None, 'hip', None),
    'rear.thigh': ('rear', 'hip', 'knee'),
    'rear.shin': ('rear', 'knee', 'ankle'),
    'rear.foot': ('rear', 'ankle', None),
    'front.thigh': ('front', 'hip', 'knee'),
    'front.shin': ('front', 'knee', 'ankle'),
    'front.foot': ('front', 'ankle', None),
}
CHANNELS = ('Location.X', 'Location.Y', 'Location.Z', 'Rotation.X', 'Rotation.Y', 'Rotation.Z')
SCALE = ('Scale.X', 'Scale.Y', 'Scale.Z')
DISPLAY = ue.MovieSceneTimeUnit.DISPLAY_RATE
TICKS = ue.MovieSceneTimeUnit.TICK_RESOLUTION


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def unique_fields(pairs):
    obj = dict(pairs)
    require(len(obj) == len(pairs), 'Duplicate JSON field')
    return obj


def marks(data):
    # The validated fixed-contact protocol has no gaps; UE range ends are exclusive.
    for side in data['frames'][0]['contacts']:
        yield f'{side}.contact', 0, len(data['frames'])
    for i, event in enumerate(data['program']['events']):
        yield f"load.{i} ({event['push']} N, {event['payload']} kg)", event['from'], event['to'] + 1


def author(data):
    tools = ue.AssetToolsHelpers.get_asset_tools()
    _, name = tools.create_unique_asset_name('/Game/MotionTrace', '')
    sequence = tools.create_asset(name, '/Game', ue.LevelSequence, ue.LevelSequenceFactoryNew())
    require(sequence, 'Cannot create Level Sequence')
    frames = data['frames']
    sequence.set_display_rate(ue.FrameRate(data['fps'], 1))
    sequence.set_tick_resolution(ue.FrameRate(24000, 1))
    sequence.set_playback_start(0)
    sequence.set_playback_end(len(frames))
    for label, start, end in marks(data):
        ue.MovieSceneSequenceExtensions.add_marked_frame_range_to_sequence(
            sequence, ue.FrameNumber(start), ue.FrameNumber(end), DISPLAY, label)

    for role, (side, head, tip) in ROLES.items():
        # The newer editor subsystem requires a focused Sequencer tab, absent in a commandlet.
        binding = sequence.add_spawnable_from_class(ue.TargetPoint)
        require(binding.is_valid(), f'Cannot spawn {role}')
        binding.set_name(role)
        section = binding.add_track(ue.MovieScene3DTransformTrack).add_section()
        section.set_range(0, len(frames))
        channels = [section.get_channel(name) for name in CHANNELS]
        for name in SCALE:
            section.get_channel(name).set_default(1.0)
        pitch = 0.0
        for frame in frames:
            points = frame[side] if side else frame
            x, y, z = points[head]
            # Local +X looks down the segment; local +Y is the hinge axis. Infer
            # rotations from positions, not by permuting quaternion components.
            if tip:
                tx, ty, _ = points[tip]
                pitch += remainder(degrees(atan2(ty-y, tx-x)) - pitch, 360)
            elif not side:
                pitch = 90.0
            time = ue.FrameNumber(frame['index'])
            for channel, value in zip(channels, (100*x, 100*z, 100*y, 0.0, pitch, 0.0)):
                channel.add_key(time, value, 0.0, DISPLAY, ue.MovieSceneKeyInterpolation.LINEAR)
    return sequence


def sample(section, count, ticks_per_frame):
    require(section.get_start_frame() == 0 and section.get_end_frame() == count, 'Wrong section range')
    for name in CHANNELS:
        keys = section.get_channel(name).get_keys()
        require(len(keys) == count, f'Missing or extra {name} keys')
        for i, key in enumerate(keys):
            time = key.get_time(TICKS)
            require(time.frame_number.value == i*ticks_per_frame and time.sub_frame == 0, f'Off-clock {name} key {i}')
    values = [ue.MovieSceneSectionExtensions.evaluate_channel_keys(section, name, 0, count)
              for name in CHANNELS + SCALE]
    require(all(len(v) == count for v in values), 'Incomplete native evaluation')
    for row in zip(*values):
        require(all(map(isfinite, row)) and row[6:] == (1, 1, 1), 'Invalid transform or non-unit scale')
        x, y, z, roll, pitch, yaw = row[:6]
        yield (x/100, z/100, y/100), ue.Rotator(roll=roll, pitch=pitch, yaw=yaw)


def verify(sequence, data):
    frames, fps = data['frames'], data['fps']
    rate, ticks = sequence.get_display_rate(), sequence.get_tick_resolution()
    require(rate.numerator == fps*rate.denominator and ticks.numerator % (fps*ticks.denominator) == 0,
            'Unexpected time base')
    step = ticks.numerator // (fps*ticks.denominator)
    require(sequence.get_playback_start() == 0 and sequence.get_playback_end() == len(frames), 'Wrong playback range')
    native = ue.MovieSceneSequenceExtensions.get_marked_frames_from_sequence(sequence, TICKS)
    measured = [(m.label, m.get_start_frame().value/step, m.get_end_frame().value/step) for m in native]
    require(sorted(measured) == sorted(marks(data)), f'Contact or load timing mismatch: {measured}')
    bindings = sequence.get_spawnables()
    require(sorted(b.get_name() for b in bindings) == sorted(ROLES), 'Wrong spawnable marker roles')
    marker_mm = tip_mm = angle_deg = 0.0
    for binding in bindings:
        role = binding.get_name()
        side, head, tip = ROLES[role]
        track, = binding.find_tracks_by_type(ue.MovieScene3DTransformTrack)
        section, = track.get_sections()
        for i, (origin, rotation) in enumerate(sample(section, len(frames), step)):
            points = frames[i][side] if side else frames[i]
            start = points[head]
            marker_mm = max(marker_mm, 1000*dist(origin, start))
            f = rotation.get_forward_vector()
            if tip:
                end = points[tip]
                length = data['rig'][role.split('.')[1]]
                projected = (origin[0]+length*f.x, origin[1]+length*f.z, origin[2]+length*f.y)
                tip_mm = max(tip_mm, 1000*dist(projected, end))
                d = dist(start, end)
                a, b = (end[0]-start[0])/d, (end[1]-start[1])/d
            else:
                a, b = (1, 0) if side else (0, 1)
            # SO(3) geodesic from tr(R_expected^T R_read). The expected UE
            # basis has columns (a,0,b), (0,1,0), (-b,0,a); roll is tested too.
            r, u = rotation.get_right_vector(), rotation.get_up_vector()
            trace = a*f.x + b*f.z + r.y - b*u.x + a*u.z
            angle_deg = max(angle_deg, degrees(acos(max(-1, min(1, (trace-1)/2)))))
    require(max(marker_mm, tip_mm) <= 1 and angle_deg <= 0.1,
            f'Out of tolerance: markers {marker_mm} mm, tips {tip_mm} mm, rotation {angle_deg} deg')
    return dict(engine=ue.SystemLibrary.get_engine_version(), asset=sequence.get_path_name().split('.')[0],
                rig=data['rig']['name'], frames=len(frames), fps=rate.numerator/rate.denominator,
                ticksPerFrame=step, roles=[b.get_name() for b in bindings], ranges=measured,
                maxMarkerMm=marker_mm, maxTipMm=tip_mm, maxRotationDeg=angle_deg)


def main():
    raw = Path(os.environ['MOTION_INPUT']).read_bytes()
    digest = hashlib.sha256(raw).hexdigest()
    require(digest == os.environ['MOTION_SHA256'], 'Trace changed after validation')
    data = json.loads(raw, object_pairs_hook=unique_fields)
    require(data['status'] == 'ok' and data['diagnosis'] is None, 'Cannot import a refusal')
    asset = os.environ.get('MOTION_VERIFY')
    assets = ue.get_editor_subsystem(ue.EditorAssetSubsystem)
    sequence = assets.load_asset(asset) if asset else author(data)
    require(isinstance(sequence, ue.LevelSequence), 'Expected a Level Sequence')
    report = verify(sequence, data)
    if not asset:
        require(assets.save_loaded_asset(sequence, False), 'Failed to save Level Sequence')
    report.update(traceSha256=digest, mode='reload' if asset else 'import')
    Path(os.environ['MOTION_REPORT']).write_text(json.dumps(report, indent=2, allow_nan=False), encoding='utf-8')


main()
