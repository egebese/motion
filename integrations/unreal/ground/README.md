# Motion Ground → Unreal Engine 5.9

Two entry points use the same [native ABI](../../../ground/ABI.md):

- The **[MotionGround runtime plugin](MotionGround/MotionGround.uplugin)** solves sampled takes from a C++ project. No Python or Rust toolchain is needed at runtime.
- The **[Sequencer round trip](#run-the-sequencer-round-trip)** uses UE's embedded Python and `ctypes` directly. It saves editable Level Sequences and remeasures them in a fresh editor process. The content-only `MotionTransfer.uproject` does not load the C++ plugin.

## Install the C++ runtime plugin

Close your C++ project. Run [install.py](install.py) with Python 3.11+ from the repository or extracted kit root. Supply the project's **Plugins directory**, not the `.uproject` or its `Source` directory. For the included macOS arm64 evaluation build:

```sh
project=/absolute/path/to/MyGame
native="$PWD/ground/libmotion_ground.dylib"
pin=10c0fdc39fa69785b3c195bff17255db9f6176d78591d0cf68f6bc21984d0311
python3 integrations/unreal/ground/install.py "$project/Plugins" --mac "$native" "$pin"
```

The installer creates `Plugins/MotionGround/MotionGround.uplugin`, the `Source/MotionGround` module, notices in `Resources/` and one or more verified libraries under `Source/ThirdParty/`. It never downloads or executes a library and refuses to replace an existing plugin. For an upgrade, move the old plugin outside the project first. Copying only the source directory from this repository omits the native dependency.

1. Add `{"Name":"MotionGround","Enabled":true}` to the `Plugins` array of `MyGame.uproject`.
2. In the consuming module's `.Build.cs` constructor add `PrivateDependencyModuleNames.Add("MotionGround");` (use `PublicDependencyModuleNames` if your public headers include it). Remove any old local copy of `MotionGround.h`.
3. Regenerate project files and build the Development Editor target. For example on Apple Silicon:

```sh
UE_ROOT="/Users/Shared/Epic Games/UE_5.9/Engine"
"$UE_ROOT/Build/BatchFiles/Mac/Build.sh" MyGameEditor Mac Development \
  -Project="$project/MyGame.uproject" -architecture=arm64
```

### Native builds and trust

Use the `0.3.0-rc.8` library for the target OS **and** CPU. For a local build, run `cargo build --manifest-path ground/Cargo.toml --locked --release --target TRIPLE` with the matching Rust target and native linker installed. Unless overridden by Cargo configuration, take the file from `ground/target/TRIPLE/release/`.

| UE target | Rust triple | Installer flag | Path under `Source/ThirdParty/` |
| --- | --- | --- | --- |
| Mac arm64 only | `aarch64-apple-darwin` | `--mac` | `Mac/libmotion_ground.dylib` |
| Win64 x64 | `x86_64-pc-windows-msvc` | `--win64` | `Win64/motion_ground.dll` |
| Linux x64 | `x86_64-unknown-linux-gnu` | `--linux` | `Linux/libmotion_ground.so` |

Each flag takes a file and a trusted SHA-256 hex digest. Combine flags in one invocation to provision multiple targets. Only the Mac binary is supplied. Use a digest from a trusted release or your own controlled build, **not** one computed from an untrusted download. For example, after your own Linux build:

```sh
lib=ground/target/x86_64-unknown-linux-gnu/release/libmotion_ground.so
python3 integrations/unreal/ground/install.py "$project/Plugins" \
  --linux "$lib" "$(sha256sum "$lib" | cut -d' ' -f1)"
```

The installer checks the copied bytes and binary header. Keep the adjacent `.sha256` files: UnrealBuildTool checks them when evaluating the module rules, then stages the selected library at `Plugins/MotionGround/Binaries/ThirdParty/MotionGround/<platform>/<filename>` as a loose `NonUFS` dependency. The module loads that plugin-relative file by absolute path, **not** `MG_LIB` or the working directory. The digest check detects changes to build inputs, not compromise of the whole installation. Protect and sign the staged application and native code as appropriate for distribution.

### Package the plugin

For a source distribution, use a fresh staging directory and the Mac variables from the install example. This avoids bundling project build caches or editor binaries.

```sh
stage=/absolute/path/to/new-stage
python3 integrations/unreal/ground/install.py "$stage" --mac "$native" "$pin"
python3 -m zipfile -c "$stage/MotionGround-0.3.0-rc.8-Mac-arm64.zip" "$stage/MotionGround"
```

Extract into the recipient's `Plugins/` directory, then enable and compile as above. For an engine-specific build instead, point UAT at that provisioned descriptor. Use a **new output directory outside the plugin**; `BuildPlugin` can clear the destination. Mac UAT defaults to universal builds, so select arm64 explicitly:

```sh
"$UE_ROOT/Build/BatchFiles/RunUAT.sh" BuildPlugin \
  -Plugin="$stage/MotionGround/MotionGround.uplugin" \
  -Package="$stage/compiled/MotionGround" \
  -HostPlatforms=Mac -TargetPlatforms=Mac -Architecture_Mac=arm64
```

For a native Win64 or Linux host, provision that host's library, use `RunUAT.bat` or `RunUAT.sh`, set both platform flags to `Win64` or `Linux` and omit `-Architecture_Mac`. Install the resulting `MotionGround` folder in `Plugins/`. Keep the notices, inspect the target receipt and verify the loose library on the actual packaged target before shipping.

## Solve a take in C++

Include the module's [public header](MotionGround/Source/MotionGround/Public/MotionGround.h). Acquire the module on the game thread. It owns the native handle from startup to shutdown; callers no longer construct a solver or pass a library path.

```cpp
#include "MotionGround.h"

MotionGround::EStatus PrepareWalk(TConstArrayView<MotionGround::FSample> Samples,
                                   MotionGround::FTake& Take)
{
    const auto& Solver = MotionGround::IModule::Get();
    if (Solver.GetLoadStatus() != MotionGround::EStatus::Ok)
        return Solver.GetLoadStatus();

    MotionGround::FOptions Options;
    Options.bLooped = true;
    Options.BlendFrames = 5;
    Options.MaxRootCm = 8.0;
    Options.MaxLimbCm = 15.0;
    return Solver.SolveTake(Samples, 2, Options, Take);
}
```

Pass **UE world** transforms and marker locations in centimetres, frame-major, at a uniform sample rate. Include both endpoints, unwrap any root motion and use a consistent 1–8 chains per frame. `PreviousMarker` is optional except at marker switches. Use rigid links, normalized rotations and unit scale. `SolveTake` operates on the calling thread and copies results to UE-owned storage. It is a complete-take operation, not a causal per-tick filter. Workers may use the acquired module with distinct outputs; finish all jobs before module shutdown.

At frame `f`, translate the whole character once by `Take.RootDeltaCm[f]`. `Take.Chains[f * ChainCount + chain]` already contains **absolute corrected world** upper, lower and distal transforms. Convert those to mesh component space against the updated component transform, or to local space relative to the updated parents, before applying them. Do not add root motion twice. The upper swing propagates down the chain before the lower swing; the distal world rotation is restored. `DesiredDeltaCm`, `ResidualCm`, `Fraction` and `bClamped` expose per-contact diagnostics. A failed call leaves the previous take untouched; do not treat it as the new solve.

### No authored windows

Set `Options.DetectHz = 60.0;` (actual sample frequency) and `Options.FloorCm`. Per `FSample`, set `Kind = MotionGround::EMarker::SolePair` with world `Marker` at the heel and `Forefoot` at the ball. For `Toe`, `Ankle` or `Palm`, set just `Marker` to that point. Leave `DetectHz` unset for manual contacts. The module checks ABI 1 and the `mg_buffer` and `mg_solve` exports at startup; automatic detection additionally requires `mg_detect`. `NotLoaded` indicates a missing or unloadable library; `WrongABI` indicates a version or required export mismatch. Neither the C++ nor Python adapter discovers the skeleton.

## Verify the plugin on Apple Silicon

With Python 3.11+, `jq`, Xcode and UE 5.9 installed, select a **nonexistent** absolute path under an existing writable directory. `UE_ROOT` defaults to the Engine directory shown above.

```sh
MG_PROBE=/absolute/path/to/fresh-ground-probe sh integrations/unreal/ground/smoke/check.sh
```

The script provisions a separate C++ Editor host, builds it with one compile action at a time, checks the `NonUFS` receipt and starts `UnrealEditor-Cmd` with null RHI. The host's C++ startup code runs both solves; the Python commandlet only logs the engine version and exits. See `build.log` and `probe.log` under `MG_PROBE`. Override `MG_LIB` **and** `MG_SHA256` for a different trusted Mac build, or `MG_FIXTURE` for an absolute path to another two-chain fixture.

**Verified on UE 5.9.0 (61469031), macOS arm64, Development Editor:** the separate game module compiled against the plugin, loaded the staged library and matched all 15 ABI output slots for all 73 frames × 2 chains of [`ground/fixture.json`](../../../ground/fixture.json). Maximum absolute error was `4.44e-16` in ABI units (limit `1e-8`). The 31-pose automatic contact test passed the `0.001 cm` FK and planted-point threshold. An altered native input failed the UBT digest check. Removing the staged dylib produced `NotLoaded` even with a valid `MG_LIB`. The source ZIP was also extracted and compared with its inputs.

**Not verified:** Win64, Linux, Intel or universal Mac builds, UAT `BuildPlugin`, a cooked or signed game, Blueprint/AnimGraph integration, or live skinned playback. This is a C++ source plugin, not an AnimGraph node.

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

For automatic detection in Python, pass `detect_hz=60.0` (the actual sample frequency) and [observation rows](../../../ground/ABI.md) instead of labelled samples. Supply unwrapped transforms for a complete take.
