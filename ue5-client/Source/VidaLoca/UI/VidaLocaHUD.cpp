#include "VidaLocaHUD.h"
#include "Blueprint/UserWidget.h"
#include "Engine/Canvas.h"
#include "Engine/Engine.h"
#include "Gameplay/VidaLocaCharacter.h"
#include "Gameplay/VidaLocaVehiclePawn.h"
#include "Network/VidaLocaApiSubsystem.h"
#include "Network/VidaLocaRealtimeSubsystem.h"
#include "UI/VidaLocaHudWidget.h"
#include "UI/VidaLocaLoginWidget.h"
#include "UI/VidaLocaPhoneWidget.h"

void AVidaLocaHUD::BeginPlay()
{
	Super::BeginPlay();

	if (APlayerController* PC = GetOwningPlayerController())
	{
		if (HudWidgetClass)
		{
			ActiveHudWidget = CreateWidget<UVidaLocaHudWidget>(PC, HudWidgetClass);
			if (ActiveHudWidget)
			{
				ActiveHudWidget->AddToViewport(0);
			}
		}

		if (LoginWidgetClass)
		{
			ActiveLoginWidget = CreateWidget<UVidaLocaLoginWidget>(PC, LoginWidgetClass);
		}

		if (PhoneWidgetClass)
		{
			ActivePhoneWidget = CreateWidget<UVidaLocaPhoneWidget>(PC, PhoneWidgetClass);
		}
	}

	PushNarrativeFeed(TEXT("VidaLoca +18 · [F1] Acceso rapido   [P] Smartphone MMO"));
}

void AVidaLocaHUD::TogglePhonePanel()
{
	bPhoneVisible = !bPhoneVisible;

	if (!ActivePhoneWidget)
	{
		return;
	}

	APlayerController* PC = GetOwningPlayerController();
	if (bPhoneVisible)
	{
		ActivePhoneWidget->AddToViewport(15);
		ActivePhoneWidget->OpenApp(EVidaLocaPhoneApp::Shop);
		if (PC)
		{
			PC->bShowMouseCursor = true;
			PC->SetInputMode(FInputModeGameAndUI());
		}
	}
	else
	{
		ActivePhoneWidget->RemoveFromParent();
		if (PC)
		{
			PC->bShowMouseCursor = false;
			PC->SetInputMode(FInputModeGameOnly());
		}
	}
}

void AVidaLocaHUD::ToggleLoginPanel()
{
	bLoginPanelVisible = !bLoginPanelVisible;

	if (!ActiveLoginWidget)
	{
		return;
	}

	APlayerController* PC = GetOwningPlayerController();
	if (bLoginPanelVisible)
	{
		ActiveLoginWidget->AddToViewport(10);
		if (PC)
		{
			PC->bShowMouseCursor = true;
			PC->SetInputMode(FInputModeGameAndUI());
		}
	}
	else
	{
		ActiveLoginWidget->RemoveFromParent();
		if (PC)
		{
			PC->bShowMouseCursor = false;
			PC->SetInputMode(FInputModeGameOnly());
		}
	}
}

void AVidaLocaHUD::ShowHitMarker()
{
	HitMarkerExpiresSec = FPlatformTime::Seconds() + 0.18;
}

void AVidaLocaHUD::PushNarrativeFeed(const FString& Text, bool bWarning)
{
	FVidaLocaHudFeedLine Line;
	Line.Text = Text;
	Line.bWarning = bWarning;
	Line.ExpiresAtSec = FPlatformTime::Seconds() + 7.5;
	FeedLines.Add(MoveTemp(Line));
	if (FeedLines.Num() > 5)
	{
		FeedLines.RemoveAt(0);
	}
}

void AVidaLocaHUD::PushChatEntry(const FString& SenderName, const FString& Message, const FString& Channel)
{
	FVidaLocaChatEntry Entry;
	Entry.SenderName = SenderName;
	Entry.Message = Message;
	Entry.Channel = Channel;
	RecentChat.Add(MoveTemp(Entry));
	if (RecentChat.Num() > 5)
	{
		RecentChat.RemoveAt(0);
	}
}

