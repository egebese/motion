# Study 03 → Unreal Sequencer

From the repository root, with the isolated project closed and UE 5.9 installed in `/Users/Shared/Epic Games/UE_5.9`:

```sh
mkdir -p integrations/unreal/Saved
node workflows/export.mjs integrations/unreal/Saved/trace.json
node integrations/unreal/transfer.mjs integrations/unreal/Saved/trace.json
node integrations/unreal/transfer.mjs integrations/unreal/Saved/trace.json --verify /Game/MotionTrace
```

Import chooses a **new** asset. On subsequent runs use the printed `asset` path for `--verify`. This starts a fresh `UnrealEditor-Cmd` Python commandlet and remeasures the saved sequence without editing it. Each invocation writes `Saved/Transfer-*/editor.log` and, on success, `report.json` beside this README’s project. Open `MotionTransfer.uproject` to edit the sequence. Generated content and local DDC stay outside source control.

The launcher validates the resolved program, rig, samples and fixed contacts, rejecting refusals before launch. The commandlet checks the input digest, maps world metres `(x,y,z)` to UE centimetres `100(x,z,y)` and keys seven unparented Target Point spawnables at 60 Hz. Pelvis points up; each thigh starts at its hip, each shin at its knee and each foot at its ankle facing forward. Local +X follows the link and +Y is the hinge axis. Inclusive load windows and both contacts become named `[start,end)` Sequencer ranges, not executable events.

The gate reads native channel keys and evaluates the transform curves for frames 0–120. It requires exact key/range timing, unit scale, ≤1 mm world marker and reconstructed link-tip error, and ≤0.1° rotation error. It measures **track values**, not actor playback, skinning, Control Rig, dynamics or subframes. This content-only adapter uses UE 5.9’s range-marker and channel evaluation APIs plus the deprecated sequence-level spawnable method because its editor-subsystem replacement requires an open tab.
