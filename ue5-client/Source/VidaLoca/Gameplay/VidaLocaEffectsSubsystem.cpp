#include "VidaLocaEffectsSubsystem.h"
#include "Engine/World.h"
#include "GameFramework/PlayerController.h"
#include "Kismet/GameplayStatics.h"
#include "NiagaraFunctionLibrary.h"
#include "NiagaraSystem.h"
#include "Sound/SoundAttenuation.h"
#include "Sound/SoundWave.h"
#include "UI/VidaLocaHUD.h"

namespace
{
	const TCHAR* const GMuzzleFlashPaths[] = {
		TEXT("/Game/VidaLoca/VFX/NS_MuzzleFlash.NS_MuzzleFlash"),
		TEXT("/Game/PerfectFireVFX/Particles/NS_MuzzleFlash.NS_MuzzleFlash"),
		TEXT("/Game/PerfectFireVFX/VFX/NS_MuzzleFlash.NS_MuzzleFlash"),
		TEXT("/Game/VFX/NS_MuzzleFlash.NS_MuzzleFlash"),
		TEXT("/Game/Weapons/VFX/NS_MuzzleFlash.NS_MuzzleFlash")
	};

	const TCHAR* const GBulletSparkPaths[] = {
		TEXT("/Game/VidaLoca/VFX/NS_BulletSpark.NS_BulletSpark"),
		TEXT("/Game/VidaLoca/VFX/NS_SurfaceImpact.NS_SurfaceImpact"),
		TEXT("/Game/PerfectFireVFX/Particles/NS_Sparks.NS_Sparks"),
		TEXT("/Game/VFX/NS_BulletSpark.NS_BulletSpark"),
		TEXT("/Game/VFX/NS_Sparks.NS_Sparks")
	};

	const TCHAR* const GBloodBurstPaths[] = {
		TEXT("/Game/VidaLoca/VFX/NS_BloodHit.NS_BloodHit"),
		TEXT("/Game/FreeBloodVFX/VFX/NS_BloodHit.NS_BloodHit"),
		TEXT("/Game/FreeBloodVFX/Particles/NS_BloodSplash.NS_BloodSplash"),
		TEXT("/Game/FreeBloodVFX/NS_BloodBurst.NS_BloodBurst"),
		TEXT("/Game/VFX/NS_BloodHit.NS_BloodHit")
	};

	const TCHAR* const GTireSmokePaths[] = {
		TEXT("/Game/VidaLoca/VFX/NS_TireSmoke.NS_TireSmoke"),
		TEXT("/Game/VFX/NS_TireSmoke.NS_TireSmoke"),
		TEXT("/Game/VFX/NS_Smoke.NS_Smoke"),
		TEXT("/Game/PerfectFireVFX/Particles/NS_Smoke.NS_Smoke")
	};

	const TCHAR* const GCrashFirePaths[] = {
		TEXT("/Game/VidaLoca/VFX/NS_CrashFire.NS_CrashFire"),
		TEXT("/Game/PerfectFireVFX/Particles/NS_Fire.NS_Fire"),
		TEXT("/Game/PerfectFireVFX/VFX/NS_CrashFire.NS_CrashFire"),
		TEXT("/Game/VFX/NS_CrashFire.NS_CrashFire"),
		TEXT("/Game/VFX/NS_Fire.NS_Fire")
	};

	const TCHAR* const GExplosionHeavyPaths[] = {
		TEXT("/Game/VidaLoca/VFX/NS_ExplosionHeavy.NS_ExplosionHeavy"),
		TEXT("/Game/PerfectFireVFX/Particles/NS_Explosion.NS_Explosion"),
		TEXT("/Game/PerfectFireVFX/VFX/NS_ExplosionHeavy.NS_ExplosionHeavy"),
		TEXT("/Game/VFX/NS_ExplosionHeavy.NS_ExplosionHeavy"),
		TEXT("/Game/VFX/NS_Explosion.NS_Explosion")
	};
}

USoundAttenuation* UVidaLocaEffectsSubsystem::GetSpatialAttenuation()
{
	if (!SpatialAttenuation)
	{
		SpatialAttenuation = NewObject<USoundAttenuation>(this, TEXT("VidaLocaSpatialAttenuation"));
		if (SpatialAttenuation)
		{
			FSoundAttenuationSettings& Settings = SpatialAttenuation->Attenuation;
			Settings.bAttenuate = true;
			Settings.bSpatialize = true;
			Settings.AttenuationShape = EAttenuationShape::Sphere;
			Settings.AttenuationShapeExtents = FVector(450.0f, 0.0f, 0.0f);
			Settings.FalloffDistance = 3800.0f;
			Settings.DistanceAlgorithm = EAttenuationDistanceModel::NaturalSound;
		}
	}
	return SpatialAttenuation.Get();
}

