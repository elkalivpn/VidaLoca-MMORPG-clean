#pragma once

#include "CoreMinimal.h"
#include "Subsystems/GameInstanceSubsystem.h"
#include "Gameplay/VidaLocaCombatTypes.h"
#include "VidaLocaEffectsSubsystem.generated.h"

class USoundWave;

UCLASS()
class VIDALOCA_API UVidaLocaEffectsSubsystem : public UGameInstanceSubsystem
{
	GENERATED_BODY()

public:
	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Effects")
	void PlayGunshot(UWorld* World, const FVector& Location, EVidaLocaWeaponCategory Category);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Effects")
	void PlayReload(UWorld* World, const FVector& Location);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Effects")
	void PlayMeleeSwing(UWorld* World, const FVector& Location);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Effects")
	void PlayMeleeImpact(UWorld* World, const FVector& Location, bool bHeavyKick);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Effects")
	void PlayBloodHit(UWorld* World, const FVector& Location);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Effects")
	void PlayVehicleCrash(UWorld* World, const FVector& Location, float ImpactSpeedKmh);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Effects")
	void PlayVehicleDrift(UWorld* World, const FVector& Location);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Effects")
	void PlayCasinoSound(UWorld* World, const FVector& Location, bool bWin);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Effects")
	void PlaySecretDiscovery(UWorld* World, const FVector& Location);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Effects")
	void StartCityAmbience(UWorld* World);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Effects")
	void ApplyCameraPunch(UWorld* World, float PitchDeg, float YawDeg, const FLinearColor& FlashColor, float FlashDurationSec = 0.14f);

private:
	UPROPERTY(Transient)
	TMap<FName, TObjectPtr<USoundWave>> SoundCache;

	bool bAmbienceStarted = false;

	USoundWave* GetOrLoadSound(FName AssetName);
	void PlayWaveAtLocation(UWorld* World, FName AssetName, const FVector& Location, float Volume = 1.0f, float Pitch = 1.0f);
};
