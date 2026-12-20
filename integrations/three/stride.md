# Study 10 · Try a clip in Three.js

Give `compileClip` an in-place `AnimationClip`, its `Object3D` animation root and labelled contact windows. It measures the markers through Three's `AnimationMixer` and world matrices, then compiles a [stride map](../../runtime/stride.mjs). No renderer, key editing, mesh sampling or contact detector. The following uses the optional `Walk_Loop` data below; substitute your own names, forward axis and labels.

```js
import {compileClip} from './integrations/three/stride.mjs';

const map = compileClip({
  scene: gltf.scene, clip: gltf.animations.find(c => c.name === 'Walk_Loop'),
  axis: [0,0,1], frames: 40, speed: [-1,3],
  tolerance: .004, offset: .045, rate: .6,
  contacts: [
    {name: 'L', node: 'ball_l', start: 5, end: 20},
    {name: 'R', node: 'ball_r', start: 25, end: 40}
  ]
});
console.log(map.range(0));                 // feasible m/s, or null
const actor = map.player(0, 1.04);         // blend, speed (not playback rate)
if (!actor) throw Error(JSON.stringify(map.explain(0, 1.04)));
world.add(actor.root);                     // add the clone, not also gltf.scene
// In the render loop, using total elapsed time since the start of playback:
actor.seek(elapsedSeconds);
```

**What moves.** `actor.scene` is a private skeleton-aware clone under `actor.root`, a new `Group`. The original clip drives the pose at `(seconds * actor.playback) mod clip.duration` (normally 1×); the group translates along the normalized world `axis` (default +X) by `actor.solution.position(seconds)` including *all* completed loops. Seek by absolute seconds, forward or backward. Do not separately advance another mixer or set the wrapper transform. The scene's existing parent transform is captured at construction; attach the wrapper to an identity world, not back under that transformed parent. No source node is reparented or posed. Geometries, materials and key buffers are shared; keep these and the returned data read-only. Each `player` creates a fresh clone and checks the labelled samples, so construct once, not per frame.

**Allow a different cadence.** If the desired speed fails at 1×, compile another map at a **fixed** size with a positive playback range. It keeps the correction rate limit in real m/s. No new marker sampling is needed to compile this query.

```js
const pace = map.pace({blend: 0, playback: [.8, 1.25]});
console.log(pace.speeds, pace.range(1.30)); // possible m/s; factors for 1.30 m/s
const faster = pace.player(1.30);           // feasible factor nearest 1, or null
if (faster) {
  world.add(faster.root);                   // instead of the original actor
  console.log(faster.playback, faster.solution.duration);
  faster.seek(elapsedSeconds);              // do not scale this yourself
}
```

`pace.at(speed)` returns the timing and root solution without a player. `pace.player(speed, actualRig)` accepts an actual intermediate rig as described below. `blend` defaults to 0.

**What to label.** Work in metres and seconds. `frames = N` is the number of uniform *intervals* in one loop, not the number of keys. `start` and `end` are inclusive integers, `0 ≤ start < N`, `start < end ≤ start + N`. For example `[36,44]` with `N=40` measures phases `36…39,0…4` against **one** anchor. At frame 40 the pose is phase zero, not the clip's last key. The solver still uses unwrapped time. Give each plant a unique `name`, even when reusing the same `node`. Use the actual Three node name after import (or its UUID). `offset: [x,y,z]` **on a contact** is an optional marker in that node's local coordinates, default its origin; the node's scale and rotation affect it. `axis` and marker vectors also accept `Vector3`. A bone head is not necessarily a sole point.

**What is bounded.** At the labelled instants only, the projected marker is within `tolerance` metres of its fitted stationary anchor. Top-level `offset` caps the magnitude of the periodic root correction in metres, `rate` its speed in m/s. Neither limits the constant forward term. Repeating plant `k` in cycle `n` uses `actor.solution.anchors[k] + n * speed * clip.duration / actor.playback`. There is no bound on between-sample slip, other axes, forces, collisions, skin deformation or changes of speed/size during a plant. Bring an already looping clip with no baked progression; the bridge does not fix a discontinuity or subtract root motion.

**Two sizes.** Pass `to: {scene: largeScene, clip: largeClip}` at compile time. The second clip defaults to the first; if different, it must have the same duration, corresponding phases and matching marker names. A contact may also specify `toOffset` in the second node's local coordinates; it defaults to `offset`. Use `player(0, speed)` and `player(1, speed)` for the endpoints. For an interior, pass the **actual** rig, e.g. `map.player(.5, speed, {scene: mediumScene, clip: mediumClip})`. No skeleton or skin is synthesized. With no `to`, the first rig is used throughout.

The map interpolates **measured scalar positions**, not joint poses. This is exact, for example, if each local translation and marker offset is affine in size while the rotation and linear scale matrices at each phase are independent of size. FK then adds fixed linear transforms of affine vectors. A single uniform outer scale applied to an unchanged rig and unchanged markers is another such family. Two samples do not establish this for an unknown retargeter: changed rotations, nested varying scales or IK can break it. Creation of a player throws if any actual labelled projection differs from the affine prediction by more than `1e-7` m, including on changed source rigs. That is a numerical check on those samples only. Recompile a nonconforming rig on its own.

**Queries.** `map.input` is the plain sampled input for `compileStride`, with `x` always meaning the selected projection. `map` also exposes the core `vertices`, `cuts`, `range`, `at`, `explain` and `best`. `player` uses `at` and returns `null` for rejected requests; it never broadens the tolerance. `best(blend, speed)` is a separate offline minimum-tolerance calculation within the speed/size box. Its minimum need not equal the achieved error of the fast interpolated player.

