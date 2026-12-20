# Motion Ground launch film

`exports/motion-ground.mp4` · 29.2 s · 1920×1080 · 30 fps · H.264 · no sound.

One CC0 character walks the same 0.62 m three times. The film plays the three actions of
[`ground/evidence/hiker-report.glb`](../../ground/evidence/hiker-report.glb) on one stage and reads the slide of each sole off the file while it plays.

| Take in the GLB | Left sole | Right sole |
| --- | ---: | ---: |
| 01 Raw | 240.40 mm | 238.41 mm |
| 02 Automatic | 240.39 mm | 0.70 mm |
| 03 Left foot report | 3.65 mm | 0.70 mm |

Peak horizontal travel of one sole skin vertex per shoe during its observed contact (frames 3–11 left, 15–23 right, of 24), at 0.60 m/s. This is one walk on flat ground, not a general result. The automatic pass missing the left foot is shown, not hidden.

## What is real

- **The footage.** `assets/stage.js` loads the GLB with Three.js and poses it from film time. Nothing is prerendered, generated or simulated during playback.
- **The red lines.** Each is the path of the measured sole vertex during one contact, drawn 0.17 m to the side of the shoe so that the shoe does not cover it. The ticks mark where the sole landed and where it is now.
- **The counting figures.** They are the running horizontal diameter of that path, sampled exactly as `benchmarks/field-score.mjs` samples it. At load the page compares its own final readings with `measured.json` and refuses to render if any differs by 0.01 mm.
- **The typed figures.** Every number in the copy carries `data-mm="<take>.<side>"`. `stage.mjs` refuses to stage a figure that differs from `measured.json`.
- **The code.** `autoRepair(scene, walk, {speed: 0.60, looped: true})` and the two report lines are from `studies/12-ground/report-example.mjs`.
- **Slow motion is labelled** (0.3× and 0.4×). The wide shots run at game speed. The floor grid is 100 mm.

## Reproduce

Node 22.12+, FFmpeg, and the repository's `npm ci --ignore-scripts`. The HyperFrames CLI (0.10.56 here) downloads its own Chrome on first use.

```sh
# 1. Recompute the figures from the shipped GLB and from a live rerun of the example.
node workflows/film/measure.mjs            # exits 1 if measured.json is stale; --write rewrites it

# 2. Assemble a self-contained project outside the repository (copies Three.js and the GLB).
node workflows/film/stage.mjs /path/to/scratch/film

# 3. Check, look, render.
cd /path/to/scratch/film
npx --yes hyperframes@0.10.56 check
npx --yes hyperframes@0.10.56 preview      # edit in the browser; copy changes back to workflows/film
npx --yes hyperframes@0.10.56 render --fps 30 --quality high --workers 2 --browser-gpu \
  --output /path/to/motion/exports/motion-ground.mp4
```

Render takes about 15 s on an Apple-silicon laptop with two workers. Edit the sources here, then stage again; the staged folder is disposable.

## Files

| File | Role |
| --- | --- |
| `measure.mjs`, `measured.json` | The figures, and the sole vertices and windows the stage replays |
| `stage.mjs` | Verifies the copy against the figures and assembles the project |
| `index.html` | Root: import map, font, one host per scene |
| `compositions/stage.html` | The edit: walk speed, cuts between takes, camera keyframes, live gauges |
| `assets/stage.js` | The 3D stage: loads the GLB, measures, draws a frame from a state object |
| `compositions/{hook,name,auto,report,proof,claim,end}.html` | The copy of each beat |
| `STORYLINES.md`, `SPEC.md`, `REVIEW.md` | The pitch, the brief and the review notes |

To retime the film, edit `WALK` (speed), `CUTS` (which take, when the gauges are zeroed) and the camera tweens in `compositions/stage.html`.

## Credits

- Hiker: tevy.dev, [Hiker v1](https://tevy.dev/models/hiker), CC0 1.0. Pose tracks and travel changed by Motion Ground as described in `ground/THIRD_PARTY.md`.
- Three.js 0.187.0, MIT, copied from `node_modules` at staging.
- Roboto Condensed, SIL Open Font License 1.1 (`assets/fonts/OFL.txt`). Inter and JetBrains Mono are supplied by HyperFrames.
- The mark is the Motion mark from the repository's `index.html`.

No sound: there is no licensed music source in this repository. To add one, place a track in `assets/` and add `<audio id="music" class="clip" data-start="0" data-volume="0.9" src="assets/track.mp3">` to the root in `index.html`.
