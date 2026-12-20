# Walking on an instrumented treadmill: an external contact test

**Protocol fixed before the first solve on this cohort** (a local design record, not a preregistration). Can the automatic pass find *loaded* feet, and what happens to a measured forefoot marker during those same force-defined stances after repair? No detector or model fitting here.

- Take the next six WBDS codes **17–22** after the [stride studies](../stride-data/README.md), T02/T05/T08 (55/100/145% conditions), both feet, **[5, 10) s** from every recording. Fixed time crop, not a strike-aligned or looped selection. No replacements, smoothing, resampling, gap filling, or speed fitting. Exclude a whole trial on missing required marker coordinates or invalid force measurements. Check clocks and belt identities. Keep all valid trials, even with no detections.
- Barefoot optical data, **not an articulated animation**. The proxy chain is ipsilateral greater trochanter (`GTR`), lateral knee (`Knee`), lateral malleolus (`Ankle`); `MT1` (first metatarsal head) is the single forefoot marker, not a toe tip or point on the sole. Use these measured 3D positions, not estimated joint centers. Skin motion and varying apparent segment lengths remain. In the lab frame X is forward, Y up, Z lateral, with the treadmill surface at Y = 0 mm (check the COP plane). Subtract a fixed lab origin (2000, 0, 1200) mm, convert to metres, add nominal `GaitSpeed(m/s)` × elapsed crop seconds to **every** X to undo belt travel. Identical world path input for both conditions. This assumes steady belt speed, not an independently measured belt displacement trace.
- Use [Motion Ground](../../ground/ABI.md) `repair.detect` with the two chains, kind 1 (single toe/forefoot observation above the floor, MT1 duplicated), 150 Hz, floor 0, nonlooping. No marker height adjustment. Feed its output straight into `repair` with standard settings (mode 1, blend 6, 55 mm root and 160 mm limb caps). No forces, gait events, contact timing or validity mask in either call. Translate each original MT1 by **returned ankle minus original ankle** (distal world orientation preserved), not by the requested shift or the root again.
- Independent labels: vertical ground reaction `Fy1` left, `Fy2` right, **≥40 N** on each belt at 300 Hz. Align force row 1 with marker time zero. On **every** foot-frame of the crop, compare the pre-repair detection bit to that instant's load (force index `2f`); pool TP/FP/FN/TN for precision and recall. Include short runs and crop edges. This is occupancy, not strike-event matching; no post-repair relabelling.
- Excursion: take every complete contiguous loaded run of at least 0.20 s (60 force samples, like the stride studies). Count crop-edge and shorter runs separately; do not join across gaps. For force interval `[a,b)` use inclusive marker samples `ceil(a/2)` through `floor((b−1)/2)`. Primary window: **middle 60%**, trimming `ceil((last−first)/5)` marker frames on each end. Stress window: **full stance**, including foot roll. In each window compute the maximum Euclidean XZ distance between any two MT1 samples, in mm, before and after repair. Compare on identical samples, including misses (zero detected frames in a complete qualifying stance). Pool stances with equal weight; show trial breakdowns and count regressions, not only mean change.

## Inspect the entire step · 0.3.0-rc.6

[Three.js replay](../../studies/12-ground/try.html?example=knight) · [Frame-by-frame method and limitations](../../ground/RESULTS.md) · [Current skin probes](styles.json)

A contact-only metric missed abrupt changes in body velocity. Run `npm run bench:ground:flow` for the matched 60 Hz comparison, plus `npm run bench:ground:game` for the boot probes. On the same nine moving walks the largest added body step during automatic repair dropped from 66.61 to 5.74 mm. Mean slide rose 0.35 mm; no interval crossed 10 mm. This is a revision on previously inspected data, not a new holdout.

## Pin a boot or recover a gesture? · 0.3.0-rc.5

[Try the clips](../../studies/12-ground/try.html?example=astronaut) · [Protocol](../../ground/PLAN.md) · [Frozen initial scores](first-rc5.json) · [Skin probes](styles-rc5.json) · [Straight walks](landing.json) · [Curved paths](curves.json) · [Pivot stress](stress.json) · [Data and exclusions](HOLDOUT.md)

**Two different questions.** The slide score is the largest horizontal distance between two positions of one material point in the window. Recovery is the same diameter on the **difference** from a reference trajectory with the original speed and the same heading. Constant offsets cancel. Recovery does not measure absolute foot placement. Both use a strict `<10 mm` threshold. The original shoes already move, so in these trials stopping that motion and faithfully restoring it are incompatible. Neither score measures force, balance, vertical penetration, swing style or perceptual quality.

### Three imports, with and without the library

