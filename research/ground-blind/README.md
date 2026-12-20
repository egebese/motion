# Blind external gait check · RC6

## Frozen protocol

This is a convenience sample, **not** a random sample, independent lab replication or public preregistration. Selection, raw-only windows, thresholds and engine bytes were fixed locally before seeing any repair output on these inputs. The evaluator knew the API and could read the source and inspect uncorrected assets. `results.json` fingerprints this section (through the line before `## Reproduction`), [inputs.json](inputs.json) and the runner. These hashes identify the experiment; they do not prove chronology.

**Selection.** Eight new characters, 14 motions, seven source projects. Take the named self-contained, free-license, animated biped GLBs below, unedited. One per character family, not a row per costume or LOD. Two distinct rigs from the same TPS game (145 and 64 joints), *not* the earlier Godot platformer. The two packs with many same-rig people contribute the alphabetically first character GLB each (Kenney v1.0 and the rally pack). No earlier Ground fixtures, retargets from the Universal Animation Library, interchange conversions here or model substitutions on failure. This intentionally spans simple game rigs, detached feet, extra joints, control bones, non-English names and multiple armatures. No claim that these are all inside the supported chain contract.

Take all animations whose complete names match `/^(walk(ing)?|run(ning)?|sprint|andar|correr)(?:(_[a-z]+)?[-_]cycle)?$/i` in these files. Thus both TPS weapon variants count; no jump hybrids, start/stop, aiming-only, strafe or `noexp` takes. One row per clip, not per foot or replay sample. `inputs.json` fixes the exact URLs, checksums, clip names, marker names and windows. Use Three.js 0.187.0, Y up, metres as supplied, GLTFLoader with the bundled Meshopt decoder. Skip material loading in memory for headless Node only; keep every node, skin, geometry and animation. No rig map, edits, renaming, scaling, loop overrides, support, path or speed hints to Ground.

**Reference.** Left and right windows are inclusive pairs of frame numbers on a normalized 0–24 grid, hand marked from low portions of original FK trajectories before repair. They are hypothesized stance cores, not force labels. For Mini, which has a single bone per leg, use raw low skin trajectories to mark the windows. For RobotExpressive use the two named foot origins as explicit proxies (rigid feet, not skinned soles). For every other rig score a single skin vertex per foot selected by `benchmarks/field-score.mjs` at the raw window midpoint: at least 50% weight on the named marker including its foot parent for a toe/ball, marker alone for `distalOnly`; within 15 mm of the lowest qualifying vertex, nearest in XZ to the marker. Same mesh and vertex in both replays. Rosalie uses the first, unsuffixed skeleton. No label, marker or vertex is given to the solver.

**Comparison.** `motion-ground@0.3.0-rc.6` archive SHA-256 `df5a623e8e67e093e724e9d910b707a1700c6ef9a9d927577773b820f00b0e3f`; the five executable files are individually pinned in the manifest and must match. One default `autoRepair(scene, clip)` per clip (nominal 240 Hz). Compare the original scene/clip on an independent mixer to playback of the returned baked clip, **not** solver target positions. Same path: the source keeps its authored motion and adds only `u × (reported stride − source carrier end-to-start displacement)` at phase `u`. Check that against the uncorrected outer translation keys in `rawClip` to within 0.01 mm; never use its poses as reference. No separate choice of speed for either branch. No wrap. Sample each window at `ceil(windowFraction × round(durationSec × 240) × 2)` equal intervals including endpoints. Slide is the maximum distance between any two XZ positions of the same probe in the same window, in mm. Take the worse foot per clip. Source-only movement without the matched path on unsupported clips is diagnostic, **not** a raw/fixed comparison.

**Decision.** A pass requires a finite paired replay, no refusal, at least one foot support span, horizontal stride ≥ 0.1 m, fixed worst-foot slide **< 10 mm**, and no worsening of that peak by more than 0.1 mm. Separately count drops > 0.1 mm as improvements, increases > 0.1 mm as regressions, otherwise ties. Improvement alone does not pass. Unsupported rigs, throws, failed references, invalid metrics, abstentions and excessive residuals all stay in the denominator. A character passes only if all its selected clips pass. Missing files, checksum or version mismatch invalidate the run instead of changing the cohort. No post-result retuning or fallback to manual repair.

