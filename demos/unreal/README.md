# GroundCompare · Unreal Engine 5.9

[In-engine preview](preview.png) · [Reload measurements](result.json)

Open **GroundCompare.uproject** with Unreal Editor 5.9. The startup level is **Content → Comparison** (`/Game/Comparison`). Let shaders finish compiling, then press **Play** in the toolbar. The level’s sequence actor loops the take with one fixed camera. Press **Esc** to stop. The walk translates forward; the jump back at the end is a replay reset, not a contact error.

For single-frame inspection, stay in that level, double-click **Content → GroundCompare** (Level Sequence), enable **Lock Viewport to Camera Cuts** on the camera cut track, and drag the playhead or press **Space**. Start on frames **0–41**: follow the orange bar in the left boot against the fixed ruler. Small ticks are 5 cm apart, large ticks 20 cm. Sequencer marks the contact intervals for both feet.

- **RAW** on the left uses the unmodified two-leg input from `ground/fixture.json`. **GROUND** on the right uses the same input after `Ground.solve()` from `integrations/unreal/ground/motion_ground.py`, calling the ABI 1 native library (mode 1). The lanes differ by a constant horizontal offset. Both use the same 73 samples at 60 Hz and the same authored upper-body swing.
- Each original mechanical mannequin is an editable hierarchy of 13 actor pivots and 51 attached render pieces. These are rigid pieces, not a skinned Skeletal Mesh or a stock vendor character. Meshes and the base material are references to the installed engine’s BasicShapes. Playback needs only this project, not Python scripts, the native library or a build step.
- `result.json` records an independent UE reload. A Level Sequence player sought each saved frame; the measurement sums 3D travel of the sole markers over consecutive planted samples on each foot, excluding the wrap. Raw: **167.015 mm**; corrected: **under 0.001 mm**. This measures this take at sample times, not interpolated subframes or general walking quality.

## Regenerate or verify (optional)

From the repository root on Apple silicon with Unreal 5.9 and Python 3, run `python3 demos/unreal/rebuild.py` to remeasure a temporary copy of the shipped content. Use `python3 demos/unreal/rebuild.py --out /path/to/new/GroundCompare` for a fresh project and reload report in a **new** directory. Set `UE_EDITOR` to the full `UnrealEditor-Cmd` executable if not in the standard Epic install; `MG_LIB` can point to an equivalent native ABI 1 library. `compare.py` is run by Unreal’s Python commandlet, not standalone Python. Regeneration uses the repository’s adapter, library and fixture; only the first 17 input fields per row are passed to the solver.
