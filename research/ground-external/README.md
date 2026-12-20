# Motion Ground on 576 external recordings and 64 avatars

**The first-attempt candidate failed the release gate.** This is a result-blind local test, not independent replication. The source and lower-body transfers were scored separately. One actor, 99 styles, 64 different meshes/binds from a single target rig family. The 576 gait recordings and 117 separate controls are not 693 walk cycles from different people.

[Protocol](PROTOCOL.md) · [Source and rights](acquisition.md) · [Candidate hashes](freeze.json) · [Every attempt](attempts.jsonl) · [Aggregate results](results.json) · [Implementation](evaluate.mjs)

| Gait branch | Native passes / 576 | Native median / P95 mm | Transfer passes / 576 | Transfer median / P95 mm |
| --- | ---: | ---: | ---: | ---: |
| Untreated | 3 | 424.29 / 1220.49 | 1 | 327.28 / 944.54 |
| Automatic IK only | 133 | 433.74 / 1227.03 | 110 | 333.90 / 949.68 |
| IK given evaluation intervals | 558 | <0.01 / <0.01 | 549 | <0.01 / 0.01 |
| Ground RC8 | 58 | 433.23 / 1220.49 | 2 | 338.55 / 950.22 |
| Inspector, first attempt | 107 | 430.98 / 1251.34 | 71 | 332.50 / 944.54 |

The pass criterion is the **worst** XZ diameter over **all** proxy stances below 10 mm, no regression over 0.1 mm and no bypass/refusal. Percentiles cover measured results, not missing values. All 576 native attempts and 567 transfers were measurable. Avatar `pm-049` had no qualifying left toe/foot vertex: nine failed transfers remain in the denominator; 63 characters had paired measurements. Lower-body FK transfer is not the avatar's native motion. The inspector reduced the proxy on 251 native and 218 transfer takes, but increased it on 187 and 145. It increased whole-step RMS jerk on 439 and 362 respectively. **Do not infer smoothness from a pin.**

Controls: no measured damage among 91 native and 80 transferred initially good controls. Only three native and one transferred gait began below threshold. Neither gait cohort has the required 100 good observations to evaluate the <1% target. A wrong probe or missed support can also hide harm.

## What failed

A nearly stationary **vertical** toe coordinate does not imply a horizontal plant. `100style-dragleftleg-fw` has a single left reference window spanning the full 301 samples of the excerpt. Its horizontal travel is 1,944 mm. Enforcing that label would erase the gesture. Across the cohort, 196 raw native peaks exceeded 530 mm. A 260 mm cap on each endpoint's total horizontal displacement cannot reduce those peaks below 10 mm by the triangle inequality. This bound is for that stated cap, not a claim that every method has it. The privileged IK comparator displaced a probe by a median peak 292 mm, P95 842 mm and raised jerk on every native gait. It shows why matching reference labels is not sufficient. It is not a deployable automatic baseline.

The disagreement is also a product problem: self-scoring a subset of contacts missed counterexamples and a low score on those contacts is not a quality certificate. The two developer assignments and the earlier 14-clip regression **do not replace** these results. Preserve the first measurements, including all refusals. No claim of universal repair or of a new class of IK solver.

**Follow-through veto, after seeing this set.** The file tool now also checks whole-take joint jerk and overlapping 100 ms low-foot chords on non-cyclic takes, including motion outside the selected spans. [Measured playback](recovery.jsonl): it retained only 24 native edits (24 improved, zero regressions on the original proxy) and ten transferred edits (nine improved, one regression). The latter was `100style-sweep-fr` on `pm-012`, 374.19 → 407.03 mm. Just 23 and seven gaits respectively passed the original numerical criteria with this policy. It reduces damage by doing much less, **not** by solving the blind repair problem. In particular, rejection is not counted as a fix.

## Follow-up: what drift did the game add?

This is a separate, **post-discovery engineering test**, not a retry or reinterpretation of the first gate. Same fixed crops and character assignments, including controls. Input: a clean authored continuous clip in metres, with the desired game velocity changed by +0.12 m/s on X (0.60 m across a five-second excerpt). The caller supplies this delta, never a reference interval. Untreated = advance the carrier without leg adaptation. Candidate = preserve motion relative to the earlier authored path by correcting only the added travel. The target net displacement and original duration must remain intact.

