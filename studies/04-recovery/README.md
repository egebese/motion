# Study 04 · How late can a balance response start?

[Instrument](http://127.0.0.1:4181/studies/04-recovery/) · [Late response](http://127.0.0.1:4181/studies/04-recovery/?example=late) · [Solver](study.mjs) · [Tests](../../tests/recovery.test.mjs) · [Sweep](../../benchmarks/recovery.mjs)

From rest above the ankle, give the same point mass the same horizontal impulse. Compare **A** (pressure centre fixed at the ankle) with **B** (same until a delay expires, then sampled feedback). The question is whether B returns to the starting neighbourhood before the deadline, not just whether contact is possible right now. This is a separate synthetic flat-ground experiment, **not** a dynamic repair or replay of Studies 01–03. No stepping, angular momentum, distributed masses, leg constraints, contact transitions, torque slew, slip dynamics or fall prediction.

## Model and integration

Metres, seconds, kilograms; +x towards the toe, ankle at 0. Constant height `h`, `ω=√(9.81/h)`, weight `W=9.81m`. A signed external impulse `J` through the mass at time zero sets `x=0, v=J/m`; it is not a continuous force or a ground impulse. A massless telescoping support imposes

```text
ẍ = ω²(x−p)      horizontal reaction = W(x−p)/h      normal = W
p ∈ [−sole/3, 2sole/3] ∩ [−torque/W, torque/W] = [L,R]
|x−p| ≤ μh = a
```

`p` is the ground centre of pressure (CoP), `Wp` the external moment about the ankle. With `ξ=x+v/ω`, `η=x−v/ω`, a **constant** `p` over `Δ=1/rate` gives `ξ′=p+(ξ−p)exp(ωΔ)`, `η′=p+(η−p)exp(−ωΔ)`. This is exact flow up to round-off, not Euler integration. Changing the rate changes the **controller**. At a feedback tick choose the nearest feasible CoP to `(1+gain)ξ`, so the unclipped multiplier of ξ is `1−gain·(exp(ωΔ)−1)`.

Intersect `[L,R]` with `[x−a,x+a]` and the interval centred on `x+tanh(ωΔ)v/ω` with half-width `a/cosh(ωΔ)`. The latter enforces friction just before the next update. These two endpoint tests suffice: `|x−p|` is convex on the arc (nonnegative second derivative away from zero, upward kink at zero). An empty intersection rejects the **whole command interval at its start**; it need not rule out a faster controller. A fixed CoP never moves to rescue contact. Its first friction exit satisfies `|J|sinh(ωt)/(mω)=a`.

## Bound versus outcome

If `ξ` escapes `[L,R]`, even the nearest edge cannot halt its outward growth. Without friction limits the zero-delay forward impulse bound is `mωR`. For either direction let `b` be the positive distance to the relevant edge, `u=|J|/(mω)`, `D` the delay. At activation the outward displacement is `q=u sinh(ωD)` and speed `v=ωu cosh(ωD)`. Require `q≤a` throughout the fixed phase and `d=b−q≥0`. Maximum continuous braking is `ω² min(a,d)`; integrate over the remaining distance to get

```text
v² ≤ ω² r(2d−r),     r = min(a,d).
```

Invert this monotone condition on `[0,b exp(−ωD)]` in `u` (52 bisections if friction binds). The green range is this **continuous capture bound after the delay**, not a guarantee of sampled recovery. At equality the limiting trajectory can stop asymptotically at an edge instead of returning to zero. The test does not truncate a trajectory merely because its impulse exceeds that bound.

- **fail:** first `capture` (ξ exits the effective support; analytic crossing or already outside at zero) or `friction` (fixed-phase exit or no feasible held command). The terminal event has `cop:null`; there are no post-event samples. Numerical comparisons use `1e−12` m slack and snap activation ξ to an edge only within four relative machine epsilons.
- **recovered:** after at least one sample outside, both `|x|≤1 cm` and `|v|≤2 cm/s` at every sample of a final uninterrupted interval of at least 0.50 s. Report the first tick of that interval, not the confirmation time. This finite, sampled endpoint is not a stability proof.
- **hold:** no stop by the horizon but no such return, including undisturbed rest. Peak displacement is over recorded states; peak friction demand includes both ends of each held arc.

## Repeat

```sh
npm start
# separate shell at repository root
node --test tests/recovery.test.mjs
node benchmarks/recovery.mjs
node benchmarks/recovery.mjs --csv
node --input-type=module -e "import {run} from './studies/04-recovery/study.mjs'; const {bound,feedback}=run({delay:.2}); console.log(bound,feedback.status,feedback.failureTime)"
```

Default: `75 kg, h=.95 m, sole=.24 m, 90 N·m, μ=.55, J=+18 N·s, D=.10 s, gain=2, 200 Hz, 4 s`. Compare `D=.20 s`. Click **İtkiyi uygula** to replay; event times jump to the first display tick at or after the event. The plot's gold line marks activation; crosses mark stops, a circle marks recovery. Both lower rulers enlarge the same horizontal interval. The impulse slider changes the initial condition, never adds a second impulse. **JSON** edits data only and downloads JSON or an editable Node module for the repository root. Delay and duration must span whole control ticks; changing rate in the viewer rounds them to the new grid.

The headless grid sweeps −48…+48 N·s by 2, paired within the reference and each one-factor variant listed in the [benchmark](../../benchmarks/recovery.mjs). `insideFeedbackBound` describes B's envelope for the pair, not A's outcome. Counts include the zero control; medians exclude non-recoveries. These are deterministic stress cases, not independent trials or measured human parameters.

**Prior work:** [Pratt, Carff, Drakunov & Goswami, *Capture Point: A Step toward Humanoid Push Recovery*, Humanoids 2006, §V.C, Eqs. 7–10 and §V.G](https://www.cs.cmu.edu/~cga/legs/Pratt_Goswami_Humanoids2006.pdf) · [Koolen et al., *Capturability-based analysis and control of legged locomotion, Part 1*, 2012](https://journals.sagepub.com/doi/abs/10.1177/0278364912452673). Independent implementation of the point-mass case; no flywheel, biped simulation, source or assets from these works.