One walk each from [Knight](travel-knight.glb), [Cesium Man](travel-walker.glb) and [Astronaut](travel.glb). See [source links, rights and trademark notice](../../ground/FIELD.md): Kay Lousberg and Vuena (CC0), Cesium (CC BY 4.0). Changes: preserve the rig and mesh, replace Cesium Man’s original texture with a solid material, repeat 5.75 cycles, resample, add an animated parent and replace the clip list. These derivatives are for the study, not shipped in the code-only packages. The original Astronaut test GLB and the old raw/RC4 probe results match the historical experiment exactly.

Use [game.mjs](game.mjs) to bake the edits, reopen the GLBs and run both adapters. Accelerate from 0.85 to 1.65 m/s, brake from 1.60 to 0.90 m/s at 2.175 periods, turn 90° at 1.55 m/s. Nominal speeds: 1.0, 1.0, 1.2 m/s respectively. Score 11 complete [fixed windows](../../benchmarks/field-protocol.mjs) per edit, using the same mesh and vertex in all modes. The 99 intervals reuse nine edits of three walks; they are not independent performances. Exclude the **unedited** corner from this table; it is a separate negative control. No forces or true labels in the solver.

| Treatment | Mean slide (mm) | Slide <10 | Mean recovery error (mm) | Recovery <10 |
|---|---:|---:|---:|---:|
| Unchanged edited GLB | 125.324 | 0/99 | 97.856 | 3/99 |
| Archived RC4 Auto | 32.471 | 69/99 | 63.915 | 0/99 |
| RC5 Auto | 2.511 | 99/99 | 56.306 | 0/99 |
| RC5 strict style, no speed | 118.139 | 0/99 | 81.833 | 35/99 |
| RC5 original speed supplied | 55.401 | 0/99 | 0.365 | 99/99 |

**Live replay.** For these built-in game walks with automatic, non-looping travel the [lab](../../studies/12-ground/try.html?example=knight) samples both displayed clips with the [same evaluator](replay.mjs). Changing the speed hint changes the repair, not the reference. An uploaded file has no supplied reference; never read its solver residual as measured shoe slide.

**Interpret the refusals.** With strict preservation and no hint, the opposing-stroke fit recovered Astronaut 33/33 (worst 7.110 mm versus no passes on RC4 Auto). On the other two rigs it bypassed all six edits. Two of those untouched windows already passed, so only 33 successes involved a repair. In the unmodified corner control strict style left the two ambiguous rigs unchanged and retained Astronaut to within 0.001 mm. Auto pinned all three even when the input speed was already correct. Use strict mode or explicitly veto grounding rather than silently deleting a deliberate skid.

**First pass vs release.** Automatic slide initially passed 69/99 and recovery with known speed passed 93/99. A brief repeated pose at a travelling seam split a Cesium Man support. A centred correction could also run out of reach on Knight. RC5 connects short low rigid holds to a quiet core, checks one feasible horizontal translation over the entire support and rejects conflicting or strongly curved rigid-shoe speed evidence. In point mode the Three.js adapter counters limited yaw on a separate moving parent. On Knight Brake mean surface movement changed from 129.204 mm raw to 93.383 mm RC4 to 3.388 mm RC5; on Cesium Man Corner it went from 213.181 to 83.575 to 4.180 mm. Worst final automatic slide across the nine edits: 5.284 mm. Worst final recovery with speed: 2.301 mm. These are engineering fixes after inspection, **not** an untouched generalization test.

### Force windows, fixed timing

Use the paired RC4 Wasm from the SHA-256-checked archive on the same inputs. Its summaries reproduce the six historical cohorts and all twelve original dynamic conditions. The 144 usable RC4 files are now development data. All 35 usable T04 files use the same participants' sampling frame, not new subjects. First-pass T04 results were retained **before** the shock and pivot interventions. The inputs are real treadmill recordings with controlled synthetic path changes; none are measured turns. No forces, target velocities, nominal paths, marker IDs or test names reach the blind fit. All qualifying stances are counted, including failures.

| Group and imposed change | RC4 <10 | RC5 blind <10 | Mean RC4 → RC5 (mm) | Worst RC5 (mm) |
|---|---:|---:|---:|---:|
| Development, ramp | 1,249/1,251 | 1,251/1,251 | 2.886 → 2.512 | 9.165 |
| Development, switch | 1,244/1,251 | 1,251/1,251 | 2.932 → 2.554 | 8.903 |
| Development, turn | 1,211/1,251 | 1,251/1,251 | 4.479 → 3.961 | 9.975 |
| T04, −16% to +10% | 279/281 | 281/281 | 2.556 → 2.493 | 8.284 |
| T04, +14% to −9% at 63% | 275/281 | 281/281 | 3.929 → 2.481 | 8.768 |
| T04, +110° at −10% | 237/281 | 252/281 | 5.628 → 4.643 | 16.019 |
| T04, +110° at nominal | 265/281 | 281/281 | 0.942 → 0 | 0 |

