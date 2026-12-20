# Study 12 · What changed when the legs could move?

**First-attempt external gate: failed.** [576 locomotion recordings, 117 controls, 64 targets](../research/ground-external/README.md). The inspector passed 107 native gaits and 71 transfers. The later continuous-take guard and the known-velocity experiment are post-discovery engineering tests. Do not quote them as a second blind trial. The results below are earlier studies.

**Practical result:** for an offline clip with known supports, the player can keep the requested gameplay travel and tempo without allowing a planted foot to follow a slipping root. In this experiment a root correction helped where the IK-only ablation ran out of reach. In most of the other cases it made little or no practical difference against IK alone. The result is a reusable engineering tool, not evidence that foot locking or combining IK and root adjustment is a new discovery.

## Editor package checks · private preview

The same 73-frame, two-chain distributed numerical fixture ran on Apple Silicon. The comparisons below concern ABI compatibility and installation, not artist preference or the external gait gate.

| Host | Measured result | Reproduction |
| --- | --- | --- |
| Blender 5.2.1 LTS | 2,190 output fields, maximum absolute error 0 | [Blender adapter](../integrations/blender/ground/README.md) |
| Unity 6000.3.29f1 | Local UPM tarball and source install: maximum native error 4.44e-16, maximum replay error 2.38e-7 m | [Unity adapter](../integrations/unity/README.md) |
| Unreal 5.9.0 | Built C++ host loaded the module, maximum ABI error 4.44e-16. Separate automatic check: 31 poses. | [Unreal plugin](../integrations/unreal/ground/README.md) |

The [Windows and Linux job](../.github/workflows/ground.yml) builds the shared library, checks its numerical output, provisions plugin files and exercises the JavaScript/Wasm path. It does not run licensed editors or prove packaging a game on either OS.

## Will it import a new character? · 0.3.0-rc.8

**RC8 reached 14/14 on the same, now known examples**, using automatic defaults. The mean of the worse foot per clip changed from 84.68 to 1.24 mm. All improved; the highest residual was 3.21 mm. This is not a fresh holdout. [All RC8 results](../research/ground-blind/rc8.json) · [two-cycle replay](../research/ground-blind/flow-rc8.json). Seven clips increased the sole probe's RMS acceleration. There were zero body-step reversals under the diagnostic definition. No claim of visually perfect motion, zero penetration or arbitrary rig compatibility.

### Earlier results

On [eight additional characters](../research/ground-blind/README.md) the frozen RC6 build passed 1/14 selected gaits. Its only successful clip already slid less than 10 mm. The first obstacle was usually an unrecognized leg structure, not the numerical solve. After adapting rig discovery and preserving a short articulated shin, RC7 yielded eight comparable replays: seven improved and one had no detected support and was left alone. Five cleared the full criterion. Six more clips could not be compared. [First run](../research/ground-blind/results.json) · [Post-discovery run](../research/ground-blind/followup.json). Neither an average over successful imports nor a percentage of labelled poses is a success rate on arbitrary clips.

In the Godot TPS player's `running_gun-cycle`, the first foot sample went from 47.34 to 1.53 mm and the second from 46.52 to 0.99 mm. We loaded the original GLB in the browser, repaired this clip, downloaded it, reopened it with GLTFLoader and measured the same two skin vertices again. Both reproduced the in-memory result within 0.001 mm. The four newly passing takes use this **one** character. Other failures include a disconnected control hierarchy, animated stretch and ambiguous toes. See the [full protocol](../research/ground-blind/README.md) before comparing different data.

## What happens between plants? · 0.3.0-rc.6

[Knight replay](../studies/12-ground/try.html?example=knight) · [Full-frame data](evidence/flow.json) · [Sole probes](../research/ground-force/styles.json) · [RC5 probes](../research/ground-force/styles-rc5.json)

**Failure.** An accurate stance score hid a lurch. Around 1.07 s in Knight → Brake the body followed the change in foot correction too abruptly. RC6 plans how much the hip actually needs to move and carries the change in leg angles through swing. No retiming, change to the playback camera, or shortening of scored contact intervals.

Largest world-space travel of the body in **one 60 Hz frame**, mm, on Brake. These include the underlying game travel, unlike the `bodyEdit` column in the data.

