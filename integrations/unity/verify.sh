#!/bin/sh
set -eu

if [ "$#" -lt 1 ] || [ "$#" -gt 2 ] || [ ! -f "$1" ] || { [ "$#" -eq 2 ] && [ ! -f "$2" ]; }; then
    echo 'Usage: MG_FIXTURE=/take.json MG_REPORT=/new-report.json sh verify.sh /path/to/libmotion_ground.dylib [package.tgz]' >&2
    exit 2
fi
case ${MG_FIXTURE:-} in /*) ;; *) echo 'MG_FIXTURE must be absolute.' >&2; exit 2;; esac
case ${MG_REPORT:-} in /*) ;; *) echo 'MG_REPORT must be absolute.' >&2; exit 2;; esac
if [ ! -f "$MG_FIXTURE" ] || [ -e "$MG_REPORT" ]; then
    echo 'Supply an existing fixture and a new report path.' >&2
    exit 2
fi
editor=${UNITY_EDITOR:-/Applications/Unity/Hub/Editor/6000.3.29f1/Unity.app/Contents/MacOS/Unity}
if [ ! -x "$editor" ]; then
    echo "Set UNITY_EDITOR to the Unity executable (not found: $editor)." >&2
    exit 2
fi
src=$(CDPATH='' cd "$(dirname "$0")" && pwd)
reports=$(dirname "$MG_REPORT")
parent=${MG_PROJECT_PARENT:-$reports}
case $parent in /*) ;; *) echo 'MG_PROJECT_PARENT must be absolute.' >&2; exit 2;; esac
mkdir -p "$parent" "$reports"
project=$(mktemp -d "$parent/MotionGround.XXXXXXXX")
echo "Unity project: $project"
mkdir -p "$project/Assets/Plugins" "$project/Packages" "$project/ProjectSettings" "$project/tmp"
if [ "$#" -eq 2 ]; then
    # Resolve the archive as a UPM dependency, with no loose C# files or
    # preinstalled Unity modules to mask a missing package dependency.
    cp "$2" "$project/Packages/com.motion.ground.tgz"
    echo '{"dependencies":{"com.motion.ground":"file:com.motion.ground.tgz"}}' > "$project/Packages/manifest.json"
else
    cp -R "$src/Assets/MotionGround" "$project/Assets/"
    cp "$src/Packages/manifest.json" "$project/Packages/"
fi
cp "$src/ProjectSettings/ProjectVersion.txt" "$project/ProjectSettings/"
cp "$1" "$project/Assets/Plugins/libmotion_ground.dylib"
if [ -n "${MG_REPLAY:-}" ]; then
    mkdir "$project/Assets/Shipped"
    cp "$MG_REPLAY/GroundActor.prefab" "$MG_REPLAY/GroundActor.prefab.meta" \
       "$MG_REPLAY/Grounded.anim" "$MG_REPLAY/Grounded.anim.meta" "$project/Assets/Shipped/"
fi
# macOS Bee IPC names have a 104-byte limit. In a corpus run the parent is
# already a unique scratch directory, one level shorter than project/tmp.
temp="$project/tmp"
if [ -n "${MG_BATCH:-}" ]; then temp=$parent; fi
TMPDIR="$temp/" "$editor" -batchmode -nographics -quit -job-worker-count 1 \
    -projectPath "$project" -logFile "$project/editor.log" \
    -executeMethod MotionGround.Editor.GroundCheck.Run
if [ ! -s "$MG_REPORT" ]; then
    echo "Unity returned without a report; see $project/editor.log" >&2
    exit 1
fi
echo "Unity report: $MG_REPORT"
