#include "VidaLocaEffectsSubsystem.h"
#include "Engine/World.h"
#include "GameFramework/PlayerController.h"
#include "Kismet/GameplayStatics.h"
#include "Sound/SoundWave.h"
#include "UI/VidaLocaHUD.h"

USoundWave* UVidaLocaEffectsSubsystem::GetOrLoadSound(FName AssetName)
{
	if (TObjectPtr<USoundWave>* Cached = SoundCache.Find(AssetName))
	{
		return Cached->Get();
	}

	const FString ObjectPath = FString::Printf(TEXT("/Game/VidaLoca/Audio/%s.%s"), *AssetName.ToString(), *AssetName.ToString());
	USoundWave* Loaded = LoadObject<USoundWave>(nullptr, *ObjectPath);
	SoundCache.Add(AssetName, Loaded);
	return Loaded;
}

void UVidaLocaEffectsSubsystem::PlayWaveAtLocation(UWorld* World, FName AssetName, const FVector& Location, float Volume, float Pitch)
{
	if (!World)
	{
		return;
	}
	if (USoundWave* Wave = GetOrLoadSound(AssetName))
	{
		UGameplayStatics::PlaySoundAtLocation(World, Wave, Location, Volume, Pitch);
	}
}

void UVidaLocaEffectsSubsystem::PlayGunshot(UWorld* World, const FVector& Location, EVidaLocaWeaponCategory Category)
{
	FName SoundName = TEXT("SFX_Gun_Pistol");
	float Vol = 0.95f;
	float PitchJitter = FMath::FRandRange(0.95f, 1.05f);

	switch (Category)
	{
	case EVidaLocaWeaponCategory::Magnum:
	case EVidaLocaWeaponCategory::Legendary:
		SoundName = TEXT("SFX_Gun_Magnum");
		Vol = 1.15f;
		break;
	case EVidaLocaWeaponCategory::Rifle:
		SoundName = TEXT("SFX_Gun_Rifle");
		Vol = 0.92f;
		break;
	case EVidaLocaWeaponCategory::Shotgun:
		SoundName = TEXT("SFX_Gun_Shotgun");
		Vol = 1.25f;
		break;
	default:
		break;
	}

	PlayWaveAtLocation(World, SoundName, Location, Vol, PitchJitter);
}

void UVidaLocaEffectsSubsystem::PlayReload(UWorld* World, const FVector& Location)
{
	PlayWaveAtLocation(World, TEXT("SFX_Reload_Click"), Location, 0.85f, FMath::FRandRange(0.96f, 1.04f));
}

void UVidaLocaEffectsSubsystem::PlayMeleeSwing(UWorld* World, const FVector& Location)
{
	PlayWaveAtLocation(World, TEXT("SFX_Melee_Whoosh"), Location, 0.8f, FMath::FRandRange(0.92f, 1.12f));
}

void UVidaLocaEffectsSubsystem::PlayMeleeImpact(UWorld* World, const FVector& Location, bool bHeavyKick)
{
	PlayWaveAtLocation(
		World,
		bHeavyKick ? TEXT("SFX_Melee_Kick") : TEXT("SFX_Melee_Punch"),
		Location,
		bHeavyKick ? 1.15f : 0.95f,
		FMath::FRandRange(0.92f, 1.08f));
	ApplyCameraPunch(
		World,
		bHeavyKick ? -2.2f : -1.0f,
		FMath::FRandRange(-0.8f, 0.8f),
		FLinearColor(0.92f, 0.14f, 0.18f, bHeavyKick ? 0.28f : 0.18f),
		0.16f);
}

void UVidaLocaEffectsSubsystem::PlayBloodHit(UWorld* World, const FVector& Location)
{
	PlayWaveAtLocation(World, TEXT("SFX_Blood_Impact"), Location, 0.85f, FMath::FRandRange(0.9f, 1.1f));
}

void UVidaLocaEffectsSubsystem::PlayVehicleCrash(UWorld* World, const FVector& Location, float ImpactSpeedKmh)
{
	const float Intensity = FMath::Clamp(ImpactSpeedKmh / 100.0f, 0.35f, 1.4f);
	PlayWaveAtLocation(World, TEXT("SFX_Car_Crash"), Location, Intensity, FMath::FRandRange(0.88f, 1.06f));
	ApplyCameraPunch(
		World,
		-1.8f * Intensity,
		FMath::FRandRange(-1.4f, 1.4f) * Intensity,
		FLinearColor(1.0f, 0.45f, 0.12f, FMath::Clamp(0.24f * Intensity, 0.1f, 0.36f)),
		0.24f);
}

void UVidaLocaEffectsSubsystem::PlayVehicleDrift(UWorld* World, const FVector& Location)
{
	PlayWaveAtLocation(World, TEXT("SFX_Car_Drift"), Location, 0.65f, FMath::FRandRange(0.94f, 1.08f));
}

void UVidaLocaEffectsSubsystem::PlayCasinoSound(UWorld* World, const FVector& Location, bool bWin)
{
	PlayWaveAtLocation(World, bWin ? TEXT("SFX_Casino_Win") : TEXT("SFX_Slot_Spin"), Location, 0.9f, 1.0f);
	if (bWin)
	{
		ApplyCameraPunch(World, 0.0f, 0.0f, FLinearColor(0.98f, 0.80f, 0.22f, 0.20f), 0.26f);
	}
}

void UVidaLocaEffectsSubsystem::PlaySecretDiscovery(UWorld* World, const FVector& Location)
{
	PlayWaveAtLocation(World, TEXT("SFX_Secret_Discover"), Location, 1.1f, 1.0f);
	ApplyCameraPunch(World, 0.0f, 0.0f, FLinearColor(1.0f, 0.84f, 0.26f, 0.24f), 0.35f);
}

void UVidaLocaEffectsSubsystem::StartCityAmbience(UWorld* World)
{
	if (!World || bAmbienceStarted)
	{
		return;
	}
	if (USoundWave* Amb = GetOrLoadSound(TEXT("AMB_Spain_City_Night")))
	{
		UGameplayStatics::PlaySound2D(World, Amb, 0.32f, 1.0f);
		bAmbienceStarted = true;
	}
}

void UVidaLocaEffectsSubsystem::ApplyCameraPunch(UWorld* World, float PitchDeg, float YawDeg, const FLinearColor& FlashColor, float FlashDurationSec)
{
	if (!World)
	{
		return;
	}
	if (APlayerController* PC = World->GetFirstPlayerController())
	{
		if (!FMath::IsNearlyZero(PitchDeg))
		{
			PC->AddPitchInput(PitchDeg);
		}
		if (!FMath::IsNearlyZero(YawDeg))
		{
			PC->AddYawInput(YawDeg);
		}
		if (AVidaLocaHUD* HUD = Cast<AVidaLocaHUD>(PC->GetHUD()))
		{
			HUD->TriggerImpactFlash(FlashColor, FlashDurationSec);
		}
	}
}