| Rig | Raw | RC5 Auto | RC6 Auto |
|---|---:|---:|---:|
| Knight | 28.26 | 93.31 | 29.74 |
| Cesium Man | 27.18 | 55.40 | 30.64 |
| Astronaut | 26.87 | 38.74 | 28.86 |

**Protocol.** `npm run bench:ground:flow` runs the archived RC5 and current Wasm through the same Three.js adapter. It evaluates the resulting animation tracks in world space, including unplanted frames. It reports displacement, peak and RMS second differences divided by the squared frame interval (m/s²); `bodyEdit` measures the difference from the raw body trajectory. A reversal means a negative dot product with a raw body step longer than 2 mm. These are trajectory diagnostics, not GPU frame pacing or a perceptual test.

- Across Accelerate, Brake and Corner on all three rigs, the worst added body step fell from 66.61 to 5.74 mm. Across the 9 locks, 9 speed-informed repairs and 3 accepted blind-preservation repairs, 30 reversed body frames became 0. The other six blind requests still bypass. Knee and ankle RMS acceleration fell against RC5 in all 21 accepted comparisons.
- **Cost:** mean sole excursion on the same 99 locked intervals was 125.32 mm raw, 2.51 mm RC5, 2.86 mm RC6 (worst 6.10 mm). All 99 remain under 10 mm. With nominal speed, original-motion error averaged 0.86 mm (worst 3.96 mm); this mode retains authored slide. Locking does not reconstruct the original path.
- **Residuals:** Knight's fastest ankle step on Brake is still 66.67 mm vs 58.05 raw (100.03 RC5). On [24 loop replays](FIELD.md) the added body peak fell or tied in every case, but five fast Knight runs or side steps increased ankle RMS acceleration, by up to 0.45 m/s². Do not equate smooth body travel with perfect foot motion.
- **Native checks:** [161 numeric replays per editor](evidence/hosts-walk.json), 4,360,770 output values each, largest difference vs Wasm 5.08e−13. This covers the Rust solve on shared input, not a visual comparison of different renderers.

## One walk, two different objectives · 0.3.0-rc.5

[Interactive replay](../studies/12-ground/try.html?example=astronaut) · [Study, paired data and controls](../research/ground-force/README.md) · [How to call it](README.md)

**A sliding boot.** Three imported walks, each repeated with acceleration, a speed switch and a corner. On 99 predefined intervals the mean horizontal excursion of the same skinned sole probes was 125.324 mm untreated, 32.471 mm with RC4 and 2.511 mm with RC5 Auto. Strictly below 10 mm: 0, 69 and 99 respectively. The worst RC5 interval was 5.284 mm. These are repeated phases, **not 99 independent clips**. The first cross-rig attempt only passed 69. The 99 is after inspecting and correcting failures. A probe does not cover the whole sole.

**A deliberate gesture.** The same automatic lock passed **zero** of those intervals on recovery of the original motion. To preserve rather than pin, supplying the original scalar speed of the moving parent restored 99/99 under 10 mm (worst 2.301 mm), retaining pre-existing skating. Without speed, strict preservation recovered all 33 Astronaut intervals but declined to edit Knight and Cesium Man. A bypass is not evidence of recovery.

**Human marker recovery.** All 49 previously missed ramp/switch/turn intervals now pass with no threshold losses on the 1,251 development stances per condition. In 35 additional slow recordings, 281/281 passed ramps and 277/281 passed switches on first inspection (281 after fixing shock localization). In the 110° turn with −10% speed, 252/281 passed blind; 281/281 passed with a separate measured pivot offset. That calibration lost one old pass (10.045 mm). At ±100 mm offset some blind conditions fail completely. [The counterexample](../research/ground-force/stress.json) gives two different edits with indistinguishable joint inputs. No claim of universal identification or physical balance.

**Native parity.** [152 cases per editor](evidence/hosts-walk-rc5.json), including the expressive shoe, speed changes, calibrated turns and seam controls. Blender 5.2.1, Unity 6000.3.29f1 and Unreal 5.9 each compared 3,598,560 scalar outputs with Wasm. Peak absolute difference 5.08e−13 at a limit of 1e−8. This does not test host-specific drawing, Three.js parent estimation or automatic rig discovery in native editors.

## Inferring changes during a walk · 0.3.0-rc.4

