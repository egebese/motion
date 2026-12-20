# Motion Ground · Blender 5.2

Open **[GroundCompare.blend](GroundCompare.blend)** with **Load UI** enabled. The scene is self-contained: no add-on, scripts, native library or network connection needed for playback. Use **Space** to play/pause or drag the Timeline. **Numpad 0** toggles the tracking camera. Press **F12** for the lit render.

[Preview at frame 10](preview.png) · [Measurements after reopening](result.json)

Both full-body GAUGE rigs play `Caution` at 60 fps. The gait was authored for 0.78 m/s; both takes travel at **0.60 m/s** to expose foot sliding. **Raw** (left) adds only linear Root travel. **Motion Ground** (right) uses the Blender integration's automatic contact detection and Rust solver. Each has its own editable action. The original in-place `Caution` is also retained.

Watch the trailing boot across frames **74 → 89 → 0 → 12**. The black mark stays where the contact segment began; the colored mark follows the heel or ball's forward position. Small ticks are 50 mm apart. The floor is fixed, the camera tracks both lanes, and the 0–89 loop omits the duplicate endpoint pose at 90. The roots advance 0.90 m per cycle, then reset with the camera.

**Peak slide** is the largest horizontal distance between any two samples in a single planted marker segment, measured from evaluated bones, not solver targets. The same authored windows score both takes: heel 0–29, ball 29–57, right side offset by 45 frames with travel unwrapped. The saved takes measured **120.05 mm raw** and **<0.01 mm corrected**. This is a sampled marker test, not a guarantee about every skin vertex or subframe. Captions and marks are baked references; they do not recompute after hand edits.

## Regenerate from the full repository

Use Blender 5.2, `zstd` on PATH, and a trusted Motion Ground ABI 1 library built for Blender's architecture. From the repository root, run in two separate processes. The first overwrites the demo `.blend`; the second opens it, remeasures both actions and writes `result.json` and `preview.png`.

```sh
set -e
BLENDER=/Applications/Blender.app/Contents/MacOS/Blender
export MG_LIB="$PWD/ground/libmotion_ground.dylib"
for file in characters/gauge/gauge.blend demos/blender/GroundCompare.blend; do
  "$BLENDER" --background --threads 2 --factory-startup --disable-autoexec \
    "$PWD/$file" --python-exit-code 1 --python "$PWD/demos/blender/compare.py"
done
```
