#pragma once

#include "CoreMinimal.h"
#include "Blueprint/UserWidget.h"
#include "Network/VidaLocaTypes.h"
#include "VidaLocaHudWidget.generated.h"

UCLASS(Abstract)
class VIDALOCA_API UVidaLocaHudWidget : public UUserWidget
{
	GENERATED_BODY()

public:
	virtual void NativeConstruct() override;
	virtual void NativeDestruct() override;

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|UI")
	void SendZoneChatMessage(const FString& Message);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|UI")
	void TriggerStreetAction(const FString& ActionId);

	UFUNCTION(BlueprintImplementableEvent, Category = "VidaLoca|UI")
	void BP_OnProfileUpdated(const FVidaLocaPlayerProfile& Profile);

	UFUNCTION(BlueprintImplementableEvent, Category = "VidaLoca|UI")
	void BP_OnChatMessageReceived(const FString& SenderName, const FString& Message, const FString& Channel);

	UFUNCTION(BlueprintImplementableEvent, Category = "VidaLoca|UI")
	void BP_OnWorldEventReceived(const FVidaLocaWorldEvent& EventData);

private:
	UFUNCTION()
	void HandleProfileUpdated(const FVidaLocaPlayerProfile& Profile);

	UFUNCTION()
	void HandleChatMessage(const FString& SenderName, const FString& Message, const FString& Channel);

	UFUNCTION()
	void HandleWorldEvent(const FVidaLocaWorldEvent& EventData);
};
