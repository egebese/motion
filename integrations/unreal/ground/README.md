# Motion Ground → Unreal Engine 5.9

Two entry points use the same [native ABI](../../../ground/ABI.md). The **commandlet** runs in Unreal Editor's embedded Python and calls the native Rust library through `ctypes`. It saves editable Level Sequences, then **starts a fresh editor process** to remeasure them. **`MotionGround.h`** is a separate C++ gameplay adapter for projects that want to solve sampled motion without Python. The content-only `MotionTransfer.uproject` does not compile or exercise that header.

## Run the Sequencer round trip

Close `integrations/unreal/MotionTransfer.uproject`. From the repository root, with Node and an architecture-matched UE 5.9 and native library installed:

```sh
export MG_LIB=/absolute/path/to/libmotion_ground.dylib
export MG_FIXTURE=/absolute/path/to/fixture.json
export MG_REPORT="$PWD/integrations/unreal/Saved/ground-report.json"
node integrations/unreal/ground/transfer.mjs
```

The default editor is `/Users/Shared/Epic Games/UE_5.9/Engine/Binaries/Mac/UnrealEditor-Cmd`; set `UE_EDITOR` to override the executable. Only load a trusted native library. The launcher runs the two commandlets **serially**, unattended, with null RHI, no sound, shader compilation disabled, and UE logical/physical core limits of two. It uses the project-local DDC and writes per-stage logs and JSON under `integrations/unreal/Saved/Ground-*/`. Only a successful reload writes `MG_REPORT`; check the exit code before consuming it.

`MG_FIXTURE` is a JSON file with `fps: 60`, `frames` (2–8192), `chains: 2`, `looped` (0 or 1), `blend`, `maxRoot` and `maxLimb` (metres), and a flat `rows` array of `frames × 2 × 32` finite numbers. Interleave left then right in every frame. Include both loop endpoints. Each row has ABI inputs 0–16 and **expected** outputs 17–31 for mode 1. This particular rig uses 42 cm thighs and shins and identity world foot rotations. At a marker switch supply the old point at the current frame in slots 13–15; otherwise repeat 9–11. The fixture supplies contact labels, local foot offsets (marker minus ankle) and floor heights, not a pre-baked playback track.

Open the printed `source.asset` and `corrected.asset` in the project to inspect or edit them. Each import chooses new names. To check a pair again without authoring, use the actual package paths from `MG_REPORT`:

```sh
node integrations/unreal/ground/transfer.mjs --verify /Game/MotionGroundSource /Game/MotionGroundSolved
```

### What is measured

- Ground metres `(x,y,z)` become UE centimetres `100(z,−x,y)`: forward +X, right +Y, up +Z. This is not the coordinate convention of the adjacent Study 03 transfer.
- Both takes have a pelvis Target Point and two attached thigh → shin → foot chains, with local transforms, rigid child offsets along local −Z, linear keys and named plant ranges. The pelvis is the hip midpoint. There are 400 ticks per display frame, with end-exclusive ranges. The commandlet uses the sequence-level spawnable API because the editor-subsystem replacement requires an open tab.
- A direct native call checks **every** reference output with maximum absolute error `1e-8`; reference values never enter the solve buffer. The adapter then evaluates **source Sequencer channels**, composes UE transforms along the attachment graph, transforms the two local markers and sends the resulting sampled world points through Rust again. This second solve drives the corrected sequence. It adds the common translation only to proximal points; corrected knees and ankles already include it.
- Reload checks the attachments, time base, plant windows, key counts and times, scale and link lengths. `source` and `corrected` report maximum FK joint and foot-marker position errors (≤0.25 mm) and world foot rotation error (≤0.05°). `maxSampledSolveMm` compares the UE-driven solve's metre-valued outputs to the direct solve (≤0.25 mm). `plantedPathMm` sums 3D marker travel over consecutive planted samples on both feet, using the old marker at switches. This is a measurement, not a promise of zero residual for unreachable contacts.
- This exercises real UE assets, native curve evaluation and UE transform math **at display frames**, not viewport playback, skinned mesh vertices, subframes, Control Rig, collision, or packaged gameplay.

