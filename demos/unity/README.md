# GroundCompare · Unity 6000.3.29f1

In Unity Hub, **Add project from disk** and choose this `unity` folder (the one holding `Assets`, `Packages` and `ProjectSettings`). Open **Assets/GroundCompare.unity**, select the **Game** view at **16:9** and press **Play**. Pause and use **Step** to compare the same instant. No solver, native plugin or authoring step is required to play.

**Raw** is on the left. **Motion Ground** is on the right. Watch the orange boot nearest the camera against the white crossbars. The floor is fixed: short divisions are 10 cm apart, long ones 30 cm. A single camera tracks both actors. The camera and characters wrap together every 1.2 seconds; the floor pattern repeats at the same spacing.

To edit, stop playback, select `Raw` or `Motion Ground` in the Hierarchy, then choose **Window → Animation → Animation**. Scrub that actor's clip there. `Assets/Comparison` holds both editable Generic clips and their Animator controllers; `Dolly.anim` drives the camera separately. Use Play/Pause for the synchronized pair.

## What changed

Surveyor is an original character modelled in code for this demo: no stock model, texture or imported art. It wears a ripstop suit with darker twill panels under ivory guard plates, a webbing harness with pack, bedroll, range pole and belt kit, armoured gloves with jointed fingers, a crested helmet with a mirrored visor, and laced orange boots on lugged soles. Every garment is rigid and rides one hinge, with ribbed bellows over the joints; the fingers hold a relaxed curl and are not animated, and the left limbs mirror the right. Three directional lights and a small studio reflection (`Studio.cubemap`) light both actors identically.

The shared two-leg fixture supplies the leg motion and contact schedule. Its 95 cm stride is driven **1.20 m in the same 72 intervals** on both sides to reproduce a gameplay-speed mismatch. The same torso, head and arm motion is keyed in both clips. Only the right side receives Motion Ground's visual root and leg rotations, baked through the Unity `GroundRig` / `GroundSolver` adapter and the ABI 1 Rust library. This is authored contact repair, not contact detection or physics.

In the reopened scene, the right boot slid **17.31 cm raw vs 0.004 mm corrected** during its first stance (frames 0–41). Both actors travelled 1.20 m over the cycle. See `result.json` for full precision and `frame.png` for the Game camera at frame 41.

The checker sums horizontal distances between consecutive planted samples at 60 Hz, using a marker on the ankle hierarchy at the height of the lowest outsole lugs. This measures authored sample times, not subframe interpolation or every boot vertex.

## Optional: reproduce from the full repository

With licensed Apple Silicon Unity 6000.3.29f1 and the repository's `ground/libmotion_ground.dylib`, `ground/fixture.json` and `integrations/unity`, run `sh Authoring/rebuild.sh /absolute/path/to/new-job` from this folder. Pick a short, unused path with an existing parent; set `UNITY_EDITOR` to override the executable. `Authoring/Surveyor.cs` holds the character and `Authoring/Clay.cs` the lofting kit it is modelled with. The script creates a bake project, then imports the scene and generated assets into a second project without the plugin. It checks the clips and Animator playback, writes `result.json` and renders `frame.png` (graphics required). It never overwrites this project.
