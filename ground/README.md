# Motion Ground · JavaScript RC9 / Rust RC8

**Research preview.** [Run the inspector, CLI or MCP](GETTING_STARTED.md#diagnose-and-repair-a-file) · [Play the three games](../studies/12-ground/scenarios.html) · [External failure and recovery study](../research/ground-external/README.md). The original API and report-based walkthrough below describe `autoRepair`, not the newer guarded file command. These can make different decisions.

[Play the comparison](../studies/12-ground/play.html) · [Install](GETTING_STARTED.md) · [First-pass external test](../research/ground-blind/README.md) · [Rights and credits](THIRD_PARTY.md)

[External characters](FIELD.md) · [Force-plate test](../research/ground-force/README.md) · [Flight and game controls](../research/ground-air/README.md) (study kit only). Library archives include no third-party characters or capture data.

Repair foot and hand slide in an existing animation. Give Three.js a compatible rig and a clip, not a contact timeline. Rust estimates support, then adjusts visual root translation and two-link rotations. Bake once; playback needs no solver. This is a flat-ground clip editor, not a physics engine, live balance controller or gait generator.

[Repair a local GLB](../studies/12-ground/try.html) · [Automatic Caution pair](../exports/ground/caution-auto.glb) · [Automatic measurements](../studies/12-ground/auto-results.json)

**Try it:** [Open the paired lab](../studies/12-ground/) · [Download the source kit](../exports/motion-ground.zip) · [Raw and solved Caution GLB](../exports/ground/caution.glb) · [Editable Blender actions](../exports/ground/gauge-ground-v1.blend) · [Results and limitations](RESULTS.md).

If the game moves a character farther than its walk cycle expects, a planted foot slides. A knee near extension can also run out of reach. Ground considers the active supports together and trades a bounded amount of visual root motion for reach. It does not retime gameplay. Prefer authored constraints when available, especially if a slide is intentional.

## Run locally

From the kit or repository root, use Node 22.12+ and Python 3. In the kit run `npm install --ignore-scripts`; in the repository run `npm ci --ignore-scripts`. Then `npm start` and open http://127.0.0.1:4181/studies/12-ground/. The lab runs the WebAssembly binary on the selected source clip. The table comes from the same headless Three.js implementation. No inference service, account or remote asset fetch is needed.

```sh
node workflows/export-ground.mjs --list
node workflows/export-ground.mjs patrol 1.12 /path/to/new-patrol.glb
node workflows/export-ground.mjs caution 1 /path/to/new-caution.glb --auto
node --test tests/ground*.test.mjs
npm run bench:ground:auto        # hide labels from detection; keep them for scoring
npm run bench:ground:field       # same-asset A/B, skin and toe, independent replay
npm run bench:ground:flow        # full 60 Hz replay: raw vs RC5 vs current, including swing
npm run bench:ground:blind       # new rigs; separate, pinned downloads, see research/ground-blind/
npm run bench:ground:force       # continuous motion vs independent measured force
npm run bench:ground:paths       # synthetic changes to speed, heading and plane
npm run bench:ground:game        # bake and reopen 3 characters, score the same skin vertices
npm run bench:ground:stress      # displace the pivot, change world frame, test ambiguity
npm run bench:ground:air         # unlabelled motion vs RC1, explicit veto and skinned speed edits
npm run bench:ground:walk:hosts  # native numeric replay, Blender → Unity → Unreal (requires editors)
npm run bench:ground:reach -- --auto   # change both leg lengths, with/without origin alignment
npm run bench:ground             # nominal and 1.12x, all four treatments
npm run bench:ground:sole        # independent boot-skin check
npm run bench:ground:time        # Rust required; run with other hosts closed
```

The exporter writes two animation clips on one skinned GAUGE, sharing the original mesh, materials and bind matrices. Play one action at a time. Travel is baked into the Root bone; do **not** apply the gameplay transform again. Accumulate one stride per lap or extract root motion in the destination engine. glTF extras contain contact ranges (seconds, possibly crossing the end) and material offsets. Props, floor and visual overlays are not part of the rig. The editable sources are in `ground/moves`, `characters/gauge` and `studies/11-escort`. To change a pose edit the appropriate `sample(u)` program, run the benchmark again and reload. Presets are distinct actions, not an array of hundreds of speed settings.

### Bring your own file

In **Repair your own GLB**, select an animated GLB and choose one clip. Include any companion PNG, JPEG or WebP images in the same selection. The viewer supports Meshopt and Basis/KTX2, not Draco. It does not follow external URLs from the file. Loop and travel are automatic for new uploads. Inspect both copies against the grid. Detected ranges and residuals describe the solver's **own** decisions, not an independent slide score. Check for false pins before export. An empty set of supports can mean the detector abstained.

The download contains one repaired action. World travel and the visual root adjustment are already keyed on a parent node; read `extras.motionGround` on the animation for the stride and loop metadata. Keep the original file: export may regroup mesh primitives and skins. The separate 161-movement lab exports a raw/solved pair instead.

## Rust and C

Use the path crate, or unpack `exports/motion-ground-0.3.0-rc.8.crate` with `tar -xzf`. The Rust library has no third-party dependencies. Use Rust 1.88+ (edition 2024). Put `motion-ground = { path = "../motion/ground" }` under `[dependencies]`.

```rust
use motion_ground::{detect, solve, Options, Error};

// Two observed leg chains, 60 Hz world positions, plane Y = 0 m.
fn pin_walk(rows: &mut [f64], frames: usize) -> Result<(), Error> {
    detect(rows, frames, 2, true, 60.0, 0.0)?; // omit for authored supports
    solve(rows, Options { frames, chains: 2, looped: true, mode: 1,
        blend: 6, max_root: 0.06, max_limb: 0.20 })
}
```

See [ABI.md](ABI.md) for all 32 fields, ranges, buffer lifetime and failure codes, [motion_ground.h](motion_ground.h) for the C interface and `tests/repair.rs` for populated examples. One row per chain per frame, even in flight. Mark a point on the moving bone, not its target. At heel-to-toe transfer, provide both material points at that same pose. For a full loop include the translated endpoint. During free swing blend out the preceding offset and blend in the next. Inspect column 29 for actual residuals; success means a valid solve, not necessarily a reachable lock. The dynamic library in the kit is for macOS arm64; compile for other architectures.

```sh
cargo test --manifest-path ground/Cargo.toml --offline
cargo build --manifest-path ground/Cargo.toml --release --offline
rustup target add wasm32-unknown-unknown
cargo build --manifest-path ground/Cargo.toml --target wasm32-unknown-unknown --release --offline
# By default the target directory is ground/target. With CARGO_TARGET_DIR set, use that instead.
cp "${CARGO_TARGET_DIR:-ground/target}/wasm32-unknown-unknown/release/motion_ground.wasm" ground/
cp "${CARGO_TARGET_DIR:-ground/target}/release/libmotion_ground.dylib" ground/
node ground/fixture.mjs
```

## Three.js

Install `npm install ./exports/motion-ground-0.3.0-rc.9.tgz`. In a browser serve `motion_ground.wasm` with MIME `application/wasm`. Node reads the adjacent file. No renderer, service or model weights are required for baking.

```js
import {autoRepair} from 'motion-ground/three';
import {AnimationMixer, Group} from 'three';

const {root, clip, rawClip, stride, detection} = await autoRepair(gltf.scene, gltf.animations[0]);
const traveler = new Group();
scene.add(traveler);
traveler.add(root);
const mixer = new AnimationMixer(root);
mixer.clipAction(clip).play(); // or rawClip, with exactly the same world travel
mixer.addEventListener('loop', e => traveler.position.addScaledVector(stride, e.loopDelta));
// Call mixer.update(dt) from the render loop. Set LoopOnce on non-repeating actions.
```

Use a clean rest scene in metres, Y up. Supply both legs with unique common humanoid names (GAUGE, Mixamo-style or `thigh_l → calf_l → foot_l` and its right counterpart). The adapter also recognizes paired, consecutively parented four-node leg branches with increasing side-specific joint numbers and a shorter toe link, such as Cesium Man. Arm chains are optional. The input isn't posed in place: use the **returned** hierarchy. Ambiguous or missing required chains are errors. No generic retargeting, non-human gait inference, stairs or moving platforms.

RC7 also recognizes Portuguese `Coxa → Canela → Pé` with E/D sides and `Leg → LowerLeg → RearFoot` with consistent side labels. An explicitly named `thigh → knee → shin → foot` chain can have a short intermediate shin (offset less than half the shorter adjacent link). The solver uses the knee-to-foot vector at each pose, carries the shin through that rotation and preserves its authored local channels. This is not arbitrary twist-bone inference. Separate control rigs, one-bone legs, ambiguous markers and non-uniform animated scales can still be refused.

A hinged shin can change effective length during a step. For these chains the default automatic point repair first tries to reach the targets without moving the body. If the solver reports any clamped sample it retries with the normal body budget. Setting `maxRoot` explicitly skips this selection. This is in the Three.js adapter, not a change to the Rust solver or its ABI. It avoids unnecessary torso jolts; the knees can still accelerate more sharply than in the source.

**RC8: additional Three.js rigs.** For a rigid chain with opaque names, `autoRepair(scene, clip, {legs: [['A1','A2','A3','A4'], ['B1','B2','B3','B4']]})` maps left and right hip/knee/foot/toe directly. The toe is optional. This mode requires adjacent, disjoint links and skips hands. It does not rename nodes.

For a single level stride with complementary leg strokes, the automatic importer also tries `surface.mjs` on structurally different rigs. A rigid one-bone leg rolls from rear edge to forefoot. A short rigid boot can hold its low orientation. A long rocker can pivot to make the ankle reachable. A separate foot control must have a position channel and a matching articulated leg. For positive animated stretch on a foot with a toe marker, the adapter estimates a pad near the ball and projects residual motion in local coordinates. Changes are baked into the clone; no retiming or new axes are added.

Inspect `detection.adapter === 'surface'`. This geometry-aware mode is a Three.js implementation, not a new Rust ABI. It supports automatic travel or a constant `speed`, not arbitrary paths, explicitly nonlooping actions, floor transforms, calibrated roll or explicit edit budgets. Its rows describe actual edited poses and horizontal error only; they are not rigid-link inputs to `mg_solve`. `chains` lists only legs for this mode. Multiple armatures can contribute more than two; a rigid leg has no fictional knee or ankle (`[boneName]`). Its debug joint is the pivot, not the point on the sole. Angles and joint heights can change, and skin can still penetrate the ground. Use the [native comparisons](../studies/12-ground/native.html) to see the difference between the source and a bake.

- The adapter samples the actual clip endpoints, tests closure of the support chains, and keeps authored travel. For closed in-place cycles it estimates a stride from consistent low-foot velocities. It can mistake acting for locomotion or vice versa. `detection.travel` is `authored`, `estimated`, `stationary` or `provided`. To compare at a known gameplay speed, pass `{speed: 0.68, looped: true}` (+Z m/s), or specify `travel: u => [x, y, z]` in metres over phase 0…1. These replace net travel, not a second application of it.
- Inspect `detection.chains` and `detection.spans` (inclusive sample indices by chain; a wrap may appear as two ranges). No spans means no detected supports, not proof the clip is clean. Two calibrated sole points allow heel-to-toe transfer. With only a toe, ankle or hand marker, preserve the observed height and repair horizontal drift. Adjust the world plane with `floor` in metres.
- Default sampling is approximately 240 Hz; at most 8,192 poses including the endpoint. An imperfect planted seam may require one additional internal closure sample. Lower `hz` for long takes, then recheck sliding between keys. Pass `{repair: await ground(wasmUrlOrBytes)}` to reuse an instance or supply the Wasm explicitly. `ground` is exported from `motion-ground`.
- **Airborne or deliberately sliding?** Pass `{grounded: false}` for a whole action. Any supplied `speed`/`travel` is kept; no step is inferred, no pose keys are rewritten and no support is locked. `{grounded: true}` accepts a weak step hypothesis but never forces a contact. For a changing game state, split the actions or author contacts. The default now rejects bilateral short, inconsistent kicks like the Astronaut fall. It cannot infer arbitrary world state from identical poses.

### Keep the roll or lock the boot?

**Watch the release, not just the plant.** In [Knight](../studies/12-ground/try.html?example=knight) select **Brake → Repair this clip → Feet → 0.25×**. Step through 1.0–1.1 s. The edit now spreads a reach correction over adjacent poses and blends leg directions through swing. It changes neither the game path nor the clock. Re-bake older clips to get the change. [Full-frame comparison and tradeoffs](RESULTS.md).

A plant tries to stop a material point. A rolling step moves that point on purpose. If the **original** already looks right, remove only the additional drift caused by a gameplay edit:

```js
// A +Z loop authored for 1.2 m/s, now played at 1.344 m/s without retiming.
const take = await autoRepair(scene, walkClip, {
  speed: 1.344, looped: true, velocityDelta: [0, 1.344 - 1.2]
});
console.log(take.detection.method, take.detection.refusal);
```

`velocityDelta` is the change in X/Z world velocity in m/s, not a displacement or a multiplier. Supply the actual destination path separately. Only use this for **constant** changes; an incorrect delta produces an incorrect edit. This mode retains original slide, including errors. For an already skating short loop use the normal `autoRepair` instead.

With no hint, a continuous nonlooping take with two forefoot markers can use `drift`. This needs world-space progression and at least two complete usable supports per foot, each at least 160 ms long. Ground estimates a constant offset, a steady speed ramp, one abrupt change in speed, or an approximately constant-rate turn with a tangential speed offset. It does **not** solve arbitrary paths, animate the turn itself or know which slides are intentional. The fit uses the whole clip, not just past frames. A continuous walk that ends in the same pose may need `looped:false`.

```js
// A long take with changing travel already baked into its joint tracks.
const take = await autoRepair(scene, clip, {looped: false, preserveRoll: true});
if (take.detection.method === 'bypass') console.warn(take.detection.refusal);
```

`preserveRoll:true` is strict: bypass rather than point-lock an unsupported walk. By default other inputs use the established `plant` solver; ankle-only characters use a virtual point beneath the lowest supported ankle. `preserveRoll:false` forces point targets, not a forced contact. Do not combine it with a supplied drift correction. When an accurate change curve is available, supply it instead of relying on inference, especially on tight curves, mixed manoeuvres and short clips.

Only explicit `preserveRoll:true` also tries whole, opposing strokes when the ordinary roll model fails. This needs at least three consistent, deep, rigid-shoe arcs on **each** side. A refusal keeps the original keys; it is not a successful repair. In point mode on continuous clips with a separate moving parent, the Three.js adapter can also counter the parent's yaw during support (up to 0.25 rad from mid-stance) to keep a wide boot from sweeping around a pinned toe. This does not change the actor's heading.

`detection.method`: `drift`, `delta`, `path`, `carrier`, `pivot`, `plant` or `bypass`. `detection.refusal`: `null`, `ambiguous-stride`, `airborne`, `no-support` or `insufficient-walk-evidence`. A bypass can still have requested world travel. These are policy decisions, not contact confidence or a quality certificate. The [numeric API](ABI.md) exposes rolling targets to C, Rust and Wasm; Three.js handles stride inference, game vetoes, plane coordinates and rigid shoe projection.

### Changing speed during a take

**Try it.** Open [Astronaut](../studies/12-ground/try.html?example=astronaut), [Knight](../studies/12-ground/try.html?example=knight) or [Cesium Man](../studies/12-ground/try.html?example=cesium-man). Compare Accelerate, Brake and Corner at 0.25×. Each character has **one** walk with three changes to gameplay travel. In [independent skin replay](../research/ground-force/README.md), automatic repair minimized slide. It did **not** restore the original path; all three original walks already move the shoe during support.

```js
// Keep the original shoe movement. Travel is baked on a separate node.
// The game knows the unmodified cycle was meant for 1.2 m/s.
const styled = await autoRepair(scene, clip, {sourceSpeed: 1.2, looped: false});
// Alternative for a measured steady turn: pivot 4 cm along (-fz, fx)
// from the mean hip midpoint in actor space, forward (fx, fz).
const curved = await autoRepair(scene, clip, {pivotOffset: 0.04, looped: false});
```

Use `sourceSpeed` only for an originally constant-speed clip. Ground normalizes each planar step of the outermost animated non-bone translation parent of both legs to that speed, preserving its direction. It does not derive speed from pelvis bob. Missing, stopped or reversing carriers without a usable direction need a supplied path instead. The units are m/s; do not combine this prior with another travel instruction.

`pivotOffset` instead supplies a **signed distance in metres**, not a speed or a world-space coordinate. Measure from the average of both hips over the original gait in the unturned actor frame to the pivot used to animate the turn. For forward +X, positive is +Z; for forward +Z, positive is −X. Use only on a continuous, steady arc. This requests a calibrated estimate, not the expressive fallback. Without consistent turn evidence it bypasses. With an unknown pivot, an offset and a velocity error can produce [identical observations](../research/ground-force/README.md). Do not combine a pivot with any other correction hint.

Use `sourceTravel` and `travel` when the game knows both trajectories. Both callbacks take normalized phase and return a world XYZ position in metres. Only their planar **difference** is corrected. The original articulation and any existing skating remain. The two paths must have the same normal component. Do not combine with `speed` or `velocityDelta`.

```js
// Keep the poses and cadence, add 28 cm progressively and sidestep 4 cm.
const take = await autoRepair(scene, clip, {
  looped: false,
  sourceTravel: u => [0, 0, 3.2*u],
  travel: u => [0.04*Math.sin(2*Math.PI*u), 0, 3.2*u + 0.28*u*u]
});
```

For a clip already on one inclined plane, set `floorNormal: [nx,ny,nz]` pointing up. `floor` is the signed plane offset along its normalized normal. The solver uses the shortest rotation to level the normal onto +Y, then returns world-space keys, stride and all solution vectors (slot 16 remains a plane-relative height coordinate). `speed` and `velocityDelta` use the levelled axes; travel callbacks always use world axes. This does not tilt a flat clip, estimate the plane, align feet to rough terrain or author turns. For a changing heading, provide a clip with the heading already animated; the solver does not author the actor’s yaw. See the [limits experiment](../research/ground-force/README.md).

### Native editor adapters

For a steady arc you can supply `pivotOffset` in Unity or `pivot_offset` in Blender and Unreal (same sign, metres and continuous-only rule as above). The low-level Rust entry is `solve_turn`. `sourceSpeed` is a Three.js convenience: for other hosts sample the difference between changed and nominal parent travel and provide it as the path below.

The editor wrappers opt in explicitly. With the destination path already applied to the samples, supply uniform detection rate plus either:

| Adapter | Strict estimate on continuous walks | Known difference (X,Z m/s) |
|---|---|---|
| Unity `GroundRig.AutoRepair` / `GroundSolver.Solve` | `preserveRoll: true` | `velocityDelta: (0.0, 0.144)` |
| Blender Python `solve` / Unreal Python `Ground.solve` | `preserve_roll=True` | `velocity_delta=(0., .144)` |

For a changing trajectory use `pathDelta` (`double[]`) in Unity or `path_delta` in Python: a flat `[x0,z0,x1,z1,…]` sequence of cumulative differences in metres, not velocities. Provide exactly two values per frame including both endpoints. Do not mix with a velocity hint. All native requests use Ground coordinates: two feet first, Y up, level plane, **not** Unreal centimetres or Blender Z-up vectors. Level the data before calling if needed. Supply `detect_hz` in Python; Unity takes `hz` on the rig and `detectHz` on the solver. Insufficient walk evidence raises an error instead of silently switching targets. Looping takes require an explicit delta. The custom Unreal C++ header, menus and ordinary point repair are unchanged. The [cross-host test](evidence/hosts-walk.json) compares scalar solver outputs to Wasm, not final skinned renders or performance in the editors.

### Working from a foot-slide report

> The left boot slides on the `walk` cycle at 1 m/s, between ticks 3 and 11 on a 24-division cycle. The toe should stay planted. Leave the other leg and the body path alone.

Start with [Hiker](../studies/12-ground/try.html?example=hiker) or [Casual Walker](../studies/12-ground/try.html?example=casual). These two examples show actual horizontal motion of a skinned point under each shoe, not the IK target. The [measurement code](../studies/12-ground/people.mjs) uses preselected stance windows on these particular walks, not a universal definition of contact. The browser calls `autoRepair` for both feet. Its detector never sees those evaluation windows. Neither clip is an independent test of rig diversity: both have the same naming scheme and similar walks.

For **only the reported foot**, a person or coding agent must turn the report into a constraint. Here `gltf` is the original in-place Hiker or Casual Walker file as loaded by Three.js, not a previous bake. The example uses inclusive ticks in normalized cycle time, not frame numbers at 24 fps.

```js
import {ground} from 'motion-ground';
import {repairClip} from 'motion-ground/three';
import {Vector3} from 'three';

const walk = gltf.animations.find(a => a.name === 'walk');
const toe = new Vector3();
const edit = repairClip(await ground(), gltf.scene, walk, {
  chains: [['thigh_L', 'calf_L', 'foot_L']],
  looped: true, hz: 240, maxRoot: 0,
  travel: u => [0, 0, u * walk.duration * 1.0],
  support(root, u) {
    if (24 * u < 3 || 24 * u > 11) return [null];
    root.getObjectByName('toe_L').getWorldPosition(toe);
    return [{point: toe, height: toe.y}];
  }
});
```

Play `edit.clip` on `edit.root`. Only the selected chain receives rotation edits, with blending into adjacent swing samples. `maxRoot: 0` forbids an extra body shift. The requested game travel is already baked. This API adds travel to the original, so do not supply it again on a moving source. `height: toe.y` preserves the marker's authored height; this is not a fix for a floating shoe or ground penetration.

Run `node --test --test-name-pattern="single reported sliding foot" tests/ground-field.test.mjs` from the repository or source kit. The [test](../tests/ground-field.test.mjs) repeats the experiment for the opposite foot, measures the actual shoe surface and checks that the unreported shoe still follows its original motion. For this intervention, the reported interval is an **input**, not a blind test. Check the neighboring frames for abrupt releases before adopting the bake.

At 1 m/s, the maximum distance between any two horizontal positions of the sampled sole vertex, in millimetres:

| Character | Shoe | Untreated | Both feet automatic | Only this foot targeted |
|---|---|---:|---:|---:|
| Hiker | Left | 102.63 | 1.57 | 2.40 |
| Hiker | Right | 100.64 | 0.71 | 1.52 |
| Casual Walker | Left | 102.74 | 1.78 | 2.61 |
| Casual Walker | Right | 100.69 | 0.94 | 1.76 |

Each row in the last column is a separate bake. The other shoe's measured slide changed by less than 0.001 mm. This measures the stance core only, not the whole step. The automatic pass had lower slide on both examples; the reason to specify the contact here is control over which leg is edited.

The library does not parse prose, infer missing timing from a screenshot, repair broken skin weights or guarantee balance. If a report gives only a visual symptom, first reproduce it on the source with its playback speed, coordinate scale and ground reference. Confirm whether a slide was intentional before pinning anything.

#### When the automatic pass misses one foot

[Download one editable GLB with all three takes](evidence/hiker-report.glb) · [Executable example](../studies/12-ground/report-example.mjs). Play **01 Raw**, **02 Automatic** and **03 Left foot report** separately on the same rig. All three already contain the same game travel. Do not apply another movement transform.

In the Hiker example, set the speed to **0.60 m/s** and run the repair. RC8 finds support for the right foot only. The left shoe still slides **240.39 mm** (240.40 mm untreated). The right shoe improves from 238.41 to 0.70 mm. Do not throw away a good right-foot edit or apply the game speed twice.

Using the same `walk`, `toe` and imports as above, apply the report to the **first bake**, not the original. The lab shows the automatic result; this second pass runs in code.

```js
import {autoRepair} from 'motion-ground/three';

const first = await autoRepair(gltf.scene, walk, {speed: 0.60, looped: true});
const patch = repairClip(await ground(), first.root, first.clip, {
  chains: [['thigh_L', 'calf_L', 'foot_L']],
  looped: false, hz: 240, maxRoot: 0,  // one interior interval, no extra travel
  support(root, u) {
    if (24 * u < 3 || 24 * u > 11) return [null];
    root.getObjectByName('toe_L').getWorldPosition(toe);
    return [{point: toe, height: toe.y}];
  }
});
```

Play `patch.clip` on `patch.root`. For repeated playback, accumulate `first.stride` on the outer traveler at each loop. The nested source already carries the 0.62 m of travel per cycle; `patch.stride` is zero. The measured left slide falls to **3.65 mm**, while the right stays at **0.70 mm**. The test also compares the hip and opposite foot transforms throughout the take. This interior patch does not establish that the same procedure works across a loop seam or preserves naturalness at every speed.

To reproduce the three-take file, run `const bytes = await (await import('./report-example.mjs')).exportHikerReport()` in the console of the local `studies/12-ground/try.html` page. It returns a binary glTF `ArrayBuffer` with embedded textures. The regression test reloads the shipped file and compares both shoes on all three actions to the live calculation.

### Authored contact override

Use `repairClip` for custom chain names, precise transfers or intentional releases. The example uses the **in-place** GAUGE Caution, not an already travelling export.

```js
import {ground} from 'motion-ground';
import {repairClip} from 'motion-ground/three';
import {AnimationMixer, Group, Vector3} from 'three';

// Loaded GAUGE, without an active mixer. Three sanitizes dots in bone names.
const solve = await ground();
const source = gltf.animations.find(c => c.name === 'Caution');
const {root, clip, stride, solution} = repairClip(solve, gltf.scene, source, {
  chains: [['ThighL','ShinL','FootL'], ['ThighR','ShinR','FootR']],
  looped: true, hz: 240, travel: u => [0, 0, u * 1.5 * 0.68],
  support(rig, u) {
    return ['L','R'].map((side,i) => {
      const phase = (Math.round(360*u) + 180*i) % 360;
      if (phase > 228) return null;
      const at = part => rig.getObjectByName(part+side).getWorldPosition(new Vector3());
      return {point: at(phase < 116 ? 'Heel' : 'Ball'),
              previous: phase === 116 ? at('Heel') : undefined, height: 0};
    });
  }
});
const traveler = new Group();
scene.add(traveler);
traveler.add(root);
const mixer = new AnimationMixer(root);
mixer.clipAction(clip).play();  // call mixer.update(dt) from the render loop
mixer.addEventListener('loop', e => traveler.position.addScaledVector(stride, e.loopDelta));
```

Use a dedicated travelling parent for each clone, not a shared scene, when accumulating strides. `repairClip` is for standard name-bound glTF local quaternion tracks on a clean rest scene with unique node names and fixed-length, consecutive joints. It retains all unrelated source tracks. `solution` is the slab for diagnostics. For custom rigs, `bindRig(pivot, chains)` from `motion-ground/rig` accepts actual joint objects under an identity world parent. Restore the unedited pose and update world matrices before `apply`, then update them again to inspect the result. For a full working example on another skeleton see `benchmarks/ground-ual.mjs`. That check requires a separate download. Only the research kit includes the three [field models](FIELD.md) and [treadmill measurements](../research/ground-force/README.md) under their own licenses.

## Native hosts

- [Blender 5.2](../integrations/blender/ground/README.md): select an original GAUGE loop, bake a new editable action, preserve the original. [Operator](../integrations/blender/ground/motion_ground.py).
- [Unity 6](../integrations/unity/README.md): Generic hierarchy, P/Invoke, clip and prefab round trip. Copy the reference [clip and prefab](../exports/ground/unity/) and their meta files into a test project for inspection.
- [Unreal 5.9](../integrations/unreal/ground/README.md): native C++ API, Python and Sequencer round trip. Put [both packages](../exports/ground/unreal/) directly under the isolated project's `Content/` if those names are free. The editable sequences demonstrate two articulated chains, not a full humanoid Anim Blueprint.

On the original Mac installation, close the project in other editors. Use `MG_WORK=/Volumes/T9 npm run bench:ground:hosts` for sequential parity checks. `BLENDER`, `UNITY_EDITOR`, `UE_EDITOR`, `MG_LIB` override executable and library paths. This rebuilds transient input slabs and compares all returned fields inside each editor. See the individual host guides for separate visual asset bake tests. Runtime and editor SDKs are not included.

`MG_WORK=/Volumes/T9 npm run bench:ground:auto:hosts` repeats the numerical check with marker observations, not contact flags. Only the Three.js adapter discovers the humanoid by name. Native integrations expect an existing rig binding or sampled world transforms.

## Rights and scope

MIT for the library and original GAUGE source and movement programs. Three.js (MIT), Blender, Unity and Unreal are external tools with their own licenses. The fixture and glTF output do not grant rights to any third-party model. Per-clip programs, contact schedules and tests are part of the deliverable. See [the experimental plan](PLAN.md) and [the measured limits](RESULTS.md) before choosing thresholds for production.
