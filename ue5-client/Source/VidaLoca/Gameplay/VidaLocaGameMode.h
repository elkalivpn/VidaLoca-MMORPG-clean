#pragma once

#include "CoreMinimal.h"
#include "GameFramework/GameModeBase.h"
#include "Network/VidaLocaTypes.h"
#include "VidaLocaGameMode.generated.h"

class AVidaLocaCharacter;
class AVidaLocaHUD;

UCLASS()
class VIDALOCA_API AVidaLocaGameMode : public AGameModeBase
{
	GENERATED_BODY()

public:
	AVidaLocaGameMode();

	virtual void BeginPlay() override;
	virtual void Tick(float DeltaSeconds) override;

	UPROPERTY(EditDefaultsOnly, BlueprintReadWrite, Category = "VidaLoca|Multiplayer")
	TSubclassOf<AVidaLocaCharacter> RemotePlayerClass;

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|World")
	void TravelToDistrictMap(const FString& ZoneId);

private:
	UPROPERTY()
	TMap<FString, TObjectPtr<AVidaLocaCharacter>> RemoteProxies;

	// Automated native GPU playtest state (-VidaLocaProGamerTest)
	bool bProGamerTestActive = false;
	int32 ProGamerStage = 0;
	double ProGamerStageStartSec = 0.0;
	TArray<float> ProGamerFrameTimesMs;
	TArray<FString> ProGamerChecksJson;
	void StepProGamerTest(float DeltaSeconds);
	void RecordProGamerCheck(const FString& Name, bool bPass, const FString& Detail);
	void WriteProGamerReportAndQuit();

	AVidaLocaHUD* ResolvePrimaryHud() const;

	UFUNCTION()
	void HandleManifestLoaded(const FVidaLocaClientManifest& Manifest);

	UFUNCTION()
	void HandleProfileUpdated(const FVidaLocaPlayerProfile& Profile);

	UFUNCTION()
	void HandleAuthCompleted(bool bSuccess, const FString& ErrorMessage);

	UFUNCTION()
	void HandleApiActionResult(const FString& Endpoint, bool bSuccess, const FString& Message);

	UFUNCTION()
	void HandleWorldSnapshot(const TArray<FVidaLocaRemotePlayer>& Players);

	UFUNCTION()
	void HandlePlayerLeft(const FString& PlayerId);

	UFUNCTION()
	void HandleCombatShot(const FVidaLocaCombatShot& Shot);

	UFUNCTION()
	void HandleCombatDamaged(const FVidaLocaCombatDamage& DamageEvent);

	UFUNCTION()
	void HandleWorldEvent(const FVidaLocaWorldEvent& EventData);

	UFUNCTION()
	void HandleChatMessage(const FString& SenderName, const FString& Message, const FString& Channel);
};
