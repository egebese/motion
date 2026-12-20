# Ground repair on the same actor

[External recordings and transfers](research/ground-external/README.md) · [Same-model developer comparison](research/agent-repair/README.md). Separate the unlabelled first attempt, known-velocity adaptation and labelled IK. None measures animation preference.

[Study 12](ground/RESULTS.md) · [force-label protocol, skin replay and exclusions](research/ground-force/README.md) · [pivot sensitivity](research/ground-force/stress.json). Use `npm run bench:ground:game` for the three repeated imports; `bench:ground:force` and `bench:ground:paths` for 179 walking recordings with controlled synthetic edits; `bench:ground:stress` for pivot and world-frame controls. Count the same stance once **per condition**, not as a new person. Numeric cross-host replication uses `npm run bench:ground:walk:hosts`, one editor at a time.

# Escort at a game-prescribed speed

[Study 11 · measured outcomes and reproduction](studies/11-escort/README.md) · [protocol](studies/11-escort/protocol.md) · [360 paired cases](studies/11-escort/results.json) · [separate game asset](studies/11-escort/quaternius.json). See `npm run bench:escort`. The units here are maximum **full forward span**, not the half-span used below. On the same GLB, both independent implementations passed 121/360, including 46/120 under the standard tempo policy. Allowing a choice of clip under that policy covers 39/40 speeds, not 39/40 clips.

# Stride and pivot transfer

**10c · [uniform retiming with pivot choice](research/stride-roll/tempo-results.md).** At a fixed game speed, changing one global playback factor by at most 5% took 81/105 to 100/105 at the sampled 5 mm limit. Only the last four people were new for this comparison: **25/36 → 31/36**. A fixed midpoint with retiming ties that pass count; two simpler controls tie even the minimum clock change. Five refusals have a two-frame contradiction independent of playback. This is not a 100% success result. [Protocol](research/stride-roll/tempo.md) · [all outcomes](research/stride-roll/tempo.csv).
 
[Model & commands](studies/10-stride/README.md) · [WBDS source, credit & extraction](research/stride-data/README.md) · [decision record](research/stride-roll/protocol.md) · [proof audit](workflows/audit-roll.mjs) · [Three replay](integrations/three/stride.md). Not part of 08's 828 physics requests. Here the metric is the smallest worst **forward** distance from a free stationary anchor across labelled samples, not path length, 3D slip or force validity.
 
