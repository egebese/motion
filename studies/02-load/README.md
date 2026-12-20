# Study 02 · Can the character hold the pose?

**Protocol · 2026-12-18** · [interactive instrument](http://127.0.0.1:4181/studies/02-load/) · [shared and independent paths](../../EXPERIMENTS.md) · [load study](study.mjs) · [mechanics](statics.mjs) · [results](../../BENCHMARKS.md#study-02--frozen-frame-statics)

Freeze each frame of Study 01. With the feet on horizontal plates, does *any* admissible force distribution hold that posture against gravity and a horizontal force? How often does the shared solution pass when the independent full-preview path does not, and vice versa? Neither path was optimized for this test. Do not equate minimum geometric spread, minimum effort or artist preference.

## Evidence and scope

- [Orsolino et al., Feasible Region: an Actuation-Aware Extension of the Support Region, 19 March 2019](https://arxiv.org/abs/1903.07999). Their robot study already accounts for actuation, friction and tipping, with physical HyQ experiments. We did not reproduce their robot, method of iterative projection, locomotion controller or timings. No code, checkpoint or asset copied; paper access grants no redistribution right.
- [Caron, Pham & Nakamura, Stability of Surface Contacts for Humanoid Robots, ICRA 2015](https://scaron.info/publications/icra-2015.html) and [Caron's contact wrench notes](https://scaron.info/robotics/wrench-friction-cones.html). Surface contact restricts both the force and its moment. We need only the planar slice; corner loads reduce to heel and toe. No three-dimensional yaw, roll, torsional slip or controller guarantee transfers. This implementation is an independent derivation, not bundled external software.

The contribution under test is the **paired audit of a motion representation**, not invention of static equilibrium, torque-aware support regions, interval elimination or polygon clipping. No model or learned inference is needed. This is a calculation with synthetic parameters, not experimental biomechanics.

## Frozen mechanics

Use the existing 121 poses for a 2 s transfer, in metres with +X forward and +Y up, ignoring lateral coordinates. No integration, acceleration, impact, switching support, time interpolation, continuity of loads or corrective movement. A pass at every frame does not imply a dynamically executable motion. A static failure does not imply that a moving system must fall.

- Three existing leg geometries. Same mass and joint capacities across bodies to isolate geometry. Each thigh has 10% and each shank 5% of mass at the segment midpoint. The rigid upper assembly has 70% at the hip plus `(0,0.27)` m. Its signed horizontal external force `P` acts at the hip plus `(0,0.36)` m. Weight `W = 9.81 mass`, centre of mass `C` is the weighted mean. No extra offset or moment is derived from the illustration.
- The massless sole contacts a dedicated horizontal plate at the Study 01 ankle target. It extends `a=sole/3` behind and `b=2a` ahead. Zero sole means a point. Contact height is the ankle height, so ankle torque equals the normal's moment about the ankle. No shoe thickness, riser collision, foot roll or mesh support test. Each plate must carry ≥2% of W: an explicit double-support policy, not a physical constant.
- Effective ankle tilt is `atan2(knee.x−ankle.x,knee.y−ankle.y)` relative to vertical, symmetric limit. The reduced model has no out-of-plane joint, hip angle or torque-speed curves. Per-leg magnitude limits at strength 1 are 90, 115, 140 N·m at ankle, knee, hip respectively. Strength scales all six bounds equally. These are uncalibrated actuator settings, not estimates of human capacity.

## Feasibility calculation

Let the rear ankle be `(0,0)` and the front `(d,r)`. Denote by `N,T,M` the normal, shear and counterclockwise contact moment about one ankle. Balance requires

```text
Nr + Nf = W             Tr + Tf = −P
Mr + Mf + d Nf − r Tf = W Cx + P (hipY + .36)
N ≥ .02 W               |T| ≤ μ N             −a N ≤ M ≤ b N
```

The centre of pressure offset is `M/N`. These contact inequalities are sufficient in this planar model: split N between heel and toe to realize `M/N`, then apportion shear in the same ratio. Conversely every such split obeys the bounds. For each joint `j` the signed reported torque is the external distal moment (the balancing actuator torque is its negative):

```text
τj = M + (ankleX−jx) N − (ankleY−jy) T − Σdistal weight_i (xi−jx)
```

Ankle has no distal weight; knee includes shank; hip includes both shank and thigh on that side. The two hip reactions balance the rigid upper assembly by global equilibrium. For unitless `n=Nr/W, t=Tr/W, p=P/W` the remaining variable `m=Mr/W` has units of metres. Set `z=Cx+(hipY+.36−r)p−d+dn−rt`. Then `Mf/W=z−m`. **Unequal plate heights matter** through the shear term. Each sole and each joint gives a lower and upper affine bound on `m`. A common `m` exists iff every lower bound is at most every upper bound. Clip the bounded `(n,t)` polygon by friction, both sole intervals and finally six torque intervals. The mean of the remaining vertices and the midpoint of the moment intersection produce one witness. It need not match a measured or effort-minimizing pressure distribution.

For the selected frame `demand` additionally minimizes the maximum fraction `max |τj|/limit_j` over all admissible reactions. Start from any contact witness and bisect the common capacity multiplier, returning the feasible endpoint once the bracket width is ≤`1e−6 max(1,hi)`. A contact contradiction cannot be repaired by increasing strength. Comparisons tolerate 1e−12 in normalized half-spaces, 1e−10 N in the gross friction precheck and 1e−10 degrees in tilt. Boundary cases are numerical, not interval-arithmetic certificates.

## Decisions and controls

Order matters: only the **first** failed gate is reported. `unavailable` means Study 01 could not construct that trajectory. The adapted path requires **all three rigs**; an individually feasible rig can still lack a shared solution. Nominal illustration is not substituted in any load test. Next: `ankle` → `friction` (gross |P| > μW) → `support` (no contact equilibrium even with unlimited actuators) → `torque` (contact works but no admissible joint effort) → `ok`. `support` includes the interaction of friction with tipping on steps, not necessarily tipping alone. `ok` reports one actual solution. Only `ok` and `torque` admit a finite strength diagnostic. A minimum-strength witness on a rejected frame is counterfactual, not a successful load at the selected setting.

The headless grid holds `h=.90`, chord reference and source rate `.18` fixed. Cross `.32/0`, `.56/.12`, `.68/.06`, `.56/.24` m (spacing/step) with both path methods, three bodies and ten conditions. Start with 75 kg, +65 N, μ=.55, strength 1, sole .24 m, tilt 60°. Change **only one**: force 0 or −65 N, μ=.06, strength 1.5 or .65, sole .12 or 0 m, tilt 35°, or mass 100 kg. These are repeated stress tests with a symmetric return stroke, not independent observations. Count paired wins only when both full paths exist; count unavailable separately. Compare against endpoint reach and the coarse horizontal CoM hull `[−a,d+b]`. The latter ignores external load, actuator limits and uneven heights by design.

## Repeat or reuse

```sh
npm run bench:load
node benchmarks/load.mjs --csv > /path/to/load.csv
cmp benchmarks/load.csv /path/to/load.csv
node --test tests/load*.test.mjs
```

```js
// From the repository root in an ES module or node --input-type=module
import {run, demand} from './studies/02-load/study.mjs';
const {cases, options} = run({push:65, mass:75});
const mid = cases[1].samples[60];
console.log(mid.status, demand(mid, options)?.scale);
```

Pass `demand` the matching run's unchanged `options`. Compare against [a separate LP](../../tests/load-oracle.test.mjs): enumerate basic solutions in four vertical heel/toe loads, two shears and the strength multiplier; balance about the hip, check reconstructed forces about the world origin. [Edge cases](../../tests/load.test.mjs) include point contacts, zero and saturated friction, mass/force scaling, loss of a shared trajectory and a misleading CoM pass. Disagreement invalidates the run. No third-party LP solver is required.
