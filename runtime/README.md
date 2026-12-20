# Motion Stride · local research build

**Choose a legal walking speed, or fit the clip to a speed you already need.** Installs from `npm install ./motion-stride-0.1.0.tgz`. No registry publication. Pure ESM, no solver dependencies. Install `three@0.187.0` separately for the Three adapter. Use modern browsers with ES2023 arrays or Node 22+. No assets, network calls or training.

## An in-place Three.js loop

```js
import {compileClip} from 'motion-stride/three';

// Example labels for Quaternius UAL1 Standard, Walk_Loop. Substitute *your* markers and windows.
const map = compileClip({
  scene: gltf.scene, clip: gltf.animations.find(c => c.name === 'Walk_Loop'),
  axis: [0,0,1], frames: 40, speed: [0,3], tolerance: .004, offset: .045, rate: .6,
  contacts: [{name:'L', node:'ball_l', start:5, end:20}, {name:'R', node:'ball_r', start:25, end:40}]
});
const pace = map.pace({playback:[.8,1.25]});   // compile once per rig
const actor = pace.player(1.30);             // m/s; closest admissible factor to 1×
if (!actor) throw Error(`Unreachable speed; available: ${pace.speeds}`);
world.add(actor.root);
// In your render loop: actor.seek(elapsedSeconds);  // absolute, not dt
```

At fixed 1× use `map.range(0)` and `map.player(0, speed)`. A failed request returns `null`. Inspect `map.explain(0, speed)` for a limiting cycle or `map.best(0, speed).tolerance` for the *minimum* error achievable in the model. The first parameter is the body blend; optionally supply `to:{scene,clip}` at compilation. Only affine projected marker positions are covered: provide the actual intermediate `{scene,clip}` as a third player argument for `0 < blend < 1`. The adapter checks every labelled sample. Rotation/scale changes across body sizes need not be affine.

## Let the marker roll

```js
import {fitRollingClip} from 'motion-stride/three';

// Supply the actual loaded intervals and local marker locations on your rig.
const {actor, fit, request} = fitRollingClip({
  scene, clip, frames:60, axis:[1,0,0], speed:[0,3], tolerance:.005, offset:.03, rate:.30,
  contacts:[{name:'L', start:0, end:36, heel:{node:'HeelL'}, ball:{node:'BallL'}},
            {name:'R', start:30, end:66, heel:{node:'HeelR'}, ball:{node:'BallR'}}]
}, 1.2);
console.log(fit.switches, fit.tolerance, fit.accepted); // within-stance indices, metres, passed
if (actor) world.add(actor.root);                      // then actor.seek(elapsedSeconds)
```

Each marker can specify a local `offset:[x,y,z]`. Handoff is a shared sample: heel through the switch, ball from that switch. `window:[lo,hi]` optionally restricts the allowed switch indices relative to the start; both sides require ≥2 samples. No loaded sample can be dropped. `fit` includes an offline diagnostic solution even on failure; `actor` is then `null`. In Node, `import {auditRoll} from 'motion-stride/audit'` and `auditRoll(request,1.2,fit)` to check the winner and its covering proof. Large combinatorial cases can be expensive; compile off the frame path.

### Prefer the original pace, change only when needed

Pass `playback:[.95,1.05]` in the same `fitRollingClip` options. That single call jointly chooses both transfers and the closest feasible playback to 1× at the requested world speed. Check `actor` before using `actor.playback`. If nothing works, `fit` describes the best marker error at the nominal (or nearest allowed) clock, **not** an executable fallback. `fit.overlapFloor`, when present, gives a necessary error in metres that no common translation or uniform tempo change can beat. `fit.exclusions[0].proof[0].steps` in that case gives two contradictory observations. Marker IDs `2*k` and `2*k+1` denote heel and forefoot of input contact `k`; `i` and `j` index the original windows of `from` and `to`.

The data-only API is `fitRollPace(input, speed, playback)` from `motion-stride/roll`. Verify `auditRollPace(request, speed, playback, fit)` from `motion-stride/audit` (Node only), **not** the fixed-clock audit. Exclusions can be serialized as JSON. This is a joint search, not post-hoc time scaling. Prefer preprocessing to calling it inside a render loop.

## Without Three

```js
import {compileStride, contactLimit, compilePace} from 'motion-stride';
const input = {frames:4, duration:1, speed:[0,2], tolerance:.005, offset:.05, rate:.30,
  contacts:[{name:'L', start:0, x:[.25,0,-.25]}, {name:'R', start:2, x:[.25,0,-.25]}]};
const map = compileStride(input);
console.log(map.range(0), map.at(0,1).position(3.5)); // [0.98,1.02], world X after 3.5 s
console.log(contactLimit(input).gaps);                // no uncovered edges
console.log(compilePace(input,{playback:[.8,1.25]}).range(1.1));
```

`x` is an array of consecutive in-place forward samples in metres; optional `to` supplies the second size. For `fitRoll(input,speed)` from `motion-stride/roll`, give each contact equal length `heel` and `ball` arrays instead of `x`. The search range `speed` and all answers use m/s. `frames` counts equal intervals per loop, contact ends are inclusive and can cross the seam. `duration` is the nominal clip period. The periodic translation starts and ends at zero on top of constant world travel; `offset` (m) and `rate` (m/s) bound only that correction. `tolerance` (m) limits absolute **forward** distance from one fitted stationary anchor per plant. Read output arrays as immutable.

Use a looping non-additive action, unique bindings and an identity world parent. The clone retains the original scene's parent transform. Keep speed/body fixed during the loop. This does not estimate contacts, infer a pose, change the skeleton, guarantee subframe, sole, vertical or lateral behavior, simulate forces, or certify visual quality. MIT. Source experiments and third-party motion data are not bundled.
