#pragma once

#include "CoreMinimal.h"
#include "GameFramework/HUD.h"
#include "Network/VidaLocaTypes.h"
#include "VidaLocaHUD.generated.h"

class UVidaLocaHudWidget;
class UVidaLocaLoginWidget;
class UVidaLocaPhoneWidget;

USTRUCT()
struct FVidaLocaHudFeedLine
{
	GENERATED_BODY()

	FString Text;
	bool bWarning = false;
	double ExpiresAtSec = 0.0;
};

USTRUCT()
struct FVidaLocaCanvasHitBox
{
	GENERATED_BODY()

	FName Name;
	float X = 0.0f;
	float Y = 0.0f;
	float W = 0.0f;
	float H = 0.0f;

	bool Contains(const FVector2D& Point) const
	{
		return Point.X >= X && Point.X <= (X + W) && Point.Y >= Y && Point.Y <= (Y + H);
	}
};

UCLASS()
class VIDALOCA_API AVidaLocaHUD : public AHUD
{
	GENERATED_BODY()

public:
	virtual void BeginPlay() override;
	virtual void DrawHUD() override;
	virtual void NotifyHitBoxClick(FName BoxName) override;

	UPROPERTY(EditDefaultsOnly, BlueprintReadWrite, Category = "VidaLoca|UI")
	TSubclassOf<UVidaLocaHudWidget> HudWidgetClass;

	UPROPERTY(EditDefaultsOnly, BlueprintReadWrite, Category = "VidaLoca|UI")
	TSubclassOf<UVidaLocaLoginWidget> LoginWidgetClass;

	UPROPERTY(EditDefaultsOnly, BlueprintReadWrite, Category = "VidaLoca|UI")
	TSubclassOf<UVidaLocaPhoneWidget> PhoneWidgetClass;

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|UI")
	void ToggleLoginPanel();

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|UI")
	void TogglePhonePanel();

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|UI")
	void ShowHitMarker();

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|UI")
	void PushNarrativeFeed(const FString& Text, bool bWarning = false);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|UI")
	void PushChatEntry(const FString& SenderName, const FString& Message, const FString& Channel);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|UI")
	void SetWorldEventBanner(const FVidaLocaWorldEvent& EventData);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Auth")
	void ConfirmAdultAgeAndLoginGuest();

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Auth")
	void PromptAdultAgeGate();

	UFUNCTION(BlueprintPure, Category = "VidaLoca|Auth")
	bool IsAdultAgeConfirmed() const { return bAdultAgeConfirmed; }

	bool HandleScreenTap(const FVector2D& ScreenPosition);

private:
	UPROPERTY(Transient)
	TObjectPtr<UVidaLocaHudWidget> ActiveHudWidget;

	UPROPERTY(Transient)
	TObjectPtr<UVidaLocaLoginWidget> ActiveLoginWidget;

	UPROPERTY(Transient)
	TObjectPtr<UVidaLocaPhoneWidget> ActivePhoneWidget;

	TArray<FVidaLocaHudFeedLine> FeedLines;
	TArray<FVidaLocaChatEntry> RecentChat;
	FString WorldEventBannerText;
	double WorldEventBannerExpiresSec = 0.0;
	double HitMarkerExpiresSec = 0.0;
	bool bLoginPanelVisible = false;
	bool bPhoneVisible = false;
	bool bAdultAgeConfirmed = false;
	bool bAdultGateVisible = true;
	TArray<FVidaLocaCanvasHitBox> CanvasHitBoxes;

	void DrawTacticalOverlay();
	void DrawSmartphoneOverlay(UFont* Font, const FVidaLocaPlayerProfile& Profile, float ScreenW, float ScreenH);
	void DrawAdultAgeGateOverlay(UFont* Font, float ScreenW, float ScreenH);
	void RegisterTouchButton(
		FName BoxName,
		float X,
		float Y,
		float W,
		float H,
		const FString& Label,
		const FLinearColor& BgColor,
		const FLinearColor& AccentColor,
		UFont* Font,
		float TextScale = 0.9f);
	void ExecuteHudAction(FName BoxName);
};
