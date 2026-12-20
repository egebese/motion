#pragma once

#include "CoreMinimal.h"
#include "Modules/ModuleInterface.h"

// Supply world transforms in centimetres, +X forward, +Y right and +Z up.
namespace MotionGround
{
    enum class EMode : uint32 { Root = 0, RootAndIK = 1, IK = 2 };
    enum class EStatus : uint32
    {
        Ok = 0, InvalidOptions = 1, InvalidSample = 2, BufferMismatch = 3,
        InvalidLoop = 4, NotLoaded = 5, WrongABI = 6
    };

    enum class EMarker : uint32 { SolePair = 0, Toe = 1, Palm = 2, Ankle = 3 };

    struct FOptions
    {
        bool bLooped = false;
        EMode Mode = EMode::RootAndIK;
        uint32 BlendFrames = 4;
        double MaxRootCm = 10.0;
        double MaxLimbCm = 20.0;
        TOptional<double> DetectHz; // unset = use authored supports
        double FloorCm = 0.0;
    };

    struct FSample
    {
        FTransform Upper = FTransform::Identity;  // hip or shoulder
        FTransform Lower = FTransform::Identity;  // knee or elbow
        FTransform Distal = FTransform::Identity; // ankle or wrist
        FVector Marker = FVector::ZeroVector;
        TOptional<FVector> PreviousMarker; // old marker at this same sample on a switch
        bool bPlanted = false;
        double TargetHeightCm = 0.0;
        EMarker Kind = EMarker::SolePair;
        TOptional<FVector> Forefoot; // required for automatic SolePair; Marker is the heel
    };

    struct FSolvedChain
    {
        FTransform Upper, Lower, Distal; // Already include the shared root translation.
        FVector DesiredDeltaCm;
        double ResidualCm;
        double Fraction;
        bool bClamped;
    };

    struct FTake
    {
        TArray<FVector> RootDeltaCm; // Once per frame, for the whole character.
        TArray<FSolvedChain> Chains; // Frame-major like the input.
    };

    class MOTIONGROUND_API IModule : public IModuleInterface
    {
    public:
        // Acquire on the game thread. Finish all solves before module shutdown.
        static IModule& Get();
        virtual EStatus GetLoadStatus() const = 0;

        // An entire sampled take, not a causal per-tick filter. On failure Out is unchanged.
        virtual EStatus SolveTake(TConstArrayView<FSample> Samples, int32 ChainCount,
                                  const FOptions& Options, FTake& Out) const = 0;
    };
}
