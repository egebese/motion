# Measured treadmill contacts — Study 10

## Protocol (fixed before running the compiler on these clips)

**Question.** How much forward speed range does a bounded, periodic root correction buy relative to *the best stationary anchor per plant* without a correction? Does the published treadmill setting itself fit? Count failures, including empty ranges. Do not select contacts, budgets or trials by fit.

- Take the first four dataset codes, conditions T02, T05, T08 (55%, 100%, 145% of preferred speed in the protocol). Use `GaitSpeed(m/s)` from the trial metadata, not an estimate from motion. In each file take the first three consecutive left strike → next left strike intervals starting at or after 5 s. Require one intervening right strike. No replacing bad strides with better ones.
- Detect loaded runs from vertical force alone: `Fy1` left, `Fy2` right, ≥40 N, contiguous for at least 0.20 s at 300 Hz. Ignore boundary-truncated runs. Check belt assignment against lateral center of pressure and marker coordinates. Align force row 1 with marker time zero; take every 150 Hz marker instant inside each run. Phase zero is the first such left instant. Use both complete measured stances starting in that stride, including the right tail after the seam. This defines a repeated **constraint set**, not a seamless edited motion clip.
- Use the first metatarsal marker (`MT1X`) as a point proxy. **Primary:** middle 60% of each stance (20–80% inclusive, rounded inward on the marker clock) to reduce foot roll. **Stress:** entire measured stance, unchanged marker, including landing and push-off. Force establishes loading, not stationarity of this marker. No smoothing, X-velocity gating, pose fitting or speed fitting.
- Use lab X (mm) translated by a fixed origin and converted to metres. Native size is blend 0. For a controlled, *synthetic* perturbation add 10% of the marker's forward displacement from the instantaneous mean of the four ASIS/PSIS X positions at blend 1. This scales the reach about a moving pelvis; it is not a second capture or measured anatomy transfer.
- Search [0, 3] m/s, root offset ≤30 mm, rate ≤0.30 m/s on the original clock, pinned at the left strike. Test 1, 5 and 10 mm one-sided anchor error budgets (5 mm primary). These are engineering scenarios, not validated visual thresholds. Same samples, anchors free per contact, same loop and clock for both methods.
- At native size and published speed, report raw minimax error (half the largest within-contact world-X span), counts meeting budget, and actual worst returned anchor residual for admitted queries. A feasible witness is not a minimax fit. Also compare **entire** raw and corrected speed intervals at both blend endpoints, including empty intervals (width zero). Raw intervals come independently from intersecting all within-plant pair bounds `|x[j] − x[i] + v·(j−i)/150| ≤ 2ε`. Check raw inclusion, replay returned witnesses including boundaries and the wrap, and flag mismatches. Use descriptive paired results, not inference treating repeated strides as independent subjects.

- Secondary diagnostic added before execution: compute `best(0, publishedSpeed)` regardless of acceptance. Replay it at its **own** minimax tolerance and compare against raw. Never count that relaxation as a budget pass.
- Extraction amendment before compiler execution: the fourth T08 file has an invalid left ASIS X sample at zero-based marker frame 967. For synthetic reach only, fill isolated pelvis-coordinate gaps by averaging the immediately adjacent valid samples. Do not repair foot X, discard the stride, or change contact times.

## Results

36 strides from 12 trials, 0.54–1.88 m/s, 110–234 frames per stride. All 36 right stances crossed the seam. No strides excluded. The protocol is a local design record, not external preregistration. Counts below are out of 36. **Raw → bounded** pairs; widths are arithmetic means in m/s including zeros. “At belt” uses the **native** marker only; “any” counts nonempty speed intervals. Peak is the largest absolute replay residual among accepted native belt queries, in mm.