**When the original path is unavailable.** On the previous 913 loaded intervals, a +12% error went from 87.011 mm untreated to 3.503 mm with RC3 and 2.913 mm with RC4. The last 15 misses passed; the −12% arm also passed all 913. All 338 stances in 36 additional T06 recordings passed the straight, changing-speed and turning conditions. The new files cover a different speed condition, **not an independent population**. The quantity is within-stance deviation from the original marker path, not distance travelled by a shoe. The solver receives only the distorted pose stream and sampling rate; measured forces are for evaluation only.

Across all 1,251 stances, including development data, 1,249 passed on ramps, 1,244 on abrupt speed changes and 1,211 on turns. The path distortions were constructed, not recorded manoeuvres. The [full report](../research/ground-force/README.md) includes the old controls, the 49 dynamic misses, negative controls and [a visual game fixture](../research/ground-force/travel.glb). On the imported Astronaut asset, point locking improved surface slide but **RC4 did not beat RC3**. Do not equate exact pinning with recovery of the original motion.

**Native parity.** [133 cases per editor](evidence/hosts-walk-rc4.json), including both former problem takes at ±12%, the 18 source clips with each dynamic edit and nominal turn, the existing controls and seams. Blender 5.2.1, Unity 6000.3.29f1 and Unreal 5.9 each compared 2,989,980 numbers with Wasm. Peak error 6.56e−13, unchanged limit 1e−8. This compares the numeric solver, not rendered images. A cross-host failure revealed a spurious bend near maximum extension: one unit of roundoff in squared length became a square-root-sized error in knee height. The analytic full-extension limit now returns the collinear knee at the outer boundary.

## One vote per stance, not per frame · 0.3.0-rc.3

**Use case:** recover the original rolling toe path when the game changes travel without retiming. At +12% the 24 previous misses now pass. On nine additional people, 69/69 right stances were below 10 mm (RC2: 64/69); left force data was unavailable. Mean error fell from 4.747 to 2.403 mm. A separate fast condition broke the perfect score: 337/352, with a 63.114 mm worst case. Across the 108 usable files the blind treatment reached 898/913 at +12% and 910/913 at −12%, including development data. These are **not independent trials** and not measures of absolute slide. [Conditions, missing data, per-subject regressions and full results](../research/ground-force/README.md).

**Use the trajectory when available.** On geometric ramps, speed switches and turns the blind approach was unreliable. `sourceTravel` and `travel` supply the actual edit over time instead of a single mean speed. On 22 level clips tilted to ±12° the `floorNormal` point solver reduced mean skinned displacement from 60.287 to 3.863 mm; the path-preserving treatment instead retained the original performance to 0.125 mm mean error. These are controlled geometry tests of existing animation, not recordings on uneven terrain.

**Native consistency.** [57 cases per engine](evidence/hosts-walk-rc3.json): the 18 development trials with blind, known-velocity and sampled-curve inputs, plus an ordinary, a constant-delta and a changing-delta loop. Blender 5.2.1, Unity 6000.3.29f1 and Unreal 5.9 each compared 1,279,980 numerical outputs against Wasm (max absolute difference 8.51e−9; limit 1e−8). A first Unity comparison failed on decimal transport of floating-point hints. The batch now passes identical binary doubles, as for pose data; the tolerance is unchanged. Not an image-parity or full-game performance test.

## Distinguishing added drift from the original foot motion · 0.3.0-rc.2

An artist's rolling foot need not have zero displacement. At +12% travel across [341 new force-defined stances](../research/ground-force/README.md), mean **trajectory error** was 80.083 mm untreated, 27.875 mm point-locked, 5.380 mm using only motion to estimate drift. Below 10 mm: 0, 16 and 317 stances respectively. The worst automatic result was 58.213 mm. Supplying the exact velocity change is a more informative control: 341/341 under 10 mm, **not** a blind result.

[The animated controls](../research/ground-air/README.md) test a different problem. Three nameless flight clips had zero automatic foot locks. The unassisted detector still found contacts on all 11 prior gaits. A new Godot rig initially missed both gaits, then became a development example. On the 13 fixed +12% cases a point lock reduced mean surface excursion from 59.826 to 4.259 mm. If instead preserving the original trajectory is the goal, the known-delta mode reduced **additional path error** from 33.076 to 0.106 mm, but retained 50.654 mm of surface motion on average. These are different objectives, not scores on the same axis.

## Independent models and force measurements · 0.3.0-rc.1