## Reproduction

### RC8 follow-up · known-set regression

The frozen runner, eight GLB hashes, source windows, scoring vertices and threshold are unchanged. The rig adapter was developed with access to these examples. **14/14 clips passed, 8/8 characters**, not a new blind result. On each take compare the source to its matched bake at the *same* net travel. The average worst-foot excursion was 84.68 → 1.24 mm (98.54% lower). All 14 decreased. A new stride estimate can change the matched raw value between versions, so don't use an older raw column as the control for this one.

| Source | Clips | Peak before → after, mm (worse foot per clip) |
| --- | --- | --- |
| RobotExpressive | Running / Walking | 23.14 → 0.59 / 310.31 → <0.01 |
| Mannequiny | run | 114.27 → 3.21 |
| TPS player | run armed / unarmed | 47.34 → 1.53 / 19.89 → 1.52 |
| TPS player | walk armed / unarmed | 12.17 → 2.34 / 19.07 → 2.34 |
| TPS red enemy | Walk-cycle | 356.37 → <0.01 |
| Mini | walk / sprint | 43.85 → 1.65 / 46.07 → 0.16 |
| Rosalie | Walk_Cycle | 14.43 → 2.35 |
| Caetano | andar / correr | 55.05 → <0.01 / 120.78 → 0.01 |
| Hiker | walk | 2.82 → 1.64 |

[RC8 records and executable hashes](rc8.json) · [Full-cycle diagnostics](flow-rc8.json). These diagnostics additionally track both scoring probes throughout two cycles at 60 Hz. Mini has no knee or ankle (`null`); its joint marker is not a sole. No frame with more than 2 mm of original carrier travel reversed its direction after editing. Sole-probe RMS acceleration increased on **7/14** clips, including Mannequiny (159.28 → 188.43 m/s²). Locking a point can sharpen release. Neither low horizontal slide nor a nonreversing body measures ground height, subjective quality or balance.

The additional cases use a Three.js-only surface adapter. It estimates a bilateral stroke, unrolls heel/ball transitions, and handles independent effectors, articulated boots and deforming markers. The Rust ABI is unchanged. This is contact editing for compatible locomotion, not automatic retargeting to all anatomies. Do not infer the same import success for the three native editor examples.

### First result · frozen RC6

**RC6 produced one comparable bake in 14 attempts.** Only Hiker passed (1/8 characters, 1/14 clips). The other 13 clips stopped before a corrected pose stream existed. This is poor automatic import coverage on this sample, not evidence that the solver improved 14 motions.

| Character | Clips | Outcome on every selected clip |
| --- | ---: | --- |
| RobotExpressive | 2 | Unsupported chain; feet are separate from the leg branches. |
| Mannequiny | 1 | Bake rejected: automatic transforms and positive uniform scale required at `footl`. |
| TPS player | 4 | Unsupported chain; `thigh → knee → shin → foot` has an extra joint. |
| TPS red enemy | 1 | Unsupported chain on the `RearFoot` rig. |
| Mini | 2 | Unsupported chain; one bone per leg. |
| Rosalie | 1 | Bake rejected: ambiguous toe under `FootL`. |
| Caetano | 2 | Unsupported chain on the Portuguese-named rig. |
| Hiker | 1 | Pass, `walk`: peak 2.820 → 1.645 mm. |

The only pair used an estimated stride of approximately 1.334 m and three detected foot spans. Left skin slide was 2.820 → 1.645 mm; right 2.732 → 0.707 mm. **The uncorrected clip already cleared 10 mm.** No inference about badly sliding clips or average gains is warranted. On the other rows `sourceOnlyMm` is left/right excursion *as authored*, which includes backward motion for an in-place gait. It is not zero, a paired baseline, or an estimate of how a manually mapped rig would perform.

