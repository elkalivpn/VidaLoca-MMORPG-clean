#pragma once

#include "CoreMinimal.h"
#include "GameFramework/HUD.h"
#include "Network/VidaLocaTypes.h"
#include "VidaLocaHUD.generated.h"

class UVidaLocaHudWidget;
class UVidaLocaLoginWidget;

USTRUCT()
struct FVidaLocaHudFeedLine
{
	GENERATED_BODY()

	FString Text;
	bool bWarning = false;
	double ExpiresAtSec = 0.0;
};

UCLASS()
class VIDALOCA_API AVidaLocaHUD : public AHUD
{
	GENERATED_BODY()

public:
	virtual void BeginPlay() override;
	virtual void DrawHUD() override;

	UPROPERTY(EditDefaultsOnly, BlueprintReadWrite, Category = "VidaLoca|UI")
	TSubclassOf<UVidaLocaHudWidget> HudWidgetClass;

	UPROPERTY(EditDefaultsOnly, BlueprintReadWrite, Category = "VidaLoca|UI")
	TSubclassOf<UVidaLocaLoginWidget> LoginWidgetClass;

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|UI")
	void ToggleLoginPanel();

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|UI")
	void ShowHitMarker();

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|UI")
	void PushNarrativeFeed(const FString& Text, bool bWarning = false);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|UI")
	void PushChatEntry(const FString& SenderName, const FString& Message, const FString& Channel);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|UI")
	void SetWorldEventBanner(const FVidaLocaWorldEvent& EventData);

private:
	UPROPERTY(Transient)
	TObjectPtr<UVidaLocaHudWidget> ActiveHudWidget;

	UPROPERTY(Transient)
	TObjectPtr<UVidaLocaLoginWidget> ActiveLoginWidget;

	TArray<FVidaLocaHudFeedLine> FeedLines;
	TArray<FVidaLocaChatEntry> RecentChat;
	FString WorldEventBannerText;
	double WorldEventBannerExpiresSec = 0.0;
	double HitMarkerExpiresSec = 0.0;
	bool bLoginPanelVisible = false;

	void DrawTacticalOverlay();
};
