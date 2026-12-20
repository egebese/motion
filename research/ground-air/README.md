# Godot Platformer 3D: airborne and gait controls

One independent robot rig, three whole authored clips. The selection below was fixed from the upstream state machine and raw Three.js poses before any Ground repair or scoring. These are clip-level expectations, not measured contact times.

| Capture | GLB clip | Seconds | Expected | Reason |
| --- | --- | ---: | --- | --- |
| `godot-falling` | `falling` | 0.433 | `flight` | Descent loop only; neither launch nor landing. No foot should lock. |
| `godot-walk` | `walk` | 1.033 | `gait` | Alternating walking steps. |
| `godot-run` | `run` | 0.833 | `gait` | Alternating running steps; not continuous support. |

The [player controller](https://github.com/godotengine/godot-demo-projects/blob/64e8cd6dd1495acf1dfa1461d632b9b18abeab0e/3d/platformer/player/player.gd) selects AIR off the floor and blends by vertical velocity. The [animation tree](https://github.com/godotengine/godot-demo-projects/blob/64e8cd6dd1495acf1dfa1461d632b9b18abeab0e/3d/platformer/player/player.tscn#L13-L72) connects `falling` to the descending end of `air_dir`, separate from `walk` and `run` on the floor branch. World travel belongs to the controller, not the GLB. No trajectory, floor correction, trimming or retargeting is applied here.

For an unambiguous negative we also required clearance in the raw asset. At all 14 authored timestamps of `falling`, including both ends, the lowest skinned vertex was at least 0.079 m above Y=0. The separate `jump` loop was excluded because its mesh extends below that plane without controller motion. Idle, shooting and reset are not gait or flight controls. `discoverRig(scene)` found `l-thigh → l-leg → l-foot` and the matching `r-` chain, with ankle markers only. Joint origins are not soles.

## Results and known failure modes · 0.3.0-rc.2

`npm run bench:ground:air` checks the pinned RC1 npm archive against the working Three.js/Wasm package with animation names cleared. [All per-clip results](results.json) include airborne foot-time occupancy (two feet × duration, left endpoint sampling), detected ranges and peak ankle edits. Ranges can split across a seam. Gaits are a positive control for **any** plant, not measured durations. In a separate intervention the game supplies a descent from 1.5 m to 0.5 m, or a full-clip `grounded:false` veto plus 0.65 m/s travel. Both interventions gave no pins on all 16 clips; the veto preserved that travel. They are not part of the unassisted comparison.

- RC1 pinned the [Astronaut](../../ground/FIELD.md) fall on 53.125% of foot-time, adding 0.381 m travel and a 47.64 mm peak ankle edit. RC2 produced no step, pin or edit. There were no pins on Knight jump-idle or the Godot fall. A bilateral short stroke with inconsistent velocity is weak evidence: the guard rejects the stride and the constraints together. This does not distinguish every intentional slide from skating.
- RC1 and the [first blind pass](first-pass.json) both missed **both** Godot gaits, while retaining the other 11. Millimetric root jitter was treated as an authored path; the run had a 21 mm knee seam. After that failure the robot became a development rig. A sub-5 mm horizontal carrier delta can now be superseded by a substantially larger consistent bilateral stroke. Up to one 60 Hz tick of motion can close a small pose gap only if both endpoint tangents agree. The retest found support on all 13 gaits. This is not a second holdout result.
- Without a toe, transport the ankle's projection to the ground at its lowest supported pose as a rigid virtual point. Do not move the ankle down to that plane. In fixed raw low-ankle windows, walking at 2.24 m/s gave **87.686 → 9.000 mm** and running at 1.344 m/s **26.897 → 3.875 mm** of horizontal movement on a skinned foot vertex. These speed settings are experiments, not intended game speeds. A material point on a rotating shoe is not necessarily in contact throughout the entire window.
- Probe audit: the older field rule allows the parent of a toe (the foot). Applied to an ankle, that admitted two vertices weighted entirely to the **shin** on the walk. The foot-only rule requires ≥50% weight on the ankle node itself. Both evaluations are retained in `surface` and `parentInclusive`; the latter walk still has **19.565 mm** movement after correction. The 11 prior toe rigs' motion cases keep their original scoring rules. The virtual marker needs no mesh and never sees these probes, windows or weights.

### Removing added drift versus freezing a point

Repeat the 11 travelling clips of the [field protocol](../../benchmarks/field-protocol.mjs) plus two robot gaits once at +12%. The robot windows come from the original ankle heights, not the detector. At the same sample instants and fixed skin IDs, subtract each unmodified nominal-speed vertex path from its faster version before measuring XZ diameter. Compare the larger foot error, even across a loop seam. Informed repair **knows the difference** in gameplay velocity, never the pose reference or interval boundaries. Mean over 13 clips:

| Objective (mm, lower is better) | No repair | Point lock | Known velocity change |
|---|---:|---:|---:|
| Error relative to original motion | 33.076 | 49.339 | 0.106 |
| Absolute movement of selected point | 59.826 | 4.259 | 50.654 |

The maximum informed trajectory error was 0.530 mm. This is the use case for `velocityDelta`: **keep** the original performance. It can also keep pre-existing skate or make the raw movement score worse. When the source already skates, use a point lock instead. These are neither collision tests nor independent force labels. See the [API examples](../../ground/README.md).

## Offline source

`player.glb` (392,244 bytes) is the unchanged [Godot demo asset](https://github.com/godotengine/godot-demo-projects/blob/64e8cd6dd1495acf1dfa1461d632b9b18abeab0e/3d/platformer/player/player.glb) at commit `64e8cd6dd1495acf1dfa1461d632b9b18abeab0e`. The [demo license](https://github.com/godotengine/godot-demo-projects/blob/64e8cd6dd1495acf1dfa1461d632b9b18abeab0e/README.md#license) is MIT; [LICENSE.godot](LICENSE.godot) preserves the upstream `LICENSE.md` notice for Godot Engine contributors, Juan Linietsky and Ariel Manzur.

SHA-256:

```text
2c7e11f0d7e84bac8a45d724eab05d664a0a4ba41360ff2641e73635e2b5acf6  player.glb
0339177149b474f7ff676d32218ecb3a8f2538955610023c3769763720d09e4c  LICENSE.godot
```

From the repository root with project dependencies installed, inspect the offline selection and rig without running the solver:

```sh
node --input-type=module <<'JS'
import {captures} from './research/ground-air/source.mjs';
import {discoverRig} from './ground/anatomy.mjs';
for (const {id, scene, clip, expected} of await captures()) {
  console.log(id, expected, clip.duration, discoverRig(scene).map(l => l.primary.name));
}
JS
```
