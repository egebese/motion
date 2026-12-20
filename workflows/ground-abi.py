"""Call the actual shared library in a fresh process and verify against Wasm."""
import ctypes as c
import hashlib
import json
import math
from pathlib import Path
import sys

source = Path(__file__).resolve().parents[1] / 'ground'
path = Path(sys.argv[1]).resolve(strict=True)
expected = json.loads((source / 'fixture.json').read_text())
lib = c.CDLL(str(path))
u, d = c.c_uint32, c.c_double
lib.mg_version.argtypes = []
lib.mg_version.restype = u
lib.mg_buffer.argtypes = [u, u]
lib.mg_buffer.restype = c.POINTER(d)
lib.mg_solve.argtypes = [u] * 5 + [d, d]
lib.mg_solve.restype = u
lib.mg_detect.argtypes = [u, u, u, d, d]
lib.mg_detect.restype = u
if lib.mg_version() != 1:
    raise RuntimeError('Expected ABI 1')
frames, chains = expected['frames'], expected['chains']
rows = expected['rows']
slab = lib.mg_buffer(frames, chains)
if not slab or len(rows) != frames * chains * 32:
    raise RuntimeError('Unexpected buffer shape')
for base in range(0, len(rows), 32):
    for k in range(17):
        slab[base+k] = rows[base+k]
status = lib.mg_solve(frames, chains, expected['looped'], 1, expected['blend'],
                      expected['maxRoot'], expected['maxLimb'])
if status:
    raise RuntimeError(f'mg_solve: {status}')
worst = 0.0
for i, value in enumerate(rows):
    if i % 32 >= 17:
        err = abs(slab[i] - value)
        if not math.isfinite(err) or err > 1e-8:
            raise RuntimeError(f'Wrong output {i}: {slab[i]} vs {value}')
        worst = max(worst, err)
# Rebuild observations with no prior flags and require newly inferred contacts.
for base in range(0, len(rows), 32):
    for k in range(17):
        slab[base+k] = 0 if k in (12, 16) else rows[base+k]
if lib.mg_detect(frames, chains, expected['looped'], expected['fps'], 0):
    raise RuntimeError('Automatic contact detector rejected the fixture')
plants = [sum(slab[i] == 1 for i in range(leg * 32 + 12, len(rows), chains * 32)) for leg in range(chains)]
if any(not 0 < n < frames for n in plants):
    raise RuntimeError(f'Invalid support counts {plants}')
print(json.dumps(dict(platform=sys.platform, library=path.name, sha256=hashlib.sha256(path.read_bytes()).hexdigest(),
                      frames=frames, chains=chains, maxError=worst, detectedFrames=plants)))
