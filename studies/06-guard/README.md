# Study 06 · Can a measured rail stay within its envelope during contact?

[Instrument](http://127.0.0.1:4181/studies/06-guard/) · [Controller](study.mjs) · [Shared plant](../05-forward/study.mjs) · [Checker](../../workflows/audit-forward.mjs) · [Tests](../../tests/guard.test.mjs) · [Results and failures](../../BENCHMARKS.md#measured-rail-control)

**Question.** Study 05's weight-shift tracker often passes while its actual slider changes speed much faster than the plan permits. Can we fix the *applied force* without changing the animation, clock, caps, integrator, root actuation or contact gates? Does a small posture margin make the same movement less sensitive to an unannounced push?

```js
import {run} from './studies/06-guard/study.mjs';
import {auditGuard} from './workflows/audit-forward.mjs';
const result = await run({}, {kick:30, start:45, stop:51, substeps:16});
if (result.reason) console.log('not executable',result.reason);
else {
  auditGuard(result);
  for (const arm of ['feedback','guarded']) {
    const m=result[arm].metrics;
    console.log(arm,m.pass,m.strictPass,m.railAccelMps2,m.driftMm);
  }
}
```

Run from the root with `node --input-type=module`. The program is the [03 input](../03-repair/program.mjs) with `objective:'carriage'` by default; `motion` uses a different, rigid anatomy with no slider. For both, **A** is the original [05 contact feedback](../05-forward/README.md), **B** the same tracker with the changes below. The simulation initializes only once per trial; the independent trials start from the same pose and tangent velocity. There is no blend between simulations. Foot normal forces come from compliant MuJoCo contacts. The solver has the authored load sequence, not the extra push. `kick` is a signed horizontal force (±300 N max) on integer 60 Hz intervals `[start,stop) ⊆ [0,120)`. The default is zero force; the default window lasts 0.1 s. The physics rate is `H=60·substeps`, with 8, 16 or 32 substeps. The nominal rate is 960 Hz, **not** a performance measurement.

## B · control law

1. **Pressure margin before the disturbance.** Simulate one zero-surprise proposal with the same nominal program and integration rate. If the proposed posture fails any strict gate, withdraw the posture amendment but keep the slider governor. If accepted, apply that same policy to the actual trial. For a zero kick the accepted run itself is the observation. `preflight` records the proposal metrics even if rejected. There is no choice based on the outcome of an actual disturbance. This adds computation and uses the full nominal future; this is *not* an online-only planner.
2. **Momentum residual.** At the start of tick `k`, estimate the unmodelled horizontal force as `M H (vCOM[k] − vCOM[k−1]) − Rx[k−1] − Fplan[k−1]`. Use the subtree COM velocity, last horizontal constraint reaction and total simulated mass including feet. Use zero on startup, ignore magnitudes below 1 N and clip to ±300 N. A sudden change is invisible for one integration interval. Numerical error in the momentum balance is a source of observer error. The controller does not receive `kick`, `start` or `stop`.
3. **Internal posture command.** The planned pelvis advances from `.18·stride` to `.82·stride` and returns. With normalized progress `p=clamp((x/stride−.18)/.64,0,1)`, use `s=p² max(0,1+I/10)`, where the reverse impulse memory is `I ← exp(−1/(.6H)) I + min(0,F̂+1)/H` in N·s. A reverse push releases the forward margin. Bias the requested hip by `dx=−.004s` metres, trunk pitch by `θ=+.8s min(1,(2·stride/(l₁+l₂))²)` degrees (backward) and, if present, rail command by `dx`. Reduce the tilt for feet closer than half the leg length: at a fixed 0.8° the tall loaded 36 cm stance slipped 16 mm under a late reverse pulse. This asymmetric heuristic targets forward loading here, not arbitrary movement directions.

   For absolute thigh/shank angles `a,b` measured from downward and lengths `l₁,l₂`, linearize the two planted-foot constraints. The angle increments are `da=−sin(b)dx/(l₁ sin(b−a))`, `db=sin(a)dx/(l₂ sin(b−a))`. Add proportional motor terms for `[da−θ,db−da,−db]` (radians), and `Kp·dx` on the rail, then saturate again. The rig's knee range avoids a straight-leg singularity. These changes are **commands**, not edits to the reference, state, joint ranges or score. They can worsen nominal errors.
4. **Slider governor.** After `mj_step1`, evaluate the raw motor with predicted external load `Fplan+F̂` using `mj_forwardSkip` at the velocity stage. For remaining travel `d` in either direction use the conservative speed budget `V(d)=min(.75,√(2B max(d,0)+(B/(2H))²)−B/(2H))`, `B=4.8 m/s²`. It solves `V²/(2B)+V/(2H)≤d`, allowing sampled braking. Intersect `[-B,B]` with `[H(−V(.18+u)−v), H(V(.18−u)−v)]` for slider coordinate `u`, speed `v`. If the speed is already unreachable, request maximum braking. If predicted acceleration misses the interval, bracket the nearest target with the opposing ±450 N motor limit. Use up to five secant interpolations then seven bisections (0.002 m/s² target tolerance). Keep a tested endpoint, not an extrapolation. If not bracketed, keep the closer endpoint and count `unbracketed`.
5. **Execute once.** Replace the provisional external load with the real force and advance only once with `mj_step2`. Repeated predictions never advance the clock. Neither velocity nor position is overwritten. Contact changes, prediction error, insufficient force or unavailable braking space can defeat the governor. A 4.8 target is headroom, not the measured limit or a proof of invariance.

## Independent acceptance

Keep [all Study 05 tracking gates](../05-forward/README.md#scoring-and-falsification) (`pass`). **Strict** additionally demands peak `|u|≤.18 m`, `|v|≤.75 m/s`, `|H(v[k+1]−v[k])|≤5 m/s²` including brief spikes. Rigid trials have no rail to violate. Apply the same strict rule to both arms. Never promote a refused plan, a successful dry run or a final-frame match to a pass.

The raw signed `accel` trace contains every physical interval. The checker reintegrates `v←v+a/H; u←u+v/H` from the measured initial state, compares both to every recorded 60 Hz sample, checks peaks, initial geometry, torques, force windows and the impulse ledger, and recomputes the verdict. This checks trace consistency, not a second implementation of MuJoCo. The 60 Hz twice-differenced position is reported separately. An endpoint sample has no outgoing step.

Try [steady](http://127.0.0.1:4181/studies/06-guard/?example=steady) and [overlapping loads](http://127.0.0.1:4181/studies/06-guard/?example=windows), then +120 N with the default short rigid or tall slider example. A force valid for the motor can still be insufficient to keep the feet planted. No step is allowed here. [Study 07](../07-step/README.md) asks a different question about changing support.

## Reproduction and prior art

```sh
npm ci --ignore-scripts
node --test tests/{forward,audit-forward,guard}.test.mjs
node benchmarks/guard.mjs --csv > replay.csv
cmp replay.csv benchmarks/guard.csv
```

- [MuJoCo simulation loop](https://mujoco.readthedocs.io/en/stable/programming/simulation.html#simulation-loop) and [engine implementation](https://github.com/google-deepmind/mujoco/blob/de0e1b204e988a2a014e24dcf17883f272fc119c/src/engine/engine_forward.c#L2684): split integration, cached calculations and forward evaluation. We use the pinned 4.2.0 WASM package, not RK4. See [license](https://github.com/google-deepmind/mujoco/blob/main/LICENSE).
- [Zanolli & Del Prete, IROS 2023](https://ieeexplore.ieee.org/document/10341667) study robust discrete-time joint bounds for acceleration-controlled manipulators. That stronger guarantee does not transfer to our underactuated floating body, uncertain unilateral contacts and scalar motor search.
- [Ahn et al., 2021](https://doi.org/10.3389/frobt.2021.712239) address humanoid locomotion planning and control. This experiment does not optimize the contact schedule. [Other physical controllers](../../research/physics.md) precede adaptive tracking and recovery. No paper code, weights or datasets are bundled. These are engineering comparisons, not a claim of a new safety algorithm.
