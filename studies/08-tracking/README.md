# Study 08 · Can a rejected inverse plan still track?

[Instrument](http://127.0.0.1:4181/studies/08-tracking/) · [Entry point](study.mjs) · [Projection](projection.mjs) · [Overload policy and counterexamples](overload.md) · [Tests](../../tests/tracking.test.mjs) · [Paired records](../../benchmarks/tracking.csv)

**Hypothesis.** An exact nominal inverse witness is not necessary for a forward controller to remain within a finite tracking tolerance. This is a different question from whether every pose admits a static hold, or whether the exact 60 Hz trajectory satisfies discrete Newton–Euler equations. Nothing here changes the answers of [03](../03-repair/README.md), [05](../05-forward/README.md) or [06](../06-guard/README.md). A failure of this search is not an impossibility proof.

## Reproduce

From the repository root with the pinned dependencies installed:

```sh
node --test tests/{tracking,overload}.test.mjs
node benchmarks/tracking.mjs
node benchmarks/tracking.mjs --csv > tracking-replay.csv
node benchmarks/tracking-transfer.mjs --csv > first-transfer-replay.csv
node benchmarks/tracking-transfer.mjs --replicate --csv > replica-replay.csv
node --input-type=module <<'JS'
import {run} from './studies/08-tracking/study.mjs';
import {auditTracking} from './workflows/audit-forward.mjs';
const p={objective:'motion',rig:2,strength:1};
const r=await run(p,{kick:0,substeps:16});
if (r.reason) console.log(r.reason,r.diagnosis);
else console.log(r.previousReason,r.proposal,r.guarded.metrics,auditTracking(r));
JS
```

The [same generator](../../benchmarks/guard-cases.mjs) feeds 06 and 08. The runner matches every row against the archived [06 table](../../benchmarks/guard.csv), including old refusal codes. An empty verdict means **not simulated**. `previousReason` is never overwritten by the new result. `guarded.metrics.strictPass` is a binary outcome only for actual simulation. The table keeps actual failures even when a dry run already failed. No duplicated motion across numerical rates constitutes independent evidence. These fixtures informed the settings; do not treat them as blind validation.

## What the planner can change

1. An existing executable reference stays fixed. If the planned front knee and ankle are both near their limits over a sustained interval, try a [proactive lean and load transfer](overload.md) in a disturbance-free rollout. Otherwise or if it fails, run the 06 selection unchanged. The high-load setting trades some quiet accuracy for forward margin.
2. For a refusal, require the original body family and selected `mode` to admit the planted reference. No switching to independent bodies. A missing shared solution is reported as `unavailable`. Start with 03's trajectory, if available. A new height proposal is allowed only for a previously refused request, and only within the program's existing normalized height budget around the selected 01 curve. Intersect the two-link and ankle intervals with that box, close them under the selected rig's speed, then minimize squared second differences plus attachment to the upper envelope (`2e-5`, then `1e-4`, in [fit](../03-repair/curve.mjs) units). On the slider anatomy only, also fit a new rail curve around zero using the [affine moving contact inequalities](../03-repair/acceleration.mjs), up to eight passes, 96% torque, 176 mm travel, 0.72 m/s speed and 4.7 m/s² acceleration for planning. Stencils spanning a mass change contribute no rail cut. `proposal.attachment=0` means the old trajectory, not a new curve. Empty ankle or support search is reported, not converted to a pass.
3. For each curve try a command offset `u` along the horizontal and pitch `θ=−ku`: `(k, |u|max)=(3.5 rad/m, 22 mm)`, `(6 rad/m, 13 mm)`, then no offset. Use 0.20 m/s and 3 m/s² bounds and a zero start. Restrict horizontal reach by the outer leg circles. These are **motor proposals** only. Reconstruct both IK chains, subtract the trunk rotation from relative hip angles, and add position and velocity error terms to the motor inputs. Do not apply a root force, project a simulated foot or replace the scored joint targets with these commands.
4. For a finite sole try the 06 posture reserve then the limiter alone. With a point contact use the limiter. Pick the first strictly passing **zero-disturbance** preview in that order. If none pass, retain the first attempt for measurement. Stop exploring further curves under a continuous static friction deficit. Only then run the unknown perturbation; when the actual request has no perturbation reuse the same trajectory. The number of previews is recorded. This is offline planning with online feedback, not a bounded-cost real-time planner.

**Ablation.** `compare()` additionally evaluates the selected reference, same posture policy, same disturbance, same start, without the fitted horizontal offset or its associated pitch. If the planned offset is identically zero the two arms are identical. This comparison (`neutralPass`) isolates the contribution of the motor adjustment **conditional on the selected curve**; it is not an independent search for the best unadjusted plan. At 32 cm stance, zero rise, short slider, strength 1 and point feet, the unshifted arm slips 14.72 mm and loses load for 160.42 ms. The adjusted arm slips 0.90 mm with 1.04 ms loss. At 56 cm stance and 12 cm rise on the same body, the new rail curve alone suffices: the offset is zero. [Regression tests](../../tests/tracking.test.mjs).

## Constructing the motor proposal

At each interior sample use the existing two-rod momentum calculation and rotate each upper-body COM about the hip. For displacement `(dx,dy)` of that COM from its upright position, add `m D²(dx,dy)` to the required force. The required moment adds the displaced arm crossed with that extra force, `m[dx(g+a_y)−dy a_x]` and spin inertia times angular acceleration, plus the change in the prescribed push lever arm. Here `D²` is the centered second difference at 60 Hz. This is approximate: the motor armatures, pads, mounting block and contact compliance are resolved by the forward plant, not fully by the proposal.

Perturb both neighboring offsets by 10 μm. The centered acceleration changes by `2·10⁻⁵·60²` m/s² while centered velocity is unchanged. Use this directional finite difference for the force and moment inequalities; use `0.85 + 0.7·0.27 k` as an approximate position sensitivity. The pressure projection eliminates rear normal, shear and the contact moment from the local constraints. A violated face gives a cut `a u_t + b D²u_t ≤ c`. Fit a smooth curve with soft cuts for at most six passes. Ask for extra headroom (94% friction coefficient, 97% sole extent, 97.5% torque, 4% minimum normal share) **only in this planning approximation**. Exact constraints, bodies and loads run in MuJoCo.

If the final command still has no inverse witness, try the nearest feasible horizontal acceleration correction in ±12 m/s² with a nominal torso lever arm. Failing that, request gravity compensation. These approximations are counted in `proposal.projected`; they are not substituted into the physics, and they do not prove that the rendered motion follows the program. Motors still clip at 140/115/90 N·m times strength, and 450 N for the optional rail. Real reactions determine motion. See [the projection code](projection.mjs), [contact geometry](../02-load/statics.mjs) and [inverse-motion constraints](../03-repair/acceleration.mjs).

## Physical scope and audit

- Two seconds, 121 display samples, 480/960/1920 Hz physics. Every physics tick: hip ≤30 mm, horizontal ankle displacement ≤10 mm, penetration ≤3 mm, pitch ≤5°, joint error ≤10°, limit excess ≤1°, slider error ≤10 mm. Continuous loss of the 2% load share ≤10 ms. Strict also requires actual slider travel ≤180 mm, speed ≤0.75 m/s and acceleration ≤5 m/s². No stable dwell or stepped recovery in this task.
- `sole=0` uses one sphere per foot, not two coincident spheres. At a payload change keep all generalized coordinates and velocities and switch to identical topology with the new inertial parameters. Matter arrives/leaves **co-moving at the attachment**. This is not a catch, throw or collision model. Record `Δm · v_attachment` and integrate gravity at the active mass. Reset only the one-interval disturbance estimator when the COM definition changes. The momentum residual compares `M_f v_f − M_i v_i` against transfer, gravity, contact, authored push and kick impulses. A final-sample attachment affects momentum but contributes no additional time interval.
- The [audit](../../workflows/audit-forward.mjs) independently recomputes reference budget and slew, landmark distances, foot gaps, timing, motor caps, strict decisions, signed rail integration, mass schedule and impulse arithmetic. It does not infer a full high-rate force trace from sparse display samples. Replaying a recorded failed simulation is not an accepted asset.
- Related work: [Coros et al., 2010](https://www.cs.ubc.ca/~van/papers/2010-TOG-gbwc/paper.pdf), [Schuller et al., 2021](https://elib.dlr.de/144076/3/RAL_Schuller2021.pdf), [ankle, hip and stepping predictive control](https://arxiv.org/abs/2307.13243), [MuJoCo computation](https://mujoco.readthedocs.io/en/stable/computation/index.html). This is an evaluated engineering combination, not a priority claim for virtual forces, momentum control, model prediction or IK.
