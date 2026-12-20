# Motion Ground · Unity 6.3

This package contains C# bindings for offline contact repair on Generic transform hierarchies. **It does not include, download or build the native solver.** Install the matching native library before calling `GroundRig.AutoRepair` or `GroundSolver.Solve`. Playback of a baked Generic clip does not call the solver.

## Install the bindings once

In **Window → Package Management → Package Manager**, use **+ → Install package from tarball** for the `.tgz`, or **Install package from disk** for the source `package.json`. Keep the local file or source folder available to every checkout. Do not also copy the scripts into `Assets`: the types and the prefab script GUID would collide. If your scripts use assembly definitions, reference `MotionGround.Runtime`; the namespace is `MotionGround`. `MotionGround.Editor` contains only the editor fixture and baking example.

## Install the native library separately

Use the Motion Ground source release matching `version` in `package.json` (ABI 1). Build on the matching desktop OS and CPU with Rust 1.88 or newer; use the MSVC toolchain on Windows. From the repository root:

```sh
cargo build --release --locked --manifest-path ground/Cargo.toml
```

Copy the library from `ground/target/release/` (or the configured Cargo target directory's `release/`) into your **project**, not `Packages` or `Library/PackageCache`. Choose the **Editor host** for baking, regardless of your active build target. Only add a separate player binary if the player itself calls the solver.

| Native host / Rust target | Destination under `Assets/Plugins/MotionGround/` | Editor OS / CPU |
| --- | --- | --- |
| Apple Silicon / `aarch64-apple-darwin` | `macOS/libmotion_ground.dylib` | macOS / ARM64 |
| Windows / `x86_64-pc-windows-msvc` | `Windows/motion_ground.dll` | Windows / x86_64 |
| Linux / `x86_64-unknown-linux-gnu` | `Linux/libmotion_ground.so` | Linux / x86_64 |

For each file in the Plugin Inspector, disable **Any Platform**, enable **Editor** with the listed OS and CPU, then **Apply**. For player use, also enable **Standalone** for just the corresponding OS and CPU. Keep the generated `.meta` settings with the plugin when provisioning another machine. Never enable two libraries for the same OS/CPU. Restart Unity after replacing a loaded plugin.

The repository's `ground/libmotion_ground.dylib` is an alternative for local evaluation in a native Apple Silicon Editor, not a notarized binary or a Rosetta build. Use your own signing process for distribution. Windows and Linux are build instructions, not claims of Editor verification.

`DllNotFoundException` usually means the plugin is missing, disabled, built for a different CPU, or cannot load a dependency. Check the Editor log and inspect dependencies with `otool -L`, `dumpbin /DEPENDENTS` or `ldd` on your own build. For `EntryPointNotFoundException` or an ABI mismatch, replace the binary with one built from the matching release. Keep the P/Invoke name `motion_ground` unchanged.
