#pragma once

#include "CoreMinimal.h"
#include "Subsystems/GameInstanceSubsystem.h"
#include "Interfaces/IHttpRequest.h"
#include "VidaLocaTypes.h"
#include "VidaLocaApiSubsystem.generated.h"

DECLARE_DYNAMIC_MULTICAST_DELEGATE_TwoParams(FOnVidaLocaAuthCompleted, bool, bSuccess, const FString&, ErrorMessage);
DECLARE_DYNAMIC_MULTICAST_DELEGATE_OneParam(FOnVidaLocaProfileUpdated, const FVidaLocaPlayerProfile&, Profile);
DECLARE_DYNAMIC_MULTICAST_DELEGATE_OneParam(FOnVidaLocaManifestLoaded, const FVidaLocaClientManifest&, Manifest);
DECLARE_DYNAMIC_MULTICAST_DELEGATE_ThreeParams(FOnVidaLocaApiActionResult, const FString&, Endpoint, bool, bSuccess, const FString&, Message);

UCLASS(Config = Engine, DefaultConfig)
class VIDALOCA_API UVidaLocaApiSubsystem : public UGameInstanceSubsystem
{
	GENERATED_BODY()

public:
	virtual void Initialize(FSubsystemCollectionBase& Collection) override;

	UPROPERTY(Config, EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Config")
	FString ApiBaseUrl = TEXT("https://vidaloca-mmorpg-clean-production.up.railway.app/api");

	UPROPERTY(BlueprintAssignable, Category = "VidaLoca|Events")
	FOnVidaLocaAuthCompleted OnAuthCompleted;

	UPROPERTY(BlueprintAssignable, Category = "VidaLoca|Events")
	FOnVidaLocaProfileUpdated OnProfileUpdated;

	UPROPERTY(BlueprintAssignable, Category = "VidaLoca|Events")
	FOnVidaLocaManifestLoaded OnManifestLoaded;

	UPROPERTY(BlueprintAssignable, Category = "VidaLoca|Events")
	FOnVidaLocaApiActionResult OnApiActionResult;

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|API")
	void FetchManifest();

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|API")
	void LoginWithEmail(const FString& Email, const FString& Password);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|API")
	void LoginAsGuest(const FString& DisplayName = TEXT(""));

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|API")
	void RefreshPlayerProfile();

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|API")
	void ExecuteStreetAction(const FString& ActionId);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|API")
	void ExecuteStreetCombat(const FString& TargetType, const FString& WeaponUsed);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|API")
	void TravelToZone(const FString& DestinationId);

	UFUNCTION(BlueprintPure, Category = "VidaLoca|API")
	const FString& GetAccessToken() const { return AccessToken; }

	UFUNCTION(BlueprintPure, Category = "VidaLoca|API")
	const FVidaLocaPlayerProfile& GetCachedProfile() const { return CachedProfile; }

private:
	FString AccessToken;
	FString RefreshToken;
	FVidaLocaPlayerProfile CachedProfile;

	void SendRequest(
		const FString& Endpoint,
		const FString& Verb,
		const TSharedPtr<FJsonObject>& Body,
		TFunction<void(bool, const TSharedPtr<FJsonObject>&, const FString&)> Callback);

	void ParsePlayerJson(const TSharedPtr<FJsonObject>& PlayerObj, FVidaLocaPlayerProfile& OutProfile) const;
};