No paired loss across the threshold in those blind comparisons. T04 first-pass switch was 277/281 (worst 155.897 mm). A unilateral impact in 01 T04 outweighed the actual switch. Penalizing inter-marker spread instead of taking the largest median impulse fixed that failure. First-pass T04 turns and ramps had the same counts as the table. The remaining 29 blind errors are in 03, 09, 13 and 15 T04. The largest vertical edit measured across the dynamic blind conditions was 0.485 mm. The independent planar controls still pass 22/22 tilted surfaces using the supplied normal, and 22/22 recovery cases with the supplied path; these are rigid reorientations, not measured slopes.

Nominal and ±12% straight: every one of the 1,532 full stances in each condition passed in both versions, including T04. Nominal recovery error stayed zero. At +12%, mean untreated → RC4 → RC5 was 86.533 → 2.796 → 2.507 mm (RC5 maximum 9.073); at −12% it was 86.533 → 2.830 → 2.522 mm (maximum 9.000). All 179 recordings used the inferred method. At +12% the T04 **occupancy** precision and recall were 91.66% and 99.05%. Passing a recovery threshold is not perfect contact detection.

### What can be inferred from a turn?

For forward +X and lateral +Z, let `R(θ)` rotate +X towards +Z, `P` be the actor pivot, `p` a lab marker, `r` the nominal turn radius and `k` a speed multiplier. The warped position is

```
P + R(θ)(p − P) + k r (sin θ, 1 − cos θ)
```

Moving `P` by `(0,d)` adds `d (sin θ, 1 − cos θ)`. Changing `k` by `−d/r` cancels it for **every marker at every instant**. This is a geometric ambiguity, not just a difficult fit. In [stress.mjs](stress.mjs) the two 90° constructions with 100 mm pivot separation differed by at most 8.89e−16 m over 18 takes although their required final displacements differed by 141.421 mm. This example does not make all turns ambiguous; knowing the actor origin or the intended path can distinguish them.

`pivotOffset` supplies one signed **local** distance from the mean hip midpoint to the pivot. The calibrated fit subtracts `angularRate × offset` before the deadband. For the laboratory-centred warp this distance is minus the mean pre-warp hip Z. It is an additional input, never a recovered world origin. On T04, 281/281 turned stances passed calibrated (mean 2.734 mm, worst 7.520). On the older turns it reduced the mean to 3.051 mm but passed **1,250/1,251**: 47 T05 reached 10.045 mm versus 6.719 blind. All nominal controls stayed unchanged. Do not select whichever mode wins after scoring.

**Stress test:** the same 151 development stances per cell, ±90°, at +12% or nominal, with pivots displaced relative to the mean hip midpoint. Counts below are for RC5 **without** the offset. Supplying the offset passed all 151 per cell (maximum 8.238 mm or less; zero nominal damage). Some blind conditions are worse than RC4: for example −90°, −50 mm, +12%, 78 passes fell to 70. At −90°, −100 mm nominal the blind solver changed motion even though it should not have. These data are not pooled with the 1,532 stances.

| Turn, change | −100 mm | −50 mm | 0 | +50 mm | +100 mm |
|---|---:|---:|---:|---:|---:|
| −90°, +12% | 0 | 70 | 151 | 119 | 22 |
| +90°, +12% | 22 | 132 | 151 | 63 | 0 |
| −90°, nominal | 10 | 122 | 151 | 151 | 40 |
| +90°, nominal | 51 | 151 | 151 | 131 | 10 |

A separate 37° change of world axes plus translation produced no decisions or threshold flips. Inferred arcs use the chord midpoint rather than an axis-aligned box: maximum transformed ankle discrepancy fell from 1.847 mm on RC4 to less than 6e−12 mm here. The old score alone hid this positional difference.

### Fit and limitations

**Small timing check.** On an Apple M5 Pro, Node 26.13.1 (V8 Wasm), use `warp(pivot.WBDS03walkT04, 'turn', 'pivot')` from `warp.mjs` and the `pivot.json` input. Measure `repair.walk(repair.detect(rows, options), options)` including JS buffer copies, 750 frames × 2 chains. Interleave RC4, RC5 and RC5 with `pivotOffset` in the walk options, rotating the starting method once per round. Discard 15 rounds of six calls per method; sort the next 41 six-call means. Median / nearest-rank p95 in milliseconds: RC4 0.212 / 0.257, RC5 0.227 / 0.275, calibrated RC5 0.222 / 0.247. This does **not** show a speedup for automatic RC5. A single take, no GLB decoding, FK sampling, rendering, editor startup or export; not a frame-rate estimate.


[Estimator](../../ground/src/walk.rs) · [Support and reach](../../ground/src/plant.rs) · [Three.js](../../ground/clip.mjs) · [Native parity](../../ground/evidence/hosts-walk.json)

