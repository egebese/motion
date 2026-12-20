# WBDS force holdout

**Selection fixed before fetching the v6 files for this split.** Take codes **35–42** inclusive, the last eight consecutive IDs in the [original study's 01–42 numbering](https://pmc.ncbi.nlm.nih.gov/articles/PMC5922232/), to sample later participants without selecting individuals by age or performance. The [stride studies](../stride-data/README.md) used 01–16; the [original force benchmark](README.md) used 17–22. This is a local design record, not an external preregistration.

Use the same `capture.py` extraction as `samples.json`: T02, T05 and T08 for each participant, both feet, **[5, 10) s**. Retain all 24 keys in code then condition order. No substitutions, gap filling, resampling, or selection by stance count or solver output. Keep an `excluded` reason instead of a partial trial for any zero or nonfinite required marker coordinate, nonfinite vertical force, or invalid loaded center of pressure. Clock, speed, archive or belt assignment failures stop extraction.

For valid trials, `speed` is the published treadmill speed in m/s. `delta` stores 750 frames at 150 Hz, left then right, GTR/Knee/Ankle/MT1, XYZ, rounded to 0.01 mm after subtracting (2000, 0, 1200) mm, differenced per coordinate from an initial zero. `loads` stores left and right half-open runs of Fy1 and Fy2 ≥40 N on the 300 Hz crop clock (indices 0–1499), including short and edge runs. Force row 1 aligns with marker time zero. Loads are labels, not inputs.

## Extraction accounting

The v6 metadata identifies all eight selected adults as `Older`. **12 of 24 trials from six adults** remain: four T02, five T05 and three T08. Codes 36 and 39 have no valid trial. Missingness is substantial and uneven; this is not a balanced speed comparison or a population sample.

Each invalid cell gives the first failed coordinate and zero-based frame in the original recording. “Absent” means neither marker nor force file was listed in either `WBDSinfo.csv` or `WBDSascii.zip`; it is not evidence of an unloaded trial. These missing recordings are exclusions, not archive errors. Inconsistent or partial listings stop extraction.

| Code | T02 | T05 | T08 |
|---|---|---|---|
| 35 | valid | valid | valid |
| 36 | R.KneeX 759 | R.KneeX 750 | absent |
| 37 | valid | valid | absent |
| 38 | valid | valid | valid |
| 39 | R.AnkleX 1254 | R.AnkleX 1292 | absent |
| 40 | L.AnkleX 751 | L.MT1X 769 | valid |
| 41 | valid | valid | R.MT1X 1136 |
| 42 | R.AnkleX 1107 | valid | L.KneeX 1057 |

## Reproduce the fixture

From the repository root with Python 3, network access and a sparse-file-capable temporary directory. The shared [range reader](../stride-data/extract.py) checks the v6 metadata digest, exact HTTP ranges and ZIP member CRCs. Exclusions also print to stderr. Without `--holdout`, `capture.py` still emits the original 17–22 cohort.

```sh
python3 research/ground-force/capture.py --holdout > /path/to/holdout.new.json &&
  cmp /path/to/holdout.new.json research/ground-force/holdout.json
```

`holdout.json`: 858,018 bytes; SHA-256 `c0440d39c0c3748e853bdd811d46dad097c0b57dd88efe680e7cb27737135a2e`.

## Independent replication after the first result

First-pass recovery was worse than 10 mm on eleven stances, all from one trial. Do **not** retune the two-foot estimator to that person. Freeze the same tests and the remaining contiguous codes **23–34**, all 36 trial keys, before fetching them. Additionally test a separate *informed* control where the game supplies the exact change in velocity, as it can when editing an existing clip. This is not a motion-only estimate. No contact labels go to any solver. Generate `replication.json` with `python3 research/ground-force/capture.py --replication`. The same source, license, attribution, transformations and exclusions apply to both fixtures.

`replication.json` SHA-256 `3e5c25d7bfc69345c3fe94186950bab48792c0eefa9a4d7225bac874cbff33a7`. 26 of 36 recordings from 11 people contributed 235 complete stances. T08 was absent for codes 28, 29 and 32. Missing coordinates excluded 24 T05/T08, 25 T02, 29 T02/T05, 33 T08 and 34 T02. [Per-trial exclusion reason and frame](roll.json): `replication.stress.adaptive.summary.excluded`. No replacements. Record 23 T08, a failed estimate, was **included** with the fall-back treatment.

## RC3 final participants and independent speed condition

The [version 6 record](https://api.figshare.com/v2/articles/5722711/versions/6) lists 51 participants, not the original paper's 42. For codes 43–51 the same T02/T05/T08 selection yields 18/27 usable trials, all nine T08 absent. Both legs entered the pose estimator; only the right belt registered a signal in all 18 five-second crops. `null` denotes an identically zero force channel, not an unloaded leg. The first extraction encoded absent channels as `[]`, yielding invalid precision. The re-extraction excludes these channels from occupancy scoring; all right-stance trajectories, counts and errors were unchanged. 69 complete stances after excluding 18 edge and 40 short runs. Do not cite this as bilateral validation.

After observing the absence of T08, add a separate fixed T07 cohort (codes 01–42, 130% condition). Of 42 slots, two files were absent (32, 39) and six failed marker validity (20, 24, 29, 36, 38, 40). 34 trials, 352 complete stances. Repeated participants, new speed trial, not an expansion of the new-subject cohort. No speed, validity or force threshold changed.

```sh
python3 -B research/ground-force/capture.py --final > final.new.json
python3 -B research/ground-force/capture.py --fast > fast.new.json
cmp final.new.json research/ground-force/final.json
cmp fast.new.json research/ground-force/fast.json
```

SHA-256: `final.json` `ff42bbf7fb19132309ecc31b97a36f88191e69db739172aff2f1d05b1a6335c8`, `fast.json` `11dc9f7eaabb3bb3db2671d6a2413f5fc0f8bcada916c323cf8ff1d1f401b4a6`. Exact per-trial exclusions in [phase.json](phase.json). `scoredSides` uses 0 left, 1 right. Same source, credit, license and numerical transformations as above.

## RC4: new trials, not new people

[Protocol](../../ground/PLAN.md) · [straight](adaptive.json) · [variable speed and turning](dynamic.json)

For T06, request all codes 01–42, retaining the same time crop, validity and loading rules. No substitutions. Six recordings were excluded for missing markers (24, 29, 36, 39, 40, 41; exact frame in `transfer.stress.adaptive.summary.excluded`). The other 36 provided both force channels and 338 eligible stances. The input file was staged separately and not scored until the estimation rules were fixed. Participants can overlap with development data; no claim of subject independence.

```sh
python3 -B research/ground-force/capture.py --transfer > transfer.new.json
cmp transfer.new.json research/ground-force/transfer.json
```

`transfer.json` SHA-256 `a1152cf157195fde6ec114fa3c9d64c8167c6203a2680f356fcc5c3f797e0dd7`. Same licensing and data transformations as below. The first-pass Wasm (`0a816873d2783dc737c60d70b6d7ec344812a92c646683b66fb81b8ebeb5601f`) preceded a numerical knee-boundary fix for editor parity. All six straight cohorts and all twelve dynamic cohort/condition results matched that pass exactly after the fix, except the binary digest. The separate skinned-vertex replay is measured on the shipped build.

## RC5: slower recordings, not new people

[Protocol](../../ground/PLAN.md) · [Frozen initial results](first-rc5.json) · [Straight](landing.json) · [Changing speed and turns](curves.json)

All T04 records for codes 01–42, same crop, sampling, marker checks, force thresholds and exclusions as above. Seven missing-marker exclusions: 29, 35, 36, 39, 40, 41 and 42. The first failing sample of each is in `pivot.json`. The remaining 35 files gave 281 full stances. The input SHA-256 is `16a8b3ff34dd976edd187314c39f967d9787f5a54203831113731e1cdedd2a35`. The first binary is archived as [first-rc5.wasm](first-rc5.wasm); the results include its SHA-256. Only that first pass preceded inspection of these files. The later shock fix, rig changes and offset experiment are development results.

```sh
python3 -B research/ground-force/capture.py --pivot > pivot.new.json
cmp pivot.new.json research/ground-force/pivot.json
```

## Data credit and changes

Claudiane Fukuchi, Reginaldo Fukuchi and Marcos Duarte (2018), [A public data set of overground and treadmill walking kinematics and kinetics of healthy individuals](https://doi.org/10.6084/m9.figshare.5722711.v6), Figshare v6. The numerical subset with the selections, translations, encoding and thresholding above is shared under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) ([rights record](https://api.datacite.org/dois/10.6084/m9.figshare.5722711.v6)). [Methods: PeerJ 6:e4640](https://doi.org/10.7717/peerj.4640).
