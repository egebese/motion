#!/bin/sh
set -eu
: "${MG_LIB:?Absolute dylib path}" "${MG_PROBE:?Fresh scratch path on T9}"
here=$(CDPATH='' cd "$(dirname "$0")" && pwd)
ue=${UE_ROOT:-/Users/Shared/Epic Games/UE_5.9/Engine}
mkdir -p "$MG_PROBE/Content" "$MG_PROBE/tmp" "$MG_PROBE/User"
export TMPDIR="$MG_PROBE/tmp/" DOTNET_PROCESSOR_COUNT=2
cp -R "$here/Source" "$MG_PROBE/"
cp "$here/../MotionGround.h" "$MG_PROBE/Source/GroundProbe/Private/"
cp -R "$here/../../Config" "$MG_PROBE/"
project="$MG_PROBE/GroundProbe.uproject"
jq '.Modules=[{Name:"GroundProbe",Type:"Runtime",LoadingPhase:"Default"}]' "$here/../../MotionTransfer.uproject" > "$project"
export DOTNET_ROOT="$ue/Binaries/ThirdParty/DotNet/10.0/mac-arm64"
export PATH="$DOTNET_ROOT:$PATH" DOTNET_CLI_HOME="$MG_PROBE/User"
cd "$ue"
dotnet Binaries/DotNET/UnrealBuildTool/UnrealBuildTool.dll GroundProbeEditor Mac Development -Project="$project" -MaxParallelActions=1 -NoEngineChanges -NoHotReloadFromIDE -NoUBA -NoXcode -NoPCH -NoSharedPCH -architecture=arm64
"$ue/Binaries/Mac/UnrealEditor-Cmd" "$project" -run=pythonscript '-script=import unreal; unreal.log(unreal.SystemLibrary.get_engine_version())' -unattended -nullrhi -nosound -nop4 -nosplash -NoLiveCoding -NoShaderCompile -corelimit=2 -corelimitphysical=2 -DDC=MotionTransfer -UserDir="$MG_PROBE/User" -abslog="$MG_PROBE/probe.log"
grep 'MotionGround C++ OK' "$MG_PROBE/probe.log"