void AVidaLocaHUD::SetWorldEventBanner(const FVidaLocaWorldEvent& EventData)
{
	WorldEventBannerText = FString::Printf(TEXT("[%s] %s — %s"), *EventData.Zone, *EventData.Title, *EventData.Message);
	WorldEventBannerExpiresSec = FPlatformTime::Seconds() + 12.0;
}

void AVidaLocaHUD::DrawHUD()
{
	Super::DrawHUD();

	if (!ActiveHudWidget && Canvas)
	{
		DrawTacticalOverlay();
	}
}

void AVidaLocaHUD::DrawTacticalOverlay()
{
	const double Now = FPlatformTime::Seconds();
	UFont* Font = GEngine ? GEngine->GetMediumFont() : nullptr;
	if (!Font)
	{
		return;
	}

	const float W = Canvas->SizeX;
	const float H = Canvas->SizeY;

	UGameInstance* GI = GetGameInstance();
	UVidaLocaApiSubsystem* Api = GI ? GI->GetSubsystem<UVidaLocaApiSubsystem>() : nullptr;
	UVidaLocaRealtimeSubsystem* Rt = GI ? GI->GetSubsystem<UVidaLocaRealtimeSubsystem>() : nullptr;

	// 1. Crosshair / Vehicle Reticle
	const float Cx = W * 0.5f;
	const float Cy = H * 0.5f;
	const AVidaLocaCharacter* PlayerChar = GetOwningPawn() ? Cast<AVidaLocaCharacter>(GetOwningPawn()) : nullptr;
	const AVidaLocaVehiclePawn* VehiclePawn = GetOwningPawn() ? Cast<AVidaLocaVehiclePawn>(GetOwningPawn()) : nullptr;

	if (PlayerChar)
	{
		const float Gap = PlayerChar->bIsAiming ? 5.0f : 11.0f;
		const FLinearColor ReticleColor = (Now < HitMarkerExpiresSec)
			? FLinearColor(0.95f, 0.12f, 0.2f, 0.95f)
			: FLinearColor(0.96f, 0.96f, 0.96f, 0.85f);
		DrawLine(Cx - Gap - 6.0f, Cy, Cx - Gap, Cy, ReticleColor, 1.8f);
		DrawLine(Cx + Gap, Cy, Cx + Gap + 6.0f, Cy, ReticleColor, 1.8f);
		DrawLine(Cx, Cy - Gap - 6.0f, Cx, Cy - Gap, ReticleColor, 1.8f);
		DrawLine(Cx, Cy + Gap, Cx, Cy + Gap + 6.0f, ReticleColor, 1.8f);
	}

	// 2. Top-Right Player Stats Card (Dark Obsidian + Crimson/Gold)
	const float CardW = 330.0f;
	const float CardH = 148.0f;
	const float CardX = W - CardW - 24.0f;
	const float CardY = 24.0f;
	DrawRect(FLinearColor(0.03f, 0.03f, 0.045f, 0.82f), CardX, CardY, CardW, CardH);
	DrawRect(FLinearColor(0.84f, 0.11f, 0.24f, 0.9f), CardX, CardY, CardW, 3.0f);

	const FVidaLocaPlayerProfile Profile = Api ? Api->GetCachedProfile() : FVidaLocaPlayerProfile();
	const FString HeaderName = Api && !Api->GetAccessToken().IsEmpty()
		? FString::Printf(TEXT("%s %s [Nv.%d]"), *Profile.DisplayName, Profile.bIsVip ? TEXT("[VIP]") : TEXT(""), Profile.Level)
		: TEXT("SIN SESION — PULSA [F1] ACCESO RAPIDO");

	DrawText(HeaderName, FLinearColor(0.96f, 0.96f, 0.98f, 1.0f), CardX + 14.0f, CardY + 12.0f, Font, 1.0f);
	DrawText(
		FString::Printf(TEXT("%.2f EUR   |   %d VC"), Profile.Euros, Profile.VidaCoins),
		FLinearColor(0.95f, 0.78f, 0.25f, 1.0f),
		CardX + 14.0f,
		CardY + 38.0f,
		Font,
		1.0f);
	DrawText(
		FString::Printf(TEXT("Wanted: %d/5   Heat: %d%%   HP: %d"), Profile.WantedLevel, Profile.Heat, Profile.Health),
		Profile.WantedLevel > 0 ? FLinearColor(0.95f, 0.25f, 0.3f, 1.0f) : FLinearColor(0.75f, 0.78f, 0.84f, 1.0f),
		CardX + 14.0f,
		CardY + 64.0f,
		Font,
		0.95f);

	if (PlayerChar)
	{
		DrawText(
			FString::Printf(TEXT("[1/2] %s   (%d/%d)"), *PlayerChar->EquippedWeaponName, PlayerChar->CurrentAmmo, PlayerChar->MaxAmmo),
			FLinearColor(0.88f, 0.9f, 0.95f, 1.0f),
			CardX + 14.0f,
			CardY + 92.0f,
			Font,
			0.92f);
	}
	else if (VehiclePawn)
	{
		DrawText(
			FString::Printf(TEXT("Vehiculo %s · %.0f km/h %s"), *VehiclePawn->VehicleClass, VehiclePawn->SpeedKmh, VehiclePawn->bIsDrifting ? TEXT("[DRIFT]") : TEXT("")),
			FLinearColor(0.28f, 0.85f, 0.98f, 1.0f),
			CardX + 14.0f,
			CardY + 92.0f,
			Font,
			0.92f);
	}

	const bool bWsOnline = Rt && Rt->IsConnected();
	const FString NetLine = bWsOnline
		? FString::Printf(TEXT("LIVE /ws-native · %.0f ms · %s"), Rt->CurrentPingMs, *Profile.LocationId)
		: TEXT("WS OFFLINE · Pulsa [F1]");
	DrawText(
		NetLine,
		bWsOnline ? FLinearColor(0.22f, 0.88f, 0.48f, 1.0f) : FLinearColor(0.92f, 0.55f, 0.2f, 1.0f),
		CardX + 14.0f,
		CardY + 118.0f,
		Font,
		0.85f);

	// 3. World Event Banner
	if (Now < WorldEventBannerExpiresSec && !WorldEventBannerText.IsEmpty())
	{
		DrawRect(FLinearColor(0.55f, 0.06f, 0.14f, 0.86f), Cx - 310.0f, 24.0f, 620.0f, 34.0f);
		DrawText(WorldEventBannerText, FLinearColor::White, Cx - 294.0f, 32.0f, Font, 0.95f);
	}

	// 4. Interaction Prompt
	FString Prompt;
	if (PlayerChar)
	{
		Prompt = PlayerChar->GetInteractionPrompt();
	}
	else if (VehiclePawn)
	{
		Prompt = VehiclePawn->bIsPoliceCruiser
			? TEXT("[E] Salir del vehiculo   [G] Sirena")
			: TEXT("[E] Salir del vehiculo   [Shift] Freno de mano");
	}
	if (!Prompt.IsEmpty())
	{
		DrawRect(FLinearColor(0.04f, 0.04f, 0.06f, 0.85f), Cx - 180.0f, H - 140.0f, 360.0f, 36.0f);
		DrawText(Prompt, FLinearColor(0.98f, 0.82f, 0.28f, 1.0f), Cx - 160.0f, H - 130.0f, Font, 1.0f);
	}

	// 5. Narrative & Chat Feed (Bottom-Left)
	float ChatY = H - 38.0f;
	for (int32 i = RecentChat.Num() - 1; i >= 0; --i)
	{
		DrawText(
			FString::Printf(TEXT("[%s] %s: %s"), *RecentChat[i].Channel, *RecentChat[i].SenderName, *RecentChat[i].Message),
			FLinearColor(0.82f, 0.88f, 0.96f, 0.92f),
			28.0f,
			ChatY,
			Font,
			0.88f);
		ChatY -= 20.0f;
	}

	float FeedY = FMath::Min(H - 180.0f, ChatY - 12.0f);
	for (int32 i = FeedLines.Num() - 1; i >= 0; --i)
	{
		if (Now > FeedLines[i].ExpiresAtSec)
		{
			continue;
		}
		DrawText(
			FeedLines[i].Text,
			FeedLines[i].bWarning ? FLinearColor(0.98f, 0.35f, 0.35f, 1.0f) : FLinearColor(0.9f, 0.92f, 0.96f, 0.95f),
			28.0f,
			FeedY,
			Font,
			0.92f);
		FeedY -= 22.0f;
	}

	// 6. In-Game Smartphone OS Fallback Panel ([P] toggle)
	if (bPhoneVisible && !ActivePhoneWidget)
	{
		DrawSmartphoneOverlay(Font, Profile, W, H);
	}
}