The [field comparison](FIELD.md) uses three external models and fixed evaluation windows, not the solver's inferred intervals. Mean maximum **skinned point** slide: 55.991 → 3.863 mm in 22 travelling comparisons (11 clips at two speeds). The zero-options detector also mistook a fall for locomotion. See the [interactive A/B](../studies/12-ground/field.html) and the separate [continuous force-plate test](../research/ground-force/README.md). Historical GAUGE results below use different landmarks and are not pooled with these data.

## Automatic contacts · 0.2

**What you can skip:** the per-frame contact schedule. On the [Caution pair](../exports/ground/caution-auto.glb) the same marked right forefoot travels **82.717 → 0.009 mm** across a loop seam after exporting and reopening in Three.js. It is not necessary to modify the original GLB. The [local file tool](../studies/12-ground/try.html) can estimate travel as well; when a game supplies a speed, use that speed rather than inferring a different one.

`npm run bench:ground:auto` writes [per-action scores](../studies/12-ground/auto-results.json). The catalogue supplies the actual game trajectory and loop setting to every method. Rust receives joint and candidate marker positions, **not** the author’s contact flags, windows, intended pivot or motion ID. The scorer still measures every original window, even missed contacts. This is a test of automatic support inference at matched travel, **not** of inferring the game speed. The root-only and IK-only controls have labels. The same 161 GAUGE actions are used twice.

| Travel | Mean worst slide, raw → automatic | Auto P95 | Auto worst | <10 mm | <1 mm | Improved / tied / worse vs raw |
|---|---:|---:|---:|---:|---:|---:|
| Authored | 4.811 → 0.135 mm | 0.767 mm | 1.745 mm | 161 | 155 | 81 / 80 / 0 |
| +12%, same duration | 25.347 → 0.138 mm | 0.767 mm | 1.745 mm | 161 | 155 | 129 / 32 / 0 |

- A tie is within 0.1 mm. At +12% Patrol goes from 133.322 mm raw to **0.095 mm** automatically; IK alone with labels gives 13.435 mm. At nominal travel labelled IK does better than automatic Ground on 31 takes by more than the tie tolerance. The advantage here is less authoring, **not** that inference beats a correct contact schedule.
- Binary limb-sample occupancy (not pivot identity) at nominal travel: 119,024 matches, 7,616 extra and 13 missed, precision **93.99%**, recall **99.989%**. At +12%: 119,024 matches, 7,563 extra and 13 missed. A low slide score does not rule out an unnecessary pin. `scoot-hop` has 516 extra vs 492 matched samples; `track-break` misses five. Vertical error on a labelled point reaches **6.719 mm**. The six sub-millimetre misses in both conditions are `ranger-footfall`, `ranger-brake`, `ranger-skip`, `ranger-drift`, `ranger-chase` and `ranger-parapet`.
- The historical 134/27 partition is preserved for comparison, **not an untouched test set for detection**. Inspection of `hurdle-flight` revealed an isolated rejected edge that made a pivot change look like 217 mm of drift; `ranger-chase` lost a fast toe roll. Both informed the final detector. No action-specific matches or phase tables are used. More rigs, ground truth for false locks and tests of intentional sliding are needed before generalizing.
- [Automatic editor parity](evidence/hosts-auto.json): 322 inputs per host; each editor independently ran detection and repair on the same observations. Blender, Unity and Unreal each matched 9,507,480 Wasm output values exactly on this build. This measures numeric portability, not visual equivalence. Unity's actual two-leg fixture reduced left stance displacement from its first point from 29.586 to 0.00015 mm; [Blender](evidence/blender.json) remeasured both automatic actions on the original labelled windows below 0.001 mm at keyed frames. [Unreal C++](evidence/unreal-cpp.txt) additionally exercised 31 automatic poses.