The straight estimator corrects for toe descent during early support. On a turn it combines separately gated secants from 20→70/80% and 35→80/90% of a detected support, giving more weight to late observations on long, settled stances. The coefficients were explored on the old cohorts and are empirical, not a biomechanical law. Strongly arched rigid strokes can use the full chord only when both sides agree on forward change, have opposing lateral components and repeat sufficiently. Free edits remain limited by reach and the original correction budgets. Each phase uses the full take; this is **offline** processing. These results establish neither a universal controller nor priority over existing foot locking and retargeting methods.

## No supplied trajectory · 0.3.0-rc.4

[Protocol](../../ground/PLAN.md) · [Speed trials](adaptive.json) · [Variable paths and individual errors](dynamic.json) · [New T06 data and exclusions](HOLDOUT.md) · [Skinned replay](game.json)

**Question.** Can we undo a gameplay translation edit while keeping a moving toe, without knowing either path? At solve time both versions receive the same perturbed world poses, sampling rate and pose limits. The detector is unchanged. The scorer alone sees the clean track, 40 N force windows and the added translation; two separate controls also get either the average velocity change or the exact curve. RC3 is the SHA-checked binary in the kit. Every fallback counts. No contact window was moved for a miss.

**Score.** For the ground-plane difference `e(t) = repaired(t) − original(t)`, report the maximum of `||e(i) − e(j)||` over all sample pairs of the full loaded interval. This ignores a constant per-stance offset but not unintended changes in toe roll. The 10 mm cutoff is strict. Pooled means weight stances equally. Each row below reuses the same 1,251 stances from 144 usable files; do not sum rows as independent trials. All historical recordings are now development or regression data.

| Added change | Untreated mean mm | RC3 mean mm | RC4 mean mm | RC3 <10 | RC4 <10 | RC4 worst mm |
|---|---:|---:|---:|---:|---:|---:|
| Straight +12% | 88.095 | 3.276 | 2.845 | 1,236 | 1,251 | 9.091 |
| Straight −12% | 88.095 | 2.917 | 2.872 | 1,248 | 1,251 | 8.888 |
| Speed ramp | 40.307 | 32.109 | 2.886 | 54 | 1,249 | 10.608 |
| Speed switch | 86.567 | 39.041 | 2.932 | 165 | 1,244 | 10.757 |
| Turn with drift | 85.954 | 54.367 | 4.479 | 58 | 1,211 | 12.113 |
| Turn without drift | 0 | 45.535 | 0 | 80 | 1,251 | 0 |

Without added translation on straight takes both versions had zero planar recovery error at report precision. For RC4 all variable-path files produced estimates, not point fallbacks. Each `records[id].stancesMm` lists left then right in chronological order within each measured foot. The historical 43–51 cohort is right-only. These are counterfactual trajectories on treadmill kinematics, **not** motion capture of a turn, a changing cadence or a natural braking action.

### Where improvement came from

- **Fast steps.** The two median side velocities may be opposed when the longitudinal estimates agree. Ignore their disagreement only when both side magnitudes are <60 mm/s and their mean is within the 25 mm/s deadband. This kept the original sway on 15 T07. Independently, carry the *edit*, not a fixed foot pose, across the last quarter of free swing (50–100 ms, 100 ms for a cropped start). Short gaps cap the pads at a quarter of the gap. This covers the late toe on 17 T07 while leaving the detected occupancy unchanged. At +12% both recordings now peak below 1.51 mm. On the old 913 stances RC3 → RC4 root-edit RMS acceleration fell from 8.051 to 6.604 m/s², peak vertical edit from 9.671 to 0.356 mm. These are changes to the visual correction, not loads or measures of comfort.
- **Straight progression.** Use the two RC3 support secants, once per stance. Regress forward velocity on a ramp or a single speed change, removing the per-foot means first. Predict each secant from the same time endpoints as the measurement: average slope of `t²/2` or `max(0,t−k)` in frame units. Search for a switch only when there is >60 mm/s forward spread. Locate `k` by the strongest two-frame velocity jump common to the eight lower-body observations (median after local background subtraction, >80 mm/s, away from the crop boundaries). Require >85% of within-foot variance explained and >60 mm/s predicted change; otherwise retain constant speed. Recheck bilateral agreement and median dispersion on the residuals. The integrated fit corrects displacement differences, not absolute foot positions.
- **Turning.** Infer signed angular rate from successive chords of averaged hip centres. For a fitted sweep of 0.5 to π radians fit a constant-rate planar arc by centred least squares. Subtract the arc and rotate foot positions back to mid-take heading before measuring velocities, using 30% rather than 20% for the leading sample to reduce strike contamination. Infer progression from hip motion relative to the feet and integrate the shared tangential error in the rotating frame. Angular motion is never edited. An unknown lateral offset of the carrier can mimic a speed change; the estimator cannot uniquely identify the intended radius. It does not jointly solve abrupt speed changes during turns, reversals of heading or arbitrary paths.

