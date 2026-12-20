#!/bin/sh
set -eu
: "${MG_PROBE:?Fresh absolute scratch path}"
case "$MG_PROBE" in /*) ;; *) echo 'MG_PROBE must be absolute' >&2; exit 2;; esac
here=$(CDPATH='' cd "$(dirname "$0")" && pwd)
root=$(CDPATH='' cd "$here/../../../.." && pwd)
ue=${UE_ROOT:-/Users/Shared/Epic Games/UE_5.9/Engine}
export MG_FIXTURE=${MG_FIXTURE:-$root/ground/fixture.json}
case "$MG_FIXTURE" in /*) ;; *) echo 'MG_FIXTURE must be absolute' >&2; exit 2;; esac
test -f "$MG_FIXTURE"
mkdir "$MG_PROBE"
mkdir "$MG_PROBE/Content" "$MG_PROBE/tmp" "$MG_PROBE/User"
export TMPDIR="$MG_PROBE/tmp/" DOTNET_PROCESSOR_COUNT=2
python3 "$here/../install.py" "$MG_PROBE/Plugins" --mac \
    "${MG_LIB:-$root/ground/libmotion_ground.dylib}" \
    "${MG_SHA256:-10c0fdc39fa69785b3c195bff17255db9f6176d78591d0cf68f6bc21984d0311}"
unset MG_LIB MG_SHA256
cp -R "$here/Source" "$MG_PROBE/"
cp -R "$here/../../Config" "$MG_PROBE/"
project="$MG_PROBE/GroundProbe.uproject"
jq '.Modules=[{Name:"GroundProbe",Type:"Runtime",LoadingPhase:"Default"}] | .Plugins += [{Name:"MotionGround",Enabled:true}]' "$here/../../MotionTransfer.uproject" > "$project"
export DOTNET_ROOT="$ue/Binaries/ThirdParty/DotNet/10.0/mac-arm64"
export PATH="$DOTNET_ROOT:$PATH" DOTNET_CLI_HOME="$MG_PROBE/User"
cd "$ue"
dotnet Binaries/DotNET/UnrealBuildTool/UnrealBuildTool.dll GroundProbeEditor Mac Development -Project="$project" -MaxParallelActions=1 -NoEngineChanges -NoHotReloadFromIDE -NoUBA -NoXcode -NoPCH -NoSharedPCH -architecture=arm64 -Log="$MG_PROBE/build.log"
jq -e '.RuntimeDependencies[] | select(.Type == "NonUFS" and (.Path | endswith("/Plugins/MotionGround/Binaries/ThirdParty/MotionGround/Mac/libmotion_ground.dylib")))' \
    "$MG_PROBE/Binaries/Mac/GroundProbeEditor.target" >/dev/null
"$ue/Binaries/Mac/UnrealEditor-Cmd" "$project" -run=pythonscript '-script=import unreal; unreal.log(unreal.SystemLibrary.get_engine_version())' -unattended -nullrhi -nosound -nop4 -nosplash -NoLiveCoding -NoShaderCompile -corelimit=2 -corelimitphysical=2 -DDC=MotionTransfer -UserDir="$MG_PROBE/User" -abslog="$MG_PROBE/probe.log"
grep 'MotionGround C++ OK' "$MG_PROBE/probe.log"