USoundWave* UVidaLocaEffectsSubsystem::GetOrLoadSound(FName AssetName)
{
	if (TObjectPtr<USoundWave>* Cached = SoundCache.Find(AssetName))
	{
		return Cached->Get();
	}

	const FString ObjectPath = FString::Printf(TEXT("/Game/VidaLoca/Audio/%s.%s"), *AssetName.ToString(), *AssetName.ToString());
	USoundWave* Loaded = LoadObject<USoundWave>(nullptr, *ObjectPath, nullptr, LOAD_Quiet | LOAD_NoWarn);
	SoundCache.Add(AssetName, Loaded);
	return Loaded;
}

UNiagaraSystem* UVidaLocaEffectsSubsystem::GetOrLoadVfx(FName VfxKey)
{
	if (TObjectPtr<UNiagaraSystem>* Cached = VfxCache.Find(VfxKey))
	{
		return Cached->Get();
	}

	const TCHAR* const* Candidates = nullptr;
	int32 CandidateCount = 0;

	if (VfxKey == TEXT("MuzzleFlash"))
	{
		Candidates = GMuzzleFlashPaths;
		CandidateCount = UE_ARRAY_COUNT(GMuzzleFlashPaths);
	}
	else if (VfxKey == TEXT("BulletSpark"))
	{
		Candidates = GBulletSparkPaths;
		CandidateCount = UE_ARRAY_COUNT(GBulletSparkPaths);
	}
	else if (VfxKey == TEXT("BloodBurst"))
	{
		Candidates = GBloodBurstPaths;
		CandidateCount = UE_ARRAY_COUNT(GBloodBurstPaths);
	}
	else if (VfxKey == TEXT("TireSmoke"))
	{
		Candidates = GTireSmokePaths;
		CandidateCount = UE_ARRAY_COUNT(GTireSmokePaths);
	}
	else if (VfxKey == TEXT("CrashFire"))
	{
		Candidates = GCrashFirePaths;
		CandidateCount = UE_ARRAY_COUNT(GCrashFirePaths);
	}
	else if (VfxKey == TEXT("ExplosionHeavy"))
	{
		Candidates = GExplosionHeavyPaths;
		CandidateCount = UE_ARRAY_COUNT(GExplosionHeavyPaths);
	}

	UNiagaraSystem* Loaded = nullptr;
	for (int32 Idx = 0; Idx < CandidateCount; ++Idx)
	{
		if (UNiagaraSystem* Candidate = LoadObject<UNiagaraSystem>(nullptr, Candidates[Idx], nullptr, LOAD_Quiet | LOAD_NoWarn))
		{
			Loaded = Candidate;
			break;
		}
	}

	// Cache nullptr on miss so missing optional Fab packs never trigger repeated LoadObject calls.
	VfxCache.Add(VfxKey, Loaded);
	return Loaded;
}

void UVidaLocaEffectsSubsystem::PlayWaveAtLocation(UWorld* World, FName AssetName, const FVector& Location, float Volume, float Pitch)
{
	if (!World || World->IsNetMode(NM_DedicatedServer))
	{
		return;
	}
	if (USoundWave* Wave = GetOrLoadSound(AssetName))
	{
		UGameplayStatics::PlaySoundAtLocation(World, Wave, Location, Volume, Pitch, 0.0f, GetSpatialAttenuation());
	}
}

void UVidaLocaEffectsSubsystem::SpawnVfxAtLocation(UWorld* World, FName VfxKey, const FVector& Location, const FRotator& Rotation, const FVector& Scale)
{
	if (!World || World->IsNetMode(NM_DedicatedServer))
	{
		return;
	}
	if (UNiagaraSystem* System = GetOrLoadVfx(VfxKey))
	{
		UNiagaraFunctionLibrary::SpawnSystemAtLocation(
			World,
			System,
			Location,
			Rotation,
			Scale,
			true,
			true,
			ENCPoolMethod::AutoRelease);
	}
}

