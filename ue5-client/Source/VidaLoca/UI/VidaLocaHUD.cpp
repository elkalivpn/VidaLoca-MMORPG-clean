#include "VidaLocaHUD.h"
#include "Blueprint/UserWidget.h"
#include "Engine/Canvas.h"
#include "Engine/Engine.h"
#include "Engine/Font.h"
#include "Engine/GameInstance.h"
#include "Gameplay/VidaLocaCharacter.h"
#include "Gameplay/VidaLocaVehiclePawn.h"
#include "Network/VidaLocaApiSubsystem.h"
#include "Network/VidaLocaMmoSubsystem.h"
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

	PushNarrativeFeed(TEXT("VidaLoca +18 · Confirma mayoria de edad para entrar o pulsa [P] Smartphone"));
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
		bAdultGateVisible = bLoginPanelVisible;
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

void AVidaLocaHUD::ConfirmAdultAgeAndLoginGuest()
{
	bAdultAgeConfirmed = true;
	bAdultGateVisible = false;

	if (UGameInstance* GI = GetGameInstance())
	{
		if (UVidaLocaApiSubsystem* Api = GI->GetSubsystem<UVidaLocaApiSubsystem>())
		{
			if (Api->GetAccessToken().IsEmpty())
			{
				Api->LoginAsGuest();
				PushNarrativeFeed(TEXT("Mayoria +18 confirmada · Conectando sesion invitada..."));
			}
		}
	}
}

void AVidaLocaHUD::PromptAdultAgeGate()
{
	bAdultGateVisible = true;
	PushNarrativeFeed(TEXT("Confirma mayoria de edad (+18) antes de iniciar sesion."), true);
}

bool AVidaLocaHUD::HandleScreenTap(const FVector2D& ScreenPosition)
{
	for (int32 i = CanvasHitBoxes.Num() - 1; i >= 0; --i)
	{
		if (CanvasHitBoxes[i].Contains(ScreenPosition))
		{
			ExecuteHudAction(CanvasHitBoxes[i].Name);
			return true;
		}
	}
	return false;
}

void AVidaLocaHUD::NotifyHitBoxClick(FName BoxName)
{
	Super::NotifyHitBoxClick(BoxName);
	ExecuteHudAction(BoxName);
}