| Stance | Budget mm | At belt | Peak | Native any | Native width | +10% reach any | +10% width |
|---|---:|---:|---:|---:|---:|---:|---:|
| Central | 1 | 8 → 36 | 1 | 13 → 36 | .00181 → .25449 | 5 → 36 | .00041 → .25434 |
| Central | 5 | 36 → 36 | 5 | 36 → 36 | .04873 → .29980 | 36 → 36 | .04693 → .29968 |
| Central | 10 | 36 → 36 | 10 | 36 → 36 | .10479 → .35635 | 36 → 36 | .10323 → .35623 |
| Full | 1 | 0 → 0 | — | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Full | 5 | 0 → 0 | — | 0 → 10 | 0 → .00310 | 0 → 7 | 0 → .00206 |
| Full | 10 | 0 → 8 | 10 | 12 → 36 | .00586 → .03819 | 8 → 35 | .00483 → .03395 |

**At 5 mm in central stance, the gain was speed freedom, not more successful belt queries.** Mean native feasible width increased about 6.15×. At the published setting, mean *minimum* error in mm was 1.986 → 0.002 for central and 18.984 → 14.184 for full stance. These are geometric fit errors on sampled, quantized inputs, not measurement precision. An ordinary feasible replay can use the entire requested budget even when a tighter solution exists.

For example, the first stride at 0.67 m/s has a central 5 mm native interval of [0.65109, 0.68670] raw and [0.57170, 0.76630] bounded. Requiring the full stance instead leaves **no** raw interval and [0.65036, 0.66311] bounded: 0.67 is outside. It needs at least 7.597 mm at that speed.

### Why the full-stance failures persist (exploratory control)

Remove **both** root caps but keep periodicity, samples and anchors. For these two contacts, each shorter than one loop, compare every pair of left/right observations at the same phase. Compute `d = xL − xR + v·(tL − tR)` with **unwrapped** times. Across the seam the time difference is `−T`, not zero. Root cancels; the left-minus-right anchor difference must be within `2ε` of every `d`. Hence the exact unlimited-root minimum is `(max d − min d)/4` (zero with no overlap). Sufficiency: choose a common anchor difference from that intersection, choose each shared root sample halfway between the two requested translations and fit singly observed phases exactly. A common shift of anchors and roots pins phase zero.

The two overlap groups have separations `A` and `B − vT` from unshifted X differences. Each group's span must be ≤ `4ε`; with both present the remaining interval is `[(max B − min A − 4ε)/T, (min B − max A + 4ε)/T]` intersected with [0, 3]. This hand calculation is independent of the compiler. `bench.mjs` compares it against `contactLimit` at native size, and replays the relaxed optimum separately.

- **All 36 full-stance bounded minima at the nominal speed matched the unlimited-root formula** within 10⁻⁸ m. They ranged from 6.815 to 19.404 mm. Loosening offset/rate cannot rescue the 5 mm requests: the two overlapping marker trajectories already disagree. This is a result for these observations, not a general identity for bounded roots.
- Full stance covered every loop edge. At 5 mm only 13/36 full stances have *any* speed even with unlimited correction, versus 10/36 bounded. All central windows left gaps, and all 36 admitted [0, 3] with zero error when root caps were removed.
- The force threshold marks loading, not a fixed metatarsal. Roll, tissue movement, rounded nominal speeds and differences between adjacent cycles can all contribute. This experiment does not identify a physiological cause, validate a contact detector, test 3D slip or establish visual quality, production readiness or generalization to other rigs.

## Reproduce

From this directory with Node 22.18+ or 24.2+ (measured with Node 26.13.1), no package install or network for the benchmark:

```sh
node bench.mjs
node bench.mjs --details  # ordered per-stride intervals and errors in metres, speeds in m/s
node --test bench.test.mjs
```

The benchmark asserts containment and replays the returned roots, rate, seam, and forward anchor residuals with 10⁻⁸ numerical slack. A null interval or residual means refusal, not zero error.

Optional extraction (Python standard library, run with `uv`, internet required):

```sh
uv run --no-project extract.py | cmp - strides.json
```

