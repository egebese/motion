# Study 10 · What speeds can this pose loop actually support?

[Interactive lab](http://127.0.0.1:4181/studies/10-stride/) · [installable package](../../exports/motion-stride-0.1.0.tgz) · [quick start](../../runtime/README.md) · [Three adapter](../../integrations/three/stride.md) · [results](../../BENCHMARKS.md#stride-and-pivot-transfer) · [prior-art challenge](../../research/stride-prior.md)

**A tool, not a walking policy.** Give it a looping in-place action and the intervals where particular material points should be still. Instead of asking for one plausible animation, ask for **the entire range of game speeds** that a bounded translation can support, or which change in cadence would suffice. Return a periodic correction added on top of constant world travel. Don't change a single joint key. A second question: when does keeping the same point fixed for the entire loaded stance make the task impossible, regardless of controller tuning?

## Reproduce the smallest case

```js
import {compileStride, contactLimit, compilePace} from './runtime/stride.mjs';
const input = {frames:4, duration:1, speed:[0,2], tolerance:.005, offset:.05, rate:.30,
  contacts:[{name:'L',start:0,x:[.25,0,-.25]}, {name:'R',start:2,x:[.25,0,-.25]}]};
const map = compileStride(input);
console.log(map.range(0));                        // [0.98, 1.02] m/s
console.log(contactLimit(input).best(0,1.2).tolerance); // 50 mm even with arbitrary root
console.log(compilePace(input,{playback:[.8,1.25]}).at(1.1).playback); // ~1.07843×
```

For the polished version [gait.mjs](gait.mjs) authors a synthetic walk with known heel and toe events, two-link IK, changing sole pitch and nonlinear hip travel. The viewer projects the very same FK points on both rigs that it draws. The legs and feet scale together, not a claim about independently changing every joint or mass. Between samples the displayed angles interpolate; that is **not** interpolation of the forward marker positions. A separate [measurement view](roll.mjs) runs on actual numeric marker data, not the synthetic character.

## Contract

`N` equal intervals, nominal duration `T`, `dt=T/N`. Observation `j` of contact `k` has **unwrapped** frame `f=start[k]+j`, phase `i=f mod N`, time `t=f·dt`, projected local position `p=x[j]+b·(to[j]−x[j])` for body blend `0≤b≤1`. If `to` is absent, use `x`. Define `q=p+v·t` for requested speed `v`. Seek a stationary anchor `A[k]` per episode and shared root correction `r`:

```
|q + r[i] − A[k]| ≤ ε            every labelled observation
r[0] = r[N] = 0                  seamless correction, fixed start
|r[i]| ≤ B                       maximum edit
|r[i+1] − r[i]| ≤ U·dt           maximum correction rate, closing edge included
```

The anchor is free, not prescribed terrain. `ε` is the maximum absolute **one-sided** forward error to that anchor, not cumulative slide, Euclidean error or velocity. The optimum for a fixed root is half the largest within-plant world span. `position(seconds)` adds `v·seconds` and piecewise-linear interpolation of the correction, including negative times. A wrapped plant has **one** anchor. Each subsequent repeat adds `vT`; resetting a double-support marker at the seam erases information. Recutting the same clip moves the zero pin; that can alter the feasible set.

## Eliminate the frame variables

For each pair of measurements `i` on k, `j` on l (use their phases for distances and unwrapped times for q), put an upper bound on the anchor difference:

```
A[l] − A[k] ≤ q[j] − q[i] + 2ε + U·dt·circularDistance(i,j).
```

Use a reference node at zero. From it to k take `min_i(q[i]+ε+ρ[i])`, and back `min_i(−q[i]+ε+ρ[i])`, where `ρ[i]=min(B,U·dt·circularDistance(i,0))`. The path through this reference already handles amplitude shortcuts. Retain the smallest bound for each ordered pair, **including self-loops**. Each edge stores the two original observations or a pin, not just the value. In [stride.mjs](../../runtime/stride.mjs), one circular min-plus transform per source computes the pair minima in `O(K(N+M))` for K plants and M observations. Walking past a global minimum cannot improve a candidate; sweep from there in each direction. The remaining graph has K+1 nodes.

**Sufficiency.** The uncompressed graph consists of anchor-to-sample edges, the bounded circular chain and the reference. Between consecutive anchors, a shortest internal path either follows the ring or goes through the reference. These are exactly the contracted bounds. A feasible potential exists iff every cycle has nonnegative weight. Conversely, for any feasible anchors the per-frame intervals `[A−q−ε,A−q+ε]`, the pin and cap are pairwise compatible under the ring metric. Spread upper bounds by adding the rate-distance, lower bounds by subtracting it. They cannot cross by those same inequalities. Each envelope has slope bounded by U; projecting zero between them preserves that bound and supplies a realization. This minimizes absolute displacement pointwise **given** the chosen anchors. No acceleration or jerk optimum follows. Bellman–Ford costs at most `O(K³)` per separation. No general polynomial bound on the number of cuts or discrete schedules is claimed.

**Projection.** Start at the requested speed × blend box. A negative cycle gives `c + b·slope + v·time ≥ 0` by cancellation of anchors. Keep the actual affine terms chosen at the failing point; that inequality is necessary even where a different pair is tight. Clip and repeat. If all surviving vertices have witnesses, every convex combination of those witnesses works for the matching parameters. In exact arithmetic there are finitely many simple cycles on actual observations. Store the cyclic polygon with primal witnesses, including lower-dimensional or empty results. Lookup intersects its sides and blends at most four stored tracks without solving again. Input has to be in metric animation units; calculations are doubles with ~10⁻¹² m relaxation slack, not interval arithmetic. Degeneracies are tested. Do not extrapolate to pathological magnitudes.

**Inverse.** `best` starts at ε=0. A violated cycle of deficit D with m observation terms gives `ε ≥ ε_current + D/m`. Increase to the bound and repeat. A feasible replay plus the last binding cycle certifies the minimum (or nonnegativity at zero). `explain` returns a lower bound from stored cuts, not necessarily this optimum. `fitStride` runs the inverse directly without building a polygon.

## Two falsifiable consequences

**1 · What is observable from contacts alone?** Remove B and U but keep periodicity and all anchors (`contactLimit`). For contiguous labelled samples there is a sharp distinction:

- If some ring **edge** is never traversed by a single plant, choose the clock seam there. Every plant then lies on an unwrapped line without crossing that cut. A speed change Δv can be cancelled by adding `−Δv·time` on that line to the root and absorbing whole-period translations into each anchor. Shift all variables together to restore `r[0]=0`. Every residual is unchanged. Thus the optimum error is independent of speed; for fixed ε the speed set is empty or the whole requested interval. Covering every *frame* is not sufficient.
- If every edge is covered, choose one covering plant for each edge and sum consecutive observation differences. Periodic root increments telescope and the motion term sums to `vT`; for finite ε, the absolute discrepancy is at most `2Nε`. Thus contact data alone bound speed before intersecting the search box. Grouping consecutive edges of the same plant tightens this to `2mε` for m runs; it need not be the best bound. For two contacts shorter than a loop, the independent exact unlimited-root overlap formula and the 36 measured tests are [here](../../research/stride-data/README.md#why-the-full-stance-failures-persist-exploratory-control).

**2 · A closed-form test across overlap and flight.** K regularly spaced stances, starts at `0,P,...,(K−1)P` with `P=T/K`, each of sampled length H seconds, all endpoints aligned to the grid. Within each, the local forward trace has slope `−v₀` with its own intercept. Write `H=mP+u`, `0≤u<P`, `δ=|v−v₀|`. Then

```
2 ε* = δH − min(δu, Uu, U(P−u), B).
```

Proof: reverse the sign if necessary so drift is positive. Average the position differences from each plant start to its interior sample at mP. The periodic r terms cancel, so the worst range is at least `δmP`. For the full interval the average possible cancellation is at most `Uu` and `U(P−u)` by comparing each end to both neighboring starts and summing. The first start is pinned so at least that plant cannot cancel more than B. Achieve equality by dropping the root by the displayed minimum linearly over u in **every** P, then rising linearly over the remaining part; if u=0 keep it zero. Corrected points are monotone, so midrange anchors suffice. This tests 288 configurations in [stride.test.mjs](../../tests/stride.test.mjs), not a universal model of gait.

## Timing without cheating on the rate limit

`compilePace` holds anatomy fixed instead of clock. For positive playback s multiply the physical inequalities by s, using `R=s·r`, `C=s·A`. The contact error becomes `|s·p + v·t + R − C| ≤ sε`. The displacement cap is `sB`; the rate cap on R increments stays `U·dt` because real time per frame is `dt/s`. This is again an affine polygon in v and s. Interpolate **scaled** witnesses first and divide by s. Pick the admissible factor closest to one. The independent fixed-speed LP uses inverse playback. In the rate trap, doubling playback naively needs a 1 m/s edit against 0.625 m/s allowed. The true top speed is 1.25 m/s. Do not compose two maps by assuming changing body and speed mid-stance preserves an anchor.

## 10b · Move the proof with the pivot

[Protocol](../../research/stride-roll/protocol.md) · [solver](../../runtime/roll.mjs) · [verifier](../../workflows/audit-roll.mjs) · [adversarial tests](../../tests/roll.test.mjs)

Let `s[k]` now be a **discrete index**, not playback: the heel is constrained through it and the ball from it. Both at the transition. A candidate fixes a continuous problem as above. Every binding cycle remains a lower bound on all schedules retaining its observations: a heel term at j needs `s[k]≥j`; a forefoot term needs `s[k]≤j`. This gives an axis-aligned box. But if a cycle uses **both points exactly at transfer**, naive retention freezes that switch to a singleton, often forcing near-enumeration.

Instead substitute the corresponding two observations at **the new switch**. Their common time, translation and rate-distance cancel. The only change in cycle weight on that leg is the difference of the signed forward ball-minus-heel spans at the two instants. Use the reverse sign for the reverse edge. A wrap changes anchor origins by whole strides; incoming and outgoing shifts cancel. The other fixed observations still bound the box. A simple negative cycle cannot use both directions of the same instantaneous transfer: such a two-edge cycle has nonnegative weight. The worst relaxation on a box is therefore a sum of independent 1D maxima. Probe where the bound is weakest. Whenever even this bound is no better than an achieved result, discard that box. Otherwise grow a smaller certified box by spending the remaining slack per axis, and partition the complement. The original tuple is always removed, giving finite termination. In hard cases nothing prevents exponential search; count extra probes too.

The checker does not call the solver. It replays every required marker including both at the pivot, checks closure, rate and displacement, validates each cycle against the *raw* two-marker traces, takes worst-case signed spans on the claimed ranges and checks the union covers every index tuple. A zero optimum needs only the realization and nonnegativity. This certifies the **specified discrete one-switch model**, not the physiological instant of contact or arbitrary foot roll. The geometric two-extrema shortcut tied our optimum on all 69 nominal loaded strides, yet fails a five-sample synthetic counterexample and some changed speeds. See [measurements and limitations](../../BENCHMARKS.md#stride-and-pivot-transfer).

## 10c · Joint tempo and pivots

[New data, proof, limits and all failed requests](../../research/stride-roll/tempo-results.md). A single schedule has a convex feasible region, but their union may have holes. Instead of assuming bisection works, extend the exclusion proof through playback as well as switch indices. `fitRollingClip({...options, playback:[.95,1.05]}, speed)` returns the clock nearest 1× that works at the requested world speed, or a refusal. [Counterexample to interpolating between grid guarantees on a real GLB](../../integrations/three/stride.md#optional-cc0-walk-numerical-only).

## Independent reproduction

From the repo root, Node ≥22.18 and installed Three, no network for local JS:

```sh
node --test tests/{stride,stride-three,roll}.test.mjs research/stride-data/bench.test.mjs
node research/stride-data/bench.mjs
npm run bench:stride
node research/stride-roll/bench.mjs --replica --static
node research/stride-roll/bench.mjs --replica --stress
node research/stride-roll/tempo.mjs
node benchmarks/stride.mjs
npm run pack:stride
```

Omit `--replica` for the first pivot set; `--csv` prints every row. [Optional GLB replay](../../integrations/three/stride.md#optional-cc0-walk-numerical-only). Raw LP with separate frame and anchor variables, no graph reduction:

```sh
uv run --no-project --python 3.13 --with scipy==1.18.1 --with numpy==2.5.5 python -B research/stride-oracle/compare.py
uv run --no-project --python 3.13 --with scipy==1.18.1 --with numpy==2.5.5 python -B research/stride-oracle/compare.py --unlimited
uv run --no-project --python 3.13 --with scipy==1.18.1 --with numpy==2.5.5 python -B research/stride-oracle/pace.py
```

Use `--case empty-overlap` on the first or `--case rate-trap` on the last for a single counterexample. Compare JSON by key, not print order. No proof of claimed priority, audience adoption, reduced authoring time or physical realism follows from agreement.