**Why change the contact model?** On codes 01–04 (36 treadmill cycles) with one metatarsal marker per foot, using the central 60% of loaded stance, nominal 5 mm passes were 36 → 36 and mean admissible speed width was 0.04873 → 0.29980 m/s for constant vs bounded root. Over the *full* stance both admitted **zero** at the published speeds. Removing both root caps did not lower any of the 36 full-stance minima at those speeds. A shared phase cancels the root: the spread in relative positions determines a hard floor. [Independent formula and all budgets](research/stride-data/README.md#results).
 
**Transfer question.** New subjects, all force-labelled samples, fixed nominal belt speed, 30 mm correction, 0.30 m/s rate, no change to poses. Different anchor models are not interchangeable. In the last four rows at least one marker is constrained at every instant sampled and both are constrained at the single transfer. Medians in mm; triples are counts at 1 / 5 / 10 mm. The independent switches baseline first fits a private root for each foot, then refits one shared translation to those fixed choices. The two-extrema control tries simultaneous maximum signed forefoot-minus-heel spans and simultaneous minima and retains the better common-root result.
 
| Method | Codes 05–08 median | Passes / 36 | Codes 09–12 median | Passes / 33 |
|---|---:|---|---:|---|
| Full MT1 | 15.007 | 0 / 1 / 8 | 11.583 | 0 / 2 / 9 |
| Full heel | 36.731 | 0 / 0 / 0 | 29.750 | 0 / 0 / 1 |
| Midpoint transfer | 3.6925 | 0 / 24 / 36 | 3.7025 | 0 / 27 / 33 |
| Independent switches | 3.6925 | 0 / 24 / 36 | 3.7025 | 0 / 27 / 33 |
| Two extrema | 3.6925 | 0 / 27 / 36 | 3.6033 | 0 / 29 / 33 |
| Joint optimum + proof | 3.6925 | 0 / 27 / 36 | 3.6033 | 0 / 29 / 33 |
 
The transfer rule was developed on [05–08](research/stride-roll/first.csv) after the [fixed-observation ablation](research/stride-roll/first-static.csv). A separate [09–12 replication](research/stride-roll/replica.csv) used the same algorithm with no fitting; one of twelve planned trials lacked a qualifying intervening right strike, so all three of its cycles were excluded before solving. Repeated strides from four people per group are not independent population samples. Joint search improves over the midpoint by >0.01 mm in 29 and 27 trials respectively; mean gains only 0.180 and 0.129 mm. **The cheap two-extrema control matched the nominal optimum on all 69**, to <10⁻⁸ m, without certifying it. In [exploratory ±5% game speed changes](research/stride-roll/stress.csv) it lost >0.01 mm in 4 of 66 cases (worst gap 0.667 mm), with **zero** lost 5 mm passes. In the [five-sample counterexample](tests/roll.test.mjs) both extremes need 15 mm while the interior switch is exact.
 
**Cost of proof, not perceptual superiority.** Count complete fixed-schedule minimax solves including opportunistic probes, not optimizer iterations. Transported and fixed certificates produced identical optimal scalar values per row and passed the independent full-domain proof check, sometimes with different tied schedules. This ablation is not a timing comparison against Unreal or other published systems.
 
| Cohort | Candidate schedules | Fixed-observation solves | Moving-certificate solves | Max moving solves for one stride |
|---|---:|---:|---:|---:|
| 05–08 | 122,066 | 74,648 | 83 | 13 |
| [09–12](research/stride-roll/replica-static.csv) | 123,911 | 83,895 | 82 | 13 |
 
**Rejects stay visible.** At 5 mm 13/69 still fail under this exact one-transfer model. Replication row 14: 1.37 m/s, 14.549 mm MT1, 5.135 midpoint, 4.940 joint (local indices 36,20; 2 probes over 2,256 pairs). Row 22: 1.90 m/s, 5.967 mm even at the best pair. The displayed pose lab is synthetic; it is not these people's reconstructed motion. In a separate CC0 `Walk_Loop`, manual ball windows, 1.04 m/s: 15.157 mm raw → 4.000 mm measured against returned anchors; 1.30 m/s requires 57.657 mm at 1× but meets 4 mm at 1.197747×. See [Three conditions and replay](integrations/three/stride.md#optional-cc0-walk-numerical-only).
 
**Independent LP and enumeration.** [Fixed clock](research/stride-oracle/measurements.json), [no root caps](research/stride-oracle/limit-measurements.json), [playback](research/stride-oracle/pace-measurements.json): 3,518 + 3,592 + 1,463 HiGHS solves without a discrepancy (absolute threshold 2×10⁻⁷). The raw LP checks the continuous subproblem, not switch search or priority. The 86 fixed-clock inputs included 25 empty regions, 6 points and 5 segments. [Switch tests](tests/roll.test.mjs) enumerate 1,600 assignments across 40 additional seeded small instances using the fixed-schedule solver, check both pruning variants, and reject tampered certificates. The algebraic verifier separately works from the raw marker pairs.
 
**Small timing fixture.** [Run](benchmarks/stride.mjs) on Apple M5 Pro, Node 26.13.1, replication row 0 only, 209 frames, 0.64 m/s. Median of seven batch means after two warmup batches, excluding extraction, external verification, rendering and skinning: ordinary fixed-observation exclusion 300.118 ms vs transported 0.122 ms (two probes); compiling the winning fixed windows 0.155 ms for the stride map and 0.168 ms for the pace map; materializing a trajectory 0.00217 ms. This case is favorable, not a population speedup or a frame budget.
 
# Tracking after inverse refusal

[Study 08](studies/08-tracking/README.md) · [Reproduce](benchmarks/tracking.mjs) · [Paired records](benchmarks/tracking.csv) · [Overload calibration and failures](studies/08-tracking/overload.md) · [Trace audit](workflows/audit-forward.mjs)

Each row below is classified by the **old** first stop in 06. Reuse its exact 828 requests, contact targets, clock, body choice, actuator caps, and measured tracking and rail limits. Do not equate 03 inverse feasibility with tracking inside tolerances. The old 521 executed references are unchanged. Only a previously refused request may receive a new bounded reference.

| Study 06 status | Requests | 06 strict | 08 executed | 08 strict | 08 strict with a new curve |
|---|---:|---:|---:|---:|---:|
| Executed | 521 | 515 | 521 | 521 | 0 |
| Partial inverse plan | 162 | — | 162 | 129 | 11 |
| No height candidate | 40 | — | 36 | 2 | 2 |
| No carriage plan | 9 | — | 5 | 1 | 1 |
| Point feet | 5 | — | 5 | 5 | 2 |
| Payload change | 13 | — | 13 | 12 | 0 |
| Friction | 18 | — | 18 | 0 | 0 |
| Source unavailable | 60 | — | 0 | 0 | 0 |
| **Total** | **828** | **515** | **760** | **670** | **16** |

**End to end: 62.20% → 80.92%.** All 515 prior passes survived; +6 previously executed failures, +149 former refusals. The new execution-only fraction is 670/760 (88.16%), not 100%. There are 303/414 rigid and 367/414 slider passes. The 498 timing, transfer, challenge, sensitivity, phase and replication rows pass; the 330 original stress and resolution rows contain all remaining misses. Inputs and integration rates repeat. This table is a development set, not a population success probability.

**What mattered.** The high-demand posture was used on 77 rows. At +120 N for 0.1 s on the short rigid and tall slider programs all six rate variants now pass, with peak ankle displacement 6.68–9.35 mm against a 10 mm gate. This does not certify an interval of forces: move the same slider kick two frames earlier and hip error reaches 35.87 mm. The other 444 previously executed rows used 06 control. On 239 newly simulated rows, keep the selected plan, posture policy, start and perturbation fixed, then remove the fitted hip/lean adjustment and recompute feedforward. The unshifted comparison passes 48; the adjusted policy passes all those and 101 more. This is a conditional ablation, **not** evidence that the adjustment alone fixes a missing reference. Sixteen of the 149 successes used a new bounded curve. The largest momentum residual among strict passes is 0.00451 N·s; peak physical rail acceleration among passes is 4.908 m/s².

**Failure ledger.** 60 requests need all three bodies on a 56 cm span with a 24 cm rise. At frame 60 the tall rig's front minimum exceeds its rear maximum by 0.092721 normalized leg lengths; the two other rigs are independently possible but switching mode would change the request. Eight more hit the ankle-band gate. Among 90 failed simulations are all 18 low-friction requests: 65 N exceeds the static friction budget of about 44 N, and the actual simulation fails. The other 72 include narrow supports, low torque and load or height restrictions. These are failed searches or measured misses, not a proof that every alternative controller fails.

**Transfer outside the 828 rows.** [Protocol](benchmarks/tracking-transfer.mjs): two anatomies of the actuator, three rigs, three placements, two timings with different load schedules, two pulse signs. The first 72-row pass with unscaled posture was [70/72](benchmarks/tracking-transfer-initial.csv) vs 31/72 for 06; it introduced one regression. After scaling the posture by leg length or rail excursion, [the replay](benchmarks/tracking-transfer.csv) is 72/72. An additional [replication](benchmarks/tracking-replica.csv) changed all three rigs, terrain, timing and force magnitude after that calibration: 32/72 for 06, 72/72 for 08. In both sets 06 only executed 32, including no payload switches. Keep these results separate from the stress grid.

## A dynamic check on the slippery failures

[Calculation](benchmarks/traction.mjs) · [18 rows](benchmarks/traction.csv) · `node benchmarks/traction.mjs --csv`

Static friction alone does not prove a moving task impossible. For these constant-mass requests, define `Q = COM_x + μ COM_y`. With upward plate normals, contact shear `T ≥ −μN`, horizontal push `F`, total mass `M` and no other external loads, the root equations imply `Q'' = (F + T + μN)/M − μg ≥ F/M − μg`. Thus at two seconds `Q(2) ≥ Q(0) + 2Q'(0) + 2(F/M − μg)`, regardless of how the legs exchange load. Use the actual starting pose and COM velocity for each trial, not an assumed start from rest.

Independently bound the terminal `Q` from above by the reference COM plus `√(1+μ²)` times a conservative displacement radius. Allow the full 30 mm hip error. Add the mass-weighted displacements of the torso, link centres and foot bodies relative to the hip: a rotation of `δ` radians moves a point of radius `r` by at most `r |δ|`; chain the allowed 5° pitch and 10° per relative joint. Include 10 mm of slider error if present. In **all 18** cases the required lower bound exceeds this generous upper bound by **226.48–630.25 mm**. The simulation also violates the tracking gates. This is a continuous-time Coulomb-model contradiction for the selected starts and endpoints, not an interval proof about MuJoCo discretization or every alternative initialization. It does not apply to the other 72 physical misses.

# Articulated step recovery

[Study 09](studies/09-landing/README.md) · [Runner](benchmarks/landing.mjs) · [Matched traces and outcomes](benchmarks/landing.csv)

A stationary medium articulated body with six capped motors receives a 100 ms push from −300 to +300 N in 30 N increments. Compare fixed support against a policy that may take one step. At each sole size repeat the 21 pulses at 480, 960 and 1,920 Hz. Both controllers have identical initial states. Count a recovery only after a measured excursion and a final continuous loaded, nearly stationary interval of at least 500 ms. A quiet hold is a valid outcome but not a recovery. The scoring task differs from the original moving program.

| Sole | Pairs | Quiet | Fixed recovered | Optional step recovered | Actual steps recovered | Rescues | Regressions |
|---|---:|---:|---:|---:|---:|---:|---:|
| 12 cm | 63 | 9 | 15 | 54 | 48 | 39 | 0 |
| 24 cm | 63 | 15 | 36 | 48 | 33 | 12 | 0 |
| **Combined** | **126** | **24** | **51** | **102** | **81** | **51** | **0** |

All 81 committed steps landed and recovered. Twenty-one other excursions recovered without a step. Each integration rate gave 8 quiet holds, 34 recoveries and 27 actual steps. Across committed steps: clearance 39.34–39.66 mm, travel 169.73–249.82 mm, maximum landing ankle speed 0.141 m/s, maximum planted marker drift 2.102 mm, maximum continuous underload 2.084 ms and minimum final dwell 612.5 ms. Largest optional-policy momentum residual 0.00561 N·s. Motor saturation occurred. A pass at three rates on the same calibrated planar body is **not** evidence of universal recovery.

At +120 N, 12 cm sole, 960 Hz, the original stance rolls past the displacement limit at 2.050 s. The alternative lifts at 0.550 s and lands at 0.859375 s, 169.83 mm ahead, at 0.112 m/s. Its final dwell begins at 1.195 s; original stance marker drift peaks at 0.0164 mm. At 24 cm the same push needs no step. Changing force shape, starting while moving or resuming an authored task are outside the table.

## Reproduction and cost for 08–09

MuJoCo WASM 4.2.0, Node 26.13.1 on arm64. Run from repository root after installing the locked dependencies:

```sh
node benchmarks/tracking.mjs --csv > replay-08.csv
node benchmarks/tracking-transfer.mjs --csv > replay-transfer.csv
node benchmarks/tracking-transfer.mjs --replicate --csv > replay-replica.csv
node benchmarks/landing.mjs --csv > replay-09.csv
node --test tests/{tracking,overload,landing}.test.mjs
```

Wall time using `performance.now()` around `await run(...)`, one warmup then seven sequential calls per input. The frames matched the warmup exactly in each replay. Includes planner, model creation and all trials in the call, excludes drawing and serialization. Medians (range): 08 `run({},{kick:120})` 60.69 ms (57.66–75.14); 08 `run({objective:'motion',rig:2,strength:1})` 91.14 ms (82.27–97.00); 09 `run({kick:120})` 41.20 ms (39.93–46.66). Not a frame-time budget. The hardest 08 searches used up to 18 previews. CSV fields use ten significant digits, not ten digits of physical precision.

SHA-256: `tracking.csv` `3d96054ef51dfa2cf53195e71b0afd19469633773be501a20789f41791555f16`; `landing.csv` `96897438bb4e2ddd5b02d0501c10d88bd80e6ad1af9236f4226970725db04a0c`.

# Measured rail control

[Study 06 method](studies/06-guard/README.md) · [Interactive comparison](http://127.0.0.1:4181/studies/06-guard/) · [Runner](benchmarks/guard.mjs) · [Paired records](benchmarks/guard.csv) · [Independent replay checks](workflows/audit-forward.mjs)

A = Study 05 contact feedback. B = actuator governor and a posture proposal validated against a **nominal**, disturbance-free rollout. Both use the same reference, force, clock, caps, anatomy and tracking tolerances. Strict = tracking **and** measured slider travel ≤180 mm, speed ≤0.75 m/s and acceleration magnitude ≤5 m/s² on every physical step, not just 60 Hz samples. For rigid bodies strict and tracking coincide. B passed the rail test in every executed slider trial, including its three tracking failures. Column B therefore gives both its tracking and strict counts.

| Set · body | Requests | Executed | A tracking | A strict | B strict |
|---|---:|---:|---:|---:|---:|
| Primary · rigid | 165 | 19 | 18 | 18 | 19 |
| Primary · slider | 165 | 100 | 100 | 2 | 100 |
| Rate and amplitude · rigid | 15 | 15 | 12 | 12 | 12 |
| Rate and amplitude · slider | 15 | 15 | 9 | 0 | 12 |
| Transfer · rigid | 36 | 21 | 21 | 21 | 21 |
| Transfer · slider | 36 | 36 | 34 | 2 | 36 |
| 05 challenge · rigid | 54 | 33 | 31 | 31 | 33 |
| 05 challenge · slider | 54 | 54 | 52 | 0 | 54 |
| Early/late · rigid | 90 | 40 | 40 | 40 | 40 |
| Early/late · slider | 90 | 90 | 87 | 0 | 90 |
| Approach/return · rigid | 36 | 28 | 27 | 27 | 28 |
| Approach/return · slider | 36 | 36 | 33 | 0 | 36 |
| Final replication · rigid | 18 | 16 | 15 | 15 | 16 |
| Final replication · slider | 18 | 18 | 17 | 4 | 18 |
| **Total** | **828** | **521** | **496** | **172** | **515** |

**Denominators.** B completes 98.85% of executions, 62.20% of requests. Relative to A, 19 more tracks pass, none regress. Most of the larger strict gain comes from enforcing the previously unmet rail constraint, not rescuing balance. The 307 refusals were 162 partial plans, 60 unavailable paths, 40 without a candidate, 18 friction, 13 changing payload, 9 carriage exclusions and 5 point soles. These are first-gate counts; not all are proven impossible. No rejected trajectory was silently rerouted to another body. The sets include repeated inputs and rate variants, not independent samples or an estimate of success on arbitrary animations.

**Protocol and calibration.** The first 540 rows use the [unchanged inputs](benchmarks/forward-cases.mjs) of 05; all recorded common fields matched the 05 archives. The challenge was held back for 05, **not** for 06. The two +30 N long-stride failures informed B; peak ankle drift changed from 107.27 to 5.17 mm (steady) and 70.58 to 6.75 mm (overlapping loads). Early/late pairs use ±45 N for four ticks at 22 or ±22.5 N for eight ticks at 73 plus zero controls. Approach/return uses ±36 N for five ticks starting at 39 or 83. These pulses all have magnitude 3 N·s. A fixed 0.4° margin missed the tall +30 N case at 480 Hz (12.86 mm drift); raising it to 0.8° lost a different, late −22.5 N loaded case (16.00 mm drift). Scaling with stance width relative to leg length reduced that to 7.99 mm. Both sets were inspected before finalizing. Only `replication` was run for the first time after that change: another three rigs, three placements, a 2 kg offset payload and ±20 N on ticks [56,65). A strict 19/34 versus B 34/34 executable, 34/36 end to end. This is a small synthetic check, not external validation.

**Actual actuation.** In 349 slider executions (674,880 integration intervals per arm) A exceeded the acceleration limit in 341; B in zero. Worst acceleration 30.2571 → 4.9079 m/s². B's peak travel 179.780 mm and speed 0.53193 m/s leave little travel margin. No unbracketed requests occurred. The nominal preflight withdrew the posture change 18 times; the governor remained enabled. On the default no-kick case, the reduction from 13.58 to 4.80 m/s² costs hip accuracy (3.20 → 6.39 mm) and slider accuracy (2.85 → 7.87 mm). The 4.8 target is not a guarantee. Maximum B impulse residual across all rigs was 0.0592 N·s and the maximum discrepancy between summed pad normals and vertical constraint reaction was below 3×10⁻¹³ N.

**Counterexample.** All six remaining failures were +120 N for [45,51) at 480, 960 and 1920 Hz on the short rigid and tall slider programs. At 960 Hz, B's peak hip error was 108.59 and 259.71 mm respectively, versus 30 mm allowed. Slider drift reached 84.21 mm despite acceleration within limits. These are two physical scenarios repeated at three rates. Negative 120 N passed for those fixtures. Neither the disturbance nor the reference was softened. No result here tests a step.

# One-step recovery

[Study 07 method](studies/07-step/README.md) · [Instrument](http://127.0.0.1:4181/studies/07-step/) · [Runner](benchmarks/step.mjs) · [All outcomes](benchmarks/step.csv)

Study 04's constant-height point mass, **not** the articulated 06 body. Ten settings × 61 signed impulses from −60 to +60 N·s by 2. Each block contains one quiet hold at zero: no prior excursion, no recovery credit. The remaining 600 disturbances yielded 141 recoveries with original ankle feedback, 412 when one step was allowed. All 271 committed transfers recovered on this grid; 188 proposals failed (119 late, 43 friction, 26 reach). This is not a general sufficiency theorem: the [exact edge test](tests/step.test.mjs) lands but cannot return. Recovery requires the final half-second within 1 cm of the active ankle and 2 cm/s after an excursion.

| Nonzero impulses, 60 per setting | No step | Optional step | Additional recoveries |
|---|---:|---:|---:|
| Reference | 16 | 46 | 30 |
| Zero response delay | 23 | 60 | 37 |
| Delay 0.20 s | 12 | 33 | 21 |
| Swing 0.15 s | 16 | 60 | 44 |
| Swing 0.60 s | 16 | 28 | 12 |
| Reach 0.10 m | 16 | 24 | 8 |
| Reach 0.75 m | 16 | 60 | 44 |
| Friction 0.09 | 16 | 33 | 17 |
| Ankle torque 45 N·m | 10 | 40 | 30 |
| Point support | 0 | 28 | 28 |

At +36 N·s, reference landing is +341.69 mm at 0.400 s; the final dwell begins at 1.400 s. The old support is used until contact. Motion of the massless swing foot is prescribed, not actuator-limited. Changing swing duration or reach changes the problem, not the result under the original limits.

## Reproduce 06 and 07

Run `node benchmarks/guard.mjs --csv` and `node benchmarks/step.mjs --csv` separately; redirect to new files before comparing. Node 26.13.1, arm64 Apple M5 Pro, MuJoCo 4.2.0. SHA-256: `guard.csv` = `4901f236fb0118c205fef5121e46c5d092366a53294792091b18d7084b3d48c9`, `step.csv` = `8db33b169e43bbdd2a9440f9b933a48d8430b42408ba3461e52d39979ec0a3f3`. Cross-host comparison should tolerate floating-point noise. On one +22.5 N export the browser trace passed the Node checker; its maximum signed-acceleration difference from local recomputation was 5.47×10⁻¹⁰ m/s².

Local end-to-end wall time, `performance.now()` around `await run(...)`, five warmups each, single process, sorted nearest-rank p50/p95. Study 06 `run({},{kick:30})` including planning, dry run and both trials: 66.52/70.44 ms over 16 calls. Study 07 `run()` including both policies: 0.028/0.048 ms over 200 calls. Excludes render, file I/O and checker. Small timing samples, not a real-time guarantee or isolated control-loop profiling.

# Forward tracking

[Protocol, equations and acceptance gates](studies/05-forward/README.md) · [Runner](benchmarks/forward.mjs) · [Primary + sensitivity + transfer CSV](benchmarks/forward.csv) · [Locked challenge CSV](benchmarks/forward-challenge.csv) · [Trace checker](workflows/audit-forward.mjs) · [Interactive comparison](http://127.0.0.1:4181/studies/05-forward/)

**Question.** Does an inverse-dynamics witness actually track when the root is free, motors saturate and contacts come from MuJoCo? Each arm receives the same initial physical state, reference and forces. A successful request must stay inside **all** [gates](studies/05-forward/README.md#scoring-and-falsification) for the full two seconds. Count a refusal neither as a tracking success nor as a simulated fall. Primary rows use 960 Hz, no surprise force, and include every [original request](benchmarks/conditions.mjs) separately for each anatomy. The two bodies are not interchangeable. The controller parameters were calibrated using cases from this suite; `holdout` is a historical set name, not a claim of blindness here.

| Body and set | Requested | Simulated | PD passed | PD + inverse passed | With contact feedback passed |
|---|---:|---:|---:|---:|---:|
| Rigid · paired | 120 | 19 | 0 | 14 | 18 |
| Rigid · other bodies and loads | 27 | 0 | 0 | 0 | 0 |
| Rigid · resolution | 18 | 0 | 0 | 0 | 0 |
| **Rigid · total** | **165** | **19** | **0** | **14** | **18** |
| Carriage · paired | 120 | 67 | 0 | 44 | 67 |
| Carriage · other bodies and loads | 27 | 18 | 0 | 17 | 18 |
| Carriage · resolution | 18 | 15 | 0 | 9 | 15 |
| **Carriage · total** | **165** | **100** | **0** | **70** | **100** |

**Coverage is not conditional tracking.** The carriage tracks 100/100 executable requests but only 100/165 (60.61%) end to end. The missing 65 comprise 30 unavailable source motions, 9 friction refusals, 9 failed rail searches, 3 partial moving plans, 5 point soles and 9 unsupported payload changes. The last two groups explain the difference from 114 inverse passes. Rigid coverage is 18/165 (10.91%); 30 unavailable, 9 friction, 40 no candidate, 63 partial and 4 changing-payload decisions precede one tracking failure. Categories are the first reported reason, not proofs of impossibility. A rail search failure does not invalidate every conceivable path.

**What changed.** The experimental arm adds a filtered response to the preceding normal loads on both bodies, plus a bounded reserve proposal on the carriage (89/100 used one). This is a joint intervention, not an isolated causal estimate for the rail. Relative to direct inverse control it gains 30 carriage passes and 4 rigid passes without losing an existing primary pass. On rigid trials median ankle drift **worsens** from 2.07 to 2.98 mm despite more passes. The long rigid body at 68 cm stride, 6 cm rise and strength 1.5 still has 150 ms below the contact threshold and 13.58 mm ankle displacement. The PD-only arm is a weak control at the specified joint gains, not a claim about all PD designs.

| Carriage · peak per simulated request | Direct median | Direct worst | Feedback median | Feedback worst |
|---|---:|---:|---:|---:|
| Hip error (mm) | 3.28 | 30.56 | 2.31 | 8.10 |
| Ankle displacement (mm) | 3.57 | 38.33 | 2.57 | 9.09 |
| Pad penetration (mm) | 0.385 | 0.702 | 0.363 | 0.617 |
| Longest low-load interval (ms) | 1.04 | 194.8 | 1.04 | 4.17 |
| Rail position error (mm) | 0.56 | 7.78 | 1.84 | 7.28 |

**Do not infer a 5 m/s² physical actuator limit.** The planner's sampled constraint is a 60 Hz centered second difference. Over the same 100 executed carriage trials its measured maximum is 2.62 m/s². Maximum absolute travel and speed at physics rate were 0.17977 m and 0.5271 m/s. But the maximum 960 Hz velocity increment divided by step duration reached **25.54 m/s²**; **98/100** runs exceeded 5 at least once. If that number were a hard substep acceleration spec, only **2/100** would qualify. The discrepancy is not fixed by smoother rendering. For the default program the two values are 1.27 and 13.58 m/s². At least one actuator is at the cap for 874 of 1,920 steps in that run.

## Disturbance and transfer

Keep these rows separate from the primary denominator. The `sensitivity` block uses a short rigid program and the default long carriage program, five signed 100 ms disturbances and 480, 960 and 1,920 Hz integration. With feedback, all three rates agree on the verdict for each program and kick, not on the extrema. On the default carriage at zero kick, hip error is 5.42, 3.20 and 1.98 mm respectively. At 960 Hz, −30 N tracks (6.55 mm hip error), +30 N fails (53.63 mm), and +120 N produces 121.44 mm ankle displacement. The short rigid program survives +30 N but not +120 N. These are different bodies and actuator settings, not a paired test of which morphology is better. The extra `transfer` block was inspected during development: 21/21 simulated rigid passes from 36 requests, 34/36 carriage passes.

**Separate challenge after fixing the controller.** Three further limb configurations, three placements and two load schedules (steady or overlapping planned force windows with constant cargo), each with 0 and ±30 N unexpected forces. No controller changes after viewing these results. Kicks on the same plan are correlated. This is a deterministic stress test, not a statistical guarantee.

| Body · unexpected force | Requested | Simulated | PD passed | PD + inverse passed | With contact feedback passed |
|---|---:|---:|---:|---:|---:|
| Rigid · 0 N | 18 | 11 | 0 | 10 | 11 |
| Rigid · −30 N | 18 | 11 | 0 | 11 | 11 |
| Rigid · +30 N | 18 | 11 | 0 | 6 | 9 |
| Carriage · 0 N | 18 | 18 | 0 | 18 | 18 |
| Carriage · −30 N | 18 | 18 | 0 | 15 | 18 |
| Carriage · +30 N | 18 | 18 | 0 | 9 | 16 |

All four executed failures are on the longest challenge body under +30 N. Rigid at 33 and 47 cm stride loses load for 11.46 and 54.17 ms; carriage at 58 cm displaces an ankle by 107.27 mm (steady) and 70.58 mm (windows). Rigid also has seven partial plans repeated across all three kick choices. Feedback tracks **31/33** executable rigid and **52/54** carriage trials. These results rule out a general claim of perfect tracking or recovery.

## Reproduction and numerical checks

```sh
npm ci --ignore-scripts
node --test tests/forward.test.mjs tests/audit-forward.test.mjs
npm run bench:forward
npm run bench:forward -- --challenge
node benchmarks/forward.mjs --csv > forward-replay.csv
node benchmarks/forward.mjs --challenge --csv > challenge-replay.csv
shasum -a 256 forward-replay.csv challenge-replay.csv
```

Node 26.13.1 on Darwin arm64, official MuJoCo WASM 4.2.0. The 432-row CSV reproduced byte-for-byte (`2640904d7edd8fe9237381680670fe6160f960e19cc565a7e2a0cd1046c76297`); 108 challenge rows (`22d14885027a1567e058e4990467ad6b0ae9c529c5622407bd4aed3fc4f0f884`). Fields are rounded to ten significant digits for storage only. Empty trials mean that the reason blocked simulation. All simulated rows run the independent trace checker. Across the 432-row file, reconstruction discrepancies for measured link length and hip error were below 5×10⁻¹³ mm, and no torque excess was detected. Maximum primary carriage feedback momentum residual was 0.00155 N·s; failed PD trials reached 4.59 N·s. This checks accounting and error reporting, not the physical truth of the engine.

Default `run()` including planning, model creation and all three two-second rollouts: 238 ms on the first call, median 64.4 ms (58.4–94.8 ms) on seven subsequent calls in one Node process with concurrent local work. No rendering, GPU timing or real-time scheduling guarantee. The viewer simulates in a worker and then plays sampled observations; it is not a live game controller.

# Moving repair

[All requests, including missing paths and failures](benchmarks/motion.csv) · [Runner](benchmarks/motion.mjs) · [Method and equations](studies/03-repair/README.md#moving-objectives) · [Independent replay](workflows/audit-motion.mjs)

**Unit of success: a complete request.** Require the same clock, targets, geometry, bounded height edit, slew and 121 passing static holds, plus at least one testable moving frame and no failures on any testable three-sample stencil. This is sampled sagittal inverse dynamics. No force interpolation or forward tracking is assumed. The first and last samples and any stencil crossing a payload change are unknown, never passes. All methods use the [unchanged inputs](benchmarks/conditions.mjs). No replacement character, resampling or best-of-method routing.

| Set | Requests | Static objective: complete | Motion, same body: complete | Carriage, different body: complete |
|---|---:|---:|---:|---:|
| Original stress grid | 120 | 5 | 19 | 72 |
| Different bodies, placements and loads | 27 | 0 | 0 | 27 |
| Budget and grid sensitivity | 18 | 0 | 0 | 15 |
| Recorded requests | 165 | 5 | 19 | 114 |

The 18 sensitivity rows repeat one task at six budgets and three grids. These are counts, **not** independent trials or a population estimate. The 27 previously disjoint cases have now been inspected and are not a blind test. In the 120 grid rows, 30 lack the required shared starting path and nine more fail gross friction (`65 N > .06 × 75 × 9.81 N`). Both remain in the denominator. The old and new rigid solver each produce 58 complete sets of static holds in that grid; the dynamic verdict is a separate, stricter gate.

| Set | Previous successful/scorable frames | Rigid motion | Carriage |
|---|---:|---:|---:|
| Stress | 5,197 / 6,902 | 6,023 / 6,902 | 8,568 / 8,568 |
| Other bodies and loads | 1,166 / 1,888 | 1,430 / 1,888 | 3,177 / 3,177 |
| Sensitivity | 832 / 1,428 | 1,056 / 1,428 | 2,130 / 2,142 |

Frame counts cover only requests **with a complete static trajectory**: 86 rigid and 117 carriage. Rigid has 188 unknown samples, carriage 270. In particular 13,875 / 13,887 (99.91%) is a conditional carriage **frame** rate, not the fraction of all requests solved. On the common 58 stress paths the median RMS root edit rises from 0 to 37.23 mm with rigid motion, while median RMS vertical jerk falls from 105.85 to 17.39 m/s³. Carriage medians on those same paths are 21.59 mm and 0.236 m/s³, but omit the new coordinate. Its peak absolute travel over all accepted paths is 179.998 mm, peak rate 0.4852 m/s or less and peak acceleration under 2.267 m/s². Do not equate root smoothness with whole-character quality.

## What limits the counts?

| Outcome across 165 | Same-body motion | Separate carriage |
|---|---:|---:|
| Complete | 19 | 114 |
| Required source unavailable | 30 | 30 |
| Friction contradiction | 9 | 9 |
| Whole static band excluded | 40 | 9 |
| Moving contradiction | 55 | 3 |
| Unresolved | 12 | 0 |

One excluded instant rules out a full pass. `Bound`, `Frame` and `Cells` identify the test in each row; a blank bound on a partial result means unknown feasibility. The 12 unresolved rigid cases are all in the stress grid. The current rigid result is bounded between **19 achieved and 31 not ruled out**. In the distinct carriage model the achieved and numerical upper counts agree at **114/165 (69.1% raw)**. This ceiling is conditional on the specified anatomy, protocol and floating-point enclosures; it is not a theorem about unconstrained animation. At zero edit all three resolutions give the same forced leg path. At frame 5 even the relaxed ground and required moment intervals are separated by 62.18 N·m; four frames fail per run. At a positive 0.005 L allowance all three carriage runs pass. Changing the budget is not a repair of the locked request.

The [rigid example](exports/moving/review.json) passes on the short body but fails 13 and 21 moving frames on medium and tall, respectively. The [carriage example](exports/carriage/review.json) passes on all three. For the latter's tall body the rail moves at most 97.08 mm, 0.246 m/s and 1.135 m/s². Across the new solvers, independent witness replay on accepted moving frames gives residuals under 5×10⁻¹¹ N and 5×10⁻¹¹ N·m, and joint moment disagreement under 5×10⁻¹² N·m. Static ankle point error is below 7×10⁻¹³ mm. These are numerical consistency checks, not measured physical accuracy. Rejected frames do not have successful witnesses.

Reproduce with `node benchmarks/motion.mjs --csv > new-motion.csv` and compare against SHA-256 `da32cef3a322d19c2b65e1ef1a2f5c02c5e7e1c901ef8e128ad676a09a292a3c` on Node 26.13.1 arm64. The prior 165-row `repair.csv` regenerated byte-identically. Local Apple M5 Pro, default program, one warm-up then nine synchronous calls per method: median 6.70 ms static, 51.21 ms rigid motion, 14.35 ms carriage. Each call plans two seconds, not one tick. No browser draw, offline exclusion sweep, GPU time or human evaluation is included.

# Study 01 · local measurements

2026-12-18 · [method, proof and design](EXPERIMENTS.md) · [all 180 rows](benchmarks/sharing.csv) · [benchmark source](benchmarks/sharing.mjs) · [future measurement protocol](research/evaluation.md). These are generated kinematic traces, not human data, model evaluations or engine physics.

## Default: the difference between sharing and preserving

Three bodies, stance 56 cm, step 12 cm, chord-relative height. At sample 60 (1 s), the tall body's front knee requires normalized height **≥0.792928** while the short body's rear leg requires **≤0.692909**. Both individuals are feasible. At that instant the interval gap is 0.100020, so a common center must allow at least half the gap. An explicit source value 0.742918 and short/medium/tall heights 0.692909, 0.742918, 0.792928 attain it. The solution satisfies the other samples too. The opposing exceptions are about **40.0 mm** for the 0.80 m legs and **54.0 mm** for the 1.08 m legs. They are *height changes relative to the optimized source*, not foot errors.

| Comparison | Measured result | What the number means |
|---|---:|---|
| Nominal constrained IK | 140.355 mm | Maximum realized ankle miss, not distance slid. No stretch. |
| Greedy local clamp | 0 mm; 0.094918 L/s | At CSV precision no point miss, **but** that much excess normalized vertical rate. |
| Independent full-preview paths, then choose best common center | 6.5165% L | Smallest worst deviation for these already chosen paths. They already hit the targets. |
| Jointly optimized common center and paths | 5.0010% L | Smallest worst exception to a source the solver is allowed to change. Not a contact improvement over independent full-preview IK. |
| Change to the shared source | 15.7082% L | Largest departure from the requested nominal h=0.90. |
| Keep nominal source locked | 20.7091% L | Smallest worst per-body departure. The worst departure from nominal also remains 20.7091% L for the joint solution. |

The free solution buys **1.5155 percentage points** of lower spread versus fitting a center after independent projection; it does **not** reduce the maximum distance from the original request. Under a 3% source-edit cap the bound from the [constant-source formula](EXPERIMENTS.md) is 17.7091% L (derived, not a separately timed run). If preserving author intent matters more than sharing, the independent solution is a strong alternative. A smaller radius is not automatically better animation.

## All outcomes, including refusals

Each row below covers the same 30 `(stride,rise)` pairs. “Shared” means feasible with zero exceptions **after** source editing. “Adapt” requires a nonzero exception. “Impossible” means ≥1 rig fails even alone; it is not counted as zero radius. “Lower spread” compares to the fixed independent paths; “greedy too fast” counts any rate excess >1e−8. Both columns use only individually feasible families.

| Rig condition | Reference | Shared | Adapt | Impossible | Lower spread | Greedy too fast |
|---|---|---:|---:|---:|---:|---:|
| Mixed | chord | 6 | 7 | 17 | 12/13 | 5/13 |
| Mixed | rear | 7 | 6 | 17 | 10/13 | 3/13 |
| Same knee ceiling | chord | 14 | 0 | 16 | 13/14 | 6/14 |
| Same knee ceiling | rear | 14 | 0 | 16 | 10/14 | 2/14 |
| Same lengths | chord | 9 | 0 | 21 | 5/9 | 2/9 |
| Same lengths | rear | 9 | 0 | 21 | 5/9 | 1/9 |

**59 shared, 13 needing exceptions, 108 impossible.** On the 72 individually feasible families, the joint construction decreased spread on 55, and greedy violated rate limits on 19. Adapted endpoint and rate errors rounded to zero in the exported feasible rows; the harness rejects >1e−5 mm or >1e−8 L/s. General-graph comparison is on small independent fixtures, not 180 full graph solves. The grid repeats some equivalent inputs (e.g. zero rise under both references); it is a deterministic stress matrix, not 180 independent observations.

**Negative result.** Neither equal-length nor equal-knee controls produced a single positive radius on *feasible* rows. Equal lengths also removed some cases from the feasible population. The selected mixed stress case cannot be generalized to say limb length alone requires a distinct motion. A useful follow-up is to match feasible subsets and vary just one anatomical degree of freedom at a time.

## Reproduce failure, not just a success

- `.32 / 0`, mixed: nominal works. `.56 / 0`, mixed, chord: radius zero, yet the common source moves by **8.4091% L**. Never read “shared” as “unmodified.”
- `.56 / .12`, mixed: switching from chord to rear changes the radius to **3.4065% L**. The same body geometry is described in a different moving reference with a different rate constraint; the radius is not a universal measure of morphology.
- `.56 / .24`, mixed, chord: the tall body alone is impossible. Its two bounds conflict by **0.092721** at sample 60. Both others can realize the transfer. Report no family radius. `.85 / .36` in the viewer, outside the grid: all three fail.
- The horizontal overreach test sets both segments to .30 m and stride to .85 m; the first front target is beyond even full extension. No vertical correction rescues it.

## Reproduction and costs

At the repository root, `npm test`, `npm run bench`, `node benchmarks/sharing.mjs --csv > /path/to/repeat.csv` then `cmp benchmarks/sharing.csv /path/to/repeat.csv`. The CSV uses 9 decimal places of precision rounded numerically; empty result cells mean unavailable. `lower`/`upper` are `rigIndex:leg:sampleIndex`, zero-based. All `Edit` and `Radius` quantities are dimensionless fractions of that rig's total leg length, not percentages or metres. `Mm` denotes millimetres. Timings are intentionally separate from the reproducible file.

Recorded CSV SHA-256: `0c9a33f3d712b82063c64f3f7703066cd89e012b50ebf52e3609fe143f7f1d86`.

**Local run:** Node v26.13.1, Apple M5 Pro, darwin arm64. Following the grid, 30 additional untimed warm-ups and 100 timed invocations of the default whole `run()` via `performance.now()`: **p50 0.333 ms, p95 0.431 ms** (nearest rank). Includes the family solve for all three rigs, four sets of 121 poses per rig and FK; excludes rendering, JSON, benchmark metrics, oracle, file I/O and graphics. This is neither single-frame latency nor browser/GPU throughput. No process-isolation, memory or power claim. Expect timing variation. See [limitations](LIMITATIONS.md).

## Study 02 · frozen-frame statics

2026-12-18 · [method, source and limitations](studies/02-load/README.md) · [interactive counterexample](http://127.0.0.1:4181/studies/02-load/?example=limit) · [raw CSV](benchmarks/load.csv) · [measurement code](benchmarks/load.mjs).

**Negative result:** the sharing optimum made some static holds harder. The optimized geometric objective in Study 01 is *not* a proxy for physical feasibility. Of 10,890 comparable frame pairs, 8,313 passed both methods, 2,108 passed neither, 469 passed only the independent path and **zero** passed only the shared path. These are paired pose decisions, not 10,890 independent people, trials or distinct gestures.

| Comparable paths only | Ankle gate | Friction | Contact equilibrium | Torque | Holds | Whole paths passing every sample |
|---|---:|---:|---:|---:|---:|---:|
| Shared with per-body exceptions | 719 | 1,089 | 207 | 562 | 8,313 | 46/90 |
| Independent full preview | 391 | 1,089 | 196 | 432 | 8,782 | 51/90 |

Both methods passed the horizontal CoM hull and original endpoint checks on **every paired sample**. Those checks missed all the static rejections. Conversely, ignoring actuator limits would turn 562 and 432 torque rejections respectively into apparent successes. Label counts refer only to the first failed gate.

**Sensitivity.** The extra independent passes occurred under restricted ankle tilt (328), reversed force (40), reduced capacity (34), half-size soles (34), point contacts (26) and heavier bodies (7). No difference in default conditions, gravity alone, slippery or stronger conditions. Slippery is a tie in *failure*: 65 N is greater than 0.06 × 75 × 9.81 N. Repeated settings, symmetric return motion and the chosen one-factor stress levels shape these counts. There is no evidence for a universal dominance theorem.

**Denominators.** Four terrains × ten settings × three rigs × two methods = 240 CSV rows. Each row partitions 121 samples. A blank `onlyThisPasses` means there is no matched path, a blank `firstRejection` means no tested rejection. At 56 cm spacing and 24 cm rise the tall rig prevented a shared trajectory for all three. Exclude these 30 rig-condition rows per method from the paired table: the independent method still produced 20 of these 30 paths. In the raw data `unavailable` accounts for 3,630 shared and 1,210 independent samples. It is not a force failure or an invitation to substitute nominal poses.

### Recreate the difference

At 56 cm / 12 cm, 75 kg, +65 N, μ=.55 and 24 cm soles, both methods pass all 121 frames on all three rigs at strength 1. The minimum uniform capacity factors peak at frame 60:

| Anatomy | Shared | Independent |
|---|---:|---:|
| Short | 0.62931 | 0.62931 |
| Medium | 0.74514 | 0.71864 |
| Tall | 0.81378 | 0.78268 |

**Post-hoc demonstration, not an extra grid row:** use the tall rig at 0.80×. The shared path fails the torque test for 11 samples, whereas independent passes all 121. The ankle targets are still reached in both. The dashed reactions on the failed frame are a *hypothetical* solution at the minimum necessary capacity, not a feasible reaction at 0.80×. Changing the path changes the joint lever arms, not the available strength.

### Reproduction

`npm run bench:load` prints full and paired counts and peak demand at the reference settings. `node benchmarks/load.mjs --csv` emits the deterministic data, SHA-256 `9ec102b6b099ddf5fa865f3c0b779a40f4fba7d7f1e050c39b0849fd6249a3fd`. Filter `onlyThisPasses` to non-empty values before computing paired totals. The [independent oracle](tests/load-oracle.test.mjs) solves a small selection of frames by vertex enumeration, not the entire grid. The [edge cases](tests/load.test.mjs) include point soles, zero friction, both signs of limiting shear, scale invariance and missing family paths.

One local run (Node v26.13.1, Apple M5 Pro, darwin arm64): **p50 0.711 ms, p95 1.823 ms** over 100 default `run()` calls after 30 warm-ups following the sweep. Includes generation of Study 01's poses and all 363 frozen checks for the chosen path mode. Excludes on-demand minimum-strength bisection, drawing, independent oracle and file I/O. Timings are not per-frame latencies or a browser, memory or GPU measurement.

## Study 03 — bounded repair under load

2026-12-18 · [method](studies/03-repair/README.md) · [all 165 rows](benchmarks/repair.csv) · [sweep](benchmarks/repair.mjs) · [independent path oracle](tests/repair-oracle.test.mjs). Run `npm run bench:repair` or `node benchmarks/repair.mjs --csv`. CSV SHA-256 `a653e0c3610a4a0cd73a00e7d3f2f721199fd9309d3c2fa558444ce61f32202f`.

**Outcome:** all 121 poses must pass the frozen hold test, not just the edited frame. Input is the realized Study 01 shared-source adaptation of each body. Both alternatives get a maximum displacement of 0.06 leg lengths **relative to that input**, not to the underlying family curve. No retiming, repositioning of the supports, weaker events or changes to the strength multiplier. The independent alternative is its geometrically preferred path clipped to this budget. The search includes it as a candidate, so retaining every successful control is a necessary sanity check, **not** an independent discovery. There is no comparison against an optimal continuous trajectory solver.

| Set | Requested | Missing input | Comparable | Already passes | Independent passes | Search passes, including unchanged | Newly passes vs independent |
|---|---:|---:|---:|---:|---:|---:|---:|
| Matched to Study 02 | 120 | 30 | 90 | 46 | 51 | 58 | 7 |
| Different proportions, placements and loads | 27 | 0 | 27 | 6 | 9 | 16 | 7 |

- Four placements × ten load/contact variants × three bodies, [same conditions](benchmarks/conditions.mjs) as Study 02. The 30 exclusions are the 56 cm / 24 cm family with no shared input. Of the 90 others, 46 are unchanged, 12 repaired, nine fail total friction and 23 have an empty sampled layer. No rate-only refusal on this grid; [separate tests](tests/repair-oracle.test.mjs) exercise it. A sampled refusal is not an infeasibility theorem about the continuum.
- Six of the seven extra paths arise at the **same 32 cm flat stance**: all three stiff-ankle cases, and the long rig under reversed load, reduced strength or half sole. The seventh is the [56 cm / 12 cm reverse-load example](http://127.0.0.1:4181/studies/03-repair/#program=%7B%22push%22%3A-65%2C%22strength%22%3A1%7D&frame=0): **34** failing poses at entry, **18** with the independent control and **0** after repair. Peak correction 16.2 mm. Still only 71/119 moving checks pass. This case is selected to explain the mechanism, not estimate frequency.
- The second grid replaces both segment lengths and knee caps, uses three new placements and three load schedules (27 rows). Ten repairs, six unchanged and 11 empty sampled layers; five of the seven extra successes have an offset load behind the body. These are deterministic stress tests with coupled variables, not blinded independent trials or evidence of cross-species generality.
- [Residual replay](workflows/audit.mjs) on all 74 successful paths in the two grids: maximum FK target error below 6e−13 mm, cumulative plate slide below 4e−11 mm, speed excess below 1.4e−14 leg lengths/s, angle excess below 1.3e−13°, force and world moment residuals below 1.2e−13 N and 3.5e−13 N·m. These are floating-point closure checks on an idealized skeleton, not observed physical precision. Maximum joint utilization reached 0.99997; there is almost no reserve in some poses.

### Counterevidence from acceleration

Use the [moving-frame diagnostic](studies/03-repair/inertia.mjs) at the original rate. Unknowns include endpoints and finite-difference stencils crossing a payload change. Never divide by 121 if some accelerations cannot be scored. The diagnostic shares the support model with statics, not the numerical reconstruction of accelerations; neither it nor its unit tests are a forward simulation.

| Population | Paths | Independent moving passes | Selected moving passes | Scorable path-frames |
|---|---:|---:|---:|---:|
| Matched grid, both methods pass all holds | 51 | 4,715 | 4,633 | 6,069 |
| New grid, both methods pass all holds | 9 | 678 | 660 | 1,059 |
| Matched grid, all accepted by search | 58 | — | 5,197 | 6,902 |
| New grid, all accepted by search | 16 | — | 1,166 | 1,888 |

For the first two rows filter CSV by set, nonempty `peakEdit` and nonempty `controlDynamicOK`; sum the counts, using `121−dynamicUnknown` for the denominator. The other rows omit the last filter. **Only 5 of 58 and 0 of 16** accepted paths pass every scorable moving frame. None of the seven additional matched paths does. Even on the common successes the frozen objective loses moving frames relative to the control. This comparison includes unchanged paths and does not isolate a causal effect of the DP.

**Resolution test:** the remaining 18 rows change grid spacing and budget on the long rig at +65 N, torque multiplier 0.80. Zero and 0.005 budgets fail at every spacing. At 0.01, 0.02, 0.04 and 0.06 all three grids find a 0.01 peak (10.8 mm). The browser default fixes 11 failed holds but the independent control also fixes all 11. All three default paths pass **70/119** moving checks, not necessarily the same frames. On the repair, four fail friction, 11 support and 34 torque. The two endpoints are unknown.

| Grid spacing / leg length at 0.06 budget | RMS vertical edit (mm) | RMS vertical jerk (m/s³) | Moving passes |
|---:|---:|---:|---:|
| 0.005 | 6.325 | 277.22 | 68 |
| 0.0025 | 2.551 | 207.03 | 70 |
| 0.00125 | 2.373 | 213.88 | 70 |

The [review bundle](exports/limit/review.json) selects the middle grid. At equal peak, it reduces RMS edit without worse jerk or fewer moving passes. The finest grid fails the jerk guard. These are unfiltered third differences, not a perceptual score. The observed selection rule is an engineering policy, not a claim about artists' preferences. The [carry case](exports/carry/review.json) requires no static repair and has 97/115 moving passes. The [slip case](exports/slip/review.json) refuses at frame 30 (65 N against 44.145 N capacity) with zero baked frames.

### Local costs

Node v26.13.1, Apple M5 Pro, darwin arm64. The benchmark times 50 default two-second solves after the sweep and 10 warmups: nearest-rank p50 **5.975 ms**, p95 **7.185 ms**, p99 **7.573 ms**. Includes trajectory generation and static search, not inverse dynamics, audit, drawing, worker transfer or JSON. Peak process RSS **162.27 MiB** includes the entire sweep, runtime and GC, not the marginal allocation of a solve.

Chrome 159, WebGL2 via ANGLE Metal on the same M5 Pro, two figures at 960×540 physical pixels. From the Study 03 browser console run `await (await import('/benchmarks/webgl.mjs')).measure()`. The [measurement](benchmarks/webgl.mjs) uses detached canvases, warm frames 30–39, measured frames 40–79, one submission per animation callback. Stage submission (JS, drawing and annotation calls) p50/p95 **0.40/0.50 ms**; non-disjoint `EXT_disjoint_timer_query_webgl2` elapsed time **0.172/1.271 ms**. GPU values are WebGL command intervals, not a separate measurement of the 2D overlay, compositor or display. Do not add these overlapping timings or infer an end-to-end frame rate. Missing/disjoint timer results are not zeros.

## Study 04 — capture under delayed feedback

[Derivation and controls](studies/04-recovery/README.md) · [1,568 method rows](benchmarks/recovery.csv) · [analytic tests](tests/recovery.test.mjs). `npm run bench:recovery` or `node benchmarks/recovery.mjs --csv`. SHA-256 `7d59e9fe061ceed041cc43dac54228d16ca0e837e92bdf8b73c92b3703d37352`.

Sixteen one-factor settings, each with 49 impulses from −48 to +48 N·s in steps of two, identical initial states for both methods. Start at rest, mass 75 kg, height 0.95 m, μ=0.55, ankle moment limit 90 N·m, foot interval [−8,+16] cm, gain 2, delay 0.10 s, 200 Hz, horizon 4 s unless overridden in the [grid](benchmarks/recovery.mjs). Return means leaving tolerance, then spending the final ≥0.50 s within 1 cm and 2 cm/s at sampled times. Zero disturbance is a hold, not a recovery. Stop on exit from the capture interval or failure of the friction constraint; never score hypothetical motion after a stop.

| Policy | Returned | Held without qualifying return | Capture exits | Friction stops | Median return among returns |
|---|---:|---:|---:|---:|---:|
| CoP fixed at ankle | 0 | 16 | 730 | 38 | — |
| Delayed sampled feedback | 202 | 32 | 527 | 23 | 0.8225 s |

235 inputs were within the continuous feedback bound, including 16 undisturbed controls. This bound is not sufficient for a sampled return by the deadline. On the reference row the controller returns for 16 of 49 impulses, dropping to 12 with 0.20 s delay and zero at μ=0. With +18 N·s the 0.10 s delay permits up to +21.379 N·s in the continuous model and the sampled return starts at **1.400 s**. At 0.20 s the bound falls to +15.503 N·s and the mass exits at **0.153537 s**, before feedback can start. [Replay the counterexample](http://127.0.0.1:4181/studies/04-recovery/?example=late). This is an exact-flow, constant-height point mass, not a latency measurement or a full-body controller for Study 03.

## Host readback — pose fidelity is not contact validity

**Replay precision.** The four CSVs and three review bundles reproduced byte for byte on the same Node installation. On the [limit replay](exports/limit/review.json), the browser downloads and Node agreed exactly on the parsed program, metadata, clock and contacts. The numerical coordinates were **not** bit-identical: maximum distance over 847 world points (121 × seven) was 4.97e−13 mm. To repeat, open `reviewUrl`, download both files in **Program**, compare indices and roles exactly and take the Euclidean pointwise maximum against `exports/limit/trace.json`. Keep the original trace for hash checks; do not use a regenerated browser file as a byte-for-byte substitute.

[Commands and acceptance gates](integrations/README.md). Two accepted `motion.trace/1` programs, seven roles, 121 samples per trace, 60 Hz. Reports contain trace SHA-256. Common gate: ≤1 mm marker, ≤0.1° rotation and unchanged event boundaries. For floating sample times the clock tolerance is 0.0001 frame. Blender 5.2.1 LTS created the armatures and reimported the GLBs. Three r187 evaluated those files using GLTFLoader/AnimationMixer. Unreal 5.9 reloaded each saved Level Sequence in another commandlet process. Use the actual asset names printed on a fresh run.

| Readback | Long rig: max endpoint or tip (mm) | Medium rig: max endpoint or tip (mm) | Worst angle (°) |
|---|---:|---:|---:|
| Blender authored | 0.0003055 | 0.0002984 | 0.00002913 |
| Blender reimport | [0.0005899](exports/blender/report.json) | [0.0005903](exports/carry/blender/report.json) | 0.00004211 |
| Three GLB | [0.0004007](exports/blender/three.json) | [0.0003883](exports/carry/blender/three.json) | 0.00003786 |
| Unreal native reconstructed tips | [0.0000648](exports/unreal.json) | [0.0000591](exports/carry/unreal.json) | 0.00000755 |

Blender reimported skin probe maxima <0.00056 mm; both GLB readers' maximum clock error <0.000004 frame. Unreal checked all 400-tick steps and exact `[0,121)` contacts, plus `[18,101)`, `[33,78)`, `[70,92)` on the medium rig. These are annotations in the sequence; the GLB does not contain a force controller. Unreal reads channel values and inferred axes, not a skinned character or Chaos playback. The commandlet retains one deprecated spawnable API on import; both fresh readbacks completed with zero errors and warnings.

**Counterexample:** initially, a rigid shin housing with a fixed 30 mm inset reached **6.632 mm** below the support on the long rig even though the joint trace passed. [Fitting a single rigid shell to the action](integrations/blender/README.md) reduced maximum sampled sole-region vertex penetration to **0.000245 mm or less** on both. The separate fixed-radius link capsule still crosses its own plane by **15.196 mm** (long) and **15.151 mm** (medium). No proxy dimensions, joint coordinates or contact gates were relaxed. The mesh check is not triangle collision detection. Blender and Unreal rejected the friction refusal; Unreal also rejected a 15 mm alteration of the rear anchor at frame 55.
