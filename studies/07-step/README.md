# Study 07 · Can one step arrest the same push?

[Instrument](http://127.0.0.1:4181/studies/07-step/) · [Solver](study.mjs) · [Tests](../../tests/step.test.mjs) · [Sweep](../../benchmarks/step.mjs) · [No-step model](../04-recovery/README.md)

Apply one signed horizontal impulse to a stationary point mass. **Hold** is the actual sampled ankle controller from Study 04, not a passive pendulum. **Step** uses that same controller if the impulse is inside Study 04's continuous no-step bound. Otherwise it plans at most one support exchange. This trigger is a bound, not hindsight from the comparison run. A marginal no-step hold or a failure of sampled control inside the bound does not trigger a retry.

Default example: `J=+36 N·s`, `75 kg`, `h=.95 m`, `sole=.24 m`, `90 N·m`, `μ=.55`, response delay `.10 s`, swing `.30 s`, reach `.45 m`, gain `2`, `200 Hz`, `4 s`. The initial capture point already exceeds the old toe's torque-limited reach. Pressure on that foot can still slow divergence until the new foot lands at `.40 s`. Compare `impulse:12` (no step), `impulse:-36` (heel first), `reach:.05` (too far), `swing:.60` (too late), `mu:.01` (friction lost before response). These are synthetic inputs, not measured human parameters.

## State and admissible commands

World +x is toward the toe. The original ankle is at zero. With mass `m`, height `h`, `W=9.81m`, `ω=√(9.81/h)`, initial `x=0, v=J/m`, pressure centre `p` and active ankle `A`:

```text
ẍ = ω²(x−p)          Fz = W          Fx = W(x−p)/h
L = −min(sole/3, torque/W)          R = min(2sole/3, torque/W)
A+L ≤ p ≤ A+R         |x−p| ≤ a = μh          moment = W(p−A)
ξ = x+v/ω             η = x−v/ω
ξ′ = p+(ξ−p) exp(ωΔ)                η′ = p+(η−p) exp(−ωΔ)
```

This is exact constant-pressure propagation up to round-off, not frame interpolation. For one tick `Δ=1/rate`, intersect the translated mechanical interval with `[x−a,x+a]` and the interval centred at `x+tanh(ωΔ)v/ω` with half-width `a/cosh(ωΔ)`. The second interval enforces friction at the **other end** of the same command. Both suffice because `|x−p|` is convex on that arc. Never clip a reaction after integration. The reported peak friction demand includes both ends, including the old command immediately before exchange. Peak torque is local to the loaded ankle. Peak displacement is the largest sampled `|x|` in world coordinates.

## Planning at activation

1. During delay `D`, hold `p=0`. A slip before activation stops at `asinh(a mω/|J|)/ω`, even between ticks. Leaving the original capture interval does **not** by itself end the step trial.
2. Reflect into the direction of the push for planning: `q=sign(J)x`, `u=sign(J)v/ω`, outward edge `b=R` and rear extent `r=−L` for a forward push; swap these extents for a backward push. Preview the actual `swing` seconds of loaded old-foot arcs, each at the most outward admissible pressure. The airborne foot has no effect on those dynamics. When the edge can be held throughout, the independent check is `ξ_out(T)=b+(|J|exp(ωD)/(mω)−b)exp(ω·swing)`, `T=D+swing`.
3. Find the minimum **continuous braking distance** to an outward pressure limit. At remaining distance `d`, maximum opposing acceleration is `ω² min(d,a)`. Integrating and inverting gives `d_min=u` for `u≤a`, otherwise `d_min=(u²+a²)/(2a)`. Thus ankle travel must be at least `B=max(0,q+d_min−b)`. For a new pressure to lie in the cone at touchdown its ankle must also be at most `q+a+r`. Project `q+u` onto `[B,min(reach,q+a+r)]`. With ample friction this targets the predicted capture point itself; a shorter step can work by using the new foot's pressure range. `required` is signed `B` at predicted touchdown, **not** a sufficient sampled recovery distance. Compare with `B` at activation to distinguish distance from timing.
4. Commit only feasible previews. For normalized swing time `s`, a massless unloaded foot travels `target·s²(3−2s)` horizontally with `0.06·16s²(1−s)²` metres of clearance. Both endpoint velocities vanish. Until touchdown **only** the old foot bears weight. At `T` transfer all normal load to the landing ankle and discard the old support. Neither `x` nor `v` changes instantaneously. From there project `A+(1+gain)(ξ−A)` into each new admissible pressure interval. The sampled controller, finite observation window and choice of preview policy can still prevent recovery. No optimization over alternative swing timings or pressure histories is claimed.

`rate`, `delay`, `duration` and all common parameters obey [Study 04](../04-recovery/study.mjs). `swing` is `.05…1 s` in whole control ticks; `reach` is `0…1 m` measured ankle to ankle. Touchdown must precede the horizon. The two policy traces share the same initial state and clock, not necessarily the same termination time.

## Reading a trace

`step.maxLanding` is the signed upper distance permitted by both reach and pressure at touchdown. It is null without a complete preview. A value smaller in magnitude than `required` means that no ankle in this direction meets both necessary tests.

`run(settings={})` returns `{options,model,bound,hold,step}`. `bound` is for **no stepping**. `hold` is Study 04's feedback trace. `step.samples` additionally contain `ankle`, `phase` (`fixed`, `swing`, `stance`), and airborne `swing:{x,z}` or `null`. `cop` is a world position for the next interval; the horizon sample repeats the last pressure, a failure sample has `cop:null`. `liftoff`, `target` and `landing:{t,x}` are null without a committed step.

- **Recovered** requires a prior excursion, then a final uninterrupted sampled interval of at least `.50 s` with `|x−A|≤.01 m` and `|v|≤.02 m/s`. A stepped trial cannot start its dwell before touchdown. `recoveryTime` is the start of that suffix. A contact, capture at an edge, or rest without an excursion is not by itself a recovery. **Hold** is reaching the horizon without that return or a failure.
- **Fail** reasons: `friction` for loss during delay, no admissible held arc, or incompatible touchdown friction and braking; `reach` if even the activation distance exceeds reach; `late` if only the predicted touchdown distance exceeds reach; `capture` for escape from the final pressure interval by `ξ` (analytic crossing under the held command). A rejected preview stops at the **decision** time `D`, not at a fictitious later impact. First check whether the old support can last, then travel limits, then touchdown friction. `required` is null without a complete preview. Constraint comparisons use `10⁻¹² m` slack; at a marginal edge tie the command may use `p=ξ` within this tolerance to avoid exponential amplification of round-off. There is no body-state reset.

## Repeat

```sh
node --test tests/step.test.mjs
node benchmarks/step.mjs
node benchmarks/step.mjs --csv
node --input-type=module -e "import {run} from './studies/07-step/study.mjs'; const {hold,step}=run(); console.log(hold.reason,step.landing,step.status,step.recoveryTime)"
```

The sweep pairs signed impulses `−60…+60 N·s` by `2` within the reference and one-factor variants. `holdRecovered` counts no-step successes, `stepRecovered` all returns under the optional-step policy, `rescued` returns missed by the comparator, `landed` actual exchanges. The remaining outcome columns partition non-returns of the optional-step policy. CSV emits one pair per row. The cases are deterministic stress probes, not a statistical sample.

## Prior work and scope

[Pratt, Carff, Drakunov & Goswami, *Capture Point: A Step toward Humanoid Push Recovery*, Humanoids 2006, §§III, V.C and V.G](https://www.cs.cmu.edu/~cga/legs/Pratt_Goswami_Humanoids2006.pdf) motivate the capture strategy, orbital solution and friction check. [Koolen et al., *Capturability-based analysis and control of legged locomotion, Part 1*, 2012](https://doi.org/10.1177/0278364912452673) provide the limited-step capturability context. The distance test here inverts Study 04's braking inequality. This is a reduced-order experiment, **not** the articulated body from Study 05. No flywheel, lateral instability, leg inertia, finite load-transfer profile, impact loss, swing actuator limits, joint workspace beyond ankle travel, terrain, double support, slip dynamics, fall prediction or second step. Exact integration of a point mass does not certify realizability by a person or character rig.