These are short low-foot windows, not confirmed contacts or full-stride quality scores. A sole can roll, the selected vertex may not touch the floor, and an estimated stride need not be the artist's intended game speed. This check does not assess penetration, knee motion, visual quality, seam continuity or support accuracy. Two TPS variants per gait also share much of their motion.

### RC7 follow-up · not blind

After seeing the failures we changed the Three.js adapter, **not** the contact solver, assets, comparison windows or threshold. It now resolves an extra articulated shin below a named knee, consistent Leg/LowerLeg/RearFoot side labels, and Portuguese leg names. This is a compatibility regression set from now on, not an independent estimate of generalization.

[All RC7 rows](followup.json). Eight paired replays, seven lower peaks, one unchanged bypass, six without a comparison. **Five of 14** passed the full rule (two of eight characters); four crossed from ≥10 mm to <10 mm. Those four are different takes from **one** TPS player. The figures below are the worse foot's horizontal excursion in the selected window, in mm. Each row has its own travel; there is no speed sweep.

| Take | Source | RC7 | Outcome |
| --- | ---: | ---: | --- |
| TPS player · running, armed | 47.34 | 1.53 | Pass |
| TPS player · running, unarmed | 19.89 | 1.52 | Pass |
| TPS player · walking, armed | 12.17 | 2.34 | Pass |
| TPS player · walking, unarmed | 19.07 | 2.34 | Pass |
| TPS red · walk | 356.37 | 356.37 | No support found; unchanged |
| Caetano · walk | 53.25 | 19.81 | Above threshold |
| Caetano · run | 118.71 | 10.54 | Above threshold |
| Hiker · walk | 2.82 | 1.64 | Pass; already under 10 mm |

RobotExpressive and Mini (four clips total) still lack the required chain. Mannequiny has animated non-uniform scale. Rosalie has ambiguous toe markers. Neither is silently remapped. Hiker uses a headless geometry-only Meshopt decode; the web importer does not support its compressed textures. For a browser reproduction, load `tps-player.glb` in **Repair your own GLB**, select `running_gun-cycle`, keep the automatic defaults and repair. The web tool shows the motion, not the independent window measurements above.

### Motion between contacts

[Replay diagnostics](flow.json) cover every comparable clip at 60 Hz over two cycles, including the seam. They measure peak frame displacement and the RMS and peak of second position differences × 60² in world space. On ankle-only rigs `toe` is the same marker as `ankle`. The `raw` branch is matched playback from `rawClip` for these diagnostics, **not** the independent skin scorer used for the pass criterion.

On the split-shin player the automatic point solve now leaves the original body trajectory unchanged on all four clips. Allowing a 60 mm body budget unconditionally (explicit `maxRoot: 0.06`) raised the armed walk's peak step of the pelvis from 26.05 to 40.00 mm per frame, even though its pins could be reached by the legs. Keeping the original pelvis does **not** prove that the movement looks equally natural. On the armed walk knee RMS acceleration still rises from 11.94 to 20.38 m/s² and ankle RMS from 15.42 to 17.81 m/s². Three of the four player clips increase ankle RMS. Judge the full movement, not just the sliding result.

### Run locally

Recorded with Node 26.13.1. The recorded run **exited 1** after reporting the two `bake-error` rows; expect the same nonzero status on replay. A completed report with `*-error` rows is distinct from an aborted checksum, cache or dependency check. Input acquisition used the pinned URLs in the manifest; the first TPS player download timed out and a fresh complete download succeeded. No incomplete file was evaluated.

Use the source tree with its pinned Three.js dependency installed. [Input manifest](inputs.json) · [machine-readable results](results.json). Supply an absolute cache directory **outside** the repository; the model files total 60,801,492 bytes. The explicit `--download` mode only fetches and checks missing files. Alternatively place the exact downloads at `<cache>/<id>.glb`. Every evaluation reads local files only. It prints results and leaves the checked-in record alone unless `--write` is specified.

