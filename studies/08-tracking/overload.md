# Tracking an overload without stepping

[Controller](overload.mjs) · [Shared physics and gates](../05-forward/README.md) · [Observer and rail governor](../06-guard/README.md) · [Regression cases](../../tests/overload.test.mjs)

**Question.** Can the two failing Study 06 programs tolerate an extra +120 N for 0.1 s without changing the animation, body, motor limits or contacts? This is a calibrated, proactive strategy. The body already moves differently on a quiet run. It is not a controller that first notices a hit and only then starts to lean.

## Why change posture?

In the original inverse-dynamics commands, front knee extension and the opposing ankle torque simultaneously consume at least 98% of capacity for 15 samples in the short rigid program and 43 in the tall carriage program. Once both motors saturate, asking for more torque in the same direction has little effect. In Study 06 at 960 Hz, the first failure after the forward pulse is at frame 57 and 56 respectively: ankle displacement exceeds 10 mm **before** the pelvis reaches its 30 mm limit. Increasing pressure on the rear leg alone does not ensure that its required horizontal reaction fits the friction cone.

The alternative is to create room to move forward. Shift the requested pelvis rearward while raising it approximately tangent to the rear leg's reach circle. This matters when the rear knee is close to extension: a horizontal command alone can demand a large knee-angle correction. Tilt the trunk backward and give up some of that reserve on return. The idea of offsetting PD targets and using virtual forces is not new; see [Coros, Beaudoin & van de Panne, 2010](https://www.cs.ubc.ca/~van/papers/2010-TOG-gbwc/paper.pdf) and [related work](../../research/physics.md). The present test keeps both feet on their original supports. There is no prescribed ground wrench or root actuator.

## Selection and control

1. On a previously executable plan, require 12 consecutive interior 60 Hz samples with both raw front torques in the stressed directions at ≥98% of their respective caps. For the sliding anatomy require the reference carriage to be at least 20 mm behind its zero position throughout that interval. Applying this large bias to a nearly parked slider caused 31.22 mm hip error under the early +45 N timing case (57 cm stance, medium body). This observation informed the gate. Try the new posture in a **zero-surprise** rollout. If it fails, use the normal 06 selection instead. Neither the disturbance nor a disturbed outcome is a selection input.
2. Reuse 06's previous-interval momentum residual `F` and slider acceleration governor. Let `p=clamp((x/stride−.18)/.64,0,1)` for the reference hip. For the rigid body request `dx=−.017 p²`, `dy=−1.05 dx x/y` in metres and `lean=3.8 p²` degrees. For the slider, accumulate `J=clamp(exp(−1/(.6 H)) J + F/H,−15,15)` in N·s at physics rate `H`. On the returning part of the reference (negative horizontal hip velocity), `r=max(J,0)(1−p)`; otherwise `r=0`. Request `dx=(−.021+.004 r)p(1−.65(1−p))`, `dy=−.89 dx x/y−.00025 p r`, `lean=(2.6−.25 r)p(1+.4(1−p))` degrees and a carriage offset of `.05 p r / 12` metres. Add `−1200 max(0,x−x_measured−.02)` N·m at each slider-body hip motor to resist excessive rearward excursion.
3. For each leg, linearize the two planted-foot constraints. For absolute reference thigh and shank angles `a,b` measured from downward, `da=(cos(b)dy−sin(b)dx)/(thigh sin(b−a))`, `db=(sin(a)dx−cos(a)dy)/(shin sin(b−a))`. Add PD terms for offsets `[da−lean,db−da,−db]` (convert lean to radians) and for the rail, using consecutive offset differences at physics rate for the derivative. Clip at the original motor caps. These are command offsets only: the simulation still scores the original cubic targets on every substep.
4. A reverse force could push this posture too far back. For `F<0`, request horizontal shear `S=−F` at the rear and transfer `N=(measuredHipHeight+.36)S/stride` of normal load from the front to the rear. This approximate couple balances the reverse moment in an upright planar model. Apply the corresponding motor torques using the nominal joint moment arms to points half a sole ahead of the ankles, and add `S` to the slider command if present. Saturate again. Actual contact, including slip and transient unloading, is solved by MuJoCo, not imposed. The real external force is added only after the motor decision.

**Morphology correction.** The first [72-row transfer](../../benchmarks/tracking-transfer-initial.csv) used the offsets above with scale 1. A longer rigid leg consumed almost all the 30 mm quiet error budget; the early push took it to 30.73 mm. A shallow-travel rail rejected the oversized posture at preflight, then slipped 55.30 mm with the old fallback. The revised controller multiplies the posture PD increments, not the extra soft hip torque, by `min(1, 0.8 / (thigh + shin))` on rigid legs and `min(1, max(−referenceRail)/0.05)` on the slider (lengths in m). It uses neither the kick nor a previous disturbed verdict. Both original overload fixtures retain scale 1. To reproduce the first transfer with this source, set the scale to 1 in an isolated checkout. [Replay after calibration](../../benchmarks/tracking-transfer.csv) · [separate replication](../../benchmarks/tracking-replica.csv).

## Calibration measurements

The +120 N cases at `[45,51)` informed the gains. The search compared hip shift, vertical tangent factor, pitch profile, soft hip limit and release gains in short rollouts, then inspected the reverse and smaller pushes. These are two programs repeated at three rates, **not** six independent validation tasks. Values below are peak physical errors, rounded for display.

| Body | Hz | Hip mm | Ankle displacement mm | Pitch ° | Rail error mm |
|---|---:|---:|---:|---:|---:|
| Short rigid | 480 | 17.33 | 9.01 | 3.42 | — |
| Short rigid | 960 | 17.36 | 9.35 | 3.48 | — |
| Short rigid | 1920 | 17.45 | 8.84 | 3.50 | — |
| Tall slider | 480 | 27.46 | 8.79 | 3.36 | 8.27 |
| Tall slider | 960 | 25.34 | 7.82 | 3.39 | 8.11 |
| Tall slider | 1920 | 23.42 | 6.68 | 3.43 | 7.97 |

**Cost and limits.** At 960 Hz, quiet hip error rises from 3.94 to 25.65 mm (rigid) and 6.39 to 28.64 mm (slider). The latter's quiet pitch reaches 4.74° against 5° allowed. The slider still fails at +120 N if the six-frame pulse starts at 43 (35.87 mm hip error), and at +125 N starting at 45 (34.21 mm). The short rigid body slips 10.72 mm at +130 N starting at 45. Consequently this is neither a certified disturbance envelope nor recovery after a fall. The nearby failures are part of the result.

From the repository root, run `node --test tests/overload.test.mjs`. To inspect the failures and compare the unmodified references:

```sh
node --input-type=module <<'JS'
import {run} from './studies/08-tracking/study.mjs';
import {auditTracking} from './workflows/audit-forward.mjs';
for (const program of [{rig:0,objective:'motion',strength:1},{}]) {
  for (const [start,kick] of [[45,0],[45,120],[43,120],[45,125],[45,130]]) {
    const r=await run(program,{kick,start,stop:start+6,substeps:16});
    auditTracking(r);
    const m=r.guarded.metrics;
    console.log(r.program.objective,start,kick,m.strictPass,m.hipMm,m.driftMm,m.pitchDeg);
  }
}
JS
```
