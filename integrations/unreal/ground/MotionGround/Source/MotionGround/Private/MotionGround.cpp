#include "MotionGround.h"
#include "HAL/PlatformProcess.h"
#include "Interfaces/IPluginManager.h"
#include "Misc/Paths.h"
#include "Modules/ModuleManager.h"

namespace MotionGround
{
    IModule& IModule::Get()
    {
        return FModuleManager::LoadModuleChecked<IModule>(TEXT("MotionGround"));
    }

    class FNativeModule final : public IModule
    {
        virtual void StartupModule() override
        {
            const TSharedPtr<IPlugin> Plugin = IPluginManager::Get().FindPlugin(TEXT("MotionGround"));
            if (!Plugin)
            {
                UE_LOG(LogTemp, Error, TEXT("Motion Ground plugin directory unavailable"));
                return;
            }
            const FString Path = FPaths::ConvertRelativePathToFull(
                FPaths::Combine(Plugin->GetBaseDir(), TEXT(MOTION_GROUND_LIBRARY)));
            LoadStatus = Load(Path);
            if (LoadStatus != EStatus::Ok)
            {
                UE_LOG(LogTemp, Error, TEXT("Motion Ground native load failed (status %u): %s"),
                    static_cast<uint32>(LoadStatus), *Path);
            }
        }

        virtual void ShutdownModule() override
        {
            LoadStatus = EStatus::NotLoaded;
            if (Handle) FPlatformProcess::FreeDllHandle(Handle);
            Handle = nullptr;
        }

        virtual EStatus GetLoadStatus() const override { return LoadStatus; }

        EStatus Load(const FString& AbsoluteLibrary)
        {
            if (!FPaths::FileExists(AbsoluteLibrary)) return EStatus::NotLoaded;
            void* Module = FPlatformProcess::GetDllHandle(*AbsoluteLibrary);
            if (!Module) return EStatus::NotLoaded;
            const auto Version = reinterpret_cast<FVersion>(FPlatformProcess::GetDllExport(Module, TEXT("mg_version")));
            const auto Buffer = reinterpret_cast<FBuffer>(FPlatformProcess::GetDllExport(Module, TEXT("mg_buffer")));
            const auto Solve = reinterpret_cast<FSolve>(FPlatformProcess::GetDllExport(Module, TEXT("mg_solve")));
            if (!Version || !Buffer || !Solve || Version() != 1)
            {
                FPlatformProcess::FreeDllHandle(Module);
                return EStatus::WrongABI;
            }
            Handle = Module;
            RequestBuffer = Buffer;
            SolveBuffer = Solve;
            DetectBuffer = reinterpret_cast<FDetect>(FPlatformProcess::GetDllExport(Module, TEXT("mg_detect")));
            return EStatus::Ok;
        }

