Protocols: **01** shared source below · [02 frozen loads](studies/02-load/README.md) · [03 static repair and moving-frame audit](studies/03-repair/README.md) · [04 feedback and recovery](studies/04-recovery/README.md) · [05 articulated forward tracking](studies/05-forward/README.md) · [06 measured rail control](studies/06-guard/README.md) · [07 finite-time support exchange](studies/07-step/README.md) · [08 tracking after an inverse refusal](studies/08-tracking/README.md) · [09 articulated recovery](studies/09-landing/README.md) · [Cross-host measurements](integrations/README.md).
 
Studies 04 and 07 share the point-mass plant. Studies 05, 06 and 08 test fixed-foot programs on a free planar base; 08 also compares shifted and unshifted commands on the selected plan. Study 09 changes support on a stationary articulated fixture, **not** while tracking the 08 program.

**10** · [Stride/tempo contracts](studies/10-stride/README.md) · [WBDS independent contact rule](research/stride-data/README.md) · [pivot change and replication protocol](research/stride-roll/protocol.md) · [measurements](BENCHMARKS.md#stride-and-pivot-transfer). Labelled kinematics, not a replacement for the physics gates.
 
# Study 01 — The cost of sharing a planted weight shift

**Related test:** [Study 02 · Can the character hold the pose?](studies/02-load/README.md) reuses both paths without retuning them and evaluates frozen-frame load feasibility separately.

**Protocol 1 · 2026-12-18.** This is a deliberately small counterexample generator, not a production controller. [Prior decision](NOVELTY.md) · [executable program](studies/01-sharing/study.mjs) · [scalar solver](studies/01-sharing/solver.mjs) · [independent oracle](tests/oracle.test.mjs) · [measurements](BENCHMARKS.md).

A tall figure with limited knee flexion needs to stay high above the front support. A shorter one may need to sink to keep its rear foot planted. Neither foot is allowed to slide, neither leg may stretch. Can they enact *one normalized pelvis track*? If not, how far must at least one of them deviate, even with perfect foresight? This is a question about a representation, not whether two people can move similarly.

## Locked experiment

Two seconds sampled at 60 Hz including both endpoints (121 samples). No stochastic integration or assets. Metres, seconds, +Y up, +X forward. The rear target is `(0,0,-0.10)`, front `(d,r,+0.10)`; the hips share their corresponding target's lateral position. Horizontal pelvis fraction `p(t) = 0.50 − 0.32 cos(πt)` shifts forward then back; pelvis X is `pd`. Hip height is `y = base + Lh`, leg length `L=a+b`, shared semantic channel `h` in leg lengths. Default `base=pr` (line between supports); ablate with `base=0` (rear support). This is an authoring choice: the rate cap applies to **h**, not world Y. The nominal program requests `h=0.90`, not a fixed world-space height.

| Synthetic rig | Thigh a (m) | Shin b (m) | Knee flexion (degrees, straight = 0) | Max normalized change/s |
|---|---:|---:|---:|---:|
| Short | .36 | .44 | 8–125 | .36 |
| Medium | .48 | .46 | 8–105 | .32 |
| Tall | .58 | .50 | 8–78 | .28 |

Those are synthetic stress settings, **not** population statistics. They vary reach and mobility together by design; the attribution controls below are mandatory. Source rate is .18/s. Default `d=.56`, `r=.12`. UI exploration: `d=.25… .85`, `r=0… .36`, `h=.68… .96`, thigh/shin `.30… .65`, max flexion `60…145°`, source rate `0… .24/s`. The UI range includes failure, not a promise of feasibility. The study treats the two feet as points, deliberately not as rigid soles.

## Derivation and constructive proof

For flexion θ, two links span `D²(θ)=a²+b²+2ab cos θ`. Let `n=D(θmax)` and `f=D(θmin)`. For a target at height z and horizontal distance q, the hip-above-target branch admits

```
z + sqrt(max(0,n²−q²)) ≤ y ≤ z + sqrt(f²−q²).
```

If `q>f` it is impossible even at zero vertical separation. Intersect both legs and convert to normalized `[lᵢₜ,uᵢₜ]`. Retain which leg produced each endpoint. Forward kinematics (FK) recomputes realized ankles from fixed-length segments on the forward-knee branch. Baselines clamp unreachable *distance*, not the output error. A red residual is a measured miss.

For time index t, require `lᵢₜ ≤ xᵢₜ ≤ uᵢₜ`, `|Δxᵢ| ≤ vᵢ` and `|Δs| ≤ v₀` per sample, with `0 ≤ v₀ ≤ minᵢ vᵢ`. The shared curve s is **free to change**. Minimize `ε = maxᵢₜ |xᵢₜ − sₜ|`. Separately report deviation of s from nominal. Small ε need not mean a faithful rendition. No regularizer, hidden foot release or retiming.

1. A v-limited path must lie between `L(t)=maxₐ(l(a)−v|a−t|)` and `U(t)=minᵦ(u(b)+v|b−t|)`. Both envelopes are v-Lipschitz. If `L>U` anywhere, the original lower and upper frames prove infeasibility. Otherwise clamping a constant between them constructs a path: min/max preserve a common Lipschitz bound. Do this for each rig with its own speed first. An impossible rig has **no finite family radius**.
2. Apply the same envelopes to `maxᵢ lᵢ` and `minᵢ uᵢ` at source speed v₀, producing A and B. Any radius ε implies `A−ε ≤ s ≤ B+ε`, so `ε ≥ max(0, maxₜ(A−B)/2)`. Equivalently a pair of raw constraints requires `2ε ≥ lᵢₐ − uⱼᵦ − v₀|a−b|`. At a positive maximum the two expressions agree: move to an endpoint on the shortest time interval between the two originating frames; the combined distance cannot increase. A witness names two rigs (possibly the same), legs and frames. It need not be unique.
3. At this lower bound, choose `s=clamp(nominal,A−ε,B+ε)` pointwise. It respects v₀ and is closest to the constant nominal at every sample among optimal sources. For rig i, clamp s into its individual `[Lᵢ,Uᵢ]`. Since `v₀≤vᵢ`, this respects the rig speed; `A≥Lᵢ` and `B≤Uᵢ` ensure distance at most ε. This is a matching upper bound, not an estimate. A rigid source with ε=0 is a **shared normalized curve**, not equal joint angles or zero editing.
4. Forward and backward sweeps propagate the cone extrema and the raw indices. Linear cost in rigs × samples; the viewer retains all poses. JS comparisons ignore gaps up to 1e−11 in normalized units; independent comparison tolerance 1e−8. This proof is real arithmetic on discrete samples, not interval-rounded machine certification. See [mathematical precedents](research/programs.md).

**Minimal worked case.** Two one-frame intervals `[.70,.76]` and `[.80,.87]` require ε≥.02. Choose s=.78 and realizations .76, .80. A single inverted interval `[.80,.76]` instead has no solution at *any* ε. This distinction is the point of the study.

### Stress test: did the solver just rewrite the animator's instruction?

It can. For constant nominal `c`, let `D = max(0, max A − c, c − min B)`. If the author requires `|sₜ−c| ≤ δ`, a necessary and sufficient adaptation allowance in this model is

```
ε(δ) = max(ε*, D − δ).
```

Necessity follows from the pair witness and the two edges of the author's band. For sufficiency intersect `[A−ε,B+ε]` with `[c−δ,c+δ]` at every sample. These intervals are nonempty by the formula, and their two bounding curves remain v₀-limited, so the same clamping construction applies. In particular with `δ=0` the individual optimum's worst nominal departure (`independentEdit`) is the locked-source radius D. The free solution has `sourceEdit = max(0,D−ε*)`. The table exposes **both** quantities. This is an analytical consequence of constant preference, not a result for arbitrary timing curves. It is possible to trade away the entire apparent benefit by forbidding source edits. Test that trade-off before arguing for adoption.

## Comparators and disconfirmation

- **Nominal + constrained two-link IK:** unmodified height, no stretch. Quantifies the visible miss.
- **Causal clamp:** choose the closest height allowed this frame after trying to move toward nominal at the rig rate. Prioritize contact over rate when they conflict. On an empty frame retain the previous height and expose the miss. Not a reproduction of any commercial solver.
- **Independent offline:** clamp nominal inside each rig's own closed bounds. This is a strong, anticipatory, closest-to-nominal per-rig comparator. Its best possible max deviation from *some* shared source for those fixed paths is computed with singleton bands. The proposed method may sacrifice nominal fidelity; it must not claim better contact than an exact independent solution.
- **Family minimax:** the construction above. Reject even if one bad rig spoils a whole batch. No partial score that drops that rig.
- **General graph oracle:** distinct variables for all x and s, two directed edges per absolute bound, one origin, feasibility by negative-cycle detection, bisection on ε. Ten hand cases and 180 seeded families of up to 4 × 7 samples, including inverted bounds, zero speed and temporally separated pins. Any false feasibility or mismatch >1e−8 blocks the result. Physical tests independently reconstruct link lengths, flexion and point constraints.

**Sweep.** Cartesian product `d ∈ {.32,.44,.56,.68,.80}`, `r ∈ {0,.06,.12,.18,.24,.30}`, both references. Repeat with all knee maxima 105° and with all lengths .48/.46 m (separate controls, rates unchanged). Record all 180 family rows, including impossible cases. These are designed stress tests, not independent samples from a population. Report zero/positive/impossible counts; compare fixed independent versus jointly optimized spread only on feasible rows. Check same conditions under alternate coordinate semantics. No significance claims. If no gain over the independent comparator, prefer its simpler authoring path unless a diagnostic actually helps users.

**Next independent question, not demonstrated:** for a blinded set of terrain/rig edits, compare time to repair with only endpoint errors vs. errors plus the witness. Freeze editable fields, enforce equal clip duration and fixed nominal-deviation budget, counterbalance order, include unseen anatomies, retain refusals and regressions. A failure to improve, or a stronger equivalent prior, ends the novelty claim. A new task family is required before generalization.