For editor scripting, put this directory on the embedded Python path and import `motion_ground` outside the launcher's `MG_STAGE` environment. `Ground(library_path).solve(rows, chains, looped, blend, max_root, max_limb, mode=1)` accepts one **17-number list** per frame/chain in Ground world metres and returns **15-number lists** corresponding to slots 17–31. The bridge supports 1–8 chains. `author(rows)` and `author(rows, solved)` build the two-chain example; `measure(source, rows)` returns `(sampled_rows, metrics)`. Save authored assets explicitly with `EditorAssetSubsystem.save_loaded_asset` when using these functions interactively.

### No authored windows

Set `Options.DetectHz = 60.0;` (actual sample frequency) and `Options.FloorCm` for the C++ example below. Per `FSample`, set `Kind = MotionGround::EMarker::SolePair` with world `Marker` at the heel and `Forefoot` at the ball. For `Toe`, `Ankle` or `Palm`, set just `Marker` to that point. With `DetectHz` unset, supply the existing manual contacts. The matching 0.2 native library adds `mg_detect`. In Python pass `detect_hz=60.0` and [observation rows](../../../ground/ABI.md) instead of labelled samples. Neither adapter discovers the skeleton; supply unwrapped transforms for a complete take.

## Include the native gameplay adapter

`MG_LIB=/absolute/path/libmotion_ground.dylib MG_PROBE=/Volumes/T9/fresh-ground-probe sh integrations/unreal/ground/smoke/check.sh` builds a separate C++ Editor module with the installed Mac 5.9 toolchain (requires `jq`), then loads the library inside that editor. Use a new scratch path. It checks a 31-pose two-axis drift case against FK and a known stationary target. The test does not package or ship a game.

Copy `MotionGround.h` into a UE C++ module with a `Core` dependency. Stage the matching platform library as a loose runtime dependency (not inside a pak), pass its absolute path to `Load` once at startup and keep the solver alive until all jobs are complete. No Rust allocation crosses into Unreal. The wrapper resolves `mg_version`, `mg_buffer`, `mg_solve`, writes and solves on the calling thread, and copies out UE-owned transforms before the next TLS buffer request.

```cpp
#include "MotionGround.h"

// Keep Solver and Take in the owning subsystem; check the status before using Take.
MotionGround::FSolver Solver;
MotionGround::FTake Take;

MotionGround::EStatus PrepareWalk(const FString& LibraryPath,
                                   TConstArrayView<MotionGround::FSample> Samples)
{
    const auto Status = Solver.Load(LibraryPath); // once, before the first take
    if (Status != MotionGround::EStatus::Ok) return Status;
    MotionGround::FOptions Options;
    Options.bLooped = true;
    Options.BlendFrames = 5;
    Options.MaxRootCm = 8.0;
    Options.MaxLimbCm = 15.0;
    return Solver.SolveTake(Samples, 2, Options, Take);
}
```

For subsequent clips call `SolveTake` on the loaded solver. Pass **UE world** transforms and marker locations in centimetres, frame-major, at a uniform sample rate. Include both endpoints, unwrap any root motion and use a consistent 1–8 chains per frame. `PreviousMarker` is optional except at marker switches. Use rigid links, normalized rotations and unit scale. Solve at clip preparation time or in a worker with a complete take; this is not a causal per-tick filter. Use distinct output arrays for simultaneous calls.

At frame `f`, translate the whole character once by `Take.RootDeltaCm[f]`. `Take.Chains[f * ChainCount + chain]` already contains **absolute corrected world** upper, lower and distal transforms. Convert those to mesh component space against the updated component transform, or to local space relative to the updated parents, before applying them. Do not add root motion twice. The upper swing propagates down the chain before the lower swing; the distal world rotation is restored. `DesiredDeltaCm`, `ResidualCm`, `Fraction` and `bClamped` expose per-contact diagnostics. A failed call leaves the previous take untouched; do not treat it as the new solve.
