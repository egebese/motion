# Motion Ground for Blender · GAUGE

The operator bakes an editable **copy** of an in-place GAUGE gait. It keys travel and the shared correction on `Root`, then local quaternion rotations on `Thigh`, `Shin` and `Foot` on each side. The original toe roll, twist channels and upper body stay in the copy. Playback needs no add-on or native library.

## Use in Blender 5.2

1. Open [gauge.blend](../../../characters/gauge/gauge.blend). Run [motion_ground.py](motion_ground.py) once in the Text Editor. Select the `Gauge` armature and choose `Caution` in the Action Editor.
2. In Object Mode select **Object → Motion Ground: Bake GAUGE Contacts**. Choose a trusted, absolute path to the native Motion Ground library for Blender's architecture (or launch Blender with `MG_LIB` set). Enter speed in m/s and leave **Last loaded phase = 0** to detect contacts from the animated heels and forefeet. The handoff control is ignored in this mode. To reproduce the labelled control, set **57** for `Caution` with handoff **0** for midpoint (frame 29). The other [published labels](../../../studies/11-escort/clips.json) are 43 for `Patrol` and 31 for `March`.
3. Inspect the new action and its `motion_ground_report` JSON custom property. Save As a new file. To switch back to an original in-place action, reset the `Root` pose bone's location after switching: the original actions do not key that channel.

This adapter expects the original GAUGE hierarchy and object transform, one Blender unit per metre and a loop `0..N` at the scene frame rate. It detects supports, not arbitrary skeletons or game speed. Manual mode assumes an even loop with alternating contacts starting at 0 and N/2. If editing the handoff, choose a phase where both markers are flat. The baked root already includes forward travel; do not apply a second gameplay translation.

## Headless check

From the repository root, set `MG_LIB` to an absolute path to the built `libmotion_ground.dylib` and `MG_FIXTURE` to the shared [ABI 1](../../../ground/ABI.md) JSON fixture. Use a private Blender process and an unused output path. For example, on T9:

```sh
: "${MG_LIB:?Set the absolute native library path}" "${MG_FIXTURE:?Set the fixture path}"
job=$(mktemp -d "${TMPDIR:-/tmp}/ground-blender.XXXXXX") || exit 1
export MG_LIB MG_FIXTURE MG_REPORT="$job/report.json"
TMPDIR="$job" /Applications/Blender.app/Contents/MacOS/Blender \
  --background --threads 2 --factory-startup --disable-autoexec \
  "$PWD/characters/gauge/gauge.blend" --python-exit-code 1 \
  --python "$PWD/integrations/blender/ground/verify.py" -- "$job/gauge-ground.blend"
```

Require exit code zero and `passed: true` in `MG_REPORT`. The script saves four corrected `Caution` actions: automatic and labelled at 0.68 and 0.78 m/s. `reference` scores each automatic bake on the original authored windows, independently of the inferred spans. The script never saves back to the source file. The shared fixture uses `fps: 60`, `frames`, `chains`, `looped`, `blend`, `maxRoot`, `maxLimb` and flat frame-major `rows` of 32 doubles per chain. Only columns 0–16 go to Rust. All 15 returned fields must match columns 17–31 within `1e-8` absolute error in mode 1.

## What the report measures

The adapter samples the evaluated bone heads, converting Blender `(x, y, z)` to `(x, z, −y)` and adding forward travel to the raw take only. It feeds Rust the old heel and new ball at transfer. After inserting keys it seeks every frame again and reads **evaluated forward kinematics**, not the solver's requested positions. Each heel segment includes the pivot, as does each ball segment. The right stance continues across the seam; both evaluations of the repeated endpoint are included, offset by one stride.

`slideMm` is the maximum pairwise horizontal distance within any one labelled marker segment. `heightMm` is maximum absolute distance from the floor. Both corrected maxima must be below 1 mm, with raw slide above 1 mm. The check also bounds joint reconstruction and ankle-relative marker offset errors to 0.1 mm, and link length changes to 0.01 mm, across all frames including swings. This tests sampled bone markers, not every skin vertex, subframe interpolation or collision clearance.
