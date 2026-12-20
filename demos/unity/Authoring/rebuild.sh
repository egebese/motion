#!/bin/sh
# Run from a checkout, not from the standalone playback project.
set -eu
case ${1:-} in
    /*) job=$1 ;;
    *) echo 'Usage: sh Authoring/rebuild.sh /new/short/job' >&2; exit 2 ;;
esac
here=$(CDPATH='' cd "$(dirname "$0")" && pwd)
root=$(CDPATH='' cd "$here/../../.." && pwd)
editor=${UNITY_EDITOR:-/Applications/Unity/Hub/Editor/6000.3.29f1/Unity.app/Contents/MacOS/Unity}
solver=$root/integrations/unity/Assets/MotionGround
export MG_FIXTURE="$root/ground/fixture.json"
export MG_REPORT="$job/result.json" MG_STILL="$job/frame.png" TMPDIR="$job/tmp/"
mkdir "$job"
mkdir "$job/tmp"
prep() {
    mkdir -p "$1/Assets/Editor" "$1/Packages" "$1/ProjectSettings"
    cp "$here/../Packages/manifest.json" "$1/Packages/"
    cp "$here/../ProjectSettings/ProjectVersion.txt" "$1/ProjectSettings/"
}
bake=$job/bake
prep "$bake"
mkdir "$bake/Assets/Plugins" "$bake/Assets/MotionGround" "$bake/Assets/Comparison"
cp "$root/ground/libmotion_ground.dylib" "$bake/Assets/Plugins/"
cp "$solver/GroundRig.cs" "$solver/GroundSolver.cs" "$bake/Assets/MotionGround/"
cp "$here/Clay.cs" "$here/Surveyor.cs" "$here/GroundCompare.cs" "$bake/Assets/Editor/"
"$editor" -batchmode -nographics -quit -job-worker-count 1 -projectPath "$bake" \
    -logFile "$job/bake.log" -executeMethod MotionGround.Demo.GroundCompare.Build

view=$job/replay
prep "$view"
cp -R "$bake/Assets/Comparison" "$view/Assets/"
cp "$bake/Assets/Comparison.meta" "$bake/Assets/GroundCompare.unity"* "$view/Assets/"
for setting in EditorBuildSettings QualitySettings GraphicsSettings; do
    cp "$bake/ProjectSettings/$setting.asset" "$view/ProjectSettings/"
done
cp "$here/Review.cs" "$view/Assets/Editor/"
"$editor" -batchmode -quit -job-worker-count 1 -projectPath "$view" \
    -logFile "$job/replay.log" -executeMethod MotionGround.Demo.Review.Check
test -s "$MG_REPORT"
test -s "$MG_STILL"
printf 'Reopened %s/Assets/GroundCompare.unity\nMeasurements: %s\nFrame: %s\n' "$view" "$MG_REPORT" "$MG_STILL"