void AVidaLocaHUD::ExecuteHudAction(FName BoxName)
{
	if (BoxName == FName(TEXT("HitBox_Confirm18Guest")))
	{
		ConfirmAdultAgeAndLoginGuest();
		return;
	}
	if (BoxName == FName(TEXT("HitBox_Login18")))
	{
		if (!bAdultAgeConfirmed)
		{
			PromptAdultAgeGate();
		}
		else
		{
			ConfirmAdultAgeAndLoginGuest();
		}
		return;
	}
	if (BoxName == FName(TEXT("HitBox_Phone")) || BoxName == FName(TEXT("HitBox_PhoneClose")))
	{
		TogglePhonePanel();
		return;
	}

	APawn* Pawn = GetOwningPawn();
	AVidaLocaCharacter* PlayerChar = Pawn ? Cast<AVidaLocaCharacter>(Pawn) : nullptr;
	AVidaLocaVehiclePawn* VehiclePawn = Pawn ? Cast<AVidaLocaVehiclePawn>(Pawn) : nullptr;

	if (BoxName == FName(TEXT("HitBox_Interact")))
	{
		if (PlayerChar)
		{
			PlayerChar->TryInteractOrEnterVehicle();
		}
		else if (VehiclePawn)
		{
			VehiclePawn->ExitVehicle();
		}
		return;
	}
	if (BoxName == FName(TEXT("HitBox_Fire")))
	{
		if (PlayerChar)
		{
			PlayerChar->FireEquippedWeapon();
		}
		else if (VehiclePawn)
		{
			VehiclePawn->ToggleSiren();
		}
		return;
	}
	if (BoxName == FName(TEXT("HitBox_Reload")))
	{
		if (PlayerChar)
		{
			PlayerChar->ReloadEquippedWeapon();
		}
		return;
	}
	if (BoxName == FName(TEXT("HitBox_SwitchWeapon")))
	{
		if (PlayerChar)
		{
			if (PlayerChar->EquippedWeaponType == TEXT("MAGNUM"))
			{
				PlayerChar->EquipGlock19();
			}
			else
			{
				PlayerChar->EquipDesertEagle();
			}
		}
		return;
	}

	const FString BoxStr = BoxName.ToString();
	if (BoxStr.StartsWith(TEXT("HitBox_PhoneApp_")))
	{
		const int32 AppIdx = FCString::Atoi(*BoxStr.RightChop(16));
		if (UGameInstance* GI = GetGameInstance())
		{
			if (UVidaLocaMmoSubsystem* Mmo = GI->GetSubsystem<UVidaLocaMmoSubsystem>())
			{
				switch (AppIdx)
				{
				case 0: Mmo->FetchShopCatalog(); break;
				case 1: Mmo->FetchVipShop(); break;
				case 2: Mmo->FetchMarketListings(); break;
				case 3: Mmo->FetchMissionTemplates(); break;
				case 4: Mmo->FetchHeists(); break;
				case 5: Mmo->FetchVehicleCatalog(); break;
				case 6: Mmo->FetchPropertyCatalog(); break;
				case 7: Mmo->FetchCasinoStatus(); break;
				case 8: Mmo->FetchClanTerritories(); break;
				case 9: Mmo->FetchFactions(); break;
				default: break;
				}
				PushNarrativeFeed(FString::Printf(TEXT("Smartphone OS: consultando modulo #%d..."), AppIdx + 1));
			}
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
	CanvasHitBoxes.Reset();

	if (!ActiveHudWidget && Canvas)
	{
		DrawTacticalOverlay();
	}
}

void AVidaLocaHUD::RegisterTouchButton(
	FName BoxName,
	float X,
	float Y,
	float W,
	float H,
	const FString& Label,
	const FLinearColor& BgColor,
	const FLinearColor& AccentColor,
	UFont* Font,
	float TextScale)
{
	DrawRect(BgColor, X, Y, W, H);
	DrawRect(AccentColor, X, Y, W, 3.0f);
	DrawText(Label, FLinearColor::White, X + 12.0f, Y + (H * 0.5f) - 9.0f, Font, TextScale);

	AddHitBox(FVector2D(X, Y), FVector2D(W, H), BoxName, true, 10);
	FVidaLocaCanvasHitBox Entry;
	Entry.Name = BoxName;
	Entry.X = X;
	Entry.Y = Y;
	Entry.W = W;
	Entry.H = H;
	CanvasHitBoxes.Add(Entry);
}

void AVidaLocaHUD::DrawAdultAgeGateOverlay(UFont* Font, float ScreenW, float ScreenH)
{
	const float ModalW = FMath::Min(540.0f, ScreenW - 48.0f);
	const float ModalH = 210.0f;
	const float ModalX = (ScreenW - ModalW) * 0.5f;
	const float ModalY = (ScreenH - ModalH) * 0.5f;

	DrawRect(FLinearColor(0.02f, 0.025f, 0.04f, 0.94f), ModalX, ModalY, ModalW, ModalH);
	DrawRect(FLinearColor(0.84f, 0.11f, 0.24f, 0.98f), ModalX, ModalY, ModalW, 4.0f);

	DrawText(TEXT("VIDALOCA MMORPG (+18) · VERIFICACION DE EDAD"), FLinearColor::White, ModalX + 22.0f, ModalY + 20.0f, Font, 1.05f);
	DrawText(
		TEXT("Juego urbano para mayores de 18 anos (violencia ficticia y casino virtual sin dinero real)."),
		FLinearColor(0.82f, 0.85f, 0.92f, 1.0f),
		ModalX + 22.0f,
		ModalY + 58.0f,
		Font,
		0.86f);
	DrawText(
		TEXT("Al entrar confirmas tener 18+ anos y aceptar los terminos en vidaloca.nexusaiholding.com/terms."),
		FLinearColor(0.72f, 0.76f, 0.84f, 1.0f),
		ModalX + 22.0f,
		ModalY + 86.0f,
		Font,
		0.82f);

	RegisterTouchButton(
		FName(TEXT("HitBox_Confirm18Guest")),
		ModalX + 22.0f,
		ModalY + 132.0f,
		ModalW - 44.0f,
		52.0f,
		TEXT("CONFIRMAR +18 Y ENTRAR COMO INVITADO"),
		FLinearColor(0.14f, 0.52f, 0.28f, 0.95f),
		FLinearColor(0.28f, 0.92f, 0.52f, 1.0f),
		Font,
		0.98f);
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
	const bool bHasToken = Api && !Api->GetAccessToken().IsEmpty();
	const FString HeaderName = bHasToken
		? FString::Printf(TEXT("%s %s [Nv.%d]"), *Profile.DisplayName, Profile.bIsVip ? TEXT("[VIP]") : TEXT(""), Profile.Level)
		: TEXT("SIN SESION — CONFIRMA +18");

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
		: TEXT("WS OFFLINE · Toca ACCESO +18");
	DrawText(
		NetLine,
		bWsOnline ? FLinearColor(0.22f, 0.88f, 0.48f, 1.0f) : FLinearColor(0.92f, 0.55f, 0.2f, 1.0f),
		CardX + 14.0f,
		CardY + 118.0f,
		Font,
		0.85f);

	// 2b. Interactive Mobile/Canvas Action Hitboxes (Playable out-of-the-box without UMG)
	if (!bHasToken)
	{
		RegisterTouchButton(
			FName(TEXT("HitBox_Login18")),
			24.0f,
			24.0f,
			168.0f,
			46.0f,
			TEXT("ACCESO +18"),
			FLinearColor(0.05f, 0.06f, 0.09f, 0.88f),
			FLinearColor(0.84f, 0.11f, 0.24f, 0.95f),
			Font,
			0.92f);
	}

	RegisterTouchButton(
		FName(TEXT("HitBox_Phone")),
		bHasToken ? 24.0f : 204.0f,
		24.0f,
		140.0f,
		46.0f,
		TEXT("MOVIL [P]"),
		FLinearColor(0.05f, 0.06f, 0.09f, 0.88f),
		FLinearColor(0.18f, 0.68f, 0.96f, 0.95f),
		Font,
		0.92f);

	if (!bPhoneVisible)
	{
		const float BtnW = 128.0f;
		const float BtnH = 48.0f;
		const float RightX = W - BtnW - 24.0f;
		const float LeftClusterX = RightX - BtnW - 12.0f;
		const float Row2Y = H - BtnH - 24.0f;
		const float Row1Y = Row2Y - BtnH - 12.0f;

		RegisterTouchButton(
			FName(TEXT("HitBox_Fire")),
			RightX,
			Row1Y,
			BtnW,
			BtnH,
			VehiclePawn ? TEXT("SIRENA [G]") : TEXT("DISPARAR"),
			FLinearColor(0.28f, 0.04f, 0.08f, 0.88f),
			FLinearColor(0.92f, 0.14f, 0.26f, 0.98f),
			Font,
			0.88f);

		RegisterTouchButton(
			FName(TEXT("HitBox_Interact")),
			LeftClusterX,
			Row1Y,
			BtnW,
			BtnH,
			TEXT("USAR [E]"),
			FLinearColor(0.06f, 0.07f, 0.1f, 0.88f),
			FLinearColor(0.96f, 0.76f, 0.22f, 0.95f),
			Font,
			0.88f);

		RegisterTouchButton(
			FName(TEXT("HitBox_Reload")),
			RightX,
			Row2Y,
			BtnW,
			BtnH,
			TEXT("RECARGAR"),
			FLinearColor(0.06f, 0.07f, 0.1f, 0.88f),
			FLinearColor(0.32f, 0.78f, 0.54f, 0.95f),
			Font,
			0.86f);

		RegisterTouchButton(
			FName(TEXT("HitBox_SwitchWeapon")),
			LeftClusterX,
			Row2Y,
			BtnW,
			BtnH,
			TEXT("ARMA 1/2"),
			FLinearColor(0.06f, 0.07f, 0.1f, 0.88f),
			FLinearColor(0.54f, 0.62f, 0.88f, 0.95f),
			Font,
			0.86f);
	}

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

	// 7. Explicit +18 Age Gate Modal when unauthenticated
	if (!bHasToken && !bAdultAgeConfirmed && bAdultGateVisible && !ActiveLoginWidget)
	{
		DrawAdultAgeGateOverlay(Font, W, H);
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
	RegisterTouchButton(
		FName(TEXT("HitBox_PhoneClose")),
		PhoneX + PhoneW - 44.0f,
		PhoneY + 10.0f,
		30.0f,
		28.0f,
		TEXT("X"),
		FLinearColor(0.28f, 0.05f, 0.08f, 0.95f),
		FLinearColor(0.92f, 0.2f, 0.3f, 1.0f),
		Font,
		0.85f);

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
	for (int32 i = 0; i < UE_ARRAY_COUNT(AppLabels); ++i)
	{
		RegisterTouchButton(
			FName(*FString::Printf(TEXT("HitBox_PhoneApp_%d"), i)),
			PhoneX + 16.0f,
			RowY - 2.0f,
			PhoneW - 32.0f,
			26.0f,
			AppLabels[i],
			FLinearColor(0.08f, 0.09f, 0.13f, 0.85f),
			FLinearColor(0.18f, 0.22f, 0.32f, 0.9f),
			Font,
			0.82f);
		RowY += 32.0f;
	}

	DrawText(
		TEXT("[P] Cerrar Smartphone · Toca un modulo"),
		FLinearColor(0.65f, 0.7f, 0.78f, 0.95f),
		PhoneX + 18.0f,
		PhoneY + PhoneH - 26.0f,
		Font,
		0.78f);
}