This is an engineering result. [Kovar, Schreiner & Gleicher (2002)](https://graphics.cs.wisc.edu/Papers/2002/KSG02/) address footskate cleanup with constraints; [UnderPressure (2022)](https://doi.org/10.1111/cgf.14635) estimates forces and contacts with learning. Here geometry and duration gates replace hand-labelled intervals at runtime. There is no head-to-head result against either system and no claim to have invented contact estimation.

## Labelled controls · original protocol

An action passes the historical comparison if its worst **horizontal** displacement is strictly below 10 mm. The working goal is below **1 mm**, and the solver does not stop at either threshold. Measure the greatest pairwise XZ distance of the same material point inside each annotated support, then the worst such segment in each action. No time averaging within an action. Higher precision here identifies differences between numerical implementations; it is not the accuracy of real human contact measurements.

| Travel | Method | <10 mm | <1 mm | Mean of maxima, mm | P95, mm | Worst, mm |
|---|---|---:|---:|---:|---:|---:|
| Authored | Original | 120/161 | 117 | 4.811 | 16.243 | 82.717 |
| Authored | Root only | 158/161 | 117 | 2.613 | 8.122 | 57.055 |
| Authored | IK only | 161/161 | 161 | 0.0081 | 0.0293 | 0.0458 |
| Authored | Ground | 161/161 | 161 | 0.0081 | 0.0263 | 0.0446 |
| +12% | Original | 51/161 | 50 | 25.347 | 56.517 | 134.165 |
| +12% | Root only | 85/161 | 66 | 15.104 | 48.481 | 107.005 |
| +12% | IK only | 159/161 | 159 | 0.1554 | 0.0277 | 13.435 |
| +12% | Ground | 161/161 | 161 | 0.0084 | 0.0292 | 0.0534 |

- Relative to raw, 81 improvements and 80 ties at nominal travel, 129 improvements and 32 ties at +12%. A difference ≤0.1 mm is a practical tie, not a win. No losses by that rule. A stationary shot, for instance, may already have very good contacts. The second run changes travel, **not** clip duration or joint motion; a stationary origin is unchanged. Not 322 distinct animations.
- Relative to IK only, 161 ties at nominal travel; **two gains** at +12%: Patrol 13.435 → 0.045 mm and March 10.310 → 0.053 mm. The shifts allow a knee already near extension to reach. This is a reason to use the joint solve when an ordinary pin fails, not a reason to discard a working IK system. Both controls use the same Rust registration, targets, sample grid and input budget. Neither is a named commercial engine's implementation. Root only is a bounded weighted displacement, not the earlier minimax algorithm.
- **Caution at 0.68 m/s** is the original GLB, actor and gameplay speed. Study 11 constrained the edit to body translation and/or tempo and used a forward-axis score on selected frames. The present score uses a fixed handoff and 2D horizontal diameter at subframes, and joint angles may now change. Do not claim a like-for-like superiority over the former 10 mm bound. The same new measurement goes from 82.7166 mm raw to 0.00243 mm corrected. Independent CPU skinning on the closest actual rubber vertices to each heel and toe hinge measures 82.7166 → 0.00241 mm. [Physical tread evidence](evidence/boots.json) includes Patrol, March and Caution at 0.78 m/s. Four vertices are not a full-sole guarantee.
- Worst vertical error on labelled points: 3.360 mm after correction, separate from slide. An angled shoe cannot bring two distinct pivots to one height by translation alone. At a handoff the lab splits that signed difference. A point on a planted boot does not constrain its entire contact patch. There is no mesh-wide penetration test, friction model, joint-limit or balance certification. Free hands, props and unmarked toes can intersect objects. No guarantee of visual quality in every pose.

## Reproduction and limits

`npm run bench:ground` generates [all per-action results](../studies/12-ground/results.json) and [sampling study](evidence/refinement.json). The latter compares 1×, 2×, 4× and 8× solve density using the same 1,920 Hz replay grid on three development gaits. On Caution at 0.68 m/s the measured maxima were 0.03725, 0.00958, 0.00243 and 0.00061 mm. We kept **4×** for the gallery: 8× doubles the number of correction keys again for a difference far below the practical tie threshold. The 60 Hz Blender implementation reports its actual keyed frames, not this higher-rate replay.

- 161 original GAUGE performances: three earlier Blender loops and 158 procedural actions on the same 65-bone model. 14 recoil, 14 aimed walks, 14 crouched walks, 10 other field actions, 16 seated/self-drags, 16 crawls, 16 prone aim/traversal, 58 additional arena, sport, dance and adventure actions. The drag examples are self-propelled, not a second simulated person. No video reconstruction or mocap claim. A normalized 17-pose joint fingerprint excludes props, finger movements and world travel and checks reflected poses as well; the closest pair, March and Patrol, differs by 68.68 mm RMS. This screens exact retimes and mirrors, not artistic independence. Many clips share primitives.
- 909 labelled spans. Support contacts include toes, heels, soles and hand patches. Coverage is explicit: `labelled` counts frames with any labelled support and `frames` includes both endpoints. Not all clips have planted feet. Do not call these results 161 independent walking tests. IDs are partitioned by a stable hash (134 development, 27 reserved, same authors and rig). Worst reserved Ground slide: 0.0354 mm in both runs. This is an internal split, not independent validation.
- The source animator evaluates about 60 keys/s, then inserts three interpolated poses between each two original keys. All methods use those same poses. For actual playback the player interpolates local rotations and performs forward kinematics. `slipMm` and `heightMm` use solve keys; `denseMm` and `denseHeightMm` include their midpoints too (eight samples per original interval, about 480 Hz). Freeze each contact patch in bone space, count both pivots at a handoff and unwrap the next lap before calculating distances. No extrapolation to unsampled time. Joint lengths are remeasured at every solve key; the run rejects changes over 0.01 mm. Compare with `node --test tests/ground.test.mjs` for repeated-seam checks and actual GLB re-imports.
- Controls and Ground use a 60 mm visual root bound, 200 mm requested additional limb bound, 6 source-frame release blend, zero-height floor. Rollovers integrate old-pivot displacement on the incoming edge, new-pivot displacement on the outgoing edge. Per-axis midranges center the required edit. Root-and-IK smooths the common correction, projects onto reachable regions, then uses a two-link solution with the old bend direction. This is an iterative local repair, **not** a proof of global optimality. No stretching, no relabelling a failure as airborne. `clamped` counts active chain samples where the requested plant displacement was missed by more than 0.0001 mm; in root-only mode conflicts can cause this too.
- **Counterexample:** force Caution to 1.80 m/s at its original tempo. Raw 509.54 mm; Ground still 380.64 mm, 227 active chain samples clamped at 4×. The combination can be worse than IK alone outside reach. Choose another gait, change timing, replan steps or reject that request. A whole-cycle plant with net translation is an error. Future frames are required, so this is not a causal streaming controller.

## Independent reach experiment

`npm run bench:ground:reach` varies both upper and lower leg lengths from 80% to 110% in 5-point increments on all three original loops. These are **21 skeleton and motion pairs**, not new catalog entries. We strip only the four keyed bind translations that would otherwise overwrite the new lengths. The runner asserts the measured thigh length after animation sampling. Bone geometry only: no re-skinning, mass model, changed topology or clothing fit claim.

| Placement | Raw | Root only | IK only | Ground |
|---|---:|---:|---:|---:|
| Original hip height | 0/21 | 0/21 | 10/21 | 14/21 |
| Rebase by change of standing leg length | 0/21 | 0/21 | 15/21 | 21/21 |

A pass here requires **both** horizontal slide and vertical error below 1 mm. The second test moves the rest pivot vertically by `0.84 × (scale − 1)` metres **before** all four methods, without using results from the contact solve. This extra alignment is not part of the 60 mm residual budget. For example Patrol at 85% length, without an origin change, still slides 35.5 mm and misses the floor by 59.9 mm. With alignment, slide is 7.11 mm for IK alone and 0.071 mm for Ground. Shortening a leg without adapting the reference height can ask for more reach than a fixed root budget permits. [All 42 cases](evidence/reach.json).

### Does automatic support detection transfer to resized legs?

`npm run bench:ground:reach -- --auto` repeats the 42 cases with no contact labels in the solver. [Raw measurements](evidence/reach-auto.json). A detector using only the observed floor band initially passed just the unchanged lengths (3/21 in either placement). For a cycle with two calibrated soles we now estimate a virtual reference for classification. If both leg segments were scaled uniformly by `s`, a planted marker obeys

`observed Y − floor ≈ vertical offset + (1 − 1/s) × (ankle Y − hip Y)`.

Fit that line first to the lower foot at each time, then to the closer of the two observations on successive passes. Require both legs to contribute, a nontrivial range of extension, and at least 90% near-plane agreement before accepting the estimate. The inferred offset and scale affect **detection only**. All corrections, residuals and scores still use the real marker positions and the original plane. This is a geometric hypothesis for walking, not a way to infer an arbitrary skeleton, real contact forces or foot thickness from video.

With the explicit rest-height alignment the final detector and solver passed **21/21** on both axes, with worst slide **0.389 mm**. Without alignment only **14/21** passed. At 80% length Patrol still slid **61.443 mm** with **100.155 mm** of height error. The initial vertical alignment is a separate input, not a hidden extra root correction. These variants informed development; a different proportion between thigh and shin, one-sided scaling, or prolonged flight need separate validation.

## External and editor checks

[Quaternius Universal Animation Library](https://quaternius.com/packs/universalanimationlibrary) (CC0, separate [mirror](https://github.com/WaviestSun/atelier-packs/releases/download/characters-1/UAL1_Standard.glb)). `STRIDE_WALK_GLB=/absolute/path/UAL1_Standard.glb npm run bench:ground:external` checks the pinned SHA-256 and records [all results and windows](evidence/external.json). Different rig, nine actions, forefoot **joints**, not skin. Fixed manual scoring windows in sixteenths of a cycle, original vertical motion preserved, 240 Hz solve → 480 Hz playback. The diagnostics informed detector design; they are not blind tests. These assets do not count towards 161 and are not redistributed.

| Action | Specified game speed: raw → auto, mm | No options: raw → auto, mm |
|---|---:|---:|
| Walk | 140.820 → 0.038 | 47.417 → 0.003 |
| Formal walk | 69.696 → 0.007 | 48.131 → 0.012 |
| Crouch forward | 173.310 → 0.007 | 132.382 → 0.006 |
| Jog | 57.394 → 0.150 | 11.319 → 0.150 |
| Sprint | 78.147 → 0.304 | 8.693 → 0.304 |

The first column supplies speed and loop mode only. The second calls `autoRepair(scene, clip)` with **no** other arguments; each raw/fixed pair shares the inferred stride. Do not compare the two columns as if they were the same game path. Worst slide across all nine was 0.304 mm for both settings. Labelled IK reached 0.275 mm on Sprint. Pistol shoot had negligible drift already. Three additional negative controls (`Jump_Loop`, `Swim_Fwd_Loop`, `Swim_Idle_Loop`) returned no supports; they do not count as zero-error plants. The jump first exposed an erroneous lock on a toe well below the floor. The detector now abstains when a toe/ankle baseline is implausibly low. It cannot reconstruct missing jump travel or infer the water surface.

[Cross-host parity](evidence/hosts.json) is a **numeric** check inside each editor. The same raw four-chain measurements go to native Rust via Blender Python, Unity C# and Unreal Python separately. No expected output column is provided as input. Each compared 9,507,480 output values across 322 cases against Wasm (limit 1e-8, max difference 0 on this arm64 build). This is not a claim that every engine rendered the whole corpus. Separate asset and integration checks:

| Host | Actual check |
|---|---|
| [Blender 5.2.1](evidence/blender.json) | Editable Caution actions at 0.68 and 0.78 m/s, evaluated rig after baking, both below 0.001 mm at keyed frames. |
| [Unity 6000.3.29f1](evidence/unity.json) | Import source samples on two articulated chains; write clip and prefab, sample a fresh instance and the shipped pair, worst marker difference from reference ≤0.000240 mm. |
| [Unreal 5.9](evidence/unreal.json) | Write two Sequencer packages, restart, evaluate channels and compose transforms. Corrected marker difference from reference ≤0.000079 mm. [Separate C++ check](evidence/unreal-cpp.txt): 31 poses in an editor module. |
| [Three.js / Chromium](evidence/chrome.json) | Browser Wasm vs Node, 322 cases × four methods × two dense metrics; max difference below 0.000001 mm. Separately reopen paired GLBs and check all bones against the source and corrected actors across nine representative actions. |

[Timing samples](evidence/performance.json), `npm run bench:ground:time`, Apple M5 Pro, Node 26.13.1. No test editors running. These are preparation costs, not game FPS or evidence of a speedup over an equivalent JS implementation.

- **Complete automatic bake:** 1.5 s Caution, 361 poses × four chains. Five warmups and 41 individual calls, median **9.28 ms**, P95 **9.89 ms** per clip. Includes cloning, rig discovery, travel estimation, animation sampling, Rust/Wasm detection and solve, and producing the Three.js tracks. The source GLB and Wasm instance were already loaded. No rendering, disk I/O or export.
- **Labelled solver only:** separate 73-frame × two-chain fixture, 40 warmups then 41 batches of 32 calls. Median per whole solve 8.343 µs native, 9.049 µs Wasm, 12.747 µs Wasm including slab copies. No detection, sampling or Three.js work. This smaller benchmark is not an estimate of the full workflow.
