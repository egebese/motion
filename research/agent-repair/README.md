# Can the same coding model fix a walk with less integration work?

**One pair, not a developer productivity study.** Two independent `openai-codex/gpt-6.3-astra:high` sessions received the [same brief](task.md), Three.js 0.187.0, the identical Hiker source file and a ceiling of 12 tool calls. One could also read the RC8 guide and use the installed Ground adapter. Loading its own Wasm was allowed, not external data or services. Participants were instructed to stay within the provided inputs, not isolated in secure sandboxes. They had no access to the hidden scorer as part of the challenge. No best-of-N selection, no post-delivery edits to either submission. The inputs, outputs and evaluator are available for inspection.

| Delivered solution | Nonblank, non-comment lines | Approx. elapsed | Execution or contract errors | Both shoes <10 mm | Median worst shoe | Median peak knee acceleration | Median ankle RMS acceleration |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [Three.js only](one.mjs) | 249 | 4 min 31 s | 0 | 23/23 | 1.64 mm | 62.00 m/s² | 15.16 m/s² |
| [With Ground RC8](two.mjs) | 16 | 1 min | 0 | 20/23 | 1.70 mm | 105.40 m/s² | 20.50 m/s² |

Elapsed is the task runner's rounded wall time including local validation, scheduling and a clarification about Wasm loading. It is not equal compute time or a human estimate. Errors mean an exception or invalid return in the independent replay, not iterations while developing. Lines count submitted code, **not** the size or cost of writing the library. The shorter integration lost three comparisons. The bespoke solver estimated its own support intervals, smoothed the swing and softened knee extension; it was a meaningful competitor.

## Inputs, scoring and limitations

Run `npm ci --ignore-scripts` followed by `npm run bench:ground:agents`. [evaluate.mjs](evaluate.mjs) imports two [CC0 tevy.dev assets](../../ground/THIRD_PARTY.md) afresh for each submission at 0.5 through 1.6 m/s in 0.1 increments. The development case (Hiker at 1 m/s) is logged but excluded, leaving 23 **conditions**, not 23 independent animations. Both characters share a gait family. There are no camera or rendering differences in this test; it scores actual FK and skin playback. The [pre-existing scorer](../../studies/12-ground/people.mjs) uses the same low shoe vertices and fixed stance intervals on each branch. One failed side fails the condition. Durations, expected travel and actual pelvis displacement are checked. Whole-step accelerations, seam error, leg pose edits, all submitted-source hashes, raw values and per-case failures are in [the first run](first.json).

## After inspecting these failures

The new `doctor` wrapper was not given to either participant. Its first implementation accepted 16/23 below the independent threshold. A refusal plays the raw take. The revised wrapper recovers missed plants from in-place source motion, tries a tighter body budget, and re-solves the measured skin point. On [the same inputs](results.json), it passed 23/23. Median worst-point excursion was 0.0034 mm in this numerical replay. A material point near the solver target is **not** independent evidence that the whole shoe or a rolling pivot is stationary. Peak knee acceleration (median 94.81 m/s²) and ankle RMS acceleration (20.55 m/s²) remained higher than in the standalone implementation. No perceptual preference follows from these measurements.

This last row is development, not a repeat of the paired experiment or a fresh generalization result. For external motion, see the [separate protocol](../ground-external/PROTOCOL.md).