### Separate T06 evaluation and failures

Old conditions: the three RC3 perturbations below plus an unchanged-speed turn. The original 18 files contributed 151/151 passes per condition. In the **other 90** historical files, ramps reached 760/762, switches 755/762 and 90° turns 722/762. Misses: 27 T08 on the ramp; 27 T08 and 47 T05 on the switch; 38 T05, 42 T05, 30 T02, 13 T07, 45 T05, 49 T05 and 50 T02 on turns. The largest Y edit across the historical dynamic trials was 0.474 mm. The exact-curve control passed all 1,251 stances in each dynamic condition.

**First T06 evaluation:** 36 valid, previously unscored recordings, 338 stances. The people overlap; what changed is the recording and injected motion. All 338 passed each straight condition in both RC3 and RC4. New ramp: +9% to −15%. New switch: −10% to +14% at 37% of the take. New turn: −65° at −11% added speed, plus a no-change control. Same time, height, solver and scoring rules. No fitting on T06.

| T06 | RC3 <10 | RC4 <10 | RC4 mean / worst mm |
|---|---:|---:|---:|
| Ramp | 9 | 338 | 2.683 / 8.551 |
| Switch | 141 | 338 | 2.758 / 8.628 |
| Opposite turn | 51 | 338 | 5.050 / 9.750 |
| Unmodified turn | 9 | 338 | 0 / 0 |

### Try it on a game character

