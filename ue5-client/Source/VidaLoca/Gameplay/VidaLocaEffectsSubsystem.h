#pragma once

#include "CoreMinimal.h"
#include "Subsystems/GameInstanceSubsystem.h"
#include "Gameplay/VidaLocaCombatTypes.h"
#include "VidaLocaEffectsSubsystem.generated.h"

class UNiagaraSystem;
class USoundAttenuation;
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

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Effects")
	void SpawnBulletImpact(UWorld* World, const FVector& Location, const FVector& Normal, bool bHitFlesh);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Effects")
	void PlayPoliceSirenPulse(UWorld* World, const FVector& Location);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Effects")
	void PlayEngineRev(UWorld* World, const FVector& Location, float SpeedKmh);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Effects")
	void PlayNightclubBass(UWorld* World, const FVector& Location);

private:
	UPROPERTY(Transient)
	TMap<FName, TObjectPtr<USoundWave>> SoundCache;

	UPROPERTY(Transient)
	TMap<FName, TObjectPtr<UNiagaraSystem>> VfxCache;

	UPROPERTY(Transient)
	TObjectPtr<USoundAttenuation> SpatialAttenuation;

	bool bAmbienceStarted = false;

	USoundAttenuation* GetSpatialAttenuation();
	USoundWave* GetOrLoadSound(FName AssetName);
	UNiagaraSystem* GetOrLoadVfx(FName VfxKey);
	void PlayWaveAtLocation(UWorld* World, FName AssetName, const FVector& Location, float Volume = 1.0f, float Pitch = 1.0f);
	void SpawnVfxAtLocation(UWorld* World, FName VfxKey, const FVector& Location, const FRotator& Rotation = FRotator::ZeroRotator, const FVector& Scale = FVector(1.0f));
};
