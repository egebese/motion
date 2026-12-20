# Study 10c · joint handoff and playback

[Plan recorded before 13–16](tempo.md) · [all 105 rows](tempo.csv) · [interactive 09–12](http://127.0.0.1:4181/studies/10-stride/) · [install](../../runtime/README.md#prefer-the-original-pace-change-only-when-needed) · [WBDS attribution and protocol](../stride-data/README.md) · [implementation](../../runtime/roll.mjs) · [solver-independent verifier](../../workflows/audit-roll.mjs).

**Practical result.** For these measurements, first try the two signed span extrema and retime either fixed schedule. They tied the full joint search in both decisions and required tempo change. For proof that an alternative cannot beat it, or for unknown rigs, the exact routine returns a player or a checkable exclusion. The new claim is not that every controller needs an expensive optimization.

## Facts on the same inputs

All force-labelled samples, requested game speed unchanged. A change to playback changes the period of the source clip, **not** world m/s. The tolerance remains 5 mm of sampled absolute forward anchor error. These are treadmill-derived geometric problems, not game evaluations or motion reconstruction. Counts are cycles, not independent participants.

| Dataset codes | Joint switches, 1× | Midpoint + tempo | Two extrema + tempo | Best at 1×, then retime | Joint ±5% | Joint uses less retiming than midpoint |
|---|---:|---:|---:|---:|---:|---:|
| 05–08 exploratory | 27/36 | 36/36 | 36/36 | 36/36 | 36/36 | 12 |
| 09–12 exploratory for retiming | 29/33 | 33/33 | 33/33 | 33/33 | 33/33 | 6 |
| 13–16 new subjects | 25/36 | 31/36 | 31/36 | 31/36 | 31/36 | 6 |

Against 1×, 19 more cycles meet the budget, **81/105 → 100/105**. Among those 19 the median absolute departure from 1× is 0.4482%, maximum 1.3146% rounded up. On 13–16 alone the six retimed successes required 0.0501–0.7483%, median 0.3039%. The other five remained failures. This is a changed clock, not a way to make those 19 nominal constraints true. The midpoint baseline ties every pass count once retiming is allowed; joint scheduling buys a smaller edit in 24 cases. Neither two-extrema nor sequential retiming lost even one case on distance from 1× at the specified 10⁻⁷ threshold. The [synthetic and speed stress counterexamples](../../BENCHMARKS.md#stride-and-pivot-transfer) concern *minimum residual at a fixed clock*, not these retiming results. Do not equate any of these metrics with visible foot skating.

## When no tempo can help

Exploratory analysis **after** the last cohort: the following simple obstruction explains all its rejections. Find two markers required under *every* legal switch schedule. The heel is mandatory up to and including the earliest allowed transfer, the forefoot from the latest allowed one. At simultaneous phases i,j in the same relative lap let d be the difference of the markers' in-place positions. Common root motion and world travel cancel; a seam can add a constant whole-stride shift, which cancels on subtraction. The two anchor differences must agree within four individual errors:

```
4ε ≥ |d(i) − d(j)|.
```

This bound needs no finite root caps, no speed search, no fitted anchors and no particular playback. It is necessary, **not generally sufficient**. The precheck was added to the package after seeing the failures. The 105 decisions, choices of clock, controls and residuals matched the original run without this shortcut. Report the lower bound separately from the optimum at the original clock.

| Zero-based row, 13–16 | Belt m/s | Original minimum mm | Mandatory overlap floor mm |
|---|---:|---:|---:|
| 21 | 1.54 | 6.042 | 5.0375 |
| 22 | 1.54 | 6.648 | 5.6550 |
| 24 | 2.23 | 8.209 | 5.5775 |
| 25 | 2.23 | 9.442 | 5.3275 |
| 26 | 2.23 | 10.332 | 5.5475 |

All five come from a **single participant**, two conditions. Even row 21 is just 0.0375 mm beyond the threshold on these quantized observations; this is a deterministic statement about the file, not a physiological distinction at that precision. To resolve the failures one must change something *other* than shared translation and uniform playback: inspect marker definitions and loading, allow an actual relative foot pose edit, or change the error budget. None of those was done to raise the count.

## Why a continuous search, not bisection?

A fixed schedule has a convex polygon in speed × playback. Different schedules need not touch. For a four-interval loop of 1 s with v=1 m/s, no root edit and ε=0.02 m, take `heel=[0,−.25,−.435,−.8]`, `ball=[.4,.315,0,−.25]`. For the two possible handoffs, the travel per frame `h=.25/s` must be in `[.275,.290]` or `[.210,.225]`. The **hole** contains playback 1×, yet there are legal rates on both sides. Filling a convex hull, or rejecting the entire search from a failed 1× query, is incorrect.

[`fitRollPace`](../../runtime/roll.mjs) starts at 1× clamped to the domain. At every attempted s, [10b](../../studies/10-stride/README.md#10b--move-the-proof-with-the-pivot) gives either a realization or a covering family of discrete schedule boxes with a violated cycle in each. Multiply its deficit at the requested tolerance by s. In a cycle each fixed observation contributes `±(s·p + v·t) − sε`. A same-time pivot contributes `s·(worst signed span − 2ε)`. Since s>0, the extremal span in the box is independent of s. A rate path costs `U·dt·circularDistance`; an amplitude cap costs `sB`. At a pin, keep the tighter branch **at the probe**, which is still a valid inequality anywhere. Thus each box has an affine `a·s+b>0` half-line proving impossibility. Their intersection is an open interval containing the probe that rules out **every** schedule. Try the closer of the two surviving endpoints. Each new exclusion overlaps and strictly extends the previous interval. In exact arithmetic there are finitely many observation choices, boxes, pin branches and thus possible endpoints. This handles disconnected sets and isolated legal rates without sampling a grid. No polynomial worst-case bound. `null` on an exclusion end means unbounded in that direction, not a permitted endpoint.

The verifier replays the chosen root and anchors at `T/s`, checks coverage and re-evaluates the underlying cycle inequalities in physical seconds at both boundaries and at a strict interior probe. They are affine in inverse playback there. The verifier checks the union does not skip a nearer candidate. It also checks the same-lap structural witness for `overlapFloor`. Double precision; tolerances 10⁻⁸ m and 10⁻⁷ playback. [Tests](../../tests/roll.test.mjs) compare against 1,536 individual fixed-schedule projections on 96 small seeded cases, plus the nonconvex example, a closed interval endpoint, a wrapped contradictory overlap, a retimed Three.js actor and tampered certificates. This validation is separate from the independent linear programs for fixed schedules.

## Reproduction

```sh
node research/stride-roll/tempo.mjs
node research/stride-roll/tempo.mjs --csv | cmp - research/stride-roll/tempo.csv
node --test tests/roll.test.mjs
```

In the CSV the method columns are playback factors or blank for rejection. `replayMm` is measured only on successful trajectories; `fixedMm` is always the optimum at 1×. `overlapFloorMm` is emitted only for an obstruction, never interpreted as an attainable error. `solves` counts all schedule probes in the joint calculation, not control methods or verifier work.

## Bound on novelty

Optimizing timings and contacts together is established: see [contact-invariant leg animation, 2013](https://doi.org/10.1145/2508363.2508365), [Seyde et al., March 2019](https://arxiv.org/abs/1903.03823) on a two-level schedule search with Bayesian optimization, and [conditional temporal constraints](../stride-prior.md) for conflict learning. None of these comparisons is a numerical win over those methods. The narrower candidate is carrying a checkable extremal-span cycle through **both** changing pivot membership and a continuous rate interval, then proving that no closer rate survives. It is a demonstrated specialization, not a proof of publication priority. The most useful developer result may turn out to be the small impossibility witness, not the optimizer.