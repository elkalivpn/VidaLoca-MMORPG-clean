#pragma once

#include "CoreMinimal.h"
#include "VidaLocaTypes.generated.h"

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
	int32 Heat = 0;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Player")
	int32 WantedLevel = 0;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Player")
	FString LocationId = TEXT("madrid_centro");

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Player")
	bool bIsVip = false;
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
};