```sh
export GROUND_BLIND_CACHE=/absolute/path/outside/the/repo
node research/ground-blind/bench.mjs --download
# Offline replay against the pinned archive, without updating the record:
npm run bench:ground:blind
node research/ground-blind/replay.mjs --rc7
# Same inputs, scoring code, windows and thresholds; current adapter:
npm run bench:ground:followup
npm run bench:ground:followup:flow
```

The replay wrapper extracts RC6 or RC7 from pinned archives or copies the current implementation into a disposable tree. It runs the original scorer unchanged, checks for a complete report and compares it with the relevant record (numbers rounded to seven decimal places, excluding Node version). Exit zero means **the record including any failures was reproduced**. The explicit maintainer commands `node research/ground-blind/replay.mjs --record-current` and `node benchmarks/ground-flow.mjs --external --write` replace only `rc8.json` and `flow-rc8.json`. The old reports and original protocol remain unchanged.

For browser playback use the same GLBs in **Repair your own GLB**. The scorer skips material loading. Mini's geometry and animation are internal but its texture is separate: select `mini.glb` together with the upstream [colormap.png](https://raw.githubusercontent.com/mengfoong-dev/codex-candidate-assesment-system/5668a82ab65fdfa78a6b5cc4fde946e8bb79334f/apps/incident-room/assets/third_party/kenney-mini-characters/Textures/colormap.png) (SHA-256 `0d4947d34ff32acf4a359c7f22ca784e057e7e72f622170a9a77b6fc88fdb70e`). Hiker uses the browser's bundled Meshopt and Basis transcoders in RC8. Neither model needs remote fetches at playback.

## Credits and rights

The evaluation still reads the eight originals from a separate cache. The interactive gallery now includes an unchanged CC0 copy of [Hiker](../../studies/12-ground/people/hiker.glb), one of these eight inputs. Its 1 m/s gallery example uses a different speed condition. Casual Walker is a related gallery example, not a ninth benchmark character. The other seven original models are not distributed here. The manifest contains the direct file and corresponding rights notice for each source revision. Credits are not endorsements. Please retain the upstream notices if using the assets separately.

- [RobotExpressive](https://github.com/mrdoob/three.js/tree/3927a1ffcee160651548290b611850d55962bc1b/examples/models/gltf/RobotExpressive): Tomás Laulhé (Quaternius), converted and edited upstream by Don McCurdy. [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).
- [Mannequiny](https://github.com/GDQuest/godot-3d-mannequin/tree/d48a4fdb49a3930f38cdbeb854cf5be3ae4b6b2a): Luciano Muñoz, [GDQuest and contributors](https://www.gdquest.com/), art [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- [TPS demo](https://github.com/godotengine/tps-demo/tree/a82f15448e9b015440d3bbdf5e10801b260c4e9f): player and red enemy © 2018 Juan Linietsky, Fernando Miguel Calabró, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). The project also credits GameTextures.com for original Substance Painter materials.
- [Mini Characters](https://kenney.nl/assets/mini-characters) by Kenney, [v1.0 mirror notice](https://github.com/mengfoong-dev/codex-candidate-assesment-system/blob/5668a82ab65fdfa78a6b5cc4fde946e8bb79334f/apps/incident-room/assets/third_party/kenney-mini-characters/LICENSE.txt), CC0 1.0.
- [Rosalie Blackwood](https://github.com/Bonbon-izo/rosalie-blackwood-character/tree/83fefee26b015d7622ea19607213b50685731a9d) © 2026 BonBon, [MIT](https://github.com/Bonbon-izo/rosalie-blackwood-character/blob/83fefee26b015d7622ea19607213b50685731a9d/LICENSE).
- [Rally co-driver Caetano](https://github.com/kayquer/scitizia-pessoas-64/tree/06fb177e7936275010dcd2523a1db0b0ff236b26) by Kayque Rotondo, CC0 1.0.
- [Hiker v1 LOD0](https://tevy.dev/models/hiker) by tevy.dev, CC0 1.0.
