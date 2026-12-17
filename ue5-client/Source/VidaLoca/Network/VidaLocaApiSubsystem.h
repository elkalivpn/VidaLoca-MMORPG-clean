#pragma once

#include "CoreMinimal.h"
#include "Subsystems/GameInstanceSubsystem.h"
#include "Interfaces/IHttpRequest.h"
#include "VidaLocaTypes.h"
#include "VidaLocaApiSubsystem.generated.h"

DECLARE_DYNAMIC_MULTICAST_DELEGATE_TwoParams(FOnVidaLocaAuthCompleted, bool, bSuccess, const FString&, ErrorMessage);
DECLARE_DYNAMIC_MULTICAST_DELEGATE_OneParam(FOnVidaLocaProfileUpdated, const FVidaLocaPlayerProfile&, Profile);
DECLARE_DYNAMIC_MULTICAST_DELEGATE_OneParam(FOnVidaLocaManifestLoaded, const FVidaLocaClientManifest&, Manifest);
DECLARE_DYNAMIC_MULTICAST_DELEGATE_OneParam(FOnVidaLocaStreetStateLoaded, const FVidaLocaStreetState&, StreetState);
DECLARE_DYNAMIC_MULTICAST_DELEGATE_ThreeParams(FOnVidaLocaApiActionResult, const FString&, Endpoint, bool, bSuccess, const FString&, Message);
DECLARE_DYNAMIC_MULTICAST_DELEGATE_OneParam(FOnVidaLocaTokenRefreshed, const FString&, NewAccessToken);

UCLASS(Config = Engine, DefaultConfig)
class VIDALOCA_API UVidaLocaApiSubsystem : public UGameInstanceSubsystem
{
	GENERATED_BODY()

public:
	virtual void Initialize(FSubsystemCollectionBase& Collection) override;

	UPROPERTY(Config, EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Config")
	FString ApiBaseUrl = TEXT("https://vidaloca-backend.t6p16811x7vfm.eu-west-1.cs.amazonlightsail.com/api");

	UPROPERTY(BlueprintAssignable, Category = "VidaLoca|Events")
	FOnVidaLocaAuthCompleted OnAuthCompleted;

	UPROPERTY(BlueprintAssignable, Category = "VidaLoca|Events")
	FOnVidaLocaProfileUpdated OnProfileUpdated;

	UPROPERTY(BlueprintAssignable, Category = "VidaLoca|Events")
	FOnVidaLocaManifestLoaded OnManifestLoaded;

	UPROPERTY(BlueprintAssignable, Category = "VidaLoca|Events")
	FOnVidaLocaStreetStateLoaded OnStreetStateLoaded;

	UPROPERTY(BlueprintAssignable, Category = "VidaLoca|Events")
	FOnVidaLocaApiActionResult OnApiActionResult;

	UPROPERTY(BlueprintAssignable, Category = "VidaLoca|Events")
	FOnVidaLocaTokenRefreshed OnTokenRefreshed;

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|API")
	void FetchManifest();

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|API")
	void LoginWithEmail(const FString& Email, const FString& Password);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|API")
	void LoginAsGuest(const FString& DisplayName = TEXT(""));

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|API")
	void RegisterAdultAccount(const FString& Email, const FString& Username, const FString& DisplayName, const FString& Password);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|API")
	void RefreshAccessToken();

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|API")
	void RefreshPlayerProfile();

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|API")
	void FetchStreetState();

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|API")
	void ExecuteStreetAction(const FString& ActionId);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|API")
	void ExecuteStreetCombat(const FString& TargetType, const FString& WeaponUsed);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|API")
	void TravelToZone(const FString& DestinationId);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|API")
	void EquipWeapon(const FString& WeaponId);

	UFUNCTION(BlueprintPure, Category = "VidaLoca|API")
	const FString& GetAccessToken() const { return AccessToken; }

	UFUNCTION(BlueprintPure, Category = "VidaLoca|API")
	const FVidaLocaPlayerProfile& GetCachedProfile() const { return CachedProfile; }

	UFUNCTION(BlueprintPure, Category = "VidaLoca|API")
	const FVidaLocaClientManifest& GetCachedManifest() const { return CachedManifest; }

	UFUNCTION(BlueprintPure, Category = "VidaLoca|API")
	const FVidaLocaStreetState& GetCachedStreetState() const { return CachedStreetState; }

	UFUNCTION(BlueprintPure, Category = "VidaLoca|Loadout")
	bool GetEquippedWeapon(FVidaLocaWeaponLoadout& OutWeapon) const;

	UFUNCTION(BlueprintPure, Category = "VidaLoca|Loadout")
	bool GetPrimaryVehicle(FVidaLocaVehicleLoadout& OutVehicle) const;

	UFUNCTION(BlueprintPure, Category = "VidaLoca|World")
	FString ResolveMapPathForZone(const FString& ZoneId) const;

	UFUNCTION(BlueprintPure, Category = "VidaLoca|Manifest")
	bool IsClientUpdateRequired(const FString& LocalVersion) const;

	void SendAuthenticatedJsonRequest(
		const FString& Endpoint,
		const FString& Verb,
		const FString& JsonBody,
		TFunction<void(bool, const FString&, const FString&)> Callback,
		bool bRefreshProfileOnSuccess = false,
		bool bIsRetryAfterRefresh = false);

private:
	FString AccessToken;
	FString RefreshToken;
	bool bRefreshInFlight = false;
	TArray<TFunction<void(bool)>> PendingRefreshCallbacks;
	FVidaLocaPlayerProfile CachedProfile;
	FVidaLocaClientManifest CachedManifest;
	FVidaLocaStreetState CachedStreetState;

	void HandleAuthPayload(bool bOk, const TSharedPtr<FJsonObject>& Data, const FString& Err);

	void SendRequest(
		const FString& Endpoint,
		const FString& Verb,
		const TSharedPtr<FJsonObject>& Body,
		TFunction<void(bool, const TSharedPtr<FJsonObject>&, const FString&)> Callback,
		bool bIsRetryAfterRefresh = false);

	void RefreshTokenInternal(TFunction<void(bool)> OnRefreshed);

	static bool TryGetFlexibleDouble(const TSharedPtr<FJsonObject>& Obj, const FString& FieldName, double& OutValue);
	void ParsePlayerJson(const TSharedPtr<FJsonObject>& PlayerObj, FVidaLocaPlayerProfile& OutProfile) const;
};
