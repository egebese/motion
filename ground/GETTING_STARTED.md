# Motion Ground · JavaScript 0.3.0-rc.9 / Rust 0.3.0-rc.8

Fix foot sliding when a game moves a character at a different speed than the walk was authored for. Bake the change into a copy of the clip. Keep the same duration, game path and original asset. No inference service, training data or solver running during playback.

**Experimental beta, not automatic retargeting.** Start with a biped with a connected thigh, lower leg and foot on each side and positive uniform scale. RC8 also recognizes some cyclic rigs with single rigid legs, disconnected foot controls or animated stretch. The first eight-character test passed 1/14 clips. Revisions passed 5/14 and then 14/14 on **those same inputs**. This does not predict performance on another rig or guarantee natural motion.

Use flat ground. Detecting a quiet foot does not tell us whether the artist meant to slide it. Think twice about ice, dance, airborne actions, stairs or a moving platform. Always check both start and release. A small foot displacement says nothing about penetration, balance or physical plausibility.

## Try it without writing code

In the source kit: Node 22.12+, npm and Python 3. From the directory containing `package.json`, run `npm ci --ignore-scripts` and `npm start`. Open `http://127.0.0.1:4181/studies/12-ground/native.html`. Compare the boots against the floor, then try **Repair your own GLB**. Choose a GLB and any companion PNG, JPEG or WebP images together. Embedded Meshopt and Basis/KTX2 are supported, not Draco. The browser does not upload the file or fetch URLs from it. Keep the original: a new GLB can be larger and textures can be re-encoded.

