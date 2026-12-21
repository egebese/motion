# Motion Ground

**Find a sliding foot in a GLB, try a correction, and inspect what changed.** Motion Ground is an offline editor for game animation. It pairs the original with a baked take, reports which foot moved and when, and can reject a bad edit without overwriting the input. Playback does not need our solver.

**Open-source research preview · JavaScript RC9 / Rust RC8.** The [external test](research/ground-external/README.md) failed the general release gate. Use this with a known game speed or a reported stance, not as unattended cleanup for an animation library. The original code is [MIT-licensed](LICENSE); [third-party terms](ground/THIRD_PARTY.md) apply to the corresponding assets and dependencies.

[Watch the 29-second demo · 1080p](https://raw.githubusercontent.com/egebese/motion/main/exports/motion-ground.mp4) · [Installation](ground/GETTING_STARTED.md) · [Source kit](exports/motion-ground.zip) · [Offline site](exports/motion-ground-site.zip) · [Evidence](ground/RESULTS.md)

## Try a real bug

Node 22.12+, npm and Python 3. From this checkout:

```sh
npm ci --ignore-scripts
file=studies/12-ground/people/hiker.glb
node ground/cli.mjs inspect "$file" --clip walk --speed 0.60
node ground/cli.mjs fix "$file" --clip walk --speed 0.60 -o repaired.glb --report repair.json
node ground/cli.mjs compare "$file" repaired.glb --clip walk --speed 0.60
npm start
```

Open [Hiker at 0.60 m/s](http://127.0.0.1:4181/studies/12-ground/try.html?example=hiker&speed=0.60). Choose **Feet**, slow the clock and compare **Auto** with **Doctor**. The earlier `autoRepair` missed the left support. The film shows that failure and an animator's [one-foot override](ground/README.md#when-the-automatic-pass-misses-one-foot), not the new automatic result. Doctor recovered that support without a supplied side or interval. Its [saved receipt](ground/evidence/hiker-auto.json) measures **388.92 → 0.0054 mm** on its own inferred spans after reopening the [edited file](ground/evidence/hiker-auto.glb). The film uses shorter fixed windows; do not compare the two numbers directly. The measurement is one point per shoe, not a guarantee about the sole or the whole stride.

![Hiker walking at 1 m/s on the same clock: untreated and automatically repaired, with slide measured separately for each boot](ground/evidence/hiker-comparison.jpg)

Already have a report? Give the [agent skill](skills/motion-ground/SKILL.md) a clip, speed, side and times. The [CLI and MCP](ground/GETTING_STARTED.md#diagnose-and-repair-a-file) accept structured data, not an interpretation of a video. Check `status` and `reasons` per action. A command can succeed and **refuse** the edit.

## Play the same input twice

| Local comparison | What changes | Where it breaks |
| --- | --- | --- |
| [Sightline](http://127.0.0.1:4181/studies/12-ground/scenarios.html?game=action) | Aim walking, crouching and pace | Cross-fades are counted but not scored as complete stances. |
| [Three Builds](http://127.0.0.1:4181/studies/12-ground/scenarios.html?game=rpg&build=tall) | Thigh and shin lengths, not just mesh scale | Switch to automatic contacts: on long legs the edit can increase drift. |
| [Low Line](http://127.0.0.1:4181/studies/12-ground/scenarios.html?game=tactical) | Crawling, kneeling, hands and forefeet | Knees are not pins. Fast automatic crawling can miss every stance. |

Use **Enter** to play, **V** to change camera and **E** to replay the input log. The two panes use one simulation clock, rig, camera setup and command stream. The default uses authored support labels. Try `&contacts=auto` to test detection. [Three.js](http://127.0.0.1:4181/studies/12-ground/native.html) · [Blender](demos/blender/README.md) · [Unity](demos/unity/README.md) · [Unreal](demos/unreal/README.md). The native demonstrations use different characters across hosts, not four independent evaluations of one rig.

## What the measurements support

**Best-supported use:** the game adds a known velocity without changing a moving clip's clock. With +0.12 m/s lateral travel, median *added* drift fell from 72.00 to 0.52 mm on the source and 0.59 mm on the transferred shoe. Final transfers reused the source timing. This [post-discovery test](research/ground-external/README.md#follow-up-what-drift-did-the-game-add) is not an automatic cleanup rate. Absolute median slide remained 16.64 and 33.34 mm, and jerk usually increased. Use `adaptTravel` when the game knows its change; use `motion inspect` for an unknown defect.

- **Known assets:** after adapting to eight characters, 14/14 passed a slide test. [Seven clips increased sole acceleration](research/ground-blind/flow-rc8.json). A pin can still look wrong.
- **New recordings:** first attempt, 107/576 native and 71/576 transferred passed. The reference could mistake a deliberate drag for a plant. [All attempts, strong IK controls, travel-only follow-up and failures](research/ground-external/README.md).
- **Developer effort:** in [one paired coding exercise](research/agent-repair/README.md), the library solution took 16 lines versus 249. It passed fewer hidden cases on the first attempt. This does not establish general productivity or quality superiority.
- **Originality:** [other systems already diagnose, edit, measure and roll back](research/ground-release/PRIOR_ART.md). The deliverable is an inspectable workflow, not a claim to have invented contact editing.

[Runtime and adapters](ground/README.md) · [Packaging](BETA.md) · [Distribution audit](research/ground-release/RIGHTS.md) · [Editable film](workflows/film/README.md). Earlier studies below test different objectives and edit permissions.

## Earlier studies

**How much should a movement change between bodies?** Motion measures when a movement is feasible, where it breaks down and which edits help. The first nine studies use synthetic inputs. Study 10 adds measured gait data and a game animation.

### [11 — Keep pace with a cart](http://127.0.0.1:4181/studies/11-escort/)

Start with one mannequin and the same walk in both lanes. Set the game speed to **1.70 m/s**. Find out why Patrol is rejected and which walk replaces it without slowing the cart. [Game integration](studies/11-escort/game.mjs) · [Editable Blender character](characters/gauge/gauge.blend) · [Measurements and limits](studies/11-escort/README.md) · [Closest alternatives](research/escort-prior.md).

Two independent implementations of the same model passed the same 121 of 360 cases. **The library did not reduce slide more than a good custom implementation.** It offers a ready-made solution, a checkable reason for refusal and less integration code. At the default tempo limit, at least one of three clips covered 39 of 40 game speeds. No single clip covered every speed.

### [10 — Match a walk to game speed](http://127.0.0.1:4181/studies/10-stride/)

Given an in-place walk and contact intervals, find the speeds it supports without editing joint angles. For example, `map.pace({playback:[.8,1.25]}).player(1.30)` chooses the valid playback rate closest to 1× for 1.30 m/s. `fitRollingClip` chooses heel-to-forefoot transitions for both feet together. It returns no player when the constraints conflict. The bound applies to **forward point error on labelled samples**, not full 3D contact or physical validity.

[Download the package](exports/motion-stride-0.1.0.tgz) · [Use it in a project](runtime/README.md) · [Three.js](integrations/three/stride.md) · [Math and counterexamples](studies/10-stride/README.md) · [Measured gait results](BENCHMARKS.md#stride-and-pivot-transfer). `npm run pack:stride` builds locally without publishing. `npm run bench:stride` measures the independent replication group. [Data credit: CC BY 4.0](research/stride-data/README.md#data-credit-and-changes). The data are not part of the package.

**Heel transfer and tempo together:** pass `playback: [0.95, 1.05]` to `fitRollingClip` while holding game speed constant. Across [105 gait cycles](research/stride-roll/tempo-results.md), the number within 5 mm rose from 81 to 100. In the remaining five, simultaneous foot measurements conflict. Changing tempo or translating the body alone cannot resolve that conflict. Simpler methods also reached the same pass count. Run `node research/stride-roll/tempo.mjs` to compare all groups and baselines.

### Run the studies

Use Node.js 22.12+, npm and Python 3. From the repository root:

```sh
npm ci --ignore-scripts
npm start
```

Open the [study catalog](http://127.0.0.1:4181/). Once dependencies are installed, the bundled examples run locally without a hosted model, API key or external character download. Some replication benchmarks require separately licensed data. Stop the server with `Ctrl+C`.

### [09 — Recover with a physical step](http://127.0.0.1:4181/studies/09-landing/)

Use a 12 cm sole and a +120 N push. The fixed-foot character slides while the stepping character lands 17 cm ahead. The controller recovered in all 102 destabilizing conditions, taking a step in 81. Another 24 conditions did not upset balance. This experiment starts at rest; it does not improve Study 08's score by changing its foot targets. [Method](studies/09-landing/README.md) · [Measurements](BENCHMARKS.md#articulated-step-recovery) · `npm run bench:landing`.

### [08 — Track movement with fixed foot targets](http://127.0.0.1:4181/studies/08-tracking/)

All 521 previously simulated cases now meet the same thresholds, including six failures under a +120 N forward push. Of 307 previously rejected requests, 239 reached simulation and 149 passed. Overall: **515/828 → 670/828**. The remaining 68 refusals are separate from 90 physics failures. [Method](studies/08-tracking/README.md) · [Comparison](BENCHMARKS.md#tracking-after-inverse-refusal) · `npm run bench:tracking`.

### [07 — Recover in one step](http://127.0.0.1:4181/studies/07-step/)

Apply a +36 N·s impulse to Study 04's simplified balance model. Seek to touchdown, then increase swing duration to 0.60 s. Reaching far enough and arriving in time are different constraints. This does not mean the articulated character in Study 06 took a step. [Method](studies/07-step/README.md) · [Results](BENCHMARKS.md#one-step-recovery) · `npm run bench:step`.

### [06 — Limit rail acceleration](http://127.0.0.1:4181/studies/06-guard/?example=steady)

Compare the original and guarded controllers under the same push. In the +30 N example, foot slide falls from 107.3 mm to 5.2 mm. Jump to the first violation and inspect single-step peaks on the chart. In the [late push](http://127.0.0.1:4181/studies/06-guard/?example=timing) example, change the duration in the program editor. Download the result to inspect acceleration at every physics step.

Tracking and actuator limits held together in 515 of 521 simulated conditions. Including 307 requests that did not reach simulation gives 515/828. All six simulated failures involved a +120 N forward push lasting 0.1 s. The foot targets were unchanged. [Method](studies/06-guard/README.md) · [Measurements and reasons for refusal](BENCHMARKS.md#measured-rail-control) · `npm run bench:guard`.

### [05 — Forward physics lab](http://127.0.0.1:4181/studies/05-forward/)

Track a plan with actuators in MuJoCo. The feet are not glued to the floor. Compare three controllers under identical initial conditions, loads and joint limits. Change the unexpected push from −30 N to +30 N and track foot slide, hip error and time under the minimum contact load. `npm run bench:forward` runs the primary evaluation; `npm run bench:forward -- --challenge` runs the separate challenge. [Method](studies/05-forward/README.md) · [Results](BENCHMARKS.md#forward-tracking).

The sliding torso reached forward simulation for 100 of 165 requests. All 100 met the tracking thresholds. It completed 52 of 54 motions in the separate challenge. A 60 Hz trace misses short rail-acceleration spikes, so this does not establish that the actuator stayed below 5 m/s² at every physics step. [Failures and raw data](BENCHMARKS.md#disturbance-and-transfer).

### [04 — Return to balance](http://127.0.0.1:4181/studies/04-recovery/)

Apply a +18 N·s impulse on level ground. With a 0.10 s response delay the mass returns to tolerance at 1.400 s. In the [late response](http://127.0.0.1:4181/studies/04-recovery/?example=late) case, a 0.20 s delay lets the mass leave the capture interval before the controller can act. The [constant-height point mass](studies/04-recovery/README.md) is not the articulated character in Study 03. [Feedback comparison](BENCHMARKS.md#study-04--capture-under-delayed-feedback) · `npm run bench:recovery`.

### [03 — Repair a motion under load](http://127.0.0.1:4181/studies/03-repair/)

Open the [reverse push](http://127.0.0.1:4181/studies/03-repair/#program=%7B%22push%22%3A-65%2C%22strength%22%3A1%7D&frame=0) and compare the tall character side by side. The source has 34 poses it cannot hold. A character-specific geometric solution leaves 18; repair under load leaves none. The largest hip edit is 1.62 cm. The feet and duration are unchanged. Set the edit budget to zero, then increase it again. Check the acceleration-aware result too: only 71 of 119 scorable frames pass in motion.

**Test the entire movement.** [Moving repair](http://127.0.0.1:4181/studies/03-repair/?solver=motion) changes only hip height on the same skeleton. The [sliding torso](http://127.0.0.1:4181/studies/03-repair/?solver=carriage) uses a different synthetic anatomy. On the default tall body, the three methods pass 70, 92 and 119 frames respectively; the two endpoints cannot be scored. Step through the failed frames. The arrows show static forces; the acceleration-aware row reports the moving result.

[`npm run bench:motion`](benchmarks/motion.mjs) compares the methods on [the same 165 requests](benchmarks/motion.csv). Complete motions on the fixed body rose from 5 to 19. The sliding torso covers 114 requests. [Measurements](BENCHMARKS.md#moving-repair) explain the remaining 51. This is not forward simulation. [Fixed body program](motion-programs/moving.json) · [Sliding torso program](motion-programs/carriage.json).

- [Repair method](studies/03-repair/README.md) · [Measurements](BENCHMARKS.md) · `npm run bench:repair`.
- [Editable load program](motion-programs/carry.json) · [Agent workflow](workflows/README.md) · [Blender, Three.js and Unreal transfer](integrations/README.md).
- `npm run verify -- motion-programs/limit.json new-review` writes the editable program, poses, checks and a browser link to a new directory. `npm run export -- new-trace.json` writes the solved samples of the default experiment.

| Example | Edit | Play | Inspect |
|---|---|---|---|
| Tall · 65 N | [Blender](exports/blender/motion.blend) | [GLB](exports/blender/motion.glb) | [Program](exports/limit/program.json) · [Unreal](exports/unreal.json) |
| Medium · overlapping loads | [Blender](exports/carry/blender/motion.blend) | [GLB](exports/carry/blender/motion.glb) | [Program](exports/carry/program.json) · [Unreal](exports/carry/unreal.json) |
| Insufficient friction | [Request](exports/slip/request.json) | No motion generated | [Reason for refusal](exports/slip/review.json) |

Choose a program or trace in the program editor. The browser solves the program again. Blender files are editable; each GLB carries only the sampled motion. `MotionTrace` and `MotionTrace1` in the [Unreal project](integrations/unreal/MotionTransfer.uproject) are marker sequences, not skeletal controllers. [Measurements and known collision error](BENCHMARKS.md#host-readback--pose-fidelity-is-not-contact-validity).

### [02 — Hold a stance under load](http://127.0.0.1:4181/studies/02-load/)

Can a character hold a pose when the feet are on target? Distribute force between the feet while checking sole length, friction, ankle angle and six joint torque limits. Each frame is a separate static hold. Playback is not dynamic simulation.

- [Open the limit case](http://127.0.0.1:4181/studies/02-load/?example=limit). Inspect frame 60 on the tall character with torque multiplier 0.80. Switch from a shared curve to an independent one. Both reach the foot targets, but only one supports that pose with the available torque.
- At 75 kg and 65 N, lower friction to 0.06. The combined horizontal force limit is about 44 N. Stronger joints cannot close the gap.
- Compare the shared and independent methods at 56 cm spacing and a 24 cm rise. Failure to find a shared path does not mean every character fails alone.

`npm run bench:load` runs the paired experiment; `node benchmarks/load.mjs --csv` prints its table. [Equations, example code and conditions](studies/02-load/README.md) · [Results](BENCHMARKS.md#study-02--frozen-frame-statics).

### [01 — Transfer weight between two planted feet](http://127.0.0.1:4181/studies/01-sharing/)

1. Watch the short character's rear foot, then the tall character's front knee. Compare the original and adapted poses at the same frame. Increase the spacing to magnify the gap between the target and the actual foot.
2. Set spacing to 32 cm and rise to zero. Can the characters share one curve? Return to 56 cm and 12 cm. Editing one common curve is not the same as allowing a separate adjustment per character.
3. Set spacing to 85 cm and rise to 36 cm. Changing other characters cannot resolve conflicting limits on one skeleton. Here the correct result is a visible failure.

`npm test` runs the repository tests. `npm run bench` runs the first study's conditions and local timings. `node benchmarks/sharing.mjs --csv` prints the first table. [Method and proof](EXPERIMENTS.md) · [Results](BENCHMARKS.md) · [Limits](LIMITATIONS.md).

## Research guide

- [Findings and the agent-assisted editing experiment](RESEARCH.md) · [Prior work, code, licenses and measurements](PRIOR_ART.md) · [Six research directions](NOVELTY.md).
- [Architecture and host selection](ARCHITECTURE.md) · [Evaluation protocol](research/evaluation.md) · [fal models and APIs](research/fal.md).
- [Decisions](DECISIONS.md) · [Conditional roadmap](ROADMAP.md) · [Progress](PROGRESS.md).

## Edit the source

The [motion program and synthetic rigs](studies/01-sharing/study.mjs) and [constraint solver](studies/01-sharing/solver.mjs) run independently of the viewer. Change `phase` or body dimensions and rerun both the browser and the measurements. To try `solve` without making a new skeleton:

```sh
node --input-type=module <<'JS'
import {solve} from './studies/01-sharing/solver.mjs';
const bands = [[.70,.76],[.80,.87]].map(([lo,hi]) => ({low:[lo],high:[hi],speed:0}));
console.log(solve(bands, 0, .90));
JS
```

The two intervals are 0.04 apart. At a shared value of 0.78, each side reaches its own limit with a correction of at most 0.02. This result says nothing about physical balance.

[MIT](LICENSE) covers only the original work in this repository. Linked publications, datasets, models and libraries retain their own terms.
