# Motion Ground for Unity

`Assets/MotionGround/GroundSolver.cs` binds [ABI 1](../../ground/ABI.md) via Cdecl P/Invoke. `GroundRig.cs` is a runtime component for **offline** clip repair. The `Editor` folder is an executable two-leg example, not a dependency of the runtime adapter.

## Install with Unity Package Manager

Choose **one** installation in your Unity 6.3 project. In Package Manager, use **Install package from disk** and select [`Assets/MotionGround/package.json`](Assets/MotionGround/package.json), or **Install package from tarball** and select `com.motion.ground-0.3.0-rc.8.tgz`. Both use the same sources and keep the prefab script GUID. Do not install alongside an older `Assets/MotionGround` copy. If you use an assembly definition, reference `MotionGround.Runtime` and import `MotionGround`. The fixture assembly is Editor-only.

**Install the native plugin separately.** See the [native build, filenames and Plugin Inspector settings for macOS ARM64, Windows x64 and Linux x64](Assets/MotionGround/README.md#install-the-native-library-separately). Match your Editor OS and CPU even when targeting a different player.

To build the redistributable source tarball from the repository root with npm:

```sh
mkdir -p exports
npm pack ./integrations/unity/Assets/MotionGround --ignore-scripts --pack-destination exports
```

The manifest lists the source, assembly definitions and Unity metadata to pack. npm also includes the manifest, instructions and MIT license. No native libraries, fixture data or Unity caches are needed to pack it.

## Without a contact timeline

Bind the legs on `GroundRig` as below. `var rows = rig.AutoRepair(frames, fps, looped, Sample);` samples the uncorrected hierarchy including world travel and runs detection and repair. Pass `toes: new Transform[] { leftToe, rightToe }` in chain order for forefoot tracking, otherwise it uses ankles. `Sample` is an `Action<int>`, not a contact callback. For playback or baking call `Sample(f); rig.Apply(rows, f);` on an isolated instance. For a heel/forefoot pair or palms, submit [observation rows](../../ground/ABI.md) to `GroundSolver.Solve` with `detectHz: fps` and `floor: 0`. The existing `Capture` path is for authored schedules.

## Run the shared fixture

Use a licensed Apple Silicon Unity 6000.3.29f1 Editor with no other engine jobs running. From the repository root, supply the shared fixture and the arm64 Rust `cdylib`:

```sh
export MG_FIXTURE="$PWD/ground/fixture.json"
job=$(mktemp -d "$PWD/mg.XXXXXX") || exit 1
export MG_REPORT="$job/unity.json"
export MG_REPLAY="$PWD/exports/ground/unity"
sh integrations/unity/verify.sh "$PWD/ground/libmotion_ground.dylib" \
    "$PWD/exports/com.motion.ground-0.3.0-rc.8.tgz"
```

The native library can be built with `cargo build --release --manifest-path ground/Cargo.toml` on arm64 macOS. Set `UNITY_EDITOR` to the executable inside `Unity.app` if it isn't in `/Applications/Unity/Hub/Editor/6000.3.29f1/Unity.app/Contents/MacOS/Unity`.

Use a **new** absolute report path each time. The launcher makes a fresh project beside the report (or under `MG_PROJECT_PARENT`), installs the tarball via a local `file:` dependency in `Packages/manifest.json`, copies the native library into `Assets/Plugins`, and runs `MotionGround.Editor.GroundCheck.Run` in batch mode without graphics, with one job worker. The generated `Packages/packages-lock.json` records the resolved package. Omit the tarball argument to exercise the original `Assets/MotionGround` copy instead. The launcher never opens an existing project. Keep the printed project directory for `editor.log`, the editable `Assets/Grounded.anim` and its matching `Assets/GroundActor.prefab`. The clip binds relative to the prefab root. No native binary or generated Unity cache belongs in source control.

The fixture is a JSON object with `fps: 60`, `frames`, `chains: 2`, integer `looped` (0 or 1), `blend`, `maxRoot`, `maxLimb`, and flat `rows` of `frames × chains × 32` numbers, frame first then chain. Columns 0–16 are inputs; 17–31 are expected root+IK results. Both legs have 0.42 m thigh and shin links and identity world foot rotations. Unity world axes are used directly: metres, +Y up, +Z forward.

A successful process writes `ok: true` and maximum absolute errors:

- `maxNativeError`: every output column from a clean f64 input slab, tolerance `1e-8`.
- `maxCaptureError` and `maxSampledSolveError`: Unity samples a source `AnimationClip` on a hierarchy and solves the extracted points again. All input and output columns must match within `1e-5` and `2e-4` respectively, **before** applying anything. Discrete flags must agree.
- `maxFkErrorM` and `maxReplayErrorM`: root and joint positions immediately after applying the sampled solve and after sampling the reimported clip on a fresh prefab instance. Both must be within 0.5 mm of the reference. `maxMarkerErrorM` checks the transformed patch against the corrected reference patch, not against an ideal stationary target. Link length error must be ≤0.01 mm and foot orientation error ≤0.01°. `maxCurveError` checks the saved local component values within `1e-5`, with every key time within 1 µs.

This checks authored samples, not subframe interpolation, skinned vertices, Humanoid retargeting or physics. A passing round trip can still reproduce a reach-limited plant.

`MG_REPLAY` imports the distributed assets into the fresh project and checks all frames in addition to the newly baked ones. Unset it if you only have the fixture. If copying scripts manually, keep `GroundRig.cs.meta` alongside the component: Unity stores the prefab script reference by GUID. Animation playback uses Generic transforms, not Mecanim Humanoid.

## Use on another rig

After installing the package and plugin, add `using MotionGround;` to your script.

Put `GroundRig` on the Transform that should receive world translation. Assign 1–8 independent upper → middle → distal branches under it, direct parent links within each chain, fixed lengths and unit scale. For a Generic clip, sample on an isolated hierarchy with no competing Animator or constraints. Restore unkeyed source transforms between samples. Include unwrapped world travel and both endpoints, including the translated duplicate for a loop.

```csharp
// rig: GroundRig; actor: clip binding root; source: AnimationClip.
// contacts[frame, chain]: authored GroundRig.Support samples.
void Sample(int f) => source.SampleAnimation(actor, (float)f / fps);
double[] rows = rig.Capture(frames, looped, Sample, (f, c) => contacts[f, c]);
GroundSolver.Solve(rows, rig.chains.Length, looped, GroundSolver.Mode.RootAndIK,
                   blendFrames: 4, maxRoot: 0.06, maxLimb: 0.12);
for (int f = 0; f < frames; ++f)
{
    Sample(f);
    rig.Apply(rows, f);
    // Record the motion root local position and each chain's local rotations here.
}
```

Each support supplies a distal-local `localPoint`, `planted` and target `worldHeight` in metres. For a flat sole marker use e.g. `(0, -0.10, 0.03)` relative to the ankle; use your rig's own geometry for heels, toes or palms. A point switch within a plant automatically evaluates the outgoing point in the new pose as well. Use false samples for swing, not a second implicit speed classifier. Keep schedule lookup independent of the current Transform pose.

`Apply` adds the common root delta once, swings both links and restores distal world orientation without moving the child joints locally. Reapply only after resetting the source pose. Keep your original unrelated curves; `Editor/GroundClip.cs` shows dense local quaternion keys with continuous signs for this sample hierarchy. For different axes or unit scales, convert all world inputs, point offsets, heights and bounds consistently, then invert that mapping on output. Validate the animated hierarchy again after any compression or retargeting.
