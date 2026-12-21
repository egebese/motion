# Motion Ground

**Open-source research preview.** The [external gate](research/ground-external/README.md) failed: 107/576 native and 71/576 transfer passes. Try the [guarded CLI](ground/GETTING_STARTED.md#diagnose-and-repair-a-file) on a copy and check the output. No registry publication or universal repair claim.

**Fix foot sliding without reauthoring your walk cycle.** Give the Three.js adapter a compatible character, a clip and optionally the game's travel. Get a baked clip and a matched untreated clip. Keep the rig, clock and requested path. The rigid-chain solver uses Rust or WebAssembly. A separate geometry-aware Three.js adapter supports additional cyclic rigs. Neither requires a solver during playback.

[Quick start](ground/GETTING_STARTED.md) · [API and limits](ground/README.md) · [Measured results](ground/RESULTS.md) · [New-model test](research/ground-blind/README.md) · [Asset credits](ground/THIRD_PARTY.md)

![Gate Run: the same Knight and game clock, with world-space close-ups of untreated and repaired shoes](ground/evidence/gate-run.jpg)

## Run the comparison

Node 22.12+, npm and Python 3, from the extracted source tree:

```sh
npm ci --ignore-scripts
npm start
```

Open [the playable comparison](http://127.0.0.1:4181/studies/12-ground/play.html). One game drives two views: the original gait and the repaired copy. Watch a planted shoe against the floor. The two sides are not two independent players, and the solver does not decide the score. Try [a GLB on your device](http://127.0.0.1:4181/studies/12-ground/try.html) or [inspect the same vertices on three rigs](http://127.0.0.1:4181/studies/12-ground/field.html). To see a difficult transition choose Knight → Brake → Repair this clip → Feet and step around 1.07 s.

In **Gate Run**, try **Side** and **¼×** during the auto-demo. The close-ups stop following the character when the shoe plants. The lines show how far a point on the sole moves against the floor. Then take over with **Enter**. Choose **1** halt, **2** creep, **3** walk or **4** run. Walk on blue carpet, creep on planks and time the gates. Press **P** to pause, **V** to replay your inputs and **Esc** for the demo. Changing speed mid-step excludes that incomplete contact from the live mean; see the full table below the course.

[Three games](http://127.0.0.1:4181/studies/12-ground/scenarios.html) share a clock and input log between untreated and edited playback. Select aiming and crouching, leg-length changes, or crawling and kneeling. Press **Enter** to play, **V** to change the camera and **E** to replay. Switch to automatic contacts to see misses that the default authored labels avoid.

### Inspect a foot-slide report

Compare [Hiker](http://127.0.0.1:4181/studies/12-ground/try.html?example=hiker) and [Casual Walker](http://127.0.0.1:4181/studies/12-ground/try.html?example=casual) at 1 m/s. Both examples measure the same shoe vertices before and after automatic repair. The inspection windows are fixed in advance, not chosen by the detector. Switch to the feet view and slow playback to check release as well as stance. The [manual example](ground/README.md#working-from-a-foot-slide-report) shows how to correct just one reported foot. Neither workflow reads a free-form diagnosis.

## Native comparisons

| Host | Open | Playback |
| --- | --- | --- |
| Three.js | [Native scene](http://127.0.0.1:4181/studies/12-ground/native.html) after `npm start` | Play or scrub the synchronized pair. |
| Blender 5.2 | [GroundCompare.blend](demos/blender/GroundCompare.blend) | Space, or drag the Timeline. [Details](demos/blender/README.md) |
| Unity 6000.3 | Add `demos/unity` in Unity Hub, open `Assets/GroundCompare.unity` | Play in Game view. [Details](demos/unity/README.md) |
| Unreal 5.9 | [GroundCompare.uproject](demos/unreal/GroundCompare.uproject) | Play or scrub the `GroundCompare` sequence in `Comparison`. [Details](demos/unreal/README.md) |

The characters are original, not vendor stock assets. The editor scenes contain editable bakes. Each host compares its own raw and treated versions. Do not rank engines by these numbers: GAUGE uses automatic contacts, while the Unity and Unreal fixtures supply contact windows, and the reported distances use different definitions. Only the Three.js importer runs the external 14-clip regression.

## Use the library

In a separate app install `npm install /path/to/motion-ground-0.3.0-rc.9.tgz`. In Rust use the `ground/` crate directly or unpack the RC8 `.crate`. The [installation guide](ground/GETTING_STARTED.md) covers the CLI, playback clock, Wasm hosting, refusals and a runnable Rust example. See the [Blender](integrations/blender/ground/README.md), [Unity UPM](integrations/unity/README.md) and [Unreal plugin](integrations/unreal/ground/README.md) guides. These are local development packages, not marketplace listings.

```js
import { autoRepair } from 'motion-ground/three';

// A game asks an in-place loop to travel along +Z at 1.15 m/s.
const take = await autoRepair(gltf.scene, walk, { speed: 1.15, looped: true });
console.log(take.detection.method, take.detection.refusal);
// Play take.clip on take.root, or take.rawClip for the same path without pins.
```

## What the evidence says

On **three** development walks with acceleration, braking and a corner, the mean horizontal excursion of a sampled sole vertex fell from 125.32 to 2.86 mm. These are 99 repeated contact intervals, **not** 99 independent animations or an estimate of success on your assets. [Full results](ground/RESULTS.md) include velocity changes between plants and regressions. [First-pass external models](research/ground-blind/README.md) are reported separately, including failures. Do not extrapolate the development scores to unseen rigs.

**Automatic import is experimental.** On eight new characters the frozen RC6 build passed **1/14** clips. On those same inputs RC7 passed **5/14** and RC8 passed **14/14**. The maximum RC8 residual was 3.21 mm. The two revisions are [post-discovery tests](research/ground-blind/README.md), **not blind**. Whole-step sole acceleration increased in seven clips. The criterion measures sliding, not naturalness.

Use a compatible biped and check the whole stride. A locked point can still float or penetrate, the shoe may roll intentionally, and an ambiguous rig may be rejected. This is offline contact editing, not a live balance system, collision solver or motion generator. Use the original clip when an intentional slide is part of the performance. No novelty or universal quality claim.

## Reproduce and contribute

```sh
node --test --test-concurrency=1 tests/ground*.test.mjs research/ground-force/bench.test.mjs
cargo test --locked --offline --manifest-path ground/Cargo.toml
npm run bench:ground:field
npm run bench:ground:flow
```

The new-model test uses separately downloaded, hash-pinned inputs; see its [protocol](research/ground-blind/README.md) before running it. For a useful bug report include OS and engine version, character scale, rig names, clip duration, travel/loop settings, observed method, and the timestamp where the result breaks. Only attach assets you can redistribute. Preserve failed cases and use the same path on both sides when proposing a fix.

The clean-install check also replays the frozen and revised records and the two-cycle motion diagnostics when `GROUND_BLIND_CACHE` points to those downloaded inputs. Without that directory no optional model is fetched. The check needs npm dependencies and access to the crates.io index for Cargo's dry run.

## Maintainers: build and check a release

1. Work from a clean source snapshot. Run `npm ci --ignore-scripts`. For solver changes rebuild the native and WebAssembly binaries and regenerate the fixture as described in `ground/README.md`; refresh the affected measurements. Do not silently replace the first-pass baseline.
2. From the project root run `npm run pack:ground` (requires Cargo, npm, zip, tar and zstd), then `npm run check:ground:release` (also unzip). The source package is `exports/motion-ground.zip`, the static site is `exports/motion-ground-site.zip`, and the two library archives and SHA-256 manifest are in `exports/`. The release check uses isolated installs and dry runs; it does not publish. The site needs no server API: serve the **contents** of its ZIP at any prefix over HTTP(S), including `.nojekyll`, with JavaScript modules and `application/wasm` supported. Do not deploy the full working tree.
3. For a standalone GitHub project use the **contents of the source ZIP’s `motion-ground/` folder**, including the lockfile, notices and `.github/`. Attach the release files and checksums from `exports/` to a prerelease. Verify repository ownership, registry names, version and credentials before publication. Use the exact tested npm archive with the `beta` tag, never `latest`. For crates.io publish from `ground/Cargo.toml` in that extracted source release; Cargo rebuilds the crate from source. Neither publishing action runs automatically.

**License.** [MIT](LICENSE) covers Motion Ground code. [Third-party notices](ground/THIRD_PARTY.md) and individual asset licenses apply separately. No third-party characters or capture datasets are included in the npm or Rust packages.