        virtual EStatus SolveTake(TConstArrayView<FSample> Samples, int32 ChainCount,
                                  const FOptions& Options, FTake& Out) const override
        {
            if (LoadStatus != EStatus::Ok) return LoadStatus;
            if (ChainCount < 1 || ChainCount > 8 || Samples.Num() % ChainCount != 0)
                return EStatus::InvalidOptions;
            const int32 Frames = Samples.Num() / ChainCount;
            if (Frames < 2 || Frames > 8192) return EStatus::InvalidOptions;
            double* Slab = RequestBuffer(Frames, ChainCount);
            if (!Slab) return EStatus::InvalidOptions;
            for (int32 I = 0; I < Samples.Num(); ++I)
            {
                const FSample& S = Samples[I];
                if (!S.Upper.IsValid() || !S.Lower.IsValid() || !S.Distal.IsValid())
                    return EStatus::InvalidSample;
                double* Row = Slab + 32 * I;
                Write(Row, S.Upper.GetTranslation());
                Write(Row + 3, S.Lower.GetTranslation());
                Write(Row + 6, S.Distal.GetTranslation());
                Write(Row + 9, S.Marker);
                if (Options.DetectHz.IsSet())
                {
                    if (S.Kind == EMarker::SolePair && !S.Forefoot.IsSet()) return EStatus::InvalidSample;
                    Row[12] = 0.0;
                    Write(Row + 13, S.Kind == EMarker::SolePair ? S.Forefoot.GetValue() : S.Marker);
                    Row[16] = static_cast<uint32>(S.Kind);
                }
                else
                {
                    Row[12] = S.bPlanted ? 1.0 : 0.0;
                    Write(Row + 13, S.PreviousMarker.IsSet() ? S.PreviousMarker.GetValue() : S.Marker);
                    Row[16] = S.TargetHeightCm * 0.01;
                }
            }
            if (Options.DetectHz.IsSet())
            {
                if (!DetectBuffer) return EStatus::WrongABI;
                const auto Detected = static_cast<EStatus>(DetectBuffer(Frames, ChainCount, Options.bLooped,
                    Options.DetectHz.GetValue(), Options.FloorCm * 0.01));
                if (Detected != EStatus::Ok) return Detected;
            }
            const auto Status = static_cast<EStatus>(SolveBuffer(Frames, ChainCount, Options.bLooped,
                static_cast<uint32>(Options.Mode), Options.BlendFrames,
                Options.MaxRootCm * 0.01, Options.MaxLimbCm * 0.01));
            if (Status != EStatus::Ok) return Status;

            Out.RootDeltaCm.SetNum(Frames, EAllowShrinking::No);
            Out.Chains.SetNum(Samples.Num(), EAllowShrinking::No);
            for (int32 F = 0; F < Frames; ++F)
            {
                const int32 First = F * ChainCount;
                const FVector Delta = Read(Slab + 32 * First + 17);
                Out.RootDeltaCm[F] = Delta;
                for (int32 I = First; I < First + ChainCount; ++I)
                {
                    const FSample& S = Samples[I];
                    const double* Row = Slab + 32 * I;
                    const FVector A = S.Upper.GetTranslation();
                    const FVector B = S.Lower.GetTranslation();
                    const FVector C = S.Distal.GetTranslation();
                    const FVector NewA = A + Delta, NewB = Read(Row + 20), NewC = Read(Row + 23);
                    // First propagate the parent's swing, then correct the child direction.
                    const FQuat Swing = FQuat::FindBetweenVectors(B - A, NewB - NewA);
                    const FQuat Bend = FQuat::FindBetweenVectors(Swing.RotateVector(C - B), NewC - NewB);
                    FSolvedChain& R = Out.Chains[I];
                    R.Upper = FTransform((Swing * S.Upper.GetRotation()).GetNormalized(), NewA, S.Upper.GetScale3D());
                    R.Lower = FTransform((Bend * Swing * S.Lower.GetRotation()).GetNormalized(), NewB, S.Lower.GetScale3D());
                    R.Distal = S.Distal;
                    R.Distal.SetTranslation(NewC);
                    R.DesiredDeltaCm = Read(Row + 26);
                    R.ResidualCm = Row[29] * 100.0;
                    R.Fraction = Row[30];
                    R.bClamped = Row[31] != 0.0;
                }
            }
            return EStatus::Ok;
        }

    private:
        using FVersion = uint32 (*)();
        using FBuffer = double* (*)(uint32, uint32);
        using FDetect = uint32 (*)(uint32, uint32, uint32, double, double);
        using FSolve = uint32 (*)(uint32, uint32, uint32, uint32, uint32, double, double);
        EStatus LoadStatus = EStatus::NotLoaded;
        void* Handle = nullptr;
        FBuffer RequestBuffer = nullptr;
        FDetect DetectBuffer = nullptr;
        FSolve SolveBuffer = nullptr;

        static void Write(double* P, const FVector& V)
        {
            P[0] = -V.Y * 0.01;
            P[1] = V.Z * 0.01;
            P[2] = V.X * 0.01;
        }

        static FVector Read(const double* P)
        {
            return FVector(P[2] * 100.0, -P[0] * 100.0, P[1] * 100.0);
        }
    };
}

IMPLEMENT_MODULE(MotionGround::FNativeModule, MotionGround)