For this condition, take the original low-foot intervals and split them wherever the **unmodified source** native toe moves faster than 0.30 m/s horizontally (one-sample centred secant with clipped ends); require seven consecutive samples as before. Use those native times across both rigs. No candidate poses or outputs enter the selection. The primary error is the largest diameter of **output minus original motion** across those intervals. This cancels a constant placement shift; it is not absolute foot slide. Also report absolute slide, peak vertical deviation, jerk, net pelvis travel error, missing windows and failures. Always report all scheduled attempts. The zero-delta branch must leave input playback untouched. These are engineering checks of an application-provided path change, **not** evidence that velocity can be inferred, or that an arbitrary damaged clip is now clean.

[Code](../../ground/travel.mjs) · [Evaluator](recovery.mjs) · [All rows](recovery.jsonl) · [Summary and hashes](recovery.json)

A pass requires bilateral measurement, a non-refused adaptation, worst **additional** drift <10 mm and net path error <1 mm. Neither the input nor the reference windows are erased. The native solve estimates timing on the unperturbed path, including slow strokes close to the foot's own low height. The final transfer uses only the detected source phase on the same clock; it requires the corresponding source take, not just an unknown target. The solver gets no reference labels. The game owns the entire carrier. Regularization acts on the change in joint rotation at 240 Hz, not the original performance. We sample the resulting motion at about 60 Hz.

| Velocity task | Passed / scheduled | Measured | Untreated added drift, median | Adapted median / P95 | Absolute median after edit |
| --- | ---: | ---: | ---: | ---: | ---: |
| Native toe | 567 / 576 (98.44%) | 576 | 72.00 mm | 0.52 / 4.23 mm | 16.64 mm |
| Transferred shoe | 552 / 576 (95.83%) | 567 | 72.00 mm | 0.59 / 6.02 mm | 33.34 mm |

**Limits of the result.** Only 20 native and one transferred gait both passed and had absolute slide under 10 mm. At P95, net pelvis travel error rounded to 0.00001 mm, but peak vertical differences were 24.43 and 24.71 mm. Pooled whole-step RMS jerk increased on 522 native and 532 transferred takes (median across takes 427.13 → 446.72 and 357.40 → 368.12 m/s³). An exact horizontal target is not a free edit. `100style-startstop-bw` went from 166.00 mm added drift to 101.27 native and 104.22 transferred on `pm-019`. Do not apply a walk correction to idles, hops or jumps: deliberately applying the same velocity to the 117 controls passed only 8 native and 7 transferred, with bilateral measurements on 103 and 101. A stationary performance is not a walk.

### How we selected the setting

These are ordered development trials on the **same** corpus, not five independent validations. The historic journals record the old settings and hashes; the current implementation replays the selected row. All nine unmeasurable gait transfers count against every row.

| Trial | Native / 576 | Transfer / 576 | Reason to keep or reject |
| --- | ---: | ---: | --- |
| [Free root](free-root.json) | 65 | 59 | Small stance error often hid a changed destination. |
| [Fixed root, detect on each rig](fixed-root.json) | 567 | 493 | High shoes and resized limbs changed the inferred phase. |
| [Source phase, light filter](light-filter.json) | 567 | 552 | Median jerk 517.91 / 435.04 m/s³. |
| [Source phase, heavy filter](heavy-filter.json) | 527 | 508 | Less jerk but more drift: P95 above 13 mm on both. |
| [Source phase, weight 120](recovery.json) | 567 | 552 | Kept the light-filter pass counts with lower median jerk, but more vertical motion. |

### Replay

Start with `npm ci --ignore-scripts` and the [verified external cache](acquisition.md), outside this repository. Use `npm run bench:ground:holdout` for the locked estimator and `npm run bench:ground:recovery` for the final development setting. They compare against the recorded data; do **not** re-freeze, rescore or replace journals to check a build. The first gate returning `meetsTargets: false` is the expected scientific result. The next independent test needs further performers, different rig families, annotated material contacts and clean negative examples. The game-delta figures cannot stand in for such a test.
