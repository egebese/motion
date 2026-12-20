"""Derive corpus metadata from unmodified files, without an engine or a solver."""

import hashlib
import json
import re
import struct

MOVEMENTS = ('BR', 'BW', 'FR', 'FW', 'ID', 'SR', 'SW')
CONTROL_STYLES = {'LeftHop': 'hop', 'RightHop': 'hop', 'TwoFootJump': 'jump'}


def digest(data):
    return hashlib.sha256(data).hexdigest()


def file_fields(data, path):
    return {'path': path, 'bytes': len(data), 'sha256': digest(data)}


def model(data, url, number):
    """Standard (not voxel) VRM 0.x files are binary glTF 2.0 containers."""
    magic, version, length, size, kind = struct.unpack_from('<4sIII4s', data)
    if (magic, version, length, kind) != (b'glTF', 2, len(data), b'JSON'):
        raise ValueError(f'Invalid GLB: {url}')
    gltf = json.loads(data[20:20 + size])
    vrm = gltf['extensions']['VRM']
    meta = vrm['meta']
    if meta['licenseName'] != 'CC0' or meta['allowedUserName'] != 'Everyone':
        raise ValueError(f'Unexpected VRM permissions: {url}')
    skin, = gltf['skins']
    mesh, = gltf['meshes']
    primitive, = mesh['primitives']
    bones = {b['bone']: b['node'] for b in vrm['humanoid']['humanBones']}
    required = [side + joint for side in ('left', 'right') for joint in ('UpperLeg', 'LowerLeg', 'Foot')]
    if any(bones.get(b) not in skin['joints'] for b in required):
        raise ValueError(f'Incomplete biped chains: {url}')
    # Ignore colors, vertex ordering, seam duplication, labels and indices.
    attributes = primitive['attributes']
    pos = gltf['accessors'][attributes['POSITION']]
    view = gltf['bufferViews'][pos['bufferView']]
    if (pos['componentType'], pos['type'], view.get('byteStride', 12), view['buffer']) != (5126, 'VEC3', 12, 0):
        raise ValueError(f'Expected packed float positions: {url}')
    if not {'WEIGHTS_0', 'JOINTS_0'} <= attributes.keys() or data[24 + size:28 + size] != b'BIN\x00':
        raise ValueError(f'Expected embedded skin geometry: {url}')
    start = 28 + size + view.get('byteOffset', 0) + pos.get('byteOffset', 0)
    points = {data[i:i + 12] for i in range(start, start + 12 * pos['count'], 12)}
    code = f'{number:03}'
    key = f'pm-{code}'
    folder = 'development' if number == 1 else 'models'
    return {
        'id': key, 'characterId': key, 'source': 'polygonal-mind', 'label': meta['title'],
        'rigFamily': 'polygonal-mind-mixamo', 'jointCount': len(skin['joints']),
        'geometrySha256': digest(b''.join(sorted(points))), 'url': url,
        **file_fields(data, f'{folder}/{code}.glb'),
    }


def pose_fingerprint(rows, first, count):
    """Screen for repeated sampled rotations under sign, side or timing changes."""
    h = hashlib.sha256()
    for i in range(17):
        frame = rows[first + round((count - 1) * i / 16)].split()
        if len(frame) != 72:
            raise ValueError('Expected 3 translation and 69 rotation channels')
        # At each normalized time, discard translation, signs and joint order.
        # Include all rotations, not just feet (different styles can share a gait).
        h.update(struct.pack('<69H', *sorted(round(abs(float(x)) * 10) for x in frame[3:])))
    return h.hexdigest()


def clip(data, cuts, movement):
    style = cuts['STYLE_NAME']
    name = f'{style}_{movement}'
    key = f'100style-{style}-{movement}'.lower()
    folder = 'development' if style == 'Neutral' else 'clips'
    start, stop = (int(cuts[f'{movement}_{bound}']) for bound in ('START', 'STOP'))
    match = re.search(rb'\nMOTION\nFrames: (\d+)\nFrame Time: ([.0-9]+)\n', data)
    if not match or not data.startswith(b'HIERARCHY\nROOT Hips\n'):
        raise ValueError(f'Unexpected BVH header: {name}')
    count = int(match[1])
    if not 0 <= start < stop <= count:
        raise ValueError(f'Out-of-range author cuts: {name} [{start}, {stop}) of {count}')
    rows = data.splitlines()
    first = data.count(b'\n', 0, match.end())
    if count != len(rows) - first:
        raise ValueError(f'BVH frame count mismatch: {name}')
    control = 'idle' if movement == 'ID' else CONTROL_STYLES.get(style)
    return {
        'id': key, 'motionId': key, 'source': '100style', 'label': name,
        'actorId': '100style-actor', 'style': style, 'movementType': movement,
        'category': 'control' if control else 'gait', 'controlType': control,
        'animationIndex': 0, 'metresPerUnit': 0.01, 'frameCount': count,
        'frameTime': float(match[2]), 'startFrame': start, 'stopFrame': stop,
        'poseFingerprint': pose_fingerprint(rows, first, count),
        'member': f'100STYLE/{style}/{name}.bvh',
        **file_fields(data, f'{folder}/{name}.bvh'),
    }


def unique(rows, fields):
    for field in fields:
        if len({r[field] for r in rows}) != len(rows):
            raise ValueError(f'Duplicate {field}')


def inventory(sources_hash, models, clips):
    unique(models, ['id', 'characterId', 'url', 'geometrySha256'])
    unique(clips, ['id', 'motionId', 'member', 'poseFingerprint'])
    unique(models + clips, ['sha256', 'path'])
    return {'schemaVersion': 1, 'sourcesSha256': sources_hash, 'models': models, 'clips': clips}
