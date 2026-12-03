#pragma once

#include "CoreMinimal.h"
#include "VidaLocaTypes.generated.h"

USTRUCT(BlueprintType)
struct FVidaLocaWeaponLoadout
{
	GENERATED_BODY()

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Loadout")
	FString WeaponId;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Loadout")
	FString Name;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Loadout")
	FString Category = TEXT("PISTOL");

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Loadout")
	int32 Damage = 22;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Loadout")
	int32 Accuracy = 78;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Loadout")
	int32 FireRate = 3;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Loadout")
	int32 Ammo = 15;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Loadout")
	bool bEquipped = false;
};

USTRUCT(BlueprintType)
struct FVidaLocaVehicleLoadout
{
	GENERATED_BODY()

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Loadout")
	FString VehicleId;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Loadout")
	FString Name;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Loadout")
	FString VehicleClass = TEXT("SPORTS");

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Loadout")
	int32 Condition = 100;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Loadout")
	bool bIsPrimary = false;
};

USTRUCT(BlueprintType)
struct FVidaLocaDistrictPoi
{
	GENERATED_BODY()

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|World")
	FString PoiId;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|World")
	FString Label;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|World")
	FString ActionId;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|World")
	FVector WorldLocationCm = FVector::ZeroVector;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|World")
	float RadiusCm = 500.0f;
};

USTRUCT(BlueprintType)
struct FVidaLocaStreetAction
{
	GENERATED_BODY()

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|World")
	FString ActionId;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|World")
	FString Label;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|World")
	FString Description;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|World")
	int32 EnergyCost = 10;
};

USTRUCT(BlueprintType)
struct FVidaLocaStreetState
{
	GENERATED_BODY()

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|World")
	FString LocationId = TEXT("madrid_centro");

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|World")
	FString ZoneName = TEXT("Madrid Centro");

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|World")
	FString Vibe;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|World")
	TArray<FVidaLocaStreetAction> Actions;
};

USTRUCT(BlueprintType)
struct FVidaLocaPlayerProfile
{
	GENERATED_BODY()

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Player")
	FString PlayerId;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Player")
	FString DisplayName;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Player")
	int32 Level = 1;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Player")
	int32 Xp = 0;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Player")
	double Euros = 0.0;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Player")
	int32 VidaCoins = 0;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Player")
	int32 Health = 100;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Player")
	int32 Energy = 100;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Player")
	int32 Reputation = 0;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Player")
	int32 Heat = 0;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Player")
	int32 WantedLevel = 0;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Player")
	FString LocationId = TEXT("madrid_centro");

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Player")
	bool bIsVip = false;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Loadout")
	TArray<FVidaLocaWeaponLoadout> Weapons;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Loadout")
	TArray<FVidaLocaVehicleLoadout> Vehicles;
};

USTRUCT(BlueprintType)
struct FVidaLocaRemotePlayer
{
	GENERATED_BODY()

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Realtime")
	FString PlayerId;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Realtime")
	FString DisplayName;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Realtime")
	FVector Location = FVector::ZeroVector;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Realtime")
	float YawDegrees = 0.0f;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Realtime")
	FString Anim = TEXT("idle");

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Realtime")
	int32 Hp = 100;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Realtime")
	FString VehicleId;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Realtime")
	FString VehicleClass;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Realtime")
	bool bIsDrifting = false;
};

USTRUCT(BlueprintType)
struct FVidaLocaCombatShot
{
	GENERATED_BODY()

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Combat")
	FString PlayerId;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Combat")
	FVector Origin = FVector::ZeroVector;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Combat")
	FVector Direction = FVector::ForwardVector;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Combat")
	FString WeaponType = TEXT("PISTOL");
};

USTRUCT(BlueprintType)
struct FVidaLocaCombatDamage
{
	GENERATED_BODY()

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Combat")
	FString AttackerId;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Combat")
	FString TargetPlayerId;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Combat")
	int32 Damage = 0;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Combat")
	int32 RemainingHp = 100;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Combat")
	bool bKnockout = false;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Combat")
	double LootEuros = 0.0;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Combat")
	FString Narrative;
};

USTRUCT(BlueprintType)
struct FVidaLocaCombatResult
{
	GENERATED_BODY()

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Combat")
	bool bVictory = false;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Combat")
	double EurosDelta = 0.0;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Combat")
	int32 XpGained = 0;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Combat")
	int32 HeatDelta = 0;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Combat")
	FString Narrative;
};

USTRUCT(BlueprintType)
struct FVidaLocaWorldEvent
{
	GENERATED_BODY()

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Realtime")
	FString Type;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Realtime")
	FString Title;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Realtime")
	FString Message;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Realtime")
	FString Zone;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Realtime")
	FString Severity = TEXT("info");
};

USTRUCT(BlueprintType)
struct FVidaLocaChatEntry
{
	GENERATED_BODY()

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Realtime")
	FString SenderName;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Realtime")
	FString Message;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Realtime")
	FString Channel = TEXT("zone");
};

USTRUCT(BlueprintType)
struct FVidaLocaFlagshipDistrict
{
	GENERATED_BODY()

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Manifest")
	FString ZoneId;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Manifest")
	FString City;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Manifest")
	FString DisplayName;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Manifest")
	FString AtmospherePreset;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Manifest")
	FString MapPath;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Manifest")
	TArray<FString> Pois;
};

USTRUCT(BlueprintType)
struct FVidaLocaClientManifest
{
	GENERATED_BODY()

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Manifest")
	FString Engine;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Manifest")
	FString LatestClientVersion;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Manifest")
	FString ApiBaseUrl;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Manifest")
	FString WsNativeUrl;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Manifest")
	FString VerticalSliceZone;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Manifest")
	FString MapPath = TEXT("/Game/Maps/L_MadridCentro_GranVia");

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Manifest")
	int32 FootprintMeters = 160;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Manifest")
	FString AndroidPackageName = TEXT("com.nexusaiholding.vidaloca");

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Manifest")
	FString PortalDownloadUrl = TEXT("https://vidaloca.nexusaiholding.com/download");

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Manifest")
	TArray<FVidaLocaDistrictPoi> VerticalSlicePois;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Manifest")
	TArray<FVidaLocaFlagshipDistrict> FlagshipDistricts;
};
