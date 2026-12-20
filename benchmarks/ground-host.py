"""Embedded Python only. Re-solve each take through the actual adapters."""
from array import array
import json
from math import isfinite
import os
from pathlib import Path
import sys

host = os.environ['MG_HOST']
folder = Path(os.environ['MG_BATCH'])
lib = os.environ['MG_LIB']
sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'integrations' / host / 'ground'))
import motion_ground as ground

if host == 'blender':
    import bpy
    version = bpy.app.version_string
elif host == 'unreal':
    import unreal
    version = unreal.SystemLibrary.get_engine_version()
    solver = ground.Ground(lib)
else:
    raise ValueError('Expected Blender or Unreal')

manifest = json.loads((folder / 'batch.json').read_text())
worst = count = values = 0
for case in manifest['cases']:
    data = array('d')
    data.frombytes((folder / case['file']).read_bytes())
    size = 32 * case['frames'] * case['chains']
    hint = case.get('hint')
    if len(data) != size + {None: 0, 'path': 2 * case['frames'], 'velocity': 2, 'pivot': 1}[hint]:
        raise ValueError(f"Incorrect binary length: {case['id']}")
    rows = [data[i:i+17] for i in range(0, size, 32)]
    options = tuple(case[k] for k in ('chains', 'looped', 'blend', 'maxRoot', 'maxLimb'))
    detection = dict(detect_hz=case.get('hz'), preserve_roll=case.get('preserveRoll', False))
    if hint == 'pivot':
        detection['pivot_offset'] = data[size]
    elif hint:
        detection[hint + '_delta'] = data[size:]
    result = (ground.solve(lib, case['frames'], *options, rows, **detection) if host == 'blender'
              else solver.solve(rows, *options, **detection))
    for i, out in enumerate(result):
        for j, value in enumerate(out):
            diff = abs(value - data[32*i + 17 + j])
            if not isfinite(diff) or diff > 1e-8:
                raise RuntimeError(f"{case['id']} row {i} field {j}: difference {diff}")
            worst = max(worst, diff)
        values += len(out)
    count += 1
report = dict(digest=manifest['digest'], version=version, cases=count, values=values, maxError=worst, ok=True)
Path(os.environ['MG_BATCH_REPORT']).write_text(json.dumps(report, allow_nan=False))
print(report)
