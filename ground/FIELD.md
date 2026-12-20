# What moves when the game sets the speed?

**RC6.** [Full-step measurements](RESULTS.md) now include two laps of each loop and the seam. For the 22 moving game-speed comparisons, the skinned-foot mean fell from 55.99 mm untreated to 3.66 mm with Auto (worst 5.50 mm). Across 24 replays including idle, the largest added body step was 3.75 mm at 60 Hz, previously 24.23 mm. Five fast loops had slightly higher ankle RMS acceleration than RC5.

[Open the same-asset comparison](../studies/12-ground/field.html) · [every window, vertex and result](../studies/12-ground/field.json) · [independent force study](../research/ground-force/README.md).

**Use case.** A game designer changes translation speed without retiming a short imported loop. The original boot now travels across the floor during a plant. Bake the new path and visual correction into the clip once. This does not decide what speed the player should move at. Test both sides against the same path; never add a second velocity on top of the bake.

## What the library buys · original RC2 measurements

Three unrelated rig layouts, eleven travelling source clips (eight Knight, one Cesium, two Astronaut), two velocities each. The 22 comparisons are **not 22 independent animations**, and no idle or flight is counted as a win. Values below are millimetres. Each row is the mean of per-case worst horizontal diameters, each foot measured on its own interval. Lower is better.

| Method | Actual skinned vertex | Inputs |
|---|---:|---|
| Original | 55.991 | Three.js playback, game path only |
| Root alone | 6.279 | Inferred contacts, common visual offset |
| IK alone | 7.298 | Same inferred contacts, no root motion edit |
| Ground | 3.863 | Same contacts, bounded root shift plus two-link rotations |

On these **moving** cases Ground beat the uncorrected surface probe in 22/22, all below 10 mm (worst 5.967 mm). Compared with the same detector plus IK alone, 9 improvements, 13 practical ties, 0 regressions using 0.1 mm tolerance. The large improvement over unmodified playback is **not** the incremental gain over an existing competent foot lock. Root and IK controls are ablations of this library, not named engine plugins. Means overrepresent the Knight. No population success rate or novelty claim.

| Case | Surface before → after | Toe joint before → after |
|---|---:|---:|
| Knight, Walk A, 1 m/s | 82.308 → 5.300 | 82.374 → 0.099 |
| Knight, slow walk, 0.65 m/s | 60.510 → 5.967 | 58.023 → 0.048 |
| Cesium Man, 1 m/s | 74.719 → 5.225 | 77.169 → 0.006 |
| Astronaut, walk, 1.2 m/s | 34.135 → 0.005 | 34.135 → 0.005 |
| Astronaut, run, 3.75 m/s | 28.860 → 0.049 | 28.860 → 0.049 |

The 22-case **joint** average is 55.642 → 0.055 mm, not the skin result. A real sole can rotate about a stationary joint. The +12% condition sometimes brings the actor *closer* to the animation's natural pace. It is not necessarily harder. In the separate no-path run, the adapter estimated travel on all eleven gaits; the mean surface result was 24.669 → 3.863 mm **on those inferred paths**. This is not a measurement of whether the speed is correct.

**Compatibility is a different check.** Across all three source files, 80 positive-duration clips baked finite tracks with their original durations. The other seven entries were zero-duration Knight poses, not animations. The `imports` list includes the unscored gestures, falls and attacks; a finite bake is not evidence that these motions improved. Chromium's local-file tool also exported three zero-configuration repairs. Reopening its GLBs and evaluating the same vertices gave 32.229 → 5.967 mm for Knight `Walking_C`, 63.830 → 5.225 mm for Cesium and 11.730 → 0.049 mm for Astronaut `run`. These three checks used inferred travel, not the gallery speeds.

## Protocol

1. `npm run bench:ground:field` from the kit or repository. Requires Three.js 0.187.0 and local Wasm. No server, network or GPU for scoring. `node benchmarks/ground-field.mjs --dev` omits Astronaut and cannot overwrite the complete file. `node --test tests/ground-field.test.mjs` also compares the displayed raw clip with separate direct playback on every faster case.
2. The study GLBs are byte-checked by [field-source.mjs](../benchmarks/field-source.mjs). The Node loader omits materials and decodes the same bones, weights, vertices and animations as the viewer. Times, velocities, joints and axes are fixed in [field-protocol.mjs](../benchmarks/field-protocol.mjs). Phases were selected on a 32-bin readout of low portions of uncorrected foot trajectories, before the controlled comparison. They are **manual proxies**, not force-labelled stances. The first development inspection also exercised the old auto detector on Knight Walk A. Astronaut's raw motion was inspected for annotation, but its solver output was held back until the detector and endpoint changes were fixed. Four held-out moving cases averaged 22.837 → 0.027 mm on the surface probe. This is one model, not four subjects. This release's files are now public regression cases, no longer a sealed set.
3. For each clip replay its native duration with `travel: u => velocity.map(v => v * clip.duration * u), looped: true`. Units are metres and seconds. Replace net pelvis travel; keep the original within-cycle fluctuations. No rate change, case-specific contact hint, rig map, floor adjustment or stride search. Raw evaluation clones the untouched source and independently subtracts the carrier's measured endpoint displacement before adding the requested path. The correction branch gets only the rig, source and path/loop contract, not the reference windows or skin indices. The same geometry is used in each pair.
4. [field-score.mjs](../benchmarks/field-score.mjs) selects one actual vertex per foot at the original interval midpoint. Of vertices with at least half the weight on the foot or toe, keep the lowest 15 mm band; take the closest in XZ to the projected marker. Freeze the resulting mesh index and vertex ID on **both** branches. Replay local transforms and CPU skinning at approximately twice the 240 Hz solve grid, including interval boundaries. Unwrap the next lap by the same step, including both endpoints of a non-identical seam. Compute maximum pairwise XZ distance, then the greater foot result, separately for marker and skin. Score even if no support is found. `peaks` contains both feet and signed skin Y ranges.
5. The two idle clips test near-no-op handling. Knight `Jump_Idle` and Astronaut `fall` are negative controls. First run the automatic adapter with no trajectory; then, separately, place the actor on a known airborne descent `travel: u => [0, 1.5-u, 0], looped: false`. This is a controlled intervention, not measured jump dynamics.

