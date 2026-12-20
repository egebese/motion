# 11 · A guard escorting a cargo cart

[Live comparison](http://127.0.0.1:4181/studies/11-escort/) · [Editable Blender file](../../characters/gauge/gauge.blend) · [Game model](gauge.glb) · [Small game example](game.mjs) · [Package](../../exports/motion-stride-0.1.0.tgz)

**Problem:** A cart in the game travels at a programmed speed. Give the guard beside it a walk clip and the ground may slide under the planted foot. Slowing the character down detaches it from the cart. Can we do the job with the clip we have, without hand-editing arm and leg poses and without changing the game speed?

## Look at the screen first

1. **Patrol, 1.28 m/s, standard tempo.** Look at the floor and the sole. The same clip on the same mannequin slips **77.0 mm** at fixed tempo. Scale the clip speed to the average walking speed and it is **27.8 mm**; with Motion, **10.0 mm**. The library-free custom solver also gets **10.0 mm**. That the last two views look alike is the result of the study.
2. **1.70 m/s.** Even using the allowed tempo on the Patrol clip, there is no solution within these limits. Instead of slowing the game down, select the *March* clip. The cart stays at the same speed. The new clip runs at about 1.034×.
3. **2.00 m/s.** At the standard setting all three clips are refused. The failed motion shown is for diagnosis. Widen the allowed tempo range to ±35% and March becomes usable. That is an art-direction decision, not a hidden fallback.
4. Other starting points: Caution at 0.68 m/s, **82.7 → 10.0 mm**; March at 1.85 m/s, **75.0 → 10.0 mm**. These two arrows are relative to the fixed 1× player. The system's goal is to meet the 10 mm limit first and then stay as close as possible to the recorded tempo; it is not to speed the motion up in every case for the smallest possible slip.

![The 350th millisecond of the same stance under four methods · fixed camera and true positions](heel.jpg)

Here a **single instant** is shown: Patrol at 1.28 m/s, standard tempo, the forward displacement of the `Heel_L` marker from the start up to 0.350 seconds later. It differs from the four-segment loop score above. In this frame the plain ratio method and the custom JS solution have also moved less than Motion. For the photograph, the left-foot crop was rendered in the same Blender camera with the frame and root position the Three.js player gave each method. The initial and final heel coordinates differed by less than 0.001 mm between Blender and Three.

![GAUGE · Two walk frames of the same Blender model and real finger deformation](gauge.jpg)

## How do I bring this into my own game?

**The version taken into the game has an extra margin.** The on-screen comparison keeps the first protocol (recorded frames only). Real playback produces poses between those frames too. Only 15 of the first 121 acceptances also stayed strictly under 10 mm when measured 32 times as densely; the highest value on the Motion side was 10.061 mm. So the failures are many in number, while the overshoot is physically tiny. The fix tightens the planning tolerance instead of relaxing the threshold. The [in-between frame experiment](../../benchmarks/escort-subframes.mjs) measures, 16 times as densely over the segments that can be locked, the difference between each bone's true curve and the straight line joining neighbouring samples. It rounds the widest range of differences up; the game speed and the visual root offset are already linear. 0.07 mm was reserved for Patrol, 0.05 mm for Caution and 0.14 mm for March. With this margin both independent algorithms kept **121/360** acceptances; at 32× sampling all 121 passed (Motion at most 9.991 mm). This is an engineering correction, not a continuous-time proof. Re-measure the margins for another model, clip or interpolation.

For GAUGE, [game.mjs](game.mjs), [clips.json](clips.json) and [gauge.glb](gauge.glb) are enough. The project must have `three@0.187.0` and the [package](../../exports/motion-stride-0.1.0.tgz) installed with `npm install ./motion-stride-0.1.0.tgz`. The usage below uses the scene and game clock of an ESM application; it does not depend on the research interface, on AI, on any service other than a file server, or on the two comparison solutions.

```js
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {escortGuard} from './game.mjs';

const asset = await new GLTFLoader().loadAsync('./gauge.glb');
const take = escortGuard(asset, 1.70, 'Patrol');
if (!take) throw new RangeError('No usable walk at this speed');
scene.add(take.actor.root);
// In the game loop: seconds elapsed since the start, not dt.
take.actor.seek(elapsedSeconds);
```

The root already advances along `+Z`; do not attach it to a moving capsule and add the same travel a second time. The `v × t` part of the path belongs to game logic, the small periodic difference to the visual only. This example picks a clip at the start. It does not replan every frame and does not blend seamlessly while moving. On another skeleton, redefine the sole markers, direction, scale and stance ranges; the frame numbers in `game.mjs` are not universal. [General Three.js adapter](../../integrations/three/stride.md).

## Controlled comparison

Two independent sessions of the same configured model (GPT‑6.3 Astra High) were given [the same task](challenge.md). One wrote [its own solver](plain.mjs) in JS alone. The other wrote [an integration](motion.mjs) with the installed `motion-stride`. Both delivered without seeing the test models. Their code was not corrected by hand. **These are two generation attempts, not 360 separate model calls.** Three clips × 40 game speeds × 3 tempo ranges. The same GLB, the same bone samples, the same floor and the same rules. [Protocol and the amendment after the pilot](protocol.md) · [All rows and SHA-256 digests](results.json).

| Method | Valid clip/speed/allowance | Median slip over all trials | Speed/allowance pairs with at least one suitable clip |
|---|---:|---:|---:|
| Fixed 1× | 0/360 | 148.0 mm | 0/120 |
| Tempo by average speed | 0/360 | 78.5 mm | 0/120 |
| A · Independent JS | 121/360 | 51.4 mm | 88/120 |
| B · With Motion | 121/360 | 51.4 mm | 88/120 |

- The two solutions passed in the same 121 cases and failed together in 239. There is no case that either one won alone. Among the passes the median tempo change is 9.26%. Although the acceptance decision is the same, the coordinates of every frame or the switch choices need not be identical.
- Being able to pick any of the three clips is a separate question. **9/40** speeds are served at ±2% tempo, **39/40** at ±20% and **40/40** at ±35%. If changing clips is not allowed, the number that pass at the standard setting is **46/120**. Calling this “100% success” would be wrong.
- The submitted code is 220 and 104 physical lines; 193 and 91 excluding comments and blank lines. B uses the existing 16,828-byte compressed package; the solver logic did not vanish. Development time or developer preference cannot be measured from one implementation each.
- In one local Node 26.13.1 arm64 run, after 12 warm-up inputs and alternating the A/B order on every input, the median **one-off planning** time was 1.94 ms for A and 0.59 ms for B; p95 was 9.87 and 2.45 ms respectively. These are measurements of these two modules; browser FPS, loading, proof checking and drawing are not included. Re-measure with `--time`. A different implementation of the independent A could be faster than this package.
- The natural forward acceleration of GAUGE's steps was removed when baking the clip in place. In this setup a single tempo ratio can be expected to fall short; no claim is made that this happens with every game clip. In a separate [Quaternius CC0](https://quaternius.com/packs/universalanimationlibrary) `Walk_Loop` control the same agents scored **38/120** and **38/120**, the fixed player **3/120** and the ratio setting **0/120**. The ankle and forefoot bones there are approximate markers, not the sole surface. Do not pool these rows with the main results. [External clip records](quaternius.json).

## What are we measuring?

In each stance the heel first, then the forefoot; both together at the switch frame. In each of the four contact segments we measure the difference between the largest and smallest forward position of the same point in world coordinates and show **the worst one**. This is not total path. 10 mm is the full range: 5 mm on either side of the best fixed target. With the same input, both controllers are given one fixed tempo and a forward/backward body offset of at most 30 mm. This offset may change by at most 0.40 m per second; it is zero at the start and end of the loop. Joint poses do not change at the same phase. [Equations](protocol.md) · [independent audit of the proof](../../workflows/audit-roll.mjs).

In the first, wide window it was still possible to measure a heel that had lifted into the air. We restricted the sole height to ±1 mm over the whole stance, and kept the first measurement under `originalWindow`. For both methods 121 passes remained instead of 122. The difference: Caution at 0.8231 m/s, ±2%. The floor-compliant solution's 10.07 mm slip exceeds the threshold by a small margin.

**This is not a simulation of pushing a moving load.** The guard walks alongside; grip force, weight transfer and collision are not solved. The hand clip is a joint check only. Turning, speed transitions, sloped ground, different body builds, force balance, uninterrupted lock on in-between frames and perceptual quality are outside this score. Physics, different-body and contact experiments are [in the earlier series](../../README.md). [Prior art and the limit of novelty](../../research/escort-prior.md).

## Editing the model and regenerating

GAUGE is an original test mannequin. 1.85 m tall; torso, field vest, straps, shorts and two boots; 65 bones, 30 finger segments across the two hands and 8 axial twist bones. FK through `Root → Pelvis → Spine`, two-segment leg IK, roll from the heel to a hinged toe, shoulder/hip counter-rotation, separate rotations at the finger joints. The fingers do not automatically conform to an object. In Blender, pick `Patrol`, `Caution`, `March` or `Grip` with **Dope Sheet → Action Editor**. To see the bones, turn on **Viewport Overlays**; if needed, Armature → Viewport Display → In Front. [Original geometry and skeleton](../../characters/gauge/build.py) · [motion generator](../../characters/gauge/animate.py). The project's [MIT licence](../../LICENSE) also applies to its original model and motions. No external game model or motion pack is distributed.

With the ready-made assets, at the repository root:

```sh
npm ci
npm start                         # http://127.0.0.1:4181/studies/11-escort/
# In a second terminal:
node --test tests/escort.test.mjs
npm run bench:escort               # compares with the recorded result
npm run bench:escort -- --time
npm run bench:escort -- --cost     # numerics, scene setup and playback separately
node benchmarks/escort-subframes.mjs
# Optional: the SHA-256-pinned CC0 file in integrations/three/stride.md
STRIDE_WALK_GLB=/path/to/UAL1_Standard.glb npm run bench:escort -- --external
```

**Regenerating** with the scripts overwrites the edited `.blend`, `.glb` and measurements; save your own edits under a different name first. Blender 5.2.1, 60 Hz. `rig.blend` is an intermediate file without animation. If the GLB is exported again its content digest may change; regenerate the audit with the new asset.

```sh
blender -b --factory-startup --disable-autoexec --python-exit-code 1 --python characters/gauge/build.py
blender -b --factory-startup --disable-autoexec characters/gauge/rig.blend --python-exit-code 1 --python characters/gauge/animate.py
npm run bench:escort -- --write
node --test tests/escort.test.mjs
```

The tests check, on the real exported skin, the opening and closing of all ten fingers, every boot corner in the walks, contacts that cross the loop boundary, false success reports, and that the selections and refusals of the game example match the package called directly. [Central runner and scoring](engine.mjs) · [measurement loop](../../benchmarks/escort.mjs) · [tests](../../tests/escort.test.mjs).