Use `TMPDIR` on a scratch volume with sparse-file support. The extractor reads the versioned file IDs, checks the CSV digest, requires HTTP 206 with exact byte ranges and reads roughly 16 MB of the 687 MB archive into a temporary sparse file. No full ZIP download. `strides.json` SHA-256: `cc8e7c5d7eac87d11c97cc8fc43987f6077c1b6e5ae4b6ee9cf7a57fd0680da0`.

File order: ascending dataset code, then T02/T05/T08, then chronological stride. `origin` is a zero-based marker row at 150 Hz, `frames` the period, `speed` the nominal m/s. `L` and `R` have `start` relative to origin and equal-length arrays in **0.01 mm** units: `x` relative to lab X = 2000 mm, `reach` relative to pelvis X. Contact ends are inclusive. No contributor attributes from the metadata CSV are in the fixture.

## Held-out heel/forefoot extraction

`roll.json` is a **separate** cohort from the same credited source, not part of any result above. Before testing a handoff rule, take the next four codes (05–08), same trial ordering, left strike selection, instrumented belt checks and full loaded windows. Exclude an entire trial, without replacement, if either required forward marker is missing, nonfinite or zero on any selected contact sample; log exclusions on stderr. No foot interpolation. **Exclusion log: none** (12 trials, 36 strides).

Both feet store `start`, `x` (`MT1X`) and `heel` (`HeelX`); both arrays use `(lab mm − 2000) × 100` rounded. No synthetic reach. All twelve marker headers contained a heel and first and fifth metatarsal markers but no hallux or distal toe marker. MT1 is a forefoot proxy, not a measured toe tip. Timing and other fields as above.

```sh
uv run --no-project extract.py --roll | cmp - roll.json
```

SHA-256: `87ed04f6463fb0db99b715b11ee3cbb9ff1f8fc6dc5cb80d7d94918f45c15ce9`. Same WBDS v6 attribution, changes and CC BY 4.0 terms below apply to both numerical fixtures.

## Independent replication

`replica.json` uses the identical paired-marker format on codes 09–12, extracted **after** freezing the certificate transport rule and two-extrema comparison. `uv run --no-project extract.py --replica | cmp - replica.json`. SHA-256 `43864a11c9d737ef0b6143724eac8417b1b31cc9a9b28c579e6cd530174c35d0`. Of 12 trials, WBDS10walkT08 had no qualifying intervening right strike between marker rows 825 and 951. Its entire three-stride trial was excluded without replacement; 11 trials, 33 strides remain. Same authors, data DOI, translation, quantization and CC BY 4.0 as above. [Analysis protocol](../stride-roll/protocol.md).

## Held out for simultaneous tempo and handoff
 
`tempo.json` uses codes 13–16 with the **same** paired-marker extraction after recording the [tempo plan](../stride-roll/tempo.md). All twelve trials qualified; 36 cycles, no replacement. Same data source, authors, attribution, CC BY 4.0 terms and transformations. Rebuild with `uv run --no-project extract.py --tempo | cmp - tempo.json`. SHA-256 `ff18eb8cdf545c3e06b260ece15a33f126215449590070f5f70d40fcb4edb952`. See [results, including five failures](../stride-roll/tempo-results.md).
 
## Data credit and changes

Claudiane Fukuchi, Reginaldo Fukuchi and Marcos Duarte (2018), [A public data set of overground and treadmill walking kinematics and kinetics of healthy individuals](https://doi.org/10.6084/m9.figshare.5722711.v6), figshare, version 6. The numerical subset and transformations here are shared under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); see the versioned [DataCite rights record](https://api.datacite.org/dois/10.6084/m9.figshare.5722711.v6) (`rightsList`; the Figshare API license fields can be null). Methods: Fukuchi CA, Fukuchi RK, Duarte M (2018), [A public dataset of overground and treadmill walking kinematics and kinetics in healthy individuals](https://doi.org/10.7717/peerj.4640), PeerJ 6:e4640. Only derived timing, speed and forward positions are retained, not full trials, force traces, demographics or participant records. The authors did not evaluate or endorse this compiler.
