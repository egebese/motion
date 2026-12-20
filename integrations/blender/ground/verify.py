"""Run in a private Blender process with characters/gauge/gauge.blend open. See README."""

import json
from math import isfinite
import os
from pathlib import Path
import sys

import bpy

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
sys.dont_write_bytecode = True
sys.path.insert(0, str(HERE))
import motion_ground as ground


def fixture_check(library, path):
    fixture = json.loads(path.read_text())
    frames, chains = fixture['frames'], fixture['chains']
    rows = fixture['rows']
    if fixture['fps'] != 60 or len(rows) != frames * chains * 32 or not all(map(isfinite, rows)):
        raise ValueError('Expected finite frame-major Motion Ground ABI rows at 60 Hz')
    samples = (rows[i:i+17] for i in range(0, len(rows), 32))
    actual = ground.solve(library, frames, chains, fixture['looped'], fixture['blend'],
                          fixture['maxRoot'], fixture['maxLimb'], samples)
    error, worst_row, column = max((abs(value - rows[32*i + j]), i, j)
                                   for i, row in enumerate(actual)
                                   for j, value in enumerate(row, start=17))
    return {'frames': frames, 'chains': chains, 'compared': frames * chains * 15,
            'maxAbsError': error, 'worstFrame': worst_row // chains,
            'worstChain': worst_row % chains, 'worstColumn': column, 'passed': error <= 1e-8}


def run():
    source = (ROOT / 'characters/gauge/gauge.blend').resolve()
    if not bpy.app.background or Path(bpy.data.filepath).resolve() != source:
        raise RuntimeError('Open characters/gauge/gauge.blend in a private background process')
    destination, = sys.argv[sys.argv.index('--') + 1:]
    destination = Path(destination).resolve()
    report_path = Path(os.environ['MG_REPORT']).resolve()
    fixture_path = Path(os.environ['MG_FIXTURE']).resolve()
    library = os.environ['MG_LIB']
    if destination.suffix != '.blend' or len({
            destination, report_path, source, fixture_path, Path(library).resolve()}) != 5:
        raise ValueError('Use distinct input, output .blend and report paths')
    fixture = fixture_check(library, fixture_path)
    clips = json.loads((ROOT / 'studies/11-escort/clips.json').read_text())
    clip = next(c for c in clips if c['id'] == 'Caution')
    context = bpy.context
    rig = bpy.data.objects['Gauge']
    context.view_layer.objects.active = rig
    source_action = bpy.data.actions[clip['id']]
    ground.register()
    cases = []
    for speed, automatic in ((.68, True), (.78, True), (.68, False), (.78, False)):
        data = rig.animation_data
        data.action = source_action
        data.action_slot = source_action.slots[0]
        # The source never keys Root. Clear the last take's value on reassignment.
        rig.pose.bones['Root'].location = (0., 0., 0.)
        context.scene.frame_set(0)
        status = (bpy.ops.object.motion_ground(speed=speed) if automatic else
                  bpy.ops.object.motion_ground(speed=speed, stance=clip['stance']))
        if 'FINISHED' not in status or data.action == source_action:
            raise RuntimeError('Motion Ground did not create an editable action')
        case = json.loads(data.action[ground.REPORT_KEY])
        if automatic:
            replay = ground.read_take(context, rig, clip['frames'], 0.)
            case['reference'] = ground.measure(replay, case['stride'], clip['stance'], (clip['stance']+1)//2)
        case['passed'] = (case['automatic'] == automatic and case['frames'] == clip['frames'] + 1 and case['fps'] == 60
                          and (not automatic or case['reference']['slideMm'] < 1)
                          and case['raw']['slideMm'] > 1 > case['baked']['slideMm']
                          and case['baked']['heightMm'] < 1 and case['jointErrorMm'] < .1
                          and case['markerOffsetErrorMm'] < .1 and case['lengthChangeMm'] < .01)
        cases.append(case)
    passed = fixture['passed'] and all(case['passed'] for case in cases)
    report = {'host': 'Blender', 'version': bpy.app.version_string, 'abi': 1, 'mode': 1,
              'fixture': fixture, 'cases': cases, 'passed': passed}
    if passed:
        data.action = bpy.data.actions[cases[0]['action']]
        data.action_slot = data.action.slots[0]
        context.scene.frame_set(0)
        context.preferences.filepaths.save_version = 0
        result = bpy.ops.wm.save_as_mainfile(filepath=str(destination), compress=True)
        if 'FINISHED' not in result:
            raise RuntimeError('Could not save the baked file')
        report['blend'] = destination.name
    report_path.write_text(json.dumps(report, indent=2, allow_nan=False) + '\n')
    if not passed:
        raise RuntimeError(f'Motion Ground check failed; see {report_path}')
    print(f'Motion Ground: saved {destination} and {report_path}')


if __name__ == '__main__':
    run()
