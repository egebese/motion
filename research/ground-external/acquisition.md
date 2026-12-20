# External inputs · collection v1

Two separate inventories, **not** a set of native animation/model pairs. [inputs.json](inputs.json) lists 64 new character meshes and 693 distinct recordings: 576 gait-labelled takes and 117 controls. [inputs-development.json](inputs-development.json) is excluded: one different character and the seven Neutral takes. The splits share a character family and a capture performer. Neither the character count nor the take count measures independent skeletons or people.

The [source record](sources.json) supplies credits, rights and archive identity. Only manifests and acquisition code are in this repository. Do not put the downloads, animation excerpts, conversions, or model copies in a package, site or pull request.

| Inventory | Extracted bytes | Manifest SHA-256 |
| --- | ---: | --- |
| Evaluation | 2,847,971,930 | `5f6bb2910a5fcc6a77c8599b2ca282ad5fef25c0d304504d45146a35a52155f2` |
| Development only | 29,017,390 | `276425e626d26b58438dae795029044644ed9c159fb8df20149630d1d78c28d5` |

## Obtain and verify

Use Python 3.10+ (standard library), HTTPS access to GitHub and Zenodo, and an absolute cache directory outside the checkout. Allow 5 GB of free space. The first download includes the complete 1.47 GB publisher ZIP, even for development only. Commands below are run from the repository root.

```sh
export GROUND_EXTERNAL_CACHE=/absolute/path/outside/the/checkout
python3 -B research/ground-external/fetch.py --development --download
python3 -B research/ground-external/fetch.py --download
python3 -B research/ground-external/fetch.py
```

Without `--download`, verification reads local inputs only. With it, only missing files are fetched or extracted. A byte count or SHA-256 mismatch is fatal, including on a cache hit; move a corrupt file aside before trying again. Missing, mismatched or unreadable inputs are not permission to replace a take. File names in the manifests are relative to the cache, not the working directory. `--development` selects **only** the excluded development inventory. A complete cache for normal verification needs the files in the selected inventory, not the ZIP. To audit metadata from the original ZIP as well, add `--audit` (combine with `--download` to fetch the ZIP if absent).

`fetch.py` does not execute the assets, load Ground or run comparisons. It verifies hashes and uniqueness; `--audit` additionally reconstructs the inventory using [acquisition.py](acquisition.py), raw models, the original BVH members and publisher cuts. `sourcesSha256` hashes the exact `sources.json` bytes. Preserve the inventories as published; reselecting after failures creates a different study.

## Characters · Polygonal Mind

[100Avatars v24.02.1](https://github.com/PolygonalMind/100Avatars/releases/tag/v24.02.1) by Polygonal Mind, [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Both the tagged release and embedded VRM metadata identify CC0. The [project README](https://github.com/PolygonalMind/100Avatars/blob/ff07c2ad0017819c4e5366656ee1e5bcc4029bd4/README.md) also asks users not to sell unmodified avatars. No assets are distributed or sold here.

Use the standard `.vrm` immediately inside each numbered directory at the pinned revision. Take the first 65 IDs in numeric order; reserve 001 for development and keep **002–065 inclusive** for the bank. No voxel editions, FBX copies, accessories, reskins or extra LODs. The cache suffix is `.glb` because these VRMs are binary glTF 2.0 files. No byte changes, texture stripping or conversion. These are skinned models, **not** a second source of motion. Their VRM extension identifies humanoid bones. The shared Mixamo family has variants: 61 holdout skins with 65 joints, one each with 52, 33 and 55. Avatar 051 lacks a left toes annotation. Do not drop atypical rigs.

`geometrySha256` hashes the lexicographically sorted set of packed little-endian float32 XYZ triples from the base POSITION accessor. All selected bind meshes differ under this check, which ignores texture, index order and duplicate vertices. It does not imply distinct topology, anatomy, rigging technique or author. A motion placed on any of these meshes is a **retarget**; report it separately from native motion. Never multiply the motion denominator by the number of meshes, views, windows or playback rates.

## Recordings · The 100STYLE Dataset

Ian Mason, Sebastian Starke and Taku Komura, *The 100STYLE Dataset*, [Zenodo record 8127870](https://zenodo.org/records/8127870), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) ([terms and disclaimers](https://creativecommons.org/licenses/by/4.0/legalcode)). See the [author's file conventions](https://www.ianxmason.com/100style/) and cite [Real-Time Style Modelling of Human Locomotion via Feature-Wise Transformations and Local Motion Phases](https://doi.org/10.1145/3522618), PACM CGIT 5(1), article 6 (2022). Keep these credits, source and license links and identify changes in any permitted derivative use. No endorsement implied.

Use only unmodified files in `100STYLE.zip` under `100STYLE/<style>/<style>_<code>.bvh`. These are continuous XSens recordings from **one actor**, not 100 performers or authored game loops. Each has a distinct capture identity `motionId`; no cropping, splitting, interpolation, mirroring, retiming, retargeting or synthetic augmentation enters the count. File order is style name in Unicode code-point order, then BR, BW, FR, FW, ID, SR, SW. `animationIndex` is zero. Omit all transition takes (TR1–3), macOS metadata, processed arrays, downstream conversions and every Neutral recording from the holdout.

- BR/BW: backward running/walking. FR/FW: forward running/walking. SR/SW: sidestep running/walking. For each of 96 styles, keep all six as **gait**. These are acquisition labels, not a finding that every frame is cyclic, planted or even moving. They include turns, stops, exaggerated poses and unusual stepping patterns.
- All 99 ID recordings are **idle controls**, even for the following three styles. For non-ID recordings, `Dataset_List.csv` describes LeftHop and RightHop as one-foot patterns, and TwoFootJump as lacking a walk cycle. Their 12 hop and six jump recordings are **controls**, not ordinary gaits. Labeling uses only author metadata before any solver output.
- `startFrame` and `stopFrame` copy `Frame_Cuts.csv` integers. Interpret them here as zero-based `[startFrame, stopFrame)`; the author does not specify boundary inclusivity. The full files include setup, T-poses and tails. `frameTime` is the literal BVH interval in seconds (nominal 60 Hz); `metresPerUnit = 0.01` is a scale convention inferred from limb offsets (Neutral FW thigh/shank approximately 43.74/43.21 units). No force contacts, intended game speed or loop boundaries are asserted.
- In addition to file hashes, `poseFingerprint` screens for repeated pose streams, ignoring headers, root travel, timing declarations, rotation signs and joint order. At 17 equally spaced normalized times over the original file including endpoints, take the nearest frame, round absolute rotations to tenths of a degree, sort the 69 values per frame and hash the concatenated little-endian unsigned 16-bit values. This is a duplicate screen, **not** proof against arbitrary edits. The no-augmentation claim relies on original capture provenance and one row per source member. Left/right-labelled takes are independent source files, not generated mirror copies.

## Prior-use boundary

Selection is by two source allowlists, not by searching previous test failures. No model or motion from the [previous blind inventory](../ground-blind/inputs.json), field examples, Hiker, Casual Walker, Universal Animation Library, Godot controls, GAUGE, or previously used measured walking/force data is selected. Neither new source is a repackaging of those examples. This is a convenience sample of unseen assets in this project, not a random population sample, assurance against exposure elsewhere, or evidence of engine quality.
