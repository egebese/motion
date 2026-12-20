#include "CoreMinimal.h"
#include "Modules/ModuleManager.h"
#include "MotionGround.h"

class FGroundProbe : public FDefaultGameModuleImpl
{
public:
    virtual void StartupModule() override
    {
        using namespace MotionGround;
        const FString Library = FPlatformMisc::GetEnvironmentVariable(TEXT("MG_LIB"));
        if (Library.IsEmpty()) return;
        FSolver Solver;
        if (Solver.Load(Library) != EStatus::Ok) UE_LOG(LogTemp, Fatal, TEXT("Ground native load failed"));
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
        if (Solver.SolveTake(Samples, 1, Settings, Out) != EStatus::Ok) UE_LOG(LogTemp, Fatal, TEXT("Ground solve failed"));
        for (FSample& S : Samples)
        {
            S.bPlanted = false;
            S.Kind = EMarker::Toe;
        }
        Settings.DetectHz = 60.0;
        if (Solver.SolveTake(Samples, 1, Settings, Out) != EStatus::Ok) UE_LOG(LogTemp, Fatal, TEXT("Ground detect failed"));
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
        if (!(Peak < 0.001)) UE_LOG(LogTemp, Fatal, TEXT("Ground C++ FK failed: %.9f cm"), Peak);
        UE_LOG(LogTemp, Display, TEXT("MotionGround C++ OK: 31 automatic poses; worst FK or plant error %.9f cm"), Peak);
    }
};
IMPLEMENT_PRIMARY_GAME_MODULE(FGroundProbe, GroundProbe, "GroundProbe");
