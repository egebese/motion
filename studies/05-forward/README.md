# Study 05 · Can the body actually follow a feasible plan?

[Open the instrument](http://127.0.0.1:4181/studies/05-forward/) · [Simulation](study.mjs) · [Plant](model.mjs) · [Controller](drive.mjs) · [Tracking reserve](reserve.mjs) · [Independent trace checks](../../workflows/audit-forward.mjs) · [Measurements](../../BENCHMARKS.md#forward-tracking)

[Study 03](../03-repair/README.md) asks whether some force split exists at every tested instant. It neither generates those contact forces nor proves a stable controller can produce them. Here a floating planar articulated model runs for 2 seconds in MuJoCo, starting once from the first approved pose. We score its actual state against the original unperturbed request, including after failure. The camera, playback speed and worker scheduling never set the integration step.

## Minimal experiment

From the repository root, after `npm ci --ignore-scripts`:

```sh
node --input-type=module <<'JS'
import {run} from './studies/05-forward/study.mjs';
import {auditForward} from './workflows/audit-forward.mjs';
for (const kick of [0, -30, 30]) {
  const r = await run({objective:'carriage'}, {substeps:16,kick});
  if (r.reason) throw new Error(r.reason);
  console.log(kick, r.engine, auditForward(r));
  for (const k of ['baseline','direct','feedback']) console.log(k, r[k].metrics);
}
JS
```

`run(program,experiment)` accepts a Study 03 program (default objective `carriage`) with separate disturbance and integration settings. Try `{objective:'motion',rig:0,strength:1}` for the rigid control. One request, one reference: no substitution if it fails. An unavailable source, a static refusal, a partial or unscored dynamic result is not an executable reference. A zero-length sole has no finite two-pad model; handoff of a changing payload has no declared velocity or impulse law. Return `point` or `payloadChange` instead of silently assigning either. Constant attached mass, including a full-duration event, is supported. A fixed horizontal push is held over each `[t,t+1)` interval; sample 120 has no subsequent interval.

## Plant and initialization

- SI, +Y up, +X travel, sagittal hinges about +Z. Unactuated root slides in X and Y and rotates. Two thigh/shank chains and two ankle hinges, plus a bounded horizontal prismatic joint on the carriage body. No root PD, foot pins, post-step IK, prescribed support forces, resets or correction impulses. The physical initial state is the same for all drives. Differentiate the first three hip and rail samples one-sided. Solve the two-by-two ankle velocity Jacobian for each thigh/shin pair, and cancel absolute foot rotation. This prevents a fictitious initial kick from inconsistent angular velocities.
- Gravity 9.81 m/s². Same leg lengths, knee and ankle ranges, friction and mass fractions as the planner. Rod axial-plane inertia `m L²/12`; the non-rotating planner torso becomes a rotating .58 × .22 m rectangle. Cargo is a rigid .18 m square attached at its declared offset. Added masses: 50 g per physical foot and 100 g mounting block for the slider only. Reflected motor inertia 0.08, 0.06 and 0.045 kg·m² at hip, knee and ankle. The two spherical pads per foot have radius 12 mm, centered that high over local heel `−sole/3` and toe `+2 sole/3`. Each foot collides only with its own horizontal plane. The drawing is not a collider: other body segments can cross the planes during a fall. No 3D balance, self-contact, passive safety stop for the torso or stand-up policy.
- MuJoCo 4.2.0 single-thread WASM, `implicitfast`, Newton, elliptic friction, `impratio=50`, `solref=.0045 1`, `solimp=.995 .999 .001`. This stiffens the tangential response, not the friction coefficient. Simulated contacts and joint limits are compliant, so penetration and limit excess must be measured. Engine-imposed friction regularization is not exact Coulomb sticking. Step `1/(60s)` seconds for `s ∈ {8,16,32}`; default `s=16` (960 Hz). No randomization, video input, training or remote service.

## Control comparison

Use cubic Hermite joint angle and velocity targets from the same 60 Hz trajectory. Solve **once** for the control schedule with preview. Local torque feedback is causal, not the upstream planner. Clip each command after summation; no target or gain changes in response to a failed test.

| Arm | Applied command |
|---|---|
| `baseline` | Joint `Kp(q*−q)+Kd(v*−v)` only. |
| `direct` | Same PD plus linearly interpolated inverse-dynamics torques from the planned contact witness. Use the opposite sign on the distal motor. Endpoint feedforward holds the nearest interior command, not a claim that the endpoints passed the prior inverse test. |
| `feedback` | Add causal contact feedback to the inverse and motor drive. On carriage only, also allow an offline rail reserve. No rail term on a rigid body. Neither technique changes the scoring target. |

`Kp=(1440,1140,450)` N·m/rad and `Kd=(66.5,45.5,10.5)` N·m·s/rad. Absolute caps `(140,115,90) × strength` N·m. Slider gains 12000 N/m and 600 N·s/m, cap 450 N. Rail feedforward is `(0.7 mass + cargo) (x + u)'' − push`. Motor saturation is reported, not automatically a failure. The rail reference has speed and acceleration limits in Study 03; those are not velocity clamps on the freely integrated plant.

**Pressure feedback.** From the previous solved reactions, let `e = max(0, .05 − rearShare) − max(0, .05 − frontShare)`. Ignore the initial instant. Use zero error when both feet are unloaded. Smooth `0.8 M g e` with a first-order filter of update weight `1 − .75^(960/hz)`; `M` includes the feet and any payload. Interpret the result `F` as an internal vertical load pair `(+F,−F)` about `x₀=.75d` if positive or `.25d` otherwise. At each motor of the corresponding leg add `±F(x_joint−x₀)` to the command using the current 60 Hz reference lever. The ideal pair has zero net force and moment. These are **motor torques**, not external forces imposed by the controller. Saturation, soft contact and deviation from the reference can all spoil the intended redistribution. `transferN` is the magnitude of the peak internal request, not the measured ground reaction. The nominal direct arm is unchanged.

**Reserve hypothesis.** A plan minimizing movement may put the commanded contact split exactly at the friction cone, minimum load or torque limit. A tiny response error can then destroy a hold. For the same legs, seek a rail command within ±7 mm of the original reference using Study 03's affine contact cuts and banded fit, with 94% of the requested friction, 98% of the motor strength and sole width and a 3.4% per-foot normal target. These are *planning* margins, not stricter acceptance thresholds. Recheck candidates with the original constraints. A rejected proposal is not used. If used, adjust the rail target and velocity command and recompute feedforward at that target. The scored reference, disturbance, start and actual plant do not change. `reserveMm` reports peak command bias. A pass cannot be bought by scoring against the modified curve.

Start the internal position target at the common rail position (within 10⁻¹⁰ m) to avoid an initial proportional error. Use at most six separation passes, attachment `0.007` in the scaled curvature objective. Verify the proposed sampled position (±.18 m), velocity (≤.75 m/s) and acceleration (≤5 m/s²) and the original static and moving constraints. The tighter margins are objectives, not a feasibility certificate. Separately log maximum `|u|`, `|u'|` and `|Δu'| / Δt` at the physics step on the **executed** trajectory. Also compute the maximum 60 Hz centered second difference of the observed slider (`railSampleAccelMps2`), directly comparable to Study 03. These diagnostics are not new acceptance criteria.

**Disturbance.** The planned push and an unannounced signed force `kick ∈ [−300,300]` N act at the actual upper body site .36 m above the hip along the torso, translating with the rail. The kick lasts `[.75,.85)` s, impulse `kick/10` N·s. With torso pitch `θ`, `x_site=x+u cos θ−.36 sin θ`. The only nonzero external generalized force terms are `F` on X, `−F(.36 cos θ + u sin θ)` on pitch and `F cos θ` on the slider if present. No kick preview enters feedforward. Compare opposite kicks up to their common onset to test this.

## Scoring and falsification

Measure every integration tick including the terminal state, not just 121 output frames. A pass is conjunctive: Euclidean hip error ≤30 mm; maximum absolute horizontal ankle displacement from its target ≤10 mm; pad penetration ≤3 mm; torso tilt ≤5°; worst relative motor-angle tracking error ≤10°; knee/ankle range excess ≤1°; rail displacement error ≤10 mm. A foot with <2% of total normal load, including zero total load, may not remain below threshold for **more than 10 ms continuously**. Omit only the initial contact instant before settling. `lostSteps` is the union count for either foot, `longestLossMs` the longest contiguous run on one foot. `firstFailure` is the first 60 Hz sample at or after a failure, even if it is transient. Do not equate ankle drift with accumulated surface travel. These engineering tolerances are not human perceptual thresholds or safety limits.

The independent checker reconstructs link lengths, anchor drift, initial pose, pad clearance, error envelopes, event schedule, normal shares, torque limits and the decision. It does not rerun MuJoCo or infer impulses from 60 Hz observations. At each substep, integrate root constraint reactions and separately compare their vertical component with the sum of the two foot touch sensors. Check `mass × Δv_COM − (J_contact + J_push + J_kick + J_gravity)` from the impulse ledger and endpoints. Report residuals; finite-step integration is not exact momentum conservation. Step sensitivity and unmodified failed traces are part of the evidence.

## Sources and scope

- [Official MuJoCo bindings, pinned revision](https://github.com/google-deepmind/mujoco/tree/de0e1b204e988a2a014e24dcf17883f272fc119c/wasm), [package](https://www.npmjs.com/package/@mujoco/mujoco/v/4.2.0), [Apache-2.0 license](https://github.com/google-deepmind/mujoco/blob/de0e1b204e988a2a014e24dcf17883f272fc119c/LICENSE). Installed separately; do not strip upstream notices in distributions. Synthetic model generated from repository parameters, no downloaded body or checkpoint.
- [Soft contact and integration](https://mujoco.readthedocs.io/en/stable/computation/index.html), [slip and impedance](https://mujoco.readthedocs.io/en/stable/modeling.html#cslippage), [touch and subtree sensors](https://mujoco.readthedocs.io/en/stable/XMLreference.html#sensor-touch). Contact-model dependence is expected.
- [Controller survey](../../research/physics.md) and [prior art on trajectory retargeting](../03-repair/README.md#prior-work-not-a-priority-claim). PD tracking, inverse dynamics, reserve margins and physics replay are established tools. The experiment is a comparison, not a priority claim.