void UVidaLocaEffectsSubsystem::PlayGunshot(UWorld* World, const FVector& Location, EVidaLocaWeaponCategory Category)
{
	FName SoundName = TEXT("SFX_Gun_Pistol");
	float Vol = 0.95f;
	float MuzzleScale = 1.0f;
	const float PitchJitter = FMath::FRandRange(0.95f, 1.05f);

	switch (Category)
	{
	case EVidaLocaWeaponCategory::Magnum:
	case EVidaLocaWeaponCategory::Legendary:
		SoundName = TEXT("SFX_Gun_Magnum");
		Vol = 1.15f;
		MuzzleScale = 1.35f;
		break;
	case EVidaLocaWeaponCategory::Rifle:
		SoundName = TEXT("SFX_Gun_Rifle");
		Vol = 0.92f;
		MuzzleScale = 1.1f;
		break;
	case EVidaLocaWeaponCategory::Shotgun:
		SoundName = TEXT("SFX_Gun_Shotgun");
		Vol = 1.25f;
		MuzzleScale = 1.6f;
		break;
	default:
		break;
	}

	PlayWaveAtLocation(World, SoundName, Location, Vol, PitchJitter);
	SpawnVfxAtLocation(World, TEXT("MuzzleFlash"), Location, FRotator::ZeroRotator, FVector(MuzzleScale));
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
	SpawnVfxAtLocation(World, TEXT("BloodBurst"), Location);
}

void UVidaLocaEffectsSubsystem::PlayVehicleCrash(UWorld* World, const FVector& Location, float ImpactSpeedKmh)
{
	const float Intensity = FMath::Clamp(ImpactSpeedKmh / 100.0f, 0.35f, 1.4f);
	PlayWaveAtLocation(World, TEXT("SFX_Car_Crash"), Location, Intensity, FMath::FRandRange(0.88f, 1.06f));
	SpawnVfxAtLocation(World, TEXT("CrashFire"), Location, FRotator::ZeroRotator, FVector(FMath::Clamp(Intensity, 0.6f, 1.5f)));
	SpawnVfxAtLocation(World, TEXT("BulletSpark"), Location, FRotator::ZeroRotator, FVector(FMath::Clamp(Intensity * 1.15f, 0.7f, 1.6f)));
	if (ImpactSpeedKmh >= 95.0f)
	{
		PlayWaveAtLocation(World, TEXT("SFX_Explosion_Heavy"), Location, FMath::Clamp(Intensity * 0.85f, 0.6f, 1.25f), FMath::FRandRange(0.92f, 1.04f));
		SpawnVfxAtLocation(World, TEXT("ExplosionHeavy"), Location, FRotator::ZeroRotator, FVector(FMath::Clamp(Intensity * 0.9f, 0.75f, 1.35f)));
	}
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
	SpawnVfxAtLocation(World, TEXT("TireSmoke"), Location);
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
	if (!World || bAmbienceStarted || World->IsNetMode(NM_DedicatedServer))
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

void UVidaLocaEffectsSubsystem::SpawnBulletImpact(UWorld* World, const FVector& Location, const FVector& Normal, bool bHitFlesh)
{
	const FRotator ImpactRotation = Normal.IsNearlyZero() ? FRotator::ZeroRotator : Normal.Rotation();
	if (bHitFlesh)
	{
		PlayWaveAtLocation(World, TEXT("SFX_Blood_Impact"), Location, 0.85f, FMath::FRandRange(0.9f, 1.1f));
		SpawnVfxAtLocation(World, TEXT("BloodBurst"), Location, ImpactRotation);
	}
	else
	{
		PlayWaveAtLocation(World, TEXT("SFX_Shell_Casing"), Location, 0.42f, FMath::FRandRange(1.0f, 1.32f));
		SpawnVfxAtLocation(World, TEXT("BulletSpark"), Location, ImpactRotation);
	}
}

void UVidaLocaEffectsSubsystem::PlayPoliceSirenPulse(UWorld* World, const FVector& Location)
{
	PlayWaveAtLocation(World, TEXT("SFX_Police_Siren"), Location, 0.88f, FMath::FRandRange(0.98f, 1.02f));
}

void UVidaLocaEffectsSubsystem::PlayEngineRev(UWorld* World, const FVector& Location, float SpeedKmh)
{
	const float NormSpeed = FMath::Clamp(SpeedKmh / 220.0f, 0.0f, 1.0f);
	const float Volume = FMath::Lerp(0.45f, 1.0f, NormSpeed);
	const float Pitch = FMath::Lerp(0.82f, 1.55f, NormSpeed);
	PlayWaveAtLocation(World, TEXT("SFX_Engine_Rev"), Location, Volume, Pitch);
}

void UVidaLocaEffectsSubsystem::PlayNightclubBass(UWorld* World, const FVector& Location)
{
	PlayWaveAtLocation(World, TEXT("SFX_Nightclub_Bass"), Location, 0.92f, 1.0f);
}