void AVidaLocaHUD::DrawSmartphoneOverlay(UFont* Font, const FVidaLocaPlayerProfile& Profile, float ScreenW, float ScreenH)
{
	const float PhoneW = 310.0f;
	const float PhoneH = 440.0f;
	const float PhoneX = ScreenW - PhoneW - 24.0f;
	const float PhoneY = ScreenH - PhoneH - 24.0f;

	DrawRect(FLinearColor(0.02f, 0.025f, 0.04f, 0.92f), PhoneX, PhoneY, PhoneW, PhoneH);
	DrawRect(FLinearColor(0.84f, 0.11f, 0.24f, 0.95f), PhoneX, PhoneY, PhoneW, 4.0f);

	DrawText(TEXT("VIDALOCA OS · +18"), FLinearColor::White, PhoneX + 18.0f, PhoneY + 14.0f, Font, 1.05f);
	DrawText(
		FString::Printf(TEXT("Saldo: %.2f EUR | %d VC"), Profile.Euros, Profile.VidaCoins),
		FLinearColor(0.95f, 0.78f, 0.25f, 1.0f),
		PhoneX + 18.0f,
		PhoneY + 42.0f,
		Font,
		0.9f);

	const TCHAR* AppLabels[] = {
		TEXT("01. Tienda & Armeria (/inventory/shop)"),
		TEXT("02. Mercado Negro VIP (/marketplace/vip-shop)"),
		TEXT("03. Subastas P2P (/marketplace/listings)"),
		TEXT("04. Misiones & Co-op (/missions)"),
		TEXT("05. Golpes / Heists (/heists)"),
		TEXT("06. Concesionario Chaos (/vehicles)"),
		TEXT("07. Inmobiliaria & Rentas (/properties)"),
		TEXT("08. Casino Clandestino +18 (/casino)"),
		TEXT("09. Clanes & Territorios (/clans)"),
		TEXT("10. Facciones & Policia (/factions)")
	};

	float RowY = PhoneY + 78.0f;
	for (const TCHAR* Label : AppLabels)
	{
		DrawRect(FLinearColor(0.08f, 0.09f, 0.13f, 0.85f), PhoneX + 16.0f, RowY - 2.0f, PhoneW - 32.0f, 26.0f);
		DrawText(Label, FLinearColor(0.92f, 0.94f, 0.98f, 1.0f), PhoneX + 24.0f, RowY + 2.0f, Font, 0.82f);
		RowY += 32.0f;
	}

	DrawText(
		TEXT("[P] Cerrar Smartphone · Asigna PhoneWidgetClass WBP"),
		FLinearColor(0.65f, 0.7f, 0.78f, 0.95f),
		PhoneX + 18.0f,
		PhoneY + PhoneH - 26.0f,
		Font,
		0.78f);
}
