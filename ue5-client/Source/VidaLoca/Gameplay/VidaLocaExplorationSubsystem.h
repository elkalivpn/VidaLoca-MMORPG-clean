#pragma once

#include "CoreMinimal.h"
#include "Subsystems/GameInstanceSubsystem.h"
#include "VidaLocaExplorationSubsystem.generated.h"

DECLARE_DYNAMIC_MULTICAST_DELEGATE_ThreeParams(FOnVidaLocaSecretDiscovered, const FString&, SecretId, const FString&, Title, const FString&, RewardSummary);

UCLASS()
class VIDALOCA_API UVidaLocaExplorationSubsystem : public UGameInstanceSubsystem
{
	GENERATED_BODY()

public:
	static constexpr int32 GridSize = 32;
	static constexpr float WorldMinCm = -16000.0f;
	static constexpr float WorldMaxCm = 16000.0f;
	static constexpr int32 TotalWorldSecrets = 12;

	UPROPERTY(BlueprintAssignable, Category = "VidaLoca|Exploration")
	FOnVidaLocaSecretDiscovered OnSecretDiscovered;

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Exploration")
	int32 RevealAroundLocation(const FString& MapName, const FVector& WorldLoc, float RadiusCm = 750.0f);

	UFUNCTION(BlueprintPure, Category = "VidaLoca|Exploration")
	float GetExploredPercent(const FString& MapName) const;

	UFUNCTION(BlueprintPure, Category = "VidaLoca|Exploration")
	bool IsCellExplored(const FString& MapName, int32 GX, int32 GY) const;

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Exploration")
	bool RegisterSecretDiscovery(const FString& SecretId, const FString& Title, const FString& RewardSummary);

	UFUNCTION(BlueprintPure, Category = "VidaLoca|Exploration")
	bool IsSecretDiscovered(const FString& SecretId) const { return DiscoveredSecretIds.Contains(SecretId); }

	UFUNCTION(BlueprintPure, Category = "VidaLoca|Exploration")
	int32 GetDiscoveredSecretsCount() const { return DiscoveredSecretIds.Num(); }

private:
	TMap<FString, TArray<uint8>> FogGrids;
	TMap<FString, int32> LastMilestoneByMap;
	TSet<FString> DiscoveredSecretIds;

	TArray<uint8>& GetOrInitGrid(const FString& MapName);
};
