# Study 03 · Blender transfer

From the repository root, with Blender 5.2 and its bundled glTF importer/exporter:

```sh
job=$(mktemp -d "$PWD/blender-job.XXXXXX") || exit 1
node workflows/export.mjs "$job/trace.json" && \
TMPDIR="$job" /Applications/Blender.app/Contents/MacOS/Blender \
  --background --factory-startup --disable-autoexec --python-exit-code 1 \
  --python integrations/blender/transfer.py -- "$job/trace.json" "$job/result"
```

For a custom program append its JSON path to the `node` command. The Blender arguments after `--` are the input trace and a **new directory** under an existing parent. Use a dedicated factory process, never an open project. The script resets this private session twice, refuses an existing destination, and checks the trace before creating output. It accepts successful `motion.trace/1` Study 03 clips only: metres, 121 ordered frames at 60 Hz, matching selected body, rigid sagittal links, and both contacts planted at the programmed supports. It does not re-solve loads or certify the program.

- `motion.blend`: editable seven-bone armature, keyed pelvis translation and relative leg/foot quaternions, skinned modular figure, ankle datums and support plates. Each rigid part has one unit-weight influence; both passes check every vertex. Soles are illustrative, not collision geometry.
- `motion.glb`: sampled Y-up animation and skin, not solver logic. Wire `(x,y,z)` maps to Blender `(x,−z,y)` in metres. Bone +Y follows the link; +Z points along Blender +Y. The trace has no twist, torso or shoe rotations, so roll is fixed, the pelvis stays upright and shoes face +X.
- `report.json`: input SHA-256, host version, thresholds, `authored` and `roundtrip` maxima and per-frame errors. The second pass imports the GLB into an empty scene. Both compare evaluated world joint heads, thigh/shin tails, full bone orientations (sign-invariant quaternion angle), and one matching deformed vertex per bone to the source-derived frames. glTF does not encode terminal display lengths. Source index `i` maps directly to Blender frame `i` and GLB time `i/60` s, without fitting an offset. All sampled key times are checked.

The shin housing starts at least 30 mm from its ankle. For a sagittal ankle-to-knee vector `(dx,dz)` in Blender, a full-radius section at axial distance `s` clears its own plane by 1 mm if `s dz ≥ radius |dx| + .001 length`. Choose the largest required inset over every sample, once per housing, or reject if it cannot fit. This changes rigid **appearance** only: no per-frame warping, joint edit, velocity correction or change to the separate collision capsule. Run the [Three check](../README.md) to measure both after conversion.
 
Require exit code zero **and** `passed: true`. Above 1 mm for endpoints or skin probes, 0.1° for orientation, or 0.0001 frame for the clock, the job fails. Failed output may remain for diagnosis. This is a sampled Blender-to-Blender interchange check, not an interpolation, collision or other-engine guarantee.