Drop [travel.glb](travel.glb) into the [repair lab](../../studies/12-ground/try.html). Select a clip, keep Auto, then **Repair this clip → Feet → 0.25×**. No motion is sent to a service. [Vuena's Astronaut](https://github.com/Vuena/free-low-poly-characters-cc0/tree/2c7dcbfcbbc7ebd977e2713c8effc4a635acd363) is CC0. We retained its hierarchy, materials and mesh, repeated one animation for 5.75 seconds, and added a moving parent. Same [predefined sole windows](../../benchmarks/field-protocol.mjs), 11 complete windows per edit; no force measurements. Compare the same skinned vertices to the unrepaired and original 1.2 m/s reference, with matched yaw. These numbers are not pooled with human data.

| Clip | Edit | Mean surface displacement, raw → RC4 | Mean path recovery error, raw → RC4 |
|---|---|---:|---:|
| Accelerate | 0.85 → 1.65 m/s | 42.910 → 0.005 mm | 36.760 → 34.131 mm |
| Brake | 1.60 → 0.90 m/s at 2.175 s | 73.288 → 0.005 mm | 63.068 → 34.131 mm |
| Corner | 90° at 1.55 m/s | 37.981 → 6.466 mm | 65.618 → 36.862 mm |

**Negative result:** all three triggered point fallback in both versions. This asset has substantial opposing sideways toe motion; there is no incremental RC4 win here. The lock controls sliding but also removes motion already present at the nominal game speed. None of these 33 windows reached 10 mm **recovery**. Do not advertise a solver pin residual as an independent surface or trajectory measurement.

The ±12° rigid reorientation benchmark is also rerun. Point lock still passes 22/22 surfaces. With a known curve the mean skinned recovery error rose from 0.125 to 0.177 mm, maximum 0.940 mm. The longer pre-strike blend trades a small loss there for better fast human-stance coverage.

## A phase-balanced blind estimate · 0.3.0-rc.3

[Recorded decision rule](../../ground/PLAN.md) · [Per-recording results and checksums](phase.json) · [Geometric stress cases](paths.json) · [API](../../ground/README.md)

A quiet toe can be moving backwards. RC2 gave many votes to that short part of a roll and too few to the rest of the same stance. RC3 fits one velocity per complete **detected** support, never using the force windows for inference. For a support bounded by samples `a,b` let `p(t)` be its XZ marker at `a + round(t (b−a))`. Use the mean of the secant velocities from 20% to 70% and 20% to 80%, using the exact sampled time differences. Discard cut-off intervals, supports shorter than 160 ms or four edges and secants spanning over 20 mm of height change. The two endpoints soften sensitivity to a single release sample.

Project into the horizontal heading of the hip midpoint over the take. Require ≥0.2 m/s net progress and ≥2 usable steps on **each** side. Take component medians per leg, reject large median vector residuals (>0.055 m/s) or separated estimates (>0.06 m/s), average the legs and reject speeds >0.6 m/s. Suppress components below 0.025 m/s before transforming back to world coordinates. Dispersion uses intact velocity pairs; RC2's in-place medians had independently permuted the components. No heading metadata, force, game speed hint or clean poses at solve time. Report the default point fallback as an outcome, not a successful estimate. This is a pipeline comparison, not an ablation isolating the effect of any one change.

### Identical samples, both binaries

`phase.json` is the RC3 snapshot. It ran the archived RC2 Wasm and RC3 on identical observations. `lock` is the point baseline, `rc2` the previous adaptive pipeline, `adaptive` RC3 and `informed` the supplied speed difference. The old split keys `holdout` and `replication` remain for comparison; they are **not blind in RC3**.

Full-stance XZ trajectory recovery error (mm), **+12%**, with counts strictly below 10 mm. The target is the unmodified forefoot trajectory, up to a constant translation per stance. The ground-truth excerpt is never used by either estimator.

| Group | Files | Stances | Untreated | RC2 | RC3 | RC2 <10 | RC3 <10 | RC3 worst |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Development, 17–42 | 56 | 492 | 83.363 | 4.845 | 3.119 | 468 | 492 | 9.091 |
| Unseen people, 43–51 (right force only) | 18 | 69 | 77.969 | 4.747 | 2.403 | 64 | 69 | 8.792 |
| Additional fast trials, T07 | 34 | 352 | 93.883 | 6.474 | 4.256 | 324 | 337 | 63.114 |

- **Prior misses:** 23 T08 went from 27.329 to 1.513 mm mean error, 38 T08 from 19.841 to 4.456 mm. All 24 now pass in both directions. The estimator was frozen before opening the two lower rows.
- **New people:** 6/9 improved in mean error, 3/9 worsened by up to 0.786 mm at +12%. Giving people equal weight, RC2 → RC3 was 4.329 → 2.265 mm. Occupancy precision/recall on the measured side: 92.18% / 98.98%. The new cohort provides no T08 and no usable left force channel. [Provenance and audit](HOLDOUT.md).
- **−12%:** RC3 means 3.160, 2.493 and 2.894 mm; 492/492, 69/69 and 349/352 under 10. Only 5/9 new participants improved at this speed. The aggregate count is not evidence that every participant benefits.
- **All 108 files pooled:** +12% untreated 87.011, RC2 5.466, RC3 3.503 mm (898/913 under 10); −12% untreated 87.011, RC2 5.791, RC3 3.007 (910/913). At nominal speed, all 913 RC3 marker recovery errors were zero at report precision. Samples within a person are correlated and the same stances are reused across conditions. Do not count three speed settings as three populations.

**Do not generalize the perfect primary result.** At +12%, 15 T07 fell back to the point solver: the feet have opposite lateral strokes (about −28 and +33 mm/s) and fail the agreement gate. This accounts for 11 misses. On 17 T07, force onset precedes the detected toe support by 47–93 ms, beyond the 50 ms shoulder; four stances failed even with a known speed change (three at −12%). At marker frame 86 the unmodified left toe is still moving forwards at about 4.14 m/s. The cause of the timing difference is not established. We did not shift labels, widen the shoulder or refit the estimator on these cases.

### What changes when the game supplies the path?

`paths.json` is the RC3 snapshot using the 18 development recordings, 151 original force-defined stances per condition. Apply the same translation to all joints. For turning, rotate the original lab pose through 90° about the moving carrier, translating along a quarter circle, then add 12% of the arc displacement. The reference is the **same bent motion before the additional translation**. The ramp varies added forward velocity linearly from −12% to +12%; the switch jumps from +12% to −12% halfway. No retiming. Same evaluation windows, same pose and bounds, actual IK output.

| Counterfactual | Raw mean mm | Blind mean mm | Blind <10 | Mean velocity hint mm | Sampled path <10 |
|---|---:|---:|---:|---:|---:|
| Speed ramp | 39.621 | 32.994 | 7/151 | 39.621 | 151/151 |
| Speed switch | 87.702 | 31.926 | 3/151 | 87.702 | 151/151 |
| Quarter turn | 90.645 | 61.273 | 3/151 | 31.224 | 151/151 |

The mean velocity hint is net displacement change divided by duration, zero for both variable-speed cases. The sampled method receives **the exact added translation curve** in the ground frame, never contact labels. It subtracts displacement relative to each stance's midrange, blending edits in swing while respecting bounded reach. Maximum planar trajectory error <0.000001 mm here, but vertical edits reached 1.076 mm on the switch. This is an informed inverse-edit test, not discovery of an unknown speed curve. Blind correction on the ramp actually had **fewer** passes than no correction (7 vs 19). Prefer the path signal to a guessed speed whenever it is available.

**Plane experiment.** Tilt the same 11 [field clips](../../ground/FIELD.md) and their travel vectors by ±12° about X. At +12% speed, replay fixed skinned vertices and compare after rotating back into plane coordinates. Assuming world Y is ground-up bypassed 21/22 cases; mean tangent displacement 60.036 mm vs 60.287 mm untreated. Given the plane normal, point lock reduced this to 3.863 mm (worst 5.968 mm; 22/22 below 10). With both trajectories instead, **recovery error** fell from 32.835 to 0.125 mm (max 0.530), while absolute motion remained 51.665 mm. These slopes are rigid transformations, not an independent experiment on climbing, terrain adaptation, physical balance or collisions.

## Removing velocity errors, not the roll · 0.3.0-rc.2

[Every per-trial result and hash](roll.json) · [Frozen cohort protocol, missing records, reproduction and rights](HOLDOUT.md) · [Game and flight controls](../ground-air/README.md)

**Target.** Take the original path as the reference. Add a constant translation error to **every** joint; no retiming or articulation change. For each complete ≥0.20 s force-defined stance, measure the XZ diameter of the output **minus the reference**, invariant to a constant translation per stance. This tests preservation of the shape of the forefoot trajectory, not plantar pressure, balance, absolute foot placement, or reconstruction of every point on a shoe. At nominal speed, less change is better. The historical table below measures *motion itself* and must not be used to rank preservation.

**Treatment.** Same detected events, same marker samples, same 55 mm root and 160 mm IK limits in all three treatments. The control is the unchanged point solver. In the automatic treatment, Rust looks at 80 ms intervals within the low 12 mm of detected forefoot support. Use intervals with absolute vertical speeds ≤0.08 m/s at the marker and ≤0.12 m/s at the ankle. Estimate planar velocity by component medians per foot; weight both feet equally. Require multiple stances, sufficient quiet samples, forward progression, small median velocity dispersion and ≤0.06 m/s disagreement. The tolerance for negligible drift is 0.025 m/s. No force signal, subject, true velocity, uncorrupted path or perturbation factor is passed to the estimator. Insufficient evidence falls back to the original point solver and stays in the denominator.

For estimated drift **v**, request **−v(t − t_mid)** during each support, carrying the slope through a short shoulder before cross-fading in swing. Evaluate the actual ankle correction from the bounded IK result. Never subtract the perturbation from measured output in place of solving. The *informed* control skips estimation, using the exact injected velocity difference an editing tool could know. It still has to find support, blend the swing, satisfy reach bounds and move the actual marker. All arms use the same original force labels for scoring only.

### New participants, with no refitting

WBDS 17–22 became development data. First test 35–42: 12 usable trials from six participants; replication 23–34: 26 from eleven. Retain all 22 exclusions across the two new sets, including missing trials. All six plus eleven people had a lower mean error with adaptive correction than point lock in each condition. Stances share subjects and are **not independent subjects**. Rows below are stance-weighted means in mm across the 341 test stances. Counts are strictly below 10 mm.

| Condition | Untreated | Point lock | Automatic | Auto <10 | Known difference <10 |
|---|---:|---:|---:|---:|---:|
| Original speed | 0 | 27.385 | 1.522 | 317 | 341 |
| +12% | 80.083 | 27.875 | 5.380 | 317 | 341 |
| −12% | 80.083 | 31.689 | 5.513 | 317 | 341 |

- +12% by split: development 30.741 → 3.639 mm, 151/151 under 10; first test 27.862 → 5.402, 95/106; replication 27.880 → 5.369, 222/235. On the two tests together the point solver was under 10 on only 16/341. The first-pass estimates were not tuned to the misses. The informed control was added **after** the first test; all 341 of its +12% errors were below 0.000001 mm at report precision. This is expected for a known linear error with reachable edits, not arbitrary 3D recovery.
- +12% entry / middle / exit error: 22.031 / 4.206 / 7.132 mm → 1.672 / 2.738 / 1.222 mm (first and last fifths, not anatomically labelled heel/toe events). RMS acceleration of the **root edit**, second difference at 150 Hz, pooled over equal-length trials: 28.23 → 9.07 m/s². Peak absolute ankle-height edit 15.313 → 9.039 mm. Zero horizontal trajectory error does not imply zero vertical error.
- 37/38 new trials used inferred drift. At `WBDS38walkT08` the two feet share appreciable marker velocity even at the published belt speed: the estimator overcorrects all 11 stances (mean error 19.841 mm). `WBDS23walkT08` failed the evidence test, so 13 stances used the point lock (worst +12% 58.213 mm, −12% 59.224 mm). Without a velocity hint, blind recovery is **not solved for those recordings**. In strict mode a caller may leave an unsupported input alone; that option is not counted as a win here.
- At +12% the force occupancy precision/recall was 91.03/98.75% (first test) and 91.63/98.47% (replication). The new target does not change those labels. Larger excursion can be correct: on the first test, the original nominal marker moved 32.537 mm, a hard pin at +12% moved it 14.099 mm and the adaptive treatment 35.822 mm. On unchanged clean input the reference is still optimal. No extension to abrupt turns, moving surfaces, nonconstant errors or running is established.

`roll.json` and `results.json` are the original RC2 and RC1 snapshots. RC3 replays the archived RC2 binary in the comparison above. The numerical runs are offline. Data credit, transformations and CC BY terms below also apply to the additional cohorts.

## Results · Motion Ground 0.3.0-rc.1

All **18** trials (six people × three speeds, 0.66–2.06 m/s), no replacements or exclusions. 27,000 foot-frame classifications, 151 complete qualifying stances, 44 edge runs and 249 short runs. At published speed the detector reported 15,379 true positives, 1,756 false positives, 161 false negatives and 9,704 true negatives. **Precision 89.75%, recall 98.96%.** It overlapped all qualifying stances, which is not the same as getting every start, release or foot-frame right. No threshold adjustment to these labels.

The second path below is a controlled +12% mismatch in translation, not a second capture. The force labels, duration and articulation are unchanged. Each row uses the same 151 stances. Values are maximum horizontal diameters per stance, in mm. [All trials and input hashes](results.json).

| Path and window | Mean original → repaired | Below 10 mm | Worst repaired |
|---|---:|---:|---:|
| Published, middle 60% | 4.685 → <0.001 | 145 → 151 | <0.001 |
| Published, full | 35.186 → 6.269 | 3 → 112 | 32.733 |
| +12%, middle 60% | 53.552 → <0.001 | 0 → 151 | <0.001 |
| +12%, full | 124.711 → 13.760 | 0 → 90 | 79.047 |

The +12% run had 90.08% precision and 98.93% recall. Both full-stance worst cases came from `WBDS17walkT08`. Maximum ankle edit over the recorded tracks reached 60.67 mm at nominal travel, 110.96 mm at +12%. The numerical near-zero is a property of locking a single measured marker; **not** motion capture accuracy, biomechanical correctness or zero slip across the foot.

### Did we restore motion, or just stop the marker?

Exploratory analysis added after the nominal run. Treat the *untouched, published-speed trajectory* as a reference and measure how much of a known injected drift we undo without erasing the original roll. If `P(t)` is that reference, `Q = P + (0.12 v t, 0)` is the perturbed XZ input and `R` is the output, compare the diameter of `Q − P` against that of `R − P` over identical windows. This ignores only a constant offset per window, not toe movement. Neither reference poses at nominal speed nor forces are supplied to the distorted solve as targets.

- Middle 60%: **53.516 → 4.685 mm** mean error, 145/151 below 10 mm. Making the marker perfectly still necessarily loses the original small motion.
- Full stance: **90.770 → 30.741 mm** mean error, all improved, **only 3/151 below 10 mm**. The common visual shortcut of reporting only residual movement would hide a large trajectory discrepancy. A loaded foot rolls; MT1 is not stationary throughout. This is a counterfactual recovery diagnostic, not proof the published path would be physically correct at the faster speed.

**Release implication:** preserve author control over heel strike and toe-off. A foot-plant bake is not a physically faithful gait reconstruction. Six subjects with repeated samples do not establish population-level performance. Do not combine these stance counts with the GLB results.

## Reproduction

From the repository or kit root, Node 22.12+; the checked-in Wasm and compact samples are sufficient:

```sh
node --test research/ground-force/bench.test.mjs
node research/ground-force/bench.mjs
npm run bench:ground:force  # landing.json: straight walks with archived RC4 control
npm run bench:ground:paths  # curves.json: changing speed, arcs, no-drift controls, slopes
npm run bench:ground:stress # stress.json: displaced pivots, identical inputs and world frame
npm run bench:ground:game   # travel*.glb and styles.json: editable clips and skin replay
```

`tar` is used for the pinned RC4 control. The older `adaptive.json`, `dynamic.json`, `game.json` and the initial `first-rc5.json` are archival observations, not overwritten by these commands. The first game run predates the final import adapter. Use the current commands to reproduce the **shipped** version.

Optional byte comparison from source, Python 3 standard library with network and sparse temporary storage. The extractor imports the range reader and metadata checks from `../stride-data/extract.py`; it requests selected records rather than persisting the full Figshare archive. Compare only after the extraction succeeds.

```sh
python3 research/ground-force/capture.py > /path/to/samples.new.json
cmp /path/to/samples.new.json research/ground-force/samples.json
```

## Data credit and changes

Claudiane Fukuchi, Reginaldo Fukuchi and Marcos Duarte (2018), [A public data set of overground and treadmill walking kinematics and kinetics of healthy individuals](https://doi.org/10.6084/m9.figshare.5722711.v6), Figshare, version 6. The numerical subset and its derivatives here are shared under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) ([versioned rights record](https://api.datacite.org/dois/10.6084/m9.figshare.5722711.v6)). Methods: Fukuchi CA, Fukuchi RK, Duarte M (2018), [A public dataset of overground and treadmill walking kinematics and kinetics in healthy individuals](https://doi.org/10.7717/peerj.4640), PeerJ 6:e4640. Changes: trial, time and column selection, translation, quantization and delta encoding of marker coordinates, threshold/run encoding of vertical forces, and derived statistics. No demographic data included.