## Failures found, not edited out

- Version 0.2.0 refused Cesium Man. Its bilateral numbered leg chains now resolve by hierarchy and segment proportions. Extra segments and ambiguous maps still fail. Its first animation key is delayed by approximately 42 ms and its last shoe pose differs from the first. Holding the source still while the actor advances used to split support. A low pose frozen relative to its hip can now continue a quiet plant. Keep both seam poses in the solve instead of assigning the first pose's correction to a different last pose. The extra internal closure sample consumes one of 8,192 slots for such loops.
- Knight's slow walk has a hip endpoint mismatch of 10 mm; the old adapter mistook it for a stationary one-shot, leaving 281 mm of skin movement. The new closure guard tolerates up to 20 mm after subtracting carrier motion. It estimates travel in this case. Different inferred paths are **not** a fair same-speed A/B; see the fixed slow-walk row above. On stylised short legs, the Rust detector uses the ankle-to-toe length to scale the permitted sweep, but still uses body size to judge whether a foot could reach the floor. Expanding both bands falsely pinned the jump in development and was rejected.
- **False positive in RC1:** Astronaut `fall` produced a spurious 0.381 m stride and three support ranges (one plant wraps). RC2 refuses that ambiguous step without looking at the name. The explicit game-state veto `grounded:false` also works on an otherwise convincing walk. The [fourth robot, controller tests and first-pass failures](../research/ground-air/README.md) are measured separately. Do not infer universal airborne detection from three clips.
- These rigs expose joints, not calibrated sole contact patches. Height is retained. The selected vertex can still be **24 mm below** or **50 mm above** the nominal floor in a scored window. Low XZ movement is not absence of penetration, a finding of contact, or proof of natural movement. No whole-foot collision test, joint-limit or balance guarantee. No editor parity claim for these additional GLBs.

## Assets, attribution and redistribution

Knight and Astronaut are renamed originals. **Cesium Man** has a solid material instead of the original texture; the logo image is not distributed. Reproduce the study copy with `node workflows/ground-walker.mjs /path/to/CesiumMan.glb` using the pinned original below, then `npm run bench:ground:game` for the travel edits. The script checks the original hash before removing the texture bytes; no vertex, skin or animation data is changed by the material replacement.

The models are not covered by the code's MIT license. Keep these notices, authorship, source and license links in redistributions. Repaired downloads change the pose tracks and add world motion, and may repack nodes and materials. Those files retain the underlying model's rights; indicate changes when sharing them. Nothing here suggests endorsement.

| Local file | Original author, provenance and pinned download | License |
|---|---|---|
| `field/knight.glb` | Kay Lousberg · [KayKit Adventurers](https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0/tree/672074b73ba276876a19e8816ecdc5241817ab47) · [Knight.glb](https://raw.githubusercontent.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0/672074b73ba276876a19e8816ecdc5241817ab47/addons/kaykit_character_pack_adventures/Characters/gltf/Knight.glb) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `field/astronaut.glb` | Vuena · [Free low-poly characters](https://github.com/Vuena/free-low-poly-characters-cc0/tree/2c7dcbfcbbc7ebd977e2713c8effc4a635acd363) · [blocky_07_astronaut.glb](https://raw.githubusercontent.com/Vuena/free-low-poly-characters-cc0/2c7dcbfcbbc7ebd977e2713c8effc4a635acd363/GLB/blocky_07_astronaut.glb) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `field/walker.glb` | © 2017 Cesium, everything · [Khronos record](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/6927e3f720516e33929f0361d564a2c075f4b3d2/Models/CesiumMan) · [CesiumMan.glb](https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/6927e3f720516e33929f0361d564a2c075f4b3d2/Models/CesiumMan/glTF-Binary/CesiumMan.glb) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) plus [mark notice](https://github.com/KhronosGroup/glTF-Sample-Assets/blob/6927e3f720516e33929f0361d564a2c075f4b3d2/LICENSES/LicenseRef-LegalMark-Cesium.txt) |

**Upstream mark notice (original textured model only)** · © 2015 Cesium.

The logo or trademark incorporated into this content is owned by Cesium and is used by permission in accordance with the Legal Mark Usage Guidelines at https://github.com/AnalyticalGraphicsInc/cesium/wiki/CesiumTrademark.pdf.

Use in this model do not change the license of the model. The model license does not confer any usage rights on the Mark beyond that specified in the Guidelines. In particular, there is no right to use the Mark in any other context based on the usage here.

Cesium reserves the right to remove the Mark or unilaterally change the terms of use.
