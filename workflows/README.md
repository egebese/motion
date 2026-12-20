# Auditing motion programs locally

**Reopening a saved Study 03 program.** The three fixed skeleton names are `Short`, `Medium` and `Tall`, in that order. If an older resolved file fails with `bodies[i].name is fixed`, use its editable request or copy its program and omit only the `name` field from each body. Keep the body order, dimensions, limits and loads. Run `verify` into a fresh directory. Do not edit a saved trace or reuse checksums from a previous review.

## Optional moving-frame gate

`npm run verify -- motion-programs/moving.json NEW_DIRECTORY` tests height alone. Substitute `motion-programs/carriage.json` for a **different** waist mechanism. Inspect [the rigid bundle](../exports/moving/review.json) and [the rail bundle](../exports/carriage/review.json). The reviewer recomputes ground reactions for the selected trajectory and [independently propagates the resulting wrenches](audit-motion.mjs) from the ankles up the rods. Check `attempts[].replay` and `cases[].replay`, not just the static metrics.

For either opt-in, `review.json.status` and `trace.json.movement.outcome` are `ok` only with at least one testable stencil and no failures. `partial` or `unscored` writes a diagnostic trajectory and exits 3; `refused` writes no frames and exits 2. `export` uses the same exit rules. `trace.json.status` alone only says whether sampled poses exist. `movement.statuses` records every moving verdict, including `unknown`. A `motion.carriage/1` trace includes the extra world-metre `carriage` coordinate on each frame and can be reopened in Study 03. **Do not send it to the rigid Blender or Unreal importers.** The original `motion.trace/1` format has no such coordinate.

## Original static gate

The operator is an external human or coding agent. No hosted model or token is necessary. See the [operator skill](../skills/motion/SKILL.md) and [program constraints](../studies/03-repair/README.md).

```sh
npm run verify -- motion-programs/limit.json /Volumes/T9/limit-review
npm run verify -- motion-programs/carry.json /Volumes/T9/carry-review
npm run verify -- motion-programs/slip.json /Volumes/T9/refusal-review
```

Each target must be new. The first case challenges the peak correction; the second composes a load and overlapping force windows; the last intentionally refuses. `review.json` gives the original and selected mesh resolutions, all attempts, input/trace checksums, a local replay link including the most edited or rejected frame, and the outcome for the other two bodies. The sensitivity runs do not silently substitute another character. Status is for the **selected** rig, its declared schedule and sampled static postures. `dynamics` counts including unknowns are additional diagnostics; a motion is not certified for tracking or safety. A refused motion has no frames. Exit 2 means a recorded refusal; a malformed program, output collision or audit failure is an error, not a refusal.

The [checker](audit.mjs) recomputes protected load windows, the horizontal root path, realized physical link lengths, knee bend branch, ankle tilt, target gap, slide along each horizontal plate, adjacent normalized-height rate, applied forces and moments, center of pressure and distal torques. It reads the realized poses and reactions instead of querying the optimization routine. The static grid and the inertial diagnostic do share a contact solver. `rmsEditMm` is root vertical displacement from the request; `rmsAccel` and `rmsJerk` use unfiltered second and third forward differences of world root height in m/s² and m/s³. `rmsEffort` normalizes the six signed torques by the nominal per-joint torque limits, not the current strength; `maxUtilization` uses the actual limits.

An accepted result can be reopened in the browser or sent to [host transfer](../integrations/README.md). To preserve exactly the reviewed trajectory, use the bundle's `trace.json` or re-export its `program.json`, **not** the unrefined request. Verification never commits or publishes. A handoff needs human visual and license review; compare the legal origin of every added mesh, clip, model and template independently of solver success.
