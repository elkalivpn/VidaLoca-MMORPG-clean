#pragma once

#include "CoreMinimal.h"
#include "Subsystems/GameInstanceSubsystem.h"
#include "Network/VidaLocaTypes.h"
#include "VidaLocaTelemetrySubsystem.generated.h"

DECLARE_DYNAMIC_MULTICAST_DELEGATE_OneParam(FOnVidaLocaUpdateAvailable, const FString&, LatestVersion);

UCLASS(Config = Engine, DefaultConfig)
class VIDALOCA_API UVidaLocaTelemetrySubsystem : public UGameInstanceSubsystem
{
	GENERATED_BODY()

public:
	virtual void Initialize(FSubsystemCollectionBase& Collection) override;

	UPROPERTY(Config, EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Telemetry")
	FString ClientVersion = TEXT("0.3.0-beta.1");

	UPROPERTY(Config, EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Telemetry")
	FString SentryDsn;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Telemetry")
	bool bUpdateAvailable = false;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Telemetry")
	FString LatestRemoteVersion;

	UPROPERTY(BlueprintAssignable, Category = "VidaLoca|Telemetry")
	FOnVidaLocaUpdateAvailable OnUpdateAvailable;

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Telemetry")
	void ReportClientError(const FString& Context, const FString& Detail);

	UFUNCTION(BlueprintPure, Category = "VidaLoca|Telemetry")
	FString GetPlatformLabel() const;

	UFUNCTION(BlueprintPure, Category = "VidaLoca|Telemetry")
	const TArray<FString>& GetRecentErrors() const { return RecentErrorLog; }

private:
	UPROPERTY()
	TArray<FString> RecentErrorLog;

	UFUNCTION()
	void HandleManifestLoaded(const FVidaLocaClientManifest& Manifest);
};