For a reproducible example, open [Hiker](http://127.0.0.1:4181/studies/12-ground/try.html?example=hiker) or [Casual Walker](http://127.0.0.1:4181/studies/12-ground/try.html?example=casual) in the local lab. Select **Feet** and **0.25×** to see each support and release. The displayed distances measure a point on each shoe during fixed stance windows. If you already know which foot slips and when, see **Working from a foot-slide report** in the source kit's `ground/README.md` for a one-leg override. There is no text-to-repair parser.

## Diagnose and repair a file

In a separate app, install the **downloaded** npm package (under `exports/` in the source kit). It includes the `motion` executable, the Wasm binary, the Three.js dependency and an agent skill. It is not a registry install. With Node 22.12+:

```sh
npm install ./motion-ground-0.3.0-rc.9.tgz
npx --no-install motion inspect character.glb --clip walk --speed 0.60
npx --no-install motion fix character.glb --clip walk --speed 0.60 -o fixed.glb --report fix.json
npx --no-install motion compare character.glb fixed.glb --clip walk --speed 0.60
```

Use self-contained, single-scene binary glTF 2.0 (up to 256 MiB, no external URLs or Draco). `--speed` is net world +Z metres per second, not a time multiplier. Omit it for existing travel. Set `--floor` in metres and `--loop` or `--no-loop` when needed. Omit `--clip` to process all actions, or select a zero-based index. Files are create-only. By default `fix` writes `character.ground.glb`; do not add the game displacement a second time to a baked action. Unchanged in-place actions still need the original carrier.

Read the JSON on stdout. Each `clips[]` entry has an action index, `status`, `issues`, `reasons` and before/after metrics where measurable. Check for `repaired`, `unchanged` or `refused`, not just a successful exit. The file path reopens edits against the original probes before accepting them. A refused proposal may have discarded measurements under `attempt`. If every edit is rejected the output is a byte copy of the source. Check the released step visually: guards over sampled points cannot guarantee naturalness.

For an animator's known contact, save e.g. `[{"side":"left","start":0.12,"end":0.41,"marker":"toe"}]` as `issues.json` and pass `--issues issues.json` with one selected action. Times are seconds from clip start, not frame numbers. Choose a real stance, not an arbitrary interval where the foot is close to the floor. Keep inputs identical for `compare`.

For a local stdio MCP client use command `motion` (or the absolute installed binary) with arguments `mcp --root /absolute/path/to/workspace`. Give it a dedicated trusted directory and relative GLB paths. `motion_inspect` and `motion_compare` are read-only; `motion_fix` needs a fresh output path. Do not expose the workspace to concurrent untrusted writers. See `skills/motion-ground/SKILL.md` in the package.

## Three.js

`import {review} from 'motion-ground/review'` for the guarded `await review(scene, clip, {speed: 0.6})` workflow. Inspect `report.status` before using `take.clip`. The lower-level `doctor` is the original estimator without the continuous-take follow-through veto. In the first external evaluation the estimator passed just 107/576 native and 71/576 transferred recordings. The guard trades coverage for fewer risky edits. Neither is a physics or style certificate.

If a **moving** continuous take already has the correct foot roll and the game adds a known constant world velocity, use `import {adaptTravel} from 'motion-ground/travel'` and `await adaptTravel(scene, clip, [0.12, 0])`. The pair is the **change** in X and Z m/s. It adjusts the carrier and tries to remove only the extra motion during slow supports. Compare `rawClip` (changed game path) and `clip` (adapted). Check `detection.refusal`, not just `changed`; neither certifies success. Not for idle, airborne or cyclic in-place clips. Use the lower-level API below when you want control of the solver.

To preserve timing across an **already retargeted** take, run `const sourceTake = await adaptTravel(original.scene, original.clip, delta)` first. If `sourceTake.changed`, pass `{sourceTake}` as the fourth argument on the second rig. Both clips must use the same time origin, duration, sample clock and leg ordering. Only inferred support times cross the boundary. Do not pass a different movement of equal length. This does not perform the retargeting itself.

A loaded GLTFLoader result and the destination Three.js scene are the only required inputs to this example. Call the returned function from your frame loop with elapsed **seconds**.

```js
import { AnimationMixer, Group, LoopOnce } from 'three';
import { autoRepair } from 'motion-ground/three';

export async function playWalk(scene, gltf, index = 0) {
  const take = await autoRepair(gltf.scene, gltf.animations[index]);
  const { root, clip, detection, stride } = take;
  if (detection.method === 'bypass') {
    console.info('Playing without contact repair:', detection.refusal);
  }
  const actor = new Group();
  actor.add(root);
  scene.add(actor);
  const mixer = new AnimationMixer(root);
  const action = mixer.clipAction(clip); // use take.rawClip for a matched baseline
  if (detection.looped) {
    mixer.addEventListener('loop', e => actor.position.addScaledVector(stride, e.loopDelta));
  } else {
    action.setLoop(LoopOnce, 1);
    action.clampWhenFinished = true;
  }
  action.play();
  return seconds => mixer.update(seconds);
}
```

- Use a clean rest scene in metres with +Y up, unique humanoid node names, two consecutive rigid leg chains, and absolute position/quaternion animation. Missing or ambiguous rigs are errors; insufficient contact evidence can instead return a bypass. Do not mix the original model and the returned one in the same actor.
- For unfamiliar bone names, pass `{legs: [['A1','A2','A3','A4'], ['B1','B2','B3','B4']]}` using your actual node names, left then right. Supply direct hip → knee → ankle links and optionally a direct child toe. This maps rigid legs only; timing is still inferred. Never pair a hip with the other knee.
- `detection.adapter === 'surface'` means the Three.js geometry-aware cyclic solve, not the shared Rust kernel. It needs evidence of one stance per foot, level ground and a compatible rig. A one-link leg has just one entry in `detection.chains[i]`. See `demos/` in the source kit for the three native projects; those bakes are independent examples, not universal GLB importers.
- For a known in-place +Z walk pass `{speed: 1.15, looped: true}` as the third argument. This **replaces** net travel. Do not also advance the body by `speed * dt`. For a known airborne action use `{grounded: false}`. To recover the original shoe movement instead of locking it, pass `{sourceSpeed: 1.0}` only when the clip has a dedicated moving parent and its original speed was 1 m/s.
- Serve `motion_ground.wasm` next to `wasm.mjs` as `application/wasm`. In an unbundled browser map `three`, `three/addons/` and `motion-ground/three` to the corresponding Three module, examples/jsm directory and `clip.mjs`. If your bundler relocates Wasm, import `{ground}` from `motion-ground`, pass the deployed URL to `await ground(new URL('/motion_ground.wasm', location.href))` and supply the resulting function as `{repair}` to `autoRepair`. Reuse it for multiple bakes.

## Rust and C

Rust 1.88+, edition 2024. From the extracted source kit run:

```sh
cargo run --locked --offline --manifest-path ground/Cargo.toml --example contact
cargo build --locked --offline --manifest-path ground/Cargo.toml --release
```

The example measures a 60 mm slide on one authored stance and checks for less than 1 mm remaining. For a separate Cargo app, add `motion-ground = { path = "../motion-ground/ground" }` under `[dependencies]` (adjust for your folder layout). Or unpack the `.crate` with `tar -xzf` and point to the unpacked crate directory. The kernel has no third-party Cargo dependencies. It consumes sampled world positions, not GLB files.

```rust
use motion_ground::{detect, solve, Error, Options};

fn repair(rows: &mut [f64], frames: usize) -> Result<(), Error> {
    detect(rows, frames, 2, false, 60., 0.)?;
    solve(rows, Options { frames, chains: 2, looped: false, mode: 1,
        blend: 6, max_root: 0.06, max_limb: 0.20 })
}
```

See `ABI.md` for the 32 values per limb per frame, including marker kind, order and units. Supply both legs for the example above. For authored contacts skip `detect` and fill the labelled fields. Check output slot 29 for residuals. Native callers can use `motion_ground.h` and the matching `cdylib`. Use the same thread for buffer allocation, input, solve and output copy.

## Editor adapters in the source kit

Build the native library for the **editor's** OS and architecture. The included macOS arm64 build is for local evaluation, not a signed installer. The default Cargo output is `ground/target/release/` unless `CARGO_TARGET_DIR` is set. Use `libmotion_ground.dylib` on macOS, `motion_ground.dll` on Windows, `libmotion_ground.so` on Linux. Editor verification here was on Apple Silicon only. Follow each integration's README for its test fixture and limitations.

| Target | First integration |
| --- | --- |
| Blender 5.2 | Open `characters/gauge/gauge.blend`, run `integrations/blender/ground/motion_ground.py`, select the Gauge rig and Caution action, and use **Object → Motion Ground: Bake GAUGE Contacts**. This operator is GAUGE-specific. |
| Unity 6 | Add `exports/com.motion.ground-0.3.0-rc.8.tgz` from a local tarball in Package Manager and supply the native library in `Assets/Plugins`. Bind the two legs on `GroundRig`. This is Generic, not Humanoid retargeting. |
| Unreal 5.9 | Unzip `exports/MotionGround-0.3.0-rc.8-Mac-arm64.zip` into a C++ project's `Plugins/` and build the host. For other platforms use `integrations/unreal/ground/install.py` with a matching binary and SHA-256. Follow the plugin README. The Sequencer example is separate. |

Only the Three.js adapter attempts automatic rig discovery. None of the editor SDKs or sample models ship inside the registry packages. MIT for Motion Ground code; separate terms apply to third-party assets and runtimes.
