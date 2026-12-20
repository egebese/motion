# Motion trace 1 · interchange boundary

The program and the bake answer different questions. [Study 03](../studies/03-repair/README.md) chooses a track from constraints. `npm run export -- NEW_FILE.json [program.json]` writes `motion.trace/1`: the **resolved program**, selected rig, status, diagnosis and baked landmarks. Refusals write an empty `frames` array and exit 2. Invalid requests fail before writing. Files are created exclusively, not overwritten. Use `npm run verify -- motion-programs/limit.json NEW_DIRECTORY` for a numerical audit and review link before a handoff.

## Wire contract

- World metres, right-handed `X-forward Y-up Z-right`, 60 Hz. Trace contains 121 ordered, zero-origin integer indices, time `index / 60`, no key thinning. `[from,to]` load windows in the program include both endpoints. These are static load annotations, not velocity changes or engine callbacks.
- `hip` is the pelvis center, `rear` and `front` are **task roles**, not an inferred left/right convention. Each role contains three XYZ world points `hip`, `knee`, `ankle`. The hips are ±0.10 m laterally from the midline, front at positive Z. Both roles are in `contacts` at every sample. Bone endpoints have a direction but no encoded twist. Front support is elevated by `rise` at `stride`; the path travels forward and back, never swapping roles.
- A valid replay has `status: "ok"` and `diagnosis: null`. `status: "refused"` preserves the input and failure information; it is **not** a stationary animation. A byte hash identifies an artifact, not proof of authorship. Geometry validation at import is not a substitute for re-solving untrusted programs.

## Host tests

1. [Blender](blender/README.md) generates an original skinned figure, armature and editable action. It samples the evaluated scene, embeds one animation in GLB, reimports it into a fresh scene, and measures it again. Keep the `.blend`, GLB and source trace together.
2. [Three](three/measure.mjs) consumes that GLB through the actual Three loader and AnimationMixer, not the original solver. Run `node integrations/three/measure.mjs TRACE.json RESULT/motion.glb`. Check joint heads, thigh/shin directions and key clock. The signed surface check looks only at deformed vertices inside each nominal sole footprint (±75 mm laterally). No edge or face intersections are tested. The separate collision proxy is a trimmed capsule for each link (54 mm shin, 69 mm thigh), with centers one radius from the endpoints and its own infinite horizontal support plane. Report **both** depths even when transfer passes. Neither is used to silently alter the joint targets.
3. [Unreal](unreal/README.md) stores a native editable Level Sequence. Reopen in a separate process and verify keyed transforms, reconstructed tips and timed ranges. Track evaluation is not skinning or a Chaos simulation. No engine distribution is included.

The audit gate for unmodified samples is ≤1 mm marker error, ≤0.1° angular error and no event shift. Angular scope differs: full bone orientation in Blender, inferred rig axes in Unreal and link directions in Three. A good conversion can preserve a bad pose; contact, collision, effort and timing must still be inspected.
