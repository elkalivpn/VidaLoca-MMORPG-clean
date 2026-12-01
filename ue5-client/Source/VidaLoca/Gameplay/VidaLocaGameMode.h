#pragma once

#include "CoreMinimal.h"
#include "GameFramework/GameModeBase.h"
#include "Network/VidaLocaTypes.h"
#include "VidaLocaGameMode.generated.h"

class AVidaLocaCharacter;

UCLASS()
class VIDALOCA_API AVidaLocaGameMode : public AGameModeBase
{
	GENERATED_BODY()

public:
	AVidaLocaGameMode();

	virtual void BeginPlay() override;

	UPROPERTY(EditDefaultsOnly, BlueprintReadWrite, Category = "VidaLoca|Multiplayer")
	TSubclassOf<AVidaLocaCharacter> RemotePlayerClass;

private:
	UPROPERTY()
	TMap<FString, TObjectPtr<AVidaLocaCharacter>> RemoteProxies;

	UFUNCTION()
	void HandleWorldSnapshot(const TArray<FVidaLocaRemotePlayer>& Players);

	UFUNCTION()
	void HandlePlayerLeft(const FString& PlayerId);
};