**Compatibility.** Tested with Three r187. Use cloneable hierarchies with all skinned bones inside the root, automatic world matrices, automatically composed animated transforms, well-formed tracks and unambiguous node bindings. Supported channels: position, quaternion, scale, XYZ component tracks for position/rotation/scale, and morph weights. Standard `.bones[...]` bindings are resolved against the target skin. UUID tracks require the corresponding source rig. Shared material/texture animation and arbitrary property paths are not supported. The adapter evaluates one action only, without live constraints, additive layers or a parent animation.

## Automatic heel-to-ball handoff

`fitRollingClip(options, speed)` searches one transition per loaded window on **one measured rig**. Supply `heel` and `ball` markers instead of a single `node`, with local offsets if needed. [Standalone example](../../runtime/README.md#let-the-marker-roll). The user still supplies the loaded windows. The optimizer returns local switch indices, the smallest possible peak forward error under these rules, the fitted trajectory and a replayable certificate. `actor` is null if the minimum exceeds the declared budget. `fit.input` contains the resulting **split** stationary windows (one anchor per segment); `request` preserves the full loaded marker pairs for the audit. After a wrapped switch the ball anchor may use the next cycle's origin. See [derivation and adversarial tests](../../studies/10-stride/README.md).

### Retiming the handoff itself

With `playback:[.95,1.05]` on this same call the search may change tempo as well as the transfer indices. Check `actor` before using its `playback`. For this mode use `auditRollPace(request,speed,playback,fit)` with the **original** sampled request. [Objective, limits and results](../../research/stride-roll/tempo-results.md).

As a separate package smoke test, take the UAL1 Standard `Walk_Loop` below, keep its manually labelled narrow windows 5–20 and 25–40, use `ball_l/r` and **synthetic** heel proxies `foot_l/r` with local offset `[0,-.04,0]`. With `[.8,1.25]` allowed and a 4 mm limit, 1.04 m/s plays at 1×, 1.30 m/s at 1.189450×, and 1.75 m/s is refused. These are not heel strikes measured on a physical shoe. The benchmark below concerns **fixed forefoot markers**, not these proxies.

## Reproduce the numerical checks

From the repository root with its pinned dependencies installed:

```sh
node --test tests/stride-three.test.mjs
```

The local tests include a rotating measuring arm with an analytic projected trajectory, a seam with asymmetric correction, and the repository's [Blender bake](../../exports/blender/motion.glb). The bake is **double support, not locomotion**. At 60 Hz (120 intervals, 121 observations per ankle), +X, zero speed and zero correction budget, the maximum absolute error against the returned anchors was **0.00034 mm** at a 0.001 mm tolerance. The test also compares the animated pelvis and ankle heads to a separate unwrapped Three mixer.

### Optional CC0 walk, numerical only

[Quaternius Universal Animation Library](https://quaternius.com/packs/universalanimationlibrary) (CC0), Standard, `Unreal-Godot/UAL1_Standard.glb`, **not** the `_RM` variant. Supply this file yourself or use the [checksum-pinned mirror](https://github.com/WaviestSun/atelier-packs). The test verifies SHA-256 `69591853d817488edaa8fd9bf8fc1d821eaeaf789f8627b3cd23b41c4ed67997` before loading. No network use by the tests, no third-party assets in the repo.

```sh
file="${TMPDIR:-/tmp}/UAL1_Standard.glb"
curl -fL https://github.com/WaviestSun/atelier-packs/releases/download/characters-1/UAL1_Standard.glb -o "$file"
STRIDE_WALK_GLB="$file" node --test tests/stride-three.test.mjs
```

Measured `Walk_Loop` (1.33333337 s), example settings above, plus a second endpoint made by uniformly scaling the scene to 1.2×. The two labelled ball-bone windows are manual test choices, not ground-truth contact annotations. At original size, the feasible range was **0.87337–1.08537 m/s**; at 1.1×, **0.97131–1.18331**; at 1.2×, **1.06925–1.28125**. Scaling here tests the affine case, not a population of body shapes.

At **1.04 m/s** on the original, the raw worst window's best fixed-anchor error (half its projected span) was **15.157 mm**. With the wrapper, maximum absolute error against its returned anchors was **4.000 mm**, peak sampled root correction **35.369 mm**. The test replays the actual markers over cycles 0, 1 and 10 and compares them to an independent uncorrected mixer.

At **1.30 m/s**, 1× playback is refused: `best(0,1.30)` needs **57.657 mm** tolerance under the same correction budgets. Allowing 0.8–1.25× playback instead, the feasible range at that speed was **1.197747…–1.25×**. The player chose the lower endpoint (1.11320 s per loop); Three replay measured **4.000 mm** maximum error without relaxing the tolerance. These are measurements of one clip and two chosen windows, not guarantees about other clips or full 3D foot locking.

**Subframe counterexample.** `STRIDE_WALK_GLB="$file" node benchmarks/stride-subframes.mjs` measures the real marker on a common 1,280-interval replay clock. Both speeds above give the same rounded maxima. At 40, 80, 160 and 320 solve intervals per loop the grid maxima are all 4.000 mm, but the denser clock sees **4.0640, 4.0173, 4.0045, 4.0011 mm**. The root is piecewise linear; the rotated bones are not. Do not promise 4 mm between samples. A denser audit supplies observed violations, not an upper bound.
