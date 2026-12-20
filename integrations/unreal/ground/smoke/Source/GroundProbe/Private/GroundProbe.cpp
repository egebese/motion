#include "CoreMinimal.h"
#include "Dom/JsonObject.h"
#include "Misc/FileHelper.h"
#include "Modules/ModuleManager.h"
#include "MotionGround.h"
#include "Serialization/JsonSerializer.h"

static bool CheckFixture(const MotionGround::IModule& Solver)
{
    using namespace MotionGround;
    FString Json;
    TSharedPtr<FJsonObject> Data;
    if (!FFileHelper::LoadFileToString(Json, *FPlatformMisc::GetEnvironmentVariable(TEXT("MG_FIXTURE"))) ||
        !FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Json), Data) || !Data) return false;

    const auto& Rows = Data->GetArrayField(TEXT("rows"));
    const int32 Frames = Data->GetIntegerField(TEXT("frames"));
    const int32 Chains = Data->GetIntegerField(TEXT("chains"));
    if (Chains != 2 || Frames < 2 || Frames > 8192 || Rows.Num() != Frames * Chains * 32) return false;
    FOptions Settings;
    Settings.bLooped = Data->GetIntegerField(TEXT("looped")) != 0;
    Settings.BlendFrames = Data->GetIntegerField(TEXT("blend"));
    Settings.MaxRootCm = Data->GetNumberField(TEXT("maxRoot")) * 100.;
    Settings.MaxLimbCm = Data->GetNumberField(TEXT("maxLimb")) * 100.;

    TArray<FSample> Samples;
    Samples.SetNum(Frames * Chains);
    for (int32 I = 0; I < Samples.Num(); ++I)
    {
        auto World = [&](int32 Slot)
        {
            const int32 J = I * 32 + Slot;
            return FVector(Rows[J + 2]->AsNumber(), -Rows[J]->AsNumber(), Rows[J + 1]->AsNumber()) * 100.;
        };
        FSample& S = Samples[I];
        S.Upper.SetTranslation(World(0));
        S.Lower.SetTranslation(World(3));
        S.Distal.SetTranslation(World(6));
        S.Marker = World(9);
        S.bPlanted = Rows[I * 32 + 12]->AsNumber() != 0.;
        S.PreviousMarker = World(13);
        S.TargetHeightCm = Rows[I * 32 + 16]->AsNumber() * 100.;
    }

    FTake Out;
    const auto Status = Solver.SolveTake(Samples, Chains, Settings, Out);
    if (Status != EStatus::Ok || Out.Chains.Num() != Samples.Num() || Out.RootDeltaCm.Num() != Frames)
        return false;
    double Peak = 0.;
    for (int32 I = 0; I < Samples.Num(); ++I)
    {
        const FSolvedChain& R = Out.Chains[I];
        const FVector Root = Out.RootDeltaCm[I / Chains];
        const FVector Knee = R.Lower.GetTranslation(), Ankle = R.Distal.GetTranslation();
        const FVector Desired = R.DesiredDeltaCm;
        const double Actual[] = {
            -Root.Y * .01, Root.Z * .01, Root.X * .01,
            -Knee.Y * .01, Knee.Z * .01, Knee.X * .01,
            -Ankle.Y * .01, Ankle.Z * .01, Ankle.X * .01,
            -Desired.Y * .01, Desired.Z * .01, Desired.X * .01,
            R.ResidualCm * .01, R.Fraction, R.bClamped ? 1. : 0.
        };
        for (int32 J = 0; J < 15; ++J)
        {
            const double Error = FMath::Abs(Actual[J] - Rows[I * 32 + 17 + J]->AsNumber());
            if (!(Error <= 1.e-8))
            {
                UE_LOG(LogTemp, Error, TEXT("MotionGround row %d slot %d error %.12g"), I, 17 + J, Error);
                return false;
            }
            Peak = FMath::Max(Peak, Error);
        }
    }
    UE_LOG(LogTemp, Display, TEXT("MotionGround fixture: %d frames x %d chains, max ABI error %.12g"), Frames, Chains, Peak);
    return true;
}

class FGroundProbe : public FDefaultGameModuleImpl
{
public:
    virtual void StartupModule() override
    {
        using namespace MotionGround;
        const auto& Solver = MotionGround::IModule::Get();
        if (Solver.GetLoadStatus() != EStatus::Ok || !CheckFixture(Solver))
        {
            UE_LOG(LogTemp, Error, TEXT("MotionGround plugin load or fixture check failed"));
            return;
        }
        TArray<FSample> Samples;
        for (int32 I = 0; I <= 30; ++I)
        {
            FSample& S = Samples.AddDefaulted_GetRef();
            const FVector Travel(I * 0.25, I * 0.10, 0.0);
            S.Upper.SetTranslation(Travel + FVector(0.,0.,90.));
            S.Lower.SetTranslation(Travel + FVector(12.,0.,50.));
            S.Distal.SetTranslation(Travel + FVector(0.,0.,10.));
            S.Marker = Travel;
            S.bPlanted = true;
        }
        FTake Out;
        FOptions Settings;
        Settings.MaxRootCm = 1.0;
        if (Solver.SolveTake(Samples, 1, Settings, Out) != EStatus::Ok)
        {
            UE_LOG(LogTemp, Error, TEXT("Ground solve failed"));
            return;
        }
        for (FSample& S : Samples)
        {
            S.bPlanted = false;
            S.Kind = EMarker::Toe;
        }
        Settings.DetectHz = 60.0;
        if (Solver.SolveTake(Samples, 1, Settings, Out) != EStatus::Ok)
        {
            UE_LOG(LogTemp, Error, TEXT("Ground detect failed"));
            return;
        }
        double Peak = 0.;
        for (int32 I = 0; I < Samples.Num(); ++I)
        {
            const FSolvedChain& R = Out.Chains[I];
            const FVector Knee = R.Upper.TransformPosition(FVector(12.,0.,-40.));
            const FVector Ankle = R.Lower.TransformPosition(FVector(-12.,0.,-40.));
            const FVector Sole = R.Distal.TransformPosition(FVector(0.,0.,-10.));
            Peak = FMath::Max(Peak, FVector::Dist(Knee, R.Lower.GetTranslation()));
            Peak = FMath::Max(Peak, FVector::Dist(Ankle, R.Distal.GetTranslation()));
            Peak = FMath::Max(Peak, FVector::Dist(Sole, FVector(3.75,1.5,0.)));
        }
        if (!(Peak < 0.001))
        {
            UE_LOG(LogTemp, Error, TEXT("Ground C++ FK failed: %.9f cm"), Peak);
            return;
        }
        UE_LOG(LogTemp, Display, TEXT("MotionGround C++ OK: 31 automatic poses; worst FK or plant error %.9f cm"), Peak);
    }
};
IMPLEMENT_PRIMARY_GAME_MODULE(FGroundProbe, GroundProbe, "GroundProbe");
