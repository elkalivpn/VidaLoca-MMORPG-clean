#pragma once

#include "CoreMinimal.h"
#include "GameFramework/HUD.h"
#include "Network/VidaLocaTypes.h"
#include "VidaLocaHUD.generated.h"

class UVidaLocaHudWidget;
class UVidaLocaLoginWidget;
class UVidaLocaPhoneWidget;
class AVidaLocaCasinoStation;

UENUM(BlueprintType)
enum class EVidaLocaPhoneScreen : uint8
{
	Home,
	MapGps,
	Story,
	Missions,
	Garage,
	ShopP2P,
	CasinoVip,
	Heists,
	ClansFactions,
	Settings,
};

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
	virtual void EndPlay(const EEndPlayReason::Type EndPlayReason) override;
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
	void SetPhoneScreen(EVidaLocaPhoneScreen NewScreen);

	UFUNCTION(BlueprintPure, Category = "VidaLoca|UI")
	EVidaLocaPhoneScreen GetPhoneScreen() const { return ActivePhoneScreen; }

	UFUNCTION(BlueprintPure, Category = "VidaLoca|UI")
	bool IsPhoneVisible() const { return bPhoneVisible; }

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Casino")
	void OpenCasinoStationUI(AVidaLocaCasinoStation* Station);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Casino")
	void CloseCasinoStationUI();

	UFUNCTION(BlueprintPure, Category = "VidaLoca|Casino")
	bool IsCasinoStationUIOpen() const { return ActiveCasinoStation.IsValid(); }

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|UI")
	void ShowHitMarker();

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|UI")
	void TriggerImpactFlash(const FLinearColor& Color, float DurationSec = 0.16f);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|UI")
	void StartCinematicIntroBanner(const FString& Title, const FString& Subtitle, float DurationSec = 3.8f);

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

	TWeakObjectPtr<AVidaLocaCasinoStation> ActiveCasinoStation;

	TArray<FVidaLocaHudFeedLine> FeedLines;
	TArray<FVidaLocaChatEntry> RecentChat;
	FString WorldEventBannerText;
	double WorldEventBannerExpiresSec = 0.0;
	double HitMarkerExpiresSec = 0.0;
	FLinearColor ImpactFlashColor = FLinearColor(0.95f, 0.1f, 0.14f, 0.25f);
	double ImpactFlashExpiresSec = 0.0;
	double ImpactFlashDurationSec = 0.16;
	FString IntroBannerTitle;
	FString IntroBannerSubtitle;
	double IntroBannerExpiresSec = 0.0;
	bool bLoginPanelVisible = false;
	bool bPhoneVisible = false;
	bool bAdultAgeConfirmed = false;
	bool bAdultGateVisible = false;
	bool bCinematicCaptureMode = false;
	EVidaLocaPhoneScreen ActivePhoneScreen = EVidaLocaPhoneScreen::Home;
	TArray<FVidaLocaCanvasHitBox> CanvasHitBoxes;

	// Live Smartphone & Casino state populated by UVidaLocaMmoSubsystem::OnMmoResponse
	double SelectedCasinoBet = 25.0;
	FString SelectedCasinoCurrency = TEXT("EUR");
	FString ActiveBlackjackHandId;
	FString CasinoStatusBanner = TEXT("Mesa lista · Elige apuesta");
	FString CasinoDetailLine;
	FString LastPokerTableId;
	FString PhoneDataSummary;
	TArray<FString> PhoneListLines;
	FString StoryChapterId;
	FString StoryChoiceAId;
	FString StoryChoiceBId;
	FString StoryChoiceALabel;
	FString StoryChoiceBLabel;
	int32 GraphicsQualityPreset = 2; // 1=Medio, 2=Alto, 3=Epico

	UFUNCTION()
	void HandleMmoResponse(
		const FString& AppId,
		const FString& Endpoint,
		bool bSuccess,
		const FString& PayloadOrError);

	void DrawTacticalOverlay();
	void DrawMinimapRadar(UFont* Font, const FVidaLocaPlayerProfile& Profile, float ScreenW, float ScreenH);
	void DrawSmartphoneOverlay(UFont* Font, const FVidaLocaPlayerProfile& Profile, float ScreenW, float ScreenH);
	void DrawCasinoStationOverlay(UFont* Font, const FVidaLocaPlayerProfile& Profile, float ScreenW, float ScreenH);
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
	void TravelToMapDirect(const FString& MapName, const FString& ZoneId);
	void ApplyGraphicsPreset(int32 Level);
};
