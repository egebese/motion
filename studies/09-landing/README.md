# Study 09 · Can a torque-driven foot catch a push?

[Instrument](http://127.0.0.1:4181/studies/09-landing/) · [Experiment](study.mjs) · [Controller](controller.mjs) · [Tests](../../tests/landing.test.mjs) · [Sweep](../../benchmarks/landing.mjs)

**A different task from Study 06.** Start standing, on level plates, ankles side by side at x = 0. No authored trajectory, rail, cargo or planned push. Apply a signed horizontal force to the torso from 0.50 to 0.60 s. Can one foot move the support while the other stays put, then both carry a stationary body? The comparator uses exactly the same active balance law without permission to lift. Neither policy sees the schedule or the other outcome. This is not a rerun or repair of a missed moving reference.

## Reproduce

From the repository root with the pinned MuJoCo dependency installed:

```sh
node --test tests/landing.test.mjs
node benchmarks/landing.mjs
node benchmarks/landing.mjs --csv > landing-replay.csv
node --input-type=module <<'JS'
import {run} from './studies/09-landing/study.mjs';
const {hold,step}=await run({kick:120,substeps:16,sole:.12});
console.log(hold.metrics,step.metrics,step.impulse);
JS
```

`kick` is in [−300,300] N. The default +120 N produces +12 N·s. The default sole is the **half-length 12 cm** condition of Study 02; use `sole:.24` for the original length. `substeps:8,16,32` select 480, 960 or 1,920 Hz control and integration. The 3 s horizon is sampled at 60 Hz for display. A hard failure ends the trace at its measured physics tick, including an off-grid last sample. No future trajectory is drawn or counted.

At +120 N, 12 cm, 960 Hz, the fixed-foot controller rolls out of its base and crosses the planted displacement limit at 2.050 s. With a step allowed, the foot lands about **170 mm** forward. At +120 N with 24 cm soles the body can balance without stepping. The narrower foot matters. These examples were used during calibration. An earlier fixed 17 cm, 320 ms swing lost old-foot support after landing at +300 N; at −300 N the stance knee saturated before landing. The current policy uses the measured force and predicted knee demand, not a changed gate.

## Mechanics and feedback

Use [Study 05's actual plant and pose readback](../05-forward/model.mjs), rigid medium legs (0.48/0.46 m), 75 kg plus two 50 g feet, μ = 0.55, ankle range ±60°, knee flexion 8–105°. Solve the initial negative-knee IK branch for hip `(0.01,0.91)` m and horizontal feet once, at rest. The unactuated root has two translations and pitch. The [external load](../05-forward/drive.mjs) alone contributes `[F,0,−.36 F cos(pitch)]` to those coordinates. Only six relative hinge torques are commanded; hard caps from [Study 02](../02-load/statics.mjs) are 140/115/90 N·m per hip/knee/ankle. No foot constraints, root servo, velocity assignment, stance reset, or contact-force injection. MuJoCo computes the reactions and moves the system.

1. `mj_step1` supplies the current pose, velocities, mass matrix and bias. Estimate the **previous** external force as `mass × Δv_COM,x / dt − previous plate shear`, ignoring residuals ≤1 N. Integrate that estimate. If allowed, commit once when its magnitude exceeds 4.875 N·s and the magnitude of `x_COM − x_initial + v_COM,x / 3` exceeds `5 sole / 24`. This capture-like signal chooses direction. It is not a proof of no-step impossibility. At commitment, freeze `s = clamp((|estimate| − 150)/150, 0, 1)`, target distance `0.17 + 0.08s` m and duration `0.32 − 0.065s` seconds. These gains were calibrated on rectangular pulses; arbitrary pulse shapes are not validated.
2. Request critically damped accelerations for hip translation (gains 25/10 horizontally and 625/50 vertically) and pitch (900/60). The horizontal reference shifts by 45% of the committed target. Request stationary stance ankles. For the front ankle during swing, track a quintic horizontal path and 4 cm quartic arch `16 u²(1−u)²`, with acceleration feedforward and position/velocity feedback. The vertical command seeks contact up to 0.6 mm below the plane; actual penetration is measured. The command ends on **measured contact**, not a timer. No path sample is copied to the body.
3. Solve `J q̈ = a − J̇ q̇` for each leg, using the current rod orientations and velocities. With the other tasks fixed, the required generalized wrench `w = M q̈ + bias − estimated external load` is affine in hip horizontal acceleration. Evaluate `mj_mulM` for two accelerations one unit apart, without advancing the state. The ground moment about the origin is `L(w) = w₂ + x_hip w₁ − y_hip w₀`. Clamp the nominal pressure coordinate `L(w)/w₁` to the intended stance interval, then solve the scalar linear equation `L(w) = p w₁` for the acceleration correction. This is an inverse-dynamics **proposal**, not a guaranteed feasible solution.
4. Initial load split is equal. During swing only the rear leg is assigned support. After first impact the available front share ramps from 4% to 94% over about 35 ms. Use a common local pressure offset with a 92% heel / 95% toe range and a forward moment reserve. Subtract the allocated `Jᵀ f` at each motor, clip the torque, install the real disturbance, then call `mj_step2`. Only the next decision sees the resulting contact. Neither planned load shares nor planned pressure substitute for observed forces. The terminal state uses a forward solve without another interval. The impulse ledger integrates only intervals ending within the trace; the last sample supplies the endpoint velocity.

In single support the stance knee demand is `w₄ + x_knee w₁ − L(w) − y_knee w₀`. Because this too is affine, if the proposed extension exceeds 112 N·m, solve for that limit and recompute the pressure from the resulting wrench. This leaves 3 N·m before the physical torque cap. The pressure request can then exceed the footprint; it is **not** imposed on the simulator. The same measured gates still apply.

## What counts

All gates run on the **physics clock**. Positions use metres, velocities m/s, times seconds except named `Mm` and `Ms` quantities. The first hard failure is retained, including in the CSV; an attempted step cannot revert to the other policy.

- At most 10 mm horizontal displacement of the ankle and either pad centre while planted, relative to the starting or newly measured landing placement. This includes rolling, not just frictional slip. Separately integrate the original stance's absolute tangential material velocity at plate height, `|v_ankle,x + ω_foot y_ankle|`, while loaded; this path must also stay within 10 mm. Maximum pad penetration 3 mm, pitch 5°, knee/ankle range excess 1°, applied torque utilization ≤1. Saturation is exposed, not extra authority.
- Except at the initial contact instant, the original stance must carry at least 2% of the greater of body weight and total measured normal, with ≤10 ms continuous loss. The same applies to the other foot before the decision and from touchdown. Actual unloading requires **zero** front normal; liftoff additionally requires positive clearance of **both** pad spheres. At least 100 ms between first and last continuously separated samples with peak minimum gap ≥20 mm. First positive new reaction with a pad at or below plate height fixes touchdown. Actual ankle travel must be ≥80 mm in the committed direction and ankle speed ≤0.25 m/s. No credit for a commanded lift, a skid, a brief hop or a second try.
- Require an observed post-onset horizontal excursion beyond 1 cm or 2 cm/s **before** the step decision. A quiet trial inside tolerance is a `hold`, never a recovery. Require a final uninterrupted ≥500 ms of loaded double support after landing (or in the original stance): horizontal CoM within 1 cm of initial CoM plus 45% of measured signed placement, full planar CoM speed and both ankle speeds ≤2 cm/s, and each pitch/hinge speed ≤0.1 rad/s. `recoveryTime` starts this suffix. This is return to a stable shifted stance, not to the original ankle or a motion clip.

`run()` returns `{options,rig,fps,engine,hold,step}`. Both trials expose `frames`, `metrics`, `target` and `impulse`. `status` is `hold`, `recovered` or `fail`; `pass` alone includes quiet holds. Frame `pose`, `com`, `comVelocity`, `normal`, `gapMm`, `torques` and `kickN` describe the same pre-integration state and solve. Distinguish the requested `target` from `metrics.landing.x`. The independent vertical check compares summed touch normals against root constraint reaction; `residualNs` checks the vector difference between CoM momentum change and gravity, plate and disturbance impulses. Finite-step integration is not exact.

The sweep pairs 21 signed forces from −300 to +300 N by 30 at each sole length and rate. Report all 126 pairs, including six quiet controls. `stepRecovered` includes successful no-step decisions; `recoveredAfterStep` requires actual landing. `rescued` and `regressed` compare against the paired active hold. CSV fields use ten significant digits for storage only. Rate variants are correlated and the fixtures were inspected during development, not held out.

## Prior work and scope

[Pratt et al., *Capture Point: A Step toward Humanoid Push Recovery* (2006)](https://www.cs.cmu.edu/~cga/legs/Pratt_Goswami_Humanoids2006.pdf) motivate the displacement/velocity signal and distinguish simplified capture regions from articulated systems. [Coros, Beaudoin & van de Panne, *Generalized Biped Walking Control* (2010)](https://www.cs.ubc.ca/~van/papers/2010-TOG-gbwc/paper.pdf) combine pendulum-guided stepping and Jacobian-transpose actuation. See also [Study 07’s analytic comparison](../07-step/README.md), [MuJoCo dynamics](https://mujoco.readthedocs.io/en/stable/computation/index.html) and the [control survey](../../research/physics.md). This is a deterministic planar experiment with ideal state sensing, a single swing option, soft foot contacts and no lateral balance, fatigue, upper-body collisions, motor speed/power limits or terrain changes. It does not show general catchability, get-up, style preservation or task resumption.
