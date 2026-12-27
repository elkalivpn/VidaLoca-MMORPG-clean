#include "VidaLocaHUD.h"
#include "Blueprint/UserWidget.h"
#include "Dom/JsonObject.h"
#include "Dom/JsonValue.h"
#include "Engine/Canvas.h"
#include "Engine/Engine.h"
#include "Engine/Font.h"
#include "Engine/GameInstance.h"
#include "EngineUtils.h"
#include "GameFramework/GameUserSettings.h"
#include "Gameplay/VidaLocaCasinoStation.h"
#include "Gameplay/VidaLocaCharacter.h"
#include "Gameplay/VidaLocaEffectsSubsystem.h"
#include "Gameplay/VidaLocaExplorationSubsystem.h"
#include "Gameplay/VidaLocaPoiActor.h"
#include "Gameplay/VidaLocaSecretDiscovery.h"
#include "Gameplay/VidaLocaVehiclePawn.h"
#include "Kismet/GameplayStatics.h"
#include "Misc/CommandLine.h"
#include "Misc/DateTime.h"
#include "Misc/PackageName.h"
#include "Misc/Parse.h"
#include "Network/VidaLocaApiSubsystem.h"
#include "Network/VidaLocaMmoSubsystem.h"
#include "Network/VidaLocaRealtimeSubsystem.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonSerializer.h"
#include "UI/VidaLocaHudWidget.h"
#include "UI/VidaLocaLoginWidget.h"
#include "UI/VidaLocaPhoneWidget.h"
#include "WheeledVehiclePawn.h"

void AVidaLocaHUD::BeginPlay()
{
	Super::BeginPlay();

	const TCHAR* CmdLine = FCommandLine::Get();
	bCinematicCaptureMode = FParse::Param(CmdLine, TEXT("CinematicCapture"))
		|| FParse::Param(CmdLine, TEXT("NoHud"))
		|| FString(CmdLine).Contains(TEXT("MovieSceneCaptureType"));
	if (bCinematicCaptureMode)
	{
		bShowHUD = false;
		return;
	}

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

	if (UGameInstance* GI = GetGameInstance())
	{
		if (UVidaLocaMmoSubsystem* Mmo = GI->GetSubsystem<UVidaLocaMmoSubsystem>())
		{
			Mmo->OnMmoResponse.AddUniqueDynamic(this, &AVidaLocaHUD::HandleMmoResponse);
		}
	}

	PushNarrativeFeed(TEXT("VidaLoca +18 · [Tab / Up] Smartphone VidaOS · [E / F] Vehiculos y Casino"));
}

void AVidaLocaHUD::EndPlay(const EEndPlayReason::Type EndPlayReason)
{
	if (UGameInstance* GI = GetGameInstance())
	{
		if (UVidaLocaMmoSubsystem* Mmo = GI->GetSubsystem<UVidaLocaMmoSubsystem>())
		{
			Mmo->OnMmoResponse.RemoveDynamic(this, &AVidaLocaHUD::HandleMmoResponse);
		}
	}

	Super::EndPlay(EndPlayReason);
}

void AVidaLocaHUD::SetPhoneScreen(EVidaLocaPhoneScreen NewScreen)
{
	ActivePhoneScreen = NewScreen;
	UGameInstance* GI = GetGameInstance();
	UVidaLocaMmoSubsystem* Mmo = GI ? GI->GetSubsystem<UVidaLocaMmoSubsystem>() : nullptr;
	if (!Mmo)
	{
		return;
	}

	switch (NewScreen)
	{
	case EVidaLocaPhoneScreen::Story:
		PhoneDataSummary = TEXT("Cargando Historia +18...");
		Mmo->FetchStoryState();
		break;
	case EVidaLocaPhoneScreen::Missions:
		PhoneDataSummary = TEXT("Cargando misiones activas...");
		Mmo->FetchMissionTemplates();
		break;
	case EVidaLocaPhoneScreen::Garage:
		PhoneDataSummary = TEXT("Cargando concesionario...");
		Mmo->FetchVehicleCatalog();
		break;
	case EVidaLocaPhoneScreen::ShopP2P:
		PhoneDataSummary = TEXT("Cargando tienda y mercado P2P...");
		Mmo->FetchShopCatalog();
		break;
	case EVidaLocaPhoneScreen::CasinoVip:
		PhoneDataSummary = TEXT("Consultando mesas VIP y Poker PvP...");
		Mmo->FetchCasinoStatus();
		Mmo->FetchPokerTables();
		break;
	case EVidaLocaPhoneScreen::Heists:
		PhoneDataSummary = TEXT("Cargando golpes disponibles...");
		Mmo->FetchHeists();
		break;
	case EVidaLocaPhoneScreen::ClansFactions:
		PhoneDataSummary = TEXT("Consultando clanes y facciones...");
		Mmo->FetchClanTerritories();
		Mmo->FetchFactions();
		break;
	default:
		break;
	}
}

void AVidaLocaHUD::TogglePhonePanel()
{
	bPhoneVisible = !bPhoneVisible;
	if (bPhoneVisible)
	{
		ActivePhoneScreen = EVidaLocaPhoneScreen::Home;
	}

	APlayerController* PC = GetOwningPlayerController();
	if (ActivePhoneWidget)
	{
		if (bPhoneVisible)
		{
			ActivePhoneWidget->AddToViewport(15);
			ActivePhoneWidget->OpenApp(EVidaLocaPhoneApp::Shop);
		}
		else
		{
			ActivePhoneWidget->RemoveFromParent();
		}
	}

	if (PC)
	{
		const bool bNeedsCursor = bPhoneVisible || ActiveCasinoStation.IsValid();
		PC->bShowMouseCursor = bNeedsCursor;
		if (bNeedsCursor)
		{
			FInputModeGameAndUI InputMode;
			InputMode.SetLockMouseToViewportBehavior(EMouseLockMode::DoNotLock);
			InputMode.SetHideCursorDuringCapture(false);
			PC->SetInputMode(InputMode);
		}
		else
		{
			PC->SetInputMode(FInputModeGameOnly());
		}
	}
}

void AVidaLocaHUD::OpenCasinoStationUI(AVidaLocaCasinoStation* Station)
{
	ActiveCasinoStation = Station;
	bPhoneVisible = false;
	if (Station)
	{
		SelectedCasinoBet = FMath::Max(10.0, Station->MinBet);
		SelectedCasinoCurrency = Station->DefaultCurrency.IsEmpty() ? TEXT("EUR") : Station->DefaultCurrency;
		CasinoStatusBanner = FString::Printf(TEXT("%s · Listo para jugar"), *Station->StationLabel);
		CasinoDetailLine.Empty();
	}
}

void AVidaLocaHUD::CloseCasinoStationUI()
{
	ActiveCasinoStation.Reset();
	ActiveBlackjackHandId.Empty();
	CasinoDetailLine.Empty();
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
				PushNarrativeFeed(TEXT("Mayoria +18 confirmada · Conectando sesion..."));
			}
		}
	}
}

void AVidaLocaHUD::PromptAdultAgeGate()
{
	bAdultGateVisible = true;
	PushNarrativeFeed(TEXT("Confirma mayoria de edad (+18) para iniciar sesion."), true);
}

void AVidaLocaHUD::ApplyGraphicsPreset(int32 Level)
{
	GraphicsQualityPreset = FMath::Clamp(Level, 1, 3);
	if (GEngine)
	{
		if (UGameUserSettings* Settings = GEngine->GetGameUserSettings())
		{
			Settings->SetOverallScalabilityLevel(GraphicsQualityPreset);
			Settings->ApplySettings(false);
		}
	}
	const TCHAR* Name = GraphicsQualityPreset == 3 ? TEXT("Epico") : (GraphicsQualityPreset == 2 ? TEXT("Alto") : TEXT("Medio"));
	PushNarrativeFeed(FString::Printf(TEXT("Ajustes graficos: %s"), Name));
}

void AVidaLocaHUD::TravelToMapDirect(const FString& MapName, const FString& ZoneId)
{
	if (!ZoneId.IsEmpty())
	{
		if (UGameInstance* GI = GetGameInstance())
		{
			if (UVidaLocaApiSubsystem* Api = GI->GetSubsystem<UVidaLocaApiSubsystem>())
			{
				if (!Api->GetAccessToken().IsEmpty())
				{
					Api->TravelToZone(ZoneId);
				}
			}
		}
	}

	const FString PackagePath = FString::Printf(TEXT("/Game/Maps/%s"), *MapName);
	if (FPackageName::DoesPackageExist(PackagePath))
	{
		bPhoneVisible = false;
		if (APlayerController* PC = GetOwningPlayerController())
		{
			PC->bShowMouseCursor = false;
			PC->SetInputMode(FInputModeGameOnly());
		}
		UGameplayStatics::OpenLevel(this, FName(*MapName));
	}
	else
	{
		PushNarrativeFeed(FString::Printf(TEXT("GPS: %s aun no empaquetado en esta build."), *MapName), true);
	}
}

void AVidaLocaHUD::HandleMmoResponse(
	const FString& AppId,
	const FString& Endpoint,
	bool bSuccess,
	const FString& PayloadOrError)
{
	if (!bSuccess)
	{
		if (AppId == TEXT("Casino"))
		{
			CasinoStatusBanner = FString::Printf(TEXT("Error: %s"), *PayloadOrError.Left(72));
		}
		else
		{
			PhoneDataSummary = FString::Printf(TEXT("Error: %s"), *PayloadOrError.Left(96));
		}
		return;
	}

	TSharedPtr<FJsonObject> Root;
	const TSharedRef<TJsonReader<>> Reader = TJsonReaderFactory<>::Create(PayloadOrError);
	if (!FJsonSerializer::Deserialize(Reader, Root) || !Root.IsValid())
	{
		PhoneDataSummary = PayloadOrError.Left(120);
		return;
	}

	TSharedPtr<FJsonObject> Data = Root;
	if (Root->HasTypedField<EJson::Object>(TEXT("data")))
	{
		Data = Root->GetObjectField(TEXT("data"));
	}

	if (Endpoint == TEXT("/casino/slots"))
	{
		FString Narrative;
		Data->TryGetStringField(TEXT("narrative"), Narrative);
		const TArray<TSharedPtr<FJsonValue>>* Reels = nullptr;
		FString ReelStr;
		if (Data->TryGetArrayField(TEXT("reels"), Reels) && Reels)
		{
			for (int32 i = 0; i < Reels->Num(); ++i)
			{
				if (i > 0) ReelStr += TEXT(" | ");
				ReelStr += (*Reels)[i]->AsString();
			}
		}
		CasinoStatusBanner = ReelStr.IsEmpty() ? TEXT("Rodillos completados") : FString::Printf(TEXT("[ %s ]"), *ReelStr);
		CasinoDetailLine = Narrative.Left(96);
		if (UVidaLocaEffectsSubsystem* Fx = GetGameInstance() ? GetGameInstance()->GetSubsystem<UVidaLocaEffectsSubsystem>() : nullptr)
		{
			bool bWon = false;
			Data->TryGetBoolField(TEXT("won"), bWon);
			Fx->PlayCasinoSound(GetWorld(), GetOwningPawn() ? GetOwningPawn()->GetActorLocation() : FVector::ZeroVector, bWon);
		}
		return;
	}

	if (Endpoint == TEXT("/casino/blackjack/start") || Endpoint == TEXT("/casino/blackjack/action"))
	{
		FString HandId, Status, Narrative;
		double PlayerScore = 0, DealerScore = 0;
		Data->TryGetStringField(TEXT("handId"), HandId);
		Data->TryGetStringField(TEXT("status"), Status);
		Data->TryGetStringField(TEXT("narrative"), Narrative);
		Data->TryGetNumberField(TEXT("playerScore"), PlayerScore);
		Data->TryGetNumberField(TEXT("dealerScore"), DealerScore);

		if (Status == TEXT("PLAYING") && !HandId.IsEmpty())
		{
			ActiveBlackjackHandId = HandId;
		}
		else
		{
			ActiveBlackjackHandId.Empty();
		}

		CasinoStatusBanner = FString::Printf(TEXT("Blackjack · Tu: %.0f  |  Crupier: %.0f (%s)"), PlayerScore, DealerScore, *Status);
		CasinoDetailLine = Narrative.Left(96);
		return;
	}

	if (Endpoint == TEXT("/casino/roulette"))
	{
		double ResultNum = 0;
		FString Color, Narrative;
		Data->TryGetNumberField(TEXT("resultNumber"), ResultNum);
		Data->TryGetStringField(TEXT("resultColor"), Color);
		Data->TryGetStringField(TEXT("narrative"), Narrative);
		CasinoStatusBanner = FString::Printf(TEXT("Ruleta: %.0f (%s)"), ResultNum, *Color);
		CasinoDetailLine = Narrative.Left(96);
		return;
	}

	if (Endpoint == TEXT("/casino/poker/tables"))
	{
		const TArray<TSharedPtr<FJsonValue>>* Tables = nullptr;
		if (Data.IsValid()) { Data->TryGetArrayField(TEXT("tables"), Tables); }
		if (!Tables) { Root->TryGetArrayField(TEXT("tables"), Tables); }
		if (!Tables) { Root->TryGetArrayField(TEXT("data"), Tables); }
		if (Tables && Tables->Num() > 0)
		{
			const TSharedPtr<FJsonObject> First = (*Tables)[0]->AsObject();
			if (First.IsValid())
			{
				First->TryGetStringField(TEXT("id"), LastPokerTableId);
				FString Title;
				if (!First->TryGetStringField(TEXT("name"), Title))
				{
					First->TryGetStringField(TEXT("title"), Title);
				}
				CasinoStatusBanner = FString::Printf(TEXT("Poker PvP: %d mesa(s) · %s"), Tables->Num(), *Title.Left(32));
				PhoneDataSummary = CasinoStatusBanner;
				return;
			}
		}
		CasinoStatusBanner = TEXT("Poker PvP: sin mesas activas — pulsa CREAR MESA");
		PhoneDataSummary = CasinoStatusBanner;
		return;
	}

	if (Endpoint == TEXT("/casino/poker/tables/create") || Endpoint.EndsWith(TEXT("/start")) || Endpoint.EndsWith(TEXT("/action")) || Endpoint.EndsWith(TEXT("/next-hand")))
	{
		FString NewId;
		if (Data->TryGetStringField(TEXT("id"), NewId) && !NewId.IsEmpty()) { LastPokerTableId = NewId; }
		FString Status;
		Data->TryGetStringField(TEXT("status"), Status);
		CasinoStatusBanner = Status.IsEmpty() ? TEXT("Accion Poker PvP enviada") : FString::Printf(TEXT("Poker PvP · Estado: %s"), *Status);
		CasinoDetailLine = TEXT("Fichas virtuales (cashoutAllowed: false).");
		return;
	}

	if (Endpoint.Contains(TEXT("/casino/poker/tables/")) && Endpoint.EndsWith(TEXT("/join")))
	{
		CasinoStatusBanner = TEXT("Inscrito en mesa de Poker PvP");
		CasinoDetailLine = TEXT("Estado actualizado en el servidor.");
		return;
	}

	if (Endpoint == TEXT("/story/state") || Endpoint == TEXT("/story/choose"))
	{
		FString ChapterTitle;
		Data->TryGetStringField(TEXT("currentChapterId"), StoryChapterId);
		const TSharedPtr<FJsonObject>* CurrentChapter = nullptr;
		if (Data->TryGetObjectField(TEXT("currentChapter"), CurrentChapter) && CurrentChapter && (*CurrentChapter).IsValid())
		{
			(*CurrentChapter)->TryGetStringField(TEXT("id"), StoryChapterId);
			(*CurrentChapter)->TryGetStringField(TEXT("title"), ChapterTitle);
			const TArray<TSharedPtr<FJsonValue>>* Choices = nullptr;
			if ((*CurrentChapter)->TryGetArrayField(TEXT("choices"), Choices) && Choices)
			{
				StoryChoiceAId.Empty();
				StoryChoiceBId.Empty();
				if (Choices->Num() > 0 && (*Choices)[0]->AsObject().IsValid())
				{
					(*Choices)[0]->AsObject()->TryGetStringField(TEXT("id"), StoryChoiceAId);
					(*Choices)[0]->AsObject()->TryGetStringField(TEXT("label"), StoryChoiceALabel);
				}
				if (Choices->Num() > 1 && (*Choices)[1]->AsObject().IsValid())
				{
					(*Choices)[1]->AsObject()->TryGetStringField(TEXT("id"), StoryChoiceBId);
					(*Choices)[1]->AsObject()->TryGetStringField(TEXT("label"), StoryChoiceBLabel);
				}
			}
		}
		PhoneDataSummary = ChapterTitle.IsEmpty()
			? TEXT("Historia +18 sincronizada.")
			: FString::Printf(TEXT("Cap.: %s"), *ChapterTitle.Left(48));
		return;
	}

	PhoneListLines.Reset();
	const TArray<TSharedPtr<FJsonValue>>* Arr = nullptr;
	static const TCHAR* ArrayKeys[] = { TEXT("items"), TEXT("templates"), TEXT("vehicles"), TEXT("heists"), TEXT("territories"), TEXT("factions"), TEXT("listings"), TEXT("data") };
	for (const TCHAR* Key : ArrayKeys)
	{
		if (Data.IsValid() && Data->TryGetArrayField(Key, Arr) && Arr) { break; }
		if (Root->TryGetArrayField(Key, Arr) && Arr) { break; }
	}
	if (Arr && Arr->Num() > 0)
	{
		PhoneDataSummary = FString::Printf(TEXT("%s: %d elemento(s) en vivo"), *AppId, Arr->Num());
		for (int32 i = 0; i < FMath::Min(5, Arr->Num()); ++i)
		{
			if (const TSharedPtr<FJsonObject> Obj = (*Arr)[i]->AsObject())
			{
				FString Name;
				if (!Obj->TryGetStringField(TEXT("name"), Name) && !Obj->TryGetStringField(TEXT("title"), Name) && !Obj->TryGetStringField(TEXT("displayName"), Name))
				{
					Obj->TryGetStringField(TEXT("id"), Name);
				}
				if (!Name.IsEmpty())
				{
					PhoneListLines.Add(Name.Left(30));
				}
			}
		}
	}
	else
	{
		PhoneDataSummary = FString::Printf(TEXT("%s sincronizado OK"), *AppId);
	}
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
	const FString S = BoxName.ToString();

	if (BoxName == FName(TEXT("HitBox_Confirm18Guest")))
	{
		ConfirmAdultAgeAndLoginGuest();
		return;
	}
	if (BoxName == FName(TEXT("HitBox_Phone")) || BoxName == FName(TEXT("HitBox_PhoneClose")))
	{
		TogglePhonePanel();
		return;
	}
	if (BoxName == FName(TEXT("HitBox_PhoneBack")))
	{
		SetPhoneScreen(EVidaLocaPhoneScreen::Home);
		return;
	}

	// Home 3x3 App Grid
	if (BoxName == FName(TEXT("HitBox_App_Map"))) { SetPhoneScreen(EVidaLocaPhoneScreen::MapGps); return; }
	if (BoxName == FName(TEXT("HitBox_App_Story"))) { SetPhoneScreen(EVidaLocaPhoneScreen::Story); return; }
	if (BoxName == FName(TEXT("HitBox_App_Missions"))) { SetPhoneScreen(EVidaLocaPhoneScreen::Missions); return; }
	if (BoxName == FName(TEXT("HitBox_App_Garage"))) { SetPhoneScreen(EVidaLocaPhoneScreen::Garage); return; }
	if (BoxName == FName(TEXT("HitBox_App_Shop"))) { SetPhoneScreen(EVidaLocaPhoneScreen::ShopP2P); return; }
	if (BoxName == FName(TEXT("HitBox_App_Casino"))) { SetPhoneScreen(EVidaLocaPhoneScreen::CasinoVip); return; }
	if (BoxName == FName(TEXT("HitBox_App_Heists"))) { SetPhoneScreen(EVidaLocaPhoneScreen::Heists); return; }
	if (BoxName == FName(TEXT("HitBox_App_Clans"))) { SetPhoneScreen(EVidaLocaPhoneScreen::ClansFactions); return; }
	if (BoxName == FName(TEXT("HitBox_App_Settings"))) { SetPhoneScreen(EVidaLocaPhoneScreen::Settings); return; }

	// Map / GPS Destinations
	if (BoxName == FName(TEXT("HitBox_GPS_Madrid"))) { TravelToMapDirect(TEXT("L_MadridCentro_GranVia"), TEXT("madrid_centro")); return; }
	if (BoxName == FName(TEXT("HitBox_GPS_Marbella"))) { TravelToMapDirect(TEXT("L_Marbella_PuertoBanus"), TEXT("puerto_banus")); return; }
	if (BoxName == FName(TEXT("HitBox_GPS_Barcelona"))) { TravelToMapDirect(TEXT("L_Barcelona_GoticoRamblas"), TEXT("barcelona_gotico")); return; }
	if (BoxName == FName(TEXT("HitBox_GPS_Ibiza"))) { TravelToMapDirect(TEXT("L_Ibiza_MarinaBotafoch"), TEXT("ibiza_daltvila")); return; }
	if (BoxName == FName(TEXT("HitBox_GPS_Casino"))) { TravelToMapDirect(TEXT("L_Casino_Madrid_Luxury"), TEXT("")); return; }

	// Settings Actions
	if (BoxName == FName(TEXT("HitBox_Gfx_1"))) { ApplyGraphicsPreset(1); return; }
	if (BoxName == FName(TEXT("HitBox_Gfx_2"))) { ApplyGraphicsPreset(2); return; }
	if (BoxName == FName(TEXT("HitBox_Gfx_3"))) { ApplyGraphicsPreset(3); return; }
	if (BoxName == FName(TEXT("HitBox_Sens_Down")))
	{
		if (AVidaLocaCharacter* C = Cast<AVidaLocaCharacter>(GetOwningPawn()))
		{
			C->LookSensitivity = FMath::Max(0.3f, C->LookSensitivity - 0.15f);
		}
		return;
	}
	if (BoxName == FName(TEXT("HitBox_Sens_Up")))
	{
		if (AVidaLocaCharacter* C = Cast<AVidaLocaCharacter>(GetOwningPawn()))
		{
			C->LookSensitivity = FMath::Min(2.5f, C->LookSensitivity + 0.15f);
		}
		return;
	}
	if (BoxName == FName(TEXT("HitBox_Cam_Close")))
	{
		if (AVidaLocaCharacter* C = Cast<AVidaLocaCharacter>(GetOwningPawn())) { C->DefaultArmLength = 220.0f; }
		return;
	}
	if (BoxName == FName(TEXT("HitBox_Cam_Gta")))
	{
		if (AVidaLocaCharacter* C = Cast<AVidaLocaCharacter>(GetOwningPawn())) { C->DefaultArmLength = 290.0f; }
		return;
	}
	if (BoxName == FName(TEXT("HitBox_Cam_Wide")))
	{
		if (AVidaLocaCharacter* C = Cast<AVidaLocaCharacter>(GetOwningPawn())) { C->DefaultArmLength = 390.0f; }
		return;
	}
	if (BoxName == FName(TEXT("HitBox_Login18")))
	{
		if (!bAdultAgeConfirmed) { PromptAdultAgeGate(); }
		else { ConfirmAdultAgeAndLoginGuest(); }
		return;
	}

	// Story Choices
	if (UGameInstance* GI = GetGameInstance())
	{
		if (UVidaLocaMmoSubsystem* Mmo = GI->GetSubsystem<UVidaLocaMmoSubsystem>())
		{
			if (BoxName == FName(TEXT("HitBox_Story_A")) && !StoryChapterId.IsEmpty() && !StoryChoiceAId.IsEmpty())
			{
				Mmo->MakeStoryChoice(StoryChapterId, StoryChoiceAId);
				return;
			}
			if (BoxName == FName(TEXT("HitBox_Story_B")) && !StoryChapterId.IsEmpty() && !StoryChoiceBId.IsEmpty())
			{
				Mmo->MakeStoryChoice(StoryChapterId, StoryChoiceBId);
				return;
			}

			// Casino Bet Selectors
			if (BoxName == FName(TEXT("HitBox_Bet_25"))) { SelectedCasinoBet = 25.0; SelectedCasinoCurrency = TEXT("EUR"); return; }
			if (BoxName == FName(TEXT("HitBox_Bet_100"))) { SelectedCasinoBet = 100.0; SelectedCasinoCurrency = TEXT("EUR"); return; }
			if (BoxName == FName(TEXT("HitBox_Bet_500"))) { SelectedCasinoBet = 500.0; SelectedCasinoCurrency = TEXT("EUR"); return; }
			if (BoxName == FName(TEXT("HitBox_Bet_10VC"))) { SelectedCasinoBet = 10.0; SelectedCasinoCurrency = TEXT("VIDACOIN"); return; }

			// Casino Actions
			if (BoxName == FName(TEXT("HitBox_Slot_Spin"))) { Mmo->PlaySlots(SelectedCasinoBet, SelectedCasinoCurrency); return; }
			if (BoxName == FName(TEXT("HitBox_BJ_Deal"))) { Mmo->StartBlackjack(SelectedCasinoBet, SelectedCasinoCurrency); return; }
			if (BoxName == FName(TEXT("HitBox_BJ_Hit")) && !ActiveBlackjackHandId.IsEmpty()) { Mmo->BlackjackAction(ActiveBlackjackHandId, TEXT("HIT")); return; }
			if (BoxName == FName(TEXT("HitBox_BJ_Stand")) && !ActiveBlackjackHandId.IsEmpty()) { Mmo->BlackjackAction(ActiveBlackjackHandId, TEXT("STAND")); return; }
			if (BoxName == FName(TEXT("HitBox_BJ_Double")) && !ActiveBlackjackHandId.IsEmpty()) { Mmo->BlackjackAction(ActiveBlackjackHandId, TEXT("DOUBLE")); return; }
			if (BoxName == FName(TEXT("HitBox_Rou_Red"))) { Mmo->PlayRoulette(SelectedCasinoBet, TEXT("RED"), -1, SelectedCasinoCurrency); return; }
			if (BoxName == FName(TEXT("HitBox_Rou_Black"))) { Mmo->PlayRoulette(SelectedCasinoBet, TEXT("BLACK"), -1, SelectedCasinoCurrency); return; }
			if (BoxName == FName(TEXT("HitBox_Rou_Even"))) { Mmo->PlayRoulette(SelectedCasinoBet, TEXT("EVEN"), -1, SelectedCasinoCurrency); return; }
			if (BoxName == FName(TEXT("HitBox_Rou_Odd"))) { Mmo->PlayRoulette(SelectedCasinoBet, TEXT("ODD"), -1, SelectedCasinoCurrency); return; }
			if (BoxName == FName(TEXT("HitBox_Rou_Zero"))) { Mmo->PlayRoulette(SelectedCasinoBet, TEXT("GREEN"), 0, SelectedCasinoCurrency); return; }
			if (BoxName == FName(TEXT("HitBox_Poker_Refresh"))) { Mmo->FetchPokerTables(); return; }
			if (BoxName == FName(TEXT("HitBox_Poker_Create"))) { Mmo->CreatePokerTable(TEXT("Mesa VIP Madrid"), 0); return; }
			if (BoxName == FName(TEXT("HitBox_Poker_Join")) && !LastPokerTableId.IsEmpty()) { Mmo->JoinPokerTable(LastPokerTableId); return; }
			if (BoxName == FName(TEXT("HitBox_Poker_Start")) && !LastPokerTableId.IsEmpty()) { Mmo->StartPokerTable(LastPokerTableId); return; }
			if (BoxName == FName(TEXT("HitBox_Poker_Call")) && !LastPokerTableId.IsEmpty()) { Mmo->PokerAction(LastPokerTableId, TEXT("CALL"), 0); return; }
			if (BoxName == FName(TEXT("HitBox_Poker_Fold")) && !LastPokerTableId.IsEmpty()) { Mmo->PokerAction(LastPokerTableId, TEXT("FOLD"), 0); return; }
		}
	}

	if (BoxName == FName(TEXT("HitBox_Casino_StandUp")))
	{
		if (AVidaLocaCharacter* C = Cast<AVidaLocaCharacter>(GetOwningPawn()))
		{
			C->ExitCasinoStation();
		}
		else
		{
			CloseCasinoStationUI();
		}
		return;
	}

	// Mobile touch actions
	APawn* Pawn = GetOwningPawn();
	AVidaLocaCharacter* PlayerChar = Pawn ? Cast<AVidaLocaCharacter>(Pawn) : nullptr;
	AVidaLocaVehiclePawn* VehiclePawn = Pawn ? Cast<AVidaLocaVehiclePawn>(Pawn) : nullptr;
	if (BoxName == FName(TEXT("HitBox_Interact")))
	{
		if (PlayerChar) PlayerChar->TryInteractOrEnterVehicle();
		else if (VehiclePawn) VehiclePawn->ExitVehicle();
	}
	else if (BoxName == FName(TEXT("HitBox_Fire")))
	{
		if (PlayerChar) PlayerChar->FireEquippedWeapon();
		else if (VehiclePawn) VehiclePawn->ToggleSiren();
	}
	else if (BoxName == FName(TEXT("HitBox_Reload")) && PlayerChar)
	{
		PlayerChar->ReloadEquippedWeapon();
	}
}

void AVidaLocaHUD::ShowHitMarker()
{
	HitMarkerExpiresSec = FPlatformTime::Seconds() + 0.18;
}

void AVidaLocaHUD::TriggerImpactFlash(const FLinearColor& Color, float DurationSec)
{
	ImpactFlashColor = Color;
	ImpactFlashDurationSec = FMath::Max(0.05, static_cast<double>(DurationSec));
	ImpactFlashExpiresSec = FPlatformTime::Seconds() + ImpactFlashDurationSec;
}

void AVidaLocaHUD::StartCinematicIntroBanner(const FString& Title, const FString& Subtitle, float DurationSec)
{
	IntroBannerTitle = Title;
	IntroBannerSubtitle = Subtitle;
	IntroBannerExpiresSec = FPlatformTime::Seconds() + FMath::Max(1.0, static_cast<double>(DurationSec));
}

void AVidaLocaHUD::PushNarrativeFeed(const FString& Text, bool bWarning)
{
	FVidaLocaHudFeedLine Line;
	Line.Text = Text;
	Line.bWarning = bWarning;
	Line.ExpiresAtSec = FPlatformTime::Seconds() + 7.5;
	FeedLines.Add(MoveTemp(Line));
	if (FeedLines.Num() > 4)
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
	if (RecentChat.Num() > 4)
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
	if (bCinematicCaptureMode || !bShowHUD)
	{
		return;
	}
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
	DrawRect(AccentColor, X, Y, W, 2.5f);
	DrawText(Label, FLinearColor::White, X + 10.0f, Y + (H * 0.5f) - 8.0f, Font, TextScale);

	AddHitBox(FVector2D(X, Y), FVector2D(W, H), BoxName, true, 10);
	FVidaLocaCanvasHitBox Entry;
	Entry.Name = BoxName;
	Entry.X = X;
	Entry.Y = Y;
	Entry.W = W;
	Entry.H = H;
	CanvasHitBoxes.Add(Entry);
}

void AVidaLocaHUD::DrawMinimapRadar(UFont* Font, const FVidaLocaPlayerProfile& Profile, float, float ScreenH)
{
	const float MapW = 196.0f;
	const float MapH = 142.0f;
	const float MapX = 24.0f;
	const float MapY = ScreenH - MapH - 36.0f;
	const float Cx = MapX + MapW * 0.5f;
	const float Cy = MapY + MapH * 0.5f;
	const float RangeCm = 2800.0f;

	DrawRect(FLinearColor(0.02f, 0.025f, 0.04f, 0.78f), MapX, MapY, MapW, MapH);
	DrawRect(FLinearColor(0.92f, 0.72f, 0.22f, 0.85f), MapX, MapY, MapW, 2.5f);

	// Subtle radar grid with Fog-of-War explored vs unexplored sectors
	const FString LevelName = UGameplayStatics::GetCurrentLevelName(this, true);
	UVidaLocaExplorationSubsystem* Expl = GetGameInstance() ? GetGameInstance()->GetSubsystem<UVidaLocaExplorationSubsystem>() : nullptr;
	if (Expl)
	{
		const int32 G = UVidaLocaExplorationSubsystem::GridSize;
		const float CellW = (MapW - 8.0f) / static_cast<float>(G);
		const float CellH = (MapH - 8.0f) / static_cast<float>(G);
		for (int32 gy = 0; gy < G; ++gy)
		{
			for (int32 gx = 0; gx < G; ++gx)
			{
				const bool bSeen = Expl->IsCellExplored(LevelName, gx, gy);
				DrawRect(
					bSeen ? FLinearColor(0.14f, 0.2f, 0.28f, 0.62f) : FLinearColor(0.01f, 0.01f, 0.02f, 0.82f),
					MapX + 4.0f + gx * CellW,
					MapY + 4.0f + gy * CellH,
					CellW - 0.5f,
					CellH - 0.5f);
			}
		}
	}
	DrawLine(Cx, MapY + 6.0f, Cx, MapY + MapH - 6.0f, FLinearColor(1.0f, 1.0f, 1.0f, 0.08f), 1.0f);
	DrawLine(MapX + 6.0f, Cy, MapX + MapW - 6.0f, Cy, FLinearColor(1.0f, 1.0f, 1.0f, 0.08f), 1.0f);

	if (APawn* Pawn = GetOwningPawn())
	{
		const FVector MyLoc = Pawn->GetActorLocation();
		const float MyYawRad = FMath::DegreesToRadians(Pawn->GetActorRotation().Yaw);
		const float CosY = FMath::Cos(-MyYawRad);
		const float SinY = FMath::Sin(-MyYawRad);

		if (UWorld* World = GetWorld())
		{
			auto PlotBlip = [&](const FVector& TargetLoc, const FLinearColor& Color, float Size)
			{
				const FVector Delta = TargetLoc - MyLoc;
				const float Rx = (Delta.X * CosY - Delta.Y * SinY) / RangeCm;
				const float Ry = (Delta.X * SinY + Delta.Y * CosY) / RangeCm;
				const float Bx = FMath::Clamp(Cx + Ry * (MapW * 0.45f), MapX + 6.0f, MapX + MapW - 6.0f);
				const float By = FMath::Clamp(Cy - Rx * (MapH * 0.45f), MapY + 6.0f, MapY + MapH - 6.0f);
				DrawRect(Color, Bx - Size * 0.5f, By - Size * 0.5f, Size, Size);
			};

			for (TActorIterator<AWheeledVehiclePawn> It(World); It; ++It)
			{
				PlotBlip(It->GetActorLocation(), FLinearColor(0.22f, 0.85f, 1.0f, 0.95f), 5.5f);
			}
			for (TActorIterator<AVidaLocaCasinoStation> It(World); It; ++It)
			{
				PlotBlip(It->GetActorLocation(), FLinearColor(0.98f, 0.78f, 0.22f, 1.0f), 6.5f);
			}
			for (TActorIterator<AVidaLocaPoiActor> It(World); It; ++It)
			{
				PlotBlip(It->GetActorLocation(), FLinearColor(0.96f, 0.35f, 0.42f, 0.9f), 5.0f);
			}
			for (TActorIterator<AVidaLocaSecretDiscovery> It(World); It; ++It)
			{
				if (!It->bDiscovered && FVector::Dist2D(MyLoc, It->GetActorLocation()) < 1600.0f)
				{
					PlotBlip(It->GetActorLocation(), FLinearColor(1.0f, 0.88f, 0.25f, 1.0f), 6.0f);
				}
			}
		}
	}

	// Player directional marker (center)
	DrawRect(FLinearColor(1.0f, 1.0f, 1.0f, 1.0f), Cx - 3.5f, Cy - 3.5f, 7.0f, 7.0f);
	DrawText(TEXT("N"), FLinearColor(0.95f, 0.82f, 0.35f, 0.95f), Cx - 4.0f, MapY + 6.0f, Font, 0.72f);

	if (Expl)
	{
		DrawText(
			FString::Printf(TEXT("%.0f%%"), Expl->GetExploredPercent(LevelName)),
			FLinearColor(0.84f, 0.88f, 0.94f, 0.88f),
			MapX + MapW - 38.0f,
			MapY + 6.0f,
			Font,
			0.68f);
	}

	// GTA-style Health & Live Stamina bars directly under radar
	const float BarY = MapY + MapH + 4.0f;
	const float HalfW = (MapW - 4.0f) * 0.5f;
	const float HpPct = FMath::Clamp(static_cast<float>(Profile.Health) / 100.0f, 0.0f, 1.0f);
	const AVidaLocaCharacter* Char = GetOwningPawn() ? Cast<AVidaLocaCharacter>(GetOwningPawn()) : nullptr;
	const float StamPct = Char ? FMath::Clamp(Char->Stamina / FMath::Max(1.0f, Char->MaxStamina), 0.0f, 1.0f) : 1.0f;
	DrawRect(FLinearColor(0.08f, 0.1f, 0.12f, 0.85f), MapX, BarY, HalfW, 8.0f);
	DrawRect(FLinearColor(0.18f, 0.82f, 0.42f, 0.95f), MapX, BarY, HalfW * HpPct, 8.0f);

	DrawRect(FLinearColor(0.08f, 0.1f, 0.12f, 0.85f), MapX + HalfW + 4.0f, BarY, HalfW, 8.0f);
	DrawRect(FLinearColor(0.22f, 0.72f, 0.98f, 0.95f), MapX + HalfW + 4.0f, BarY, HalfW * StamPct, 8.0f);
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
	const FVidaLocaPlayerProfile Profile = Api ? Api->GetCachedProfile() : FVidaLocaPlayerProfile();
	const bool bHasToken = Api && !Api->GetAccessToken().IsEmpty();
	const bool bWsOnline = Rt && Rt->IsConnected();

	const AVidaLocaCharacter* PlayerChar = GetOwningPawn() ? Cast<AVidaLocaCharacter>(GetOwningPawn()) : nullptr;
	const AVidaLocaVehiclePawn* VehiclePawn = GetOwningPawn() ? Cast<AVidaLocaVehiclePawn>(GetOwningPawn()) : nullptr;
	const bool bSeatedCasino = ActiveCasinoStation.IsValid();

	// 1. Minimal Center Reticle (hidden when smartphone or casino table is open)
	const float Cx = W * 0.5f;
	const float Cy = H * 0.5f;
	if (PlayerChar && !bPhoneVisible && !bSeatedCasino)
	{
		const float Gap = PlayerChar->bIsAiming ? 4.0f : 9.0f;
		const FLinearColor ReticleColor = (Now < HitMarkerExpiresSec)
			? FLinearColor(0.95f, 0.14f, 0.22f, 0.95f)
			: FLinearColor(1.0f, 1.0f, 1.0f, 0.72f);
		DrawLine(Cx - Gap - 5.0f, Cy, Cx - Gap, Cy, ReticleColor, 1.6f);
		DrawLine(Cx + Gap, Cy, Cx + Gap + 5.0f, Cy, ReticleColor, 1.6f);
		DrawLine(Cx, Cy - Gap - 5.0f, Cx, Cy - Gap, ReticleColor, 1.6f);
		DrawLine(Cx, Cy + Gap, Cx, Cy + Gap + 5.0f, ReticleColor, 1.6f);
	}

	// 2. Clean Top-Right GTA VI Status (no bulky card!)
	const float RightEdge = W - 26.0f;
	const FString EuroText = FString::Printf(TEXT("%.0f EUR"), Profile.Euros);
	const FString VcText = FString::Printf(TEXT("%d VC"), Profile.VidaCoins);
	DrawText(EuroText, FLinearColor(0.24f, 0.88f, 0.48f, 0.98f), RightEdge - 140.0f, 22.0f, Font, 1.08f);
	DrawText(VcText, FLinearColor(0.96f, 0.78f, 0.24f, 0.98f), RightEdge - 140.0f, 44.0f, Font, 0.92f);

	FString Stars;
	for (int32 i = 0; i < 5; ++i)
	{
		Stars += (i < Profile.WantedLevel) ? TEXT("* ") : TEXT("- ");
	}
	DrawText(
		Stars,
		Profile.WantedLevel > 0 ? FLinearColor(0.98f, 0.78f, 0.2f, 1.0f) : FLinearColor(0.55f, 0.58f, 0.65f, 0.7f),
		RightEdge - 140.0f,
		66.0f,
		Font,
		0.88f);

	if (PlayerChar && !bSeatedCasino)
	{
		DrawText(
			PlayerChar->MaxAmmo > 0
				? FString::Printf(TEXT("%s  %d/%d"), *PlayerChar->EquippedWeaponName, PlayerChar->CurrentAmmo, PlayerChar->CurrentReserveAmmo)
				: FString::Printf(TEXT("%s  [Q/V/C]"), *PlayerChar->EquippedWeaponName),
			FLinearColor(0.92f, 0.94f, 0.98f, 0.94f),
			RightEdge - 250.0f,
			90.0f,
			Font,
			0.82f);
		DrawText(
			FString::Printf(TEXT("EST %.0f  MAN %.0f  HAB %.0f"), PlayerChar->ActiveStability, PlayerChar->ActiveHandling, PlayerChar->WeaponSkillMastery),
			FLinearColor(0.76f, 0.84f, 0.94f, 0.85f),
			RightEdge - 250.0f,
			110.0f,
			Font,
			0.72f);
	}
	else if (VehiclePawn)
	{
		DrawText(
			FString::Printf(TEXT("%.0f km/h %s"), VehiclePawn->SpeedKmh, VehiclePawn->bIsDrifting ? TEXT("[DRIFT]") : TEXT("")),
			FLinearColor(0.28f, 0.86f, 1.0f, 0.95f),
			RightEdge - 160.0f,
			90.0f,
			Font,
			0.92f);
	}

	DrawRect(
		bWsOnline ? FLinearColor(0.22f, 0.9f, 0.48f, 0.95f) : FLinearColor(0.95f, 0.52f, 0.2f, 0.9f),
		RightEdge - 16.0f,
		26.0f,
		8.0f,
		8.0f);

	// 3. Bottom-Left Minimap Radar & Bars (hidden while seated at casino table)
	if (!bSeatedCasino)
	{
		DrawMinimapRadar(Font, Profile, W, H);
	}

	// 4. Mobile Touch Buttons ONLY on Android/iOS (NEVER pollute desktop!)
#if PLATFORM_ANDROID || PLATFORM_IOS
	if (!bPhoneVisible && !bSeatedCasino)
	{
		const float BtnW = 112.0f;
		const float BtnH = 44.0f;
		const float Rx = W - BtnW - 20.0f;
		const float Lx = Rx - BtnW - 10.0f;
		const float R2 = H - BtnH - 20.0f;
		const float R1 = R2 - BtnH - 10.0f;
		RegisterTouchButton(FName(TEXT("HitBox_Fire")), Rx, R1, BtnW, BtnH, VehiclePawn ? TEXT("SIRENA") : TEXT("FUEGO"), FLinearColor(0.28f, 0.04f, 0.08f, 0.82f), FLinearColor(0.92f, 0.14f, 0.26f, 0.95f), Font, 0.84f);
		RegisterTouchButton(FName(TEXT("HitBox_Interact")), Lx, R1, BtnW, BtnH, TEXT("USAR [E]"), FLinearColor(0.06f, 0.07f, 0.1f, 0.82f), FLinearColor(0.96f, 0.76f, 0.22f, 0.95f), Font, 0.84f);
		RegisterTouchButton(FName(TEXT("HitBox_Reload")), Rx, R2, BtnW, BtnH, TEXT("RECARGA"), FLinearColor(0.06f, 0.07f, 0.1f, 0.82f), FLinearColor(0.32f, 0.78f, 0.54f, 0.95f), Font, 0.82f);
		RegisterTouchButton(FName(TEXT("HitBox_Phone")), Lx, R2, BtnW, BtnH, TEXT("MOVIL"), FLinearColor(0.06f, 0.07f, 0.1f, 0.82f), FLinearColor(0.22f, 0.72f, 0.98f, 0.95f), Font, 0.82f);
	}
#else
	// Desktop: subtle diegetic Smartphone pill bottom-right only
	if (!bPhoneVisible && !bSeatedCasino)
	{
		RegisterTouchButton(
			FName(TEXT("HitBox_Phone")),
			W - 210.0f,
			H - 52.0f,
			184.0f,
			32.0f,
			TEXT("[Tab / Up] Smartphone"),
			FLinearColor(0.02f, 0.025f, 0.04f, 0.74f),
			FLinearColor(0.95f, 0.76f, 0.22f, 0.88f),
			Font,
			0.82f);
	}
#endif

	// 5. World Event Banner
	if (Now < WorldEventBannerExpiresSec && !WorldEventBannerText.IsEmpty())
	{
		DrawRect(FLinearColor(0.45f, 0.05f, 0.12f, 0.82f), Cx - 300.0f, 20.0f, 600.0f, 32.0f);
		DrawText(WorldEventBannerText, FLinearColor::White, Cx - 284.0f, 27.0f, Font, 0.9f);
	}

	// 6. Contextual Interaction Prompt (Bottom-Center)
	if (!bPhoneVisible && !bSeatedCasino)
	{
		FString Prompt;
		if (PlayerChar) Prompt = PlayerChar->GetInteractionPrompt();
		else if (VehiclePawn) Prompt = TEXT("[E / F] Salir del vehiculo   [Shift] Freno mano");

		if (!Prompt.IsEmpty())
		{
			DrawRect(FLinearColor(0.02f, 0.025f, 0.04f, 0.84f), Cx - 190.0f, H - 76.0f, 380.0f, 34.0f);
			DrawRect(FLinearColor(0.96f, 0.76f, 0.22f, 0.95f), Cx - 190.0f, H - 76.0f, 380.0f, 2.0f);
			DrawText(Prompt, FLinearColor(0.98f, 0.86f, 0.36f, 1.0f), Cx - 170.0f, H - 67.0f, Font, 0.92f);
		}
	}

	// 7. Subtle Narrative Feed above minimap
	float FeedY = H - 208.0f;
	for (int32 i = FeedLines.Num() - 1; i >= 0; --i)
	{
		if (Now > FeedLines[i].ExpiresAtSec) continue;
		DrawText(
			FeedLines[i].Text,
			FeedLines[i].bWarning ? FLinearColor(0.98f, 0.38f, 0.38f, 0.95f) : FLinearColor(0.92f, 0.94f, 0.97f, 0.88f),
			24.0f,
			FeedY,
			Font,
			0.8f);
		FeedY -= 18.0f;
	}

	// 8. Seated Luxury Casino Overlay (keeps 75% of screen completely open for 3D interior!)
	if (bSeatedCasino)
	{
		DrawCasinoStationOverlay(Font, Profile, W, H);
	}

	// 9. Diegetic Smartphone OS — THE ONLY MENU
	if (bPhoneVisible && !ActivePhoneWidget)
	{
		DrawSmartphoneOverlay(Font, Profile, W, H);
	}

	// 10. Explicit +18 Age Gate Modal when requested
	if (!bHasToken && !bAdultAgeConfirmed && bAdultGateVisible && !ActiveLoginWidget)
	{
		DrawAdultAgeGateOverlay(Font, W, H);
	}

	// 11. Visceral Impact / Blood / Crash Screen Flash
	if (Now < ImpactFlashExpiresSec)
	{
		const float Remain = static_cast<float>((ImpactFlashExpiresSec - Now) / ImpactFlashDurationSec);
		FLinearColor FadeColor = ImpactFlashColor;
		FadeColor.A = FMath::Clamp(ImpactFlashColor.A * Remain, 0.0f, 0.45f);
		DrawRect(FadeColor, 0.0f, 0.0f, W, H);
	}

	// 12. Emotional Cinematic Intro / Secret Discovery Letterbox Banner
	if (Now < IntroBannerExpiresSec && !IntroBannerTitle.IsEmpty())
	{
		DrawRect(FLinearColor(0.0f, 0.0f, 0.0f, 0.65f), 0.0f, 0.0f, W, 62.0f);
		DrawRect(FLinearColor(0.0f, 0.0f, 0.0f, 0.72f), 0.0f, H - 84.0f, W, 84.0f);
		DrawRect(FLinearColor(0.96f, 0.76f, 0.22f, 0.95f), 0.0f, H - 84.0f, W, 2.5f);
		DrawText(IntroBannerTitle, FLinearColor(0.98f, 0.86f, 0.36f, 1.0f), 42.0f, H - 70.0f, Font, 1.28f);
		DrawText(IntroBannerSubtitle, FLinearColor(0.92f, 0.94f, 0.97f, 0.92f), 42.0f, H - 36.0f, Font, 0.84f);
	}
}

void AVidaLocaHUD::DrawCasinoStationOverlay(UFont* Font, const FVidaLocaPlayerProfile& Profile, float ScreenW, float ScreenH)
{
	AVidaLocaCasinoStation* Station = ActiveCasinoStation.Get();
	if (!Station)
	{
		return;
	}

	const float BarH = 148.0f;
	const float BarW = FMath::Min(920.0f, ScreenW - 48.0f);
	const float BarX = (ScreenW - BarW) * 0.5f;
	const float BarY = ScreenH - BarH - 22.0f;

	DrawRect(FLinearColor(0.02f, 0.02f, 0.03f, 0.88f), BarX, BarY, BarW, BarH);
	DrawRect(FLinearColor(0.96f, 0.76f, 0.22f, 0.98f), BarX, BarY, BarW, 3.0f);

	DrawText(
		FString::Printf(TEXT("%s  |  Saldo: %.0f EUR · %d VC  |  Apuesta: %.0f %s"), *Station->StationLabel, Profile.Euros, Profile.VidaCoins, SelectedCasinoBet, *SelectedCasinoCurrency),
		FLinearColor(0.98f, 0.86f, 0.36f, 1.0f),
		BarX + 18.0f,
		BarY + 12.0f,
		Font,
		0.92f);

	RegisterTouchButton(
		FName(TEXT("HitBox_Casino_StandUp")),
		BarX + BarW - 190.0f,
		BarY + 10.0f,
		174.0f,
		28.0f,
		TEXT("[Esc] Levantarse"),
		FLinearColor(0.24f, 0.05f, 0.08f, 0.92f),
		FLinearColor(0.94f, 0.24f, 0.32f, 0.98f),
		Font,
		0.82f);

	DrawText(CasinoStatusBanner, FLinearColor::White, BarX + 18.0f, BarY + 42.0f, Font, 0.98f);
	if (!CasinoDetailLine.IsEmpty())
	{
		DrawText(CasinoDetailLine, FLinearColor(0.8f, 0.85f, 0.92f, 0.95f), BarX + 18.0f, BarY + 66.0f, Font, 0.82f);
	}

	const float RowY = BarY + 96.0f;
	float X = BarX + 18.0f;

	// Common Bet Chips
	auto ChipBtn = [&](FName Id, const TCHAR* Label)
	{
		RegisterTouchButton(Id, X, RowY, 68.0f, 36.0f, Label, FLinearColor(0.08f, 0.09f, 0.12f, 0.9f), FLinearColor(0.95f, 0.76f, 0.22f, 0.85f), Font, 0.8f);
		X += 74.0f;
	};
	if (Station->StationType != EVidaLocaCasinoStationType::PokerTable)
	{
		ChipBtn(FName(TEXT("HitBox_Bet_25")), TEXT("25 E"));
		ChipBtn(FName(TEXT("HitBox_Bet_100")), TEXT("100 E"));
		ChipBtn(FName(TEXT("HitBox_Bet_500")), TEXT("500 E"));
		ChipBtn(FName(TEXT("HitBox_Bet_10VC")), TEXT("10 VC"));
		X += 16.0f;
	}

	if (Station->StationType == EVidaLocaCasinoStationType::SlotMachine)
	{
		RegisterTouchButton(FName(TEXT("HitBox_Slot_Spin")), X, RowY, 210.0f, 36.0f, TEXT("GIRAR RODILLOS"), FLinearColor(0.42f, 0.26f, 0.04f, 0.95f), FLinearColor(1.0f, 0.82f, 0.24f, 1.0f), Font, 0.9f);
	}
	else if (Station->StationType == EVidaLocaCasinoStationType::BlackjackTable)
	{
		if (ActiveBlackjackHandId.IsEmpty())
		{
			RegisterTouchButton(FName(TEXT("HitBox_BJ_Deal")), X, RowY, 190.0f, 36.0f, TEXT("REPARTIR MANO"), FLinearColor(0.06f, 0.34f, 0.18f, 0.95f), FLinearColor(0.28f, 0.92f, 0.52f, 1.0f), Font, 0.88f);
		}
		else
		{
			RegisterTouchButton(FName(TEXT("HitBox_BJ_Hit")), X, RowY, 130.0f, 36.0f, TEXT("PEDIR (HIT)"), FLinearColor(0.06f, 0.34f, 0.18f, 0.95f), FLinearColor(0.28f, 0.92f, 0.52f, 1.0f), Font, 0.82f);
			RegisterTouchButton(FName(TEXT("HitBox_BJ_Stand")), X + 138.0f, RowY, 130.0f, 36.0f, TEXT("PLANTARSE"), FLinearColor(0.32f, 0.12f, 0.08f, 0.95f), FLinearColor(0.95f, 0.42f, 0.25f, 1.0f), Font, 0.82f);
			RegisterTouchButton(FName(TEXT("HitBox_BJ_Double")), X + 276.0f, RowY, 120.0f, 36.0f, TEXT("DOBLAR"), FLinearColor(0.18f, 0.14f, 0.36f, 0.95f), FLinearColor(0.65f, 0.52f, 0.98f, 1.0f), Font, 0.82f);
		}
	}
	else if (Station->StationType == EVidaLocaCasinoStationType::RouletteTable)
	{
		RegisterTouchButton(FName(TEXT("HitBox_Rou_Red")), X, RowY, 96.0f, 36.0f, TEXT("ROJO x2"), FLinearColor(0.45f, 0.05f, 0.08f, 0.95f), FLinearColor(0.96f, 0.25f, 0.3f, 1.0f), Font, 0.8f);
		RegisterTouchButton(FName(TEXT("HitBox_Rou_Black")), X + 102.0f, RowY, 102.0f, 36.0f, TEXT("NEGRO x2"), FLinearColor(0.05f, 0.05f, 0.07f, 0.95f), FLinearColor(0.7f, 0.72f, 0.78f, 1.0f), Font, 0.8f);
		RegisterTouchButton(FName(TEXT("HitBox_Rou_Even")), X + 210.0f, RowY, 84.0f, 36.0f, TEXT("PAR x2"), FLinearColor(0.08f, 0.1f, 0.16f, 0.95f), FLinearColor(0.45f, 0.75f, 0.98f, 1.0f), Font, 0.8f);
		RegisterTouchButton(FName(TEXT("HitBox_Rou_Odd")), X + 300.0f, RowY, 94.0f, 36.0f, TEXT("IMPAR x2"), FLinearColor(0.08f, 0.1f, 0.16f, 0.95f), FLinearColor(0.45f, 0.75f, 0.98f, 1.0f), Font, 0.8f);
		RegisterTouchButton(FName(TEXT("HitBox_Rou_Zero")), X + 400.0f, RowY, 90.0f, 36.0f, TEXT("0 x36"), FLinearColor(0.06f, 0.34f, 0.18f, 0.95f), FLinearColor(0.28f, 0.92f, 0.52f, 1.0f), Font, 0.8f);
	}
	else if (Station->StationType == EVidaLocaCasinoStationType::PokerTable)
	{
		RegisterTouchButton(FName(TEXT("HitBox_Poker_Refresh")), X, RowY, 128.0f, 36.0f, TEXT("VER MESAS"), FLinearColor(0.06f, 0.24f, 0.36f, 0.95f), FLinearColor(0.28f, 0.82f, 1.0f, 1.0f), Font, 0.78f);
		RegisterTouchButton(FName(TEXT("HitBox_Poker_Create")), X + 134.0f, RowY, 166.0f, 36.0f, TEXT("CREAR FREEROLL"), FLinearColor(0.42f, 0.26f, 0.04f, 0.95f), FLinearColor(1.0f, 0.82f, 0.24f, 1.0f), Font, 0.78f);
		RegisterTouchButton(FName(TEXT("HitBox_Poker_Join")), X + 306.0f, RowY, 110.0f, 36.0f, TEXT("UNIRSE"), FLinearColor(0.08f, 0.32f, 0.18f, 0.95f), FLinearColor(0.28f, 0.92f, 0.52f, 1.0f), Font, 0.78f);
		RegisterTouchButton(FName(TEXT("HitBox_Poker_Start")), X + 422.0f, RowY, 110.0f, 36.0f, TEXT("INICIAR"), FLinearColor(0.18f, 0.14f, 0.36f, 0.95f), FLinearColor(0.65f, 0.52f, 0.98f, 1.0f), Font, 0.78f);
		RegisterTouchButton(FName(TEXT("HitBox_Poker_Call")), X + 538.0f, RowY, 128.0f, 36.0f, TEXT("CHECK/CALL"), FLinearColor(0.08f, 0.24f, 0.18f, 0.95f), FLinearColor(0.32f, 0.9f, 0.62f, 1.0f), Font, 0.76f);
		RegisterTouchButton(FName(TEXT("HitBox_Poker_Fold")), X + 672.0f, RowY, 92.0f, 36.0f, TEXT("FOLD"), FLinearColor(0.34f, 0.06f, 0.08f, 0.95f), FLinearColor(0.95f, 0.28f, 0.32f, 1.0f), Font, 0.76f);
	}

	// Permanent DGOJ-safe virtual chips compliance banner
	DrawText(
		TEXT("Sin dinero real · Fichas virtuales sin retirada (+18)"),
		FLinearColor(0.72f, 0.78f, 0.86f, 0.88f),
		BarX + BarW - 340.0f,
		BarY + 42.0f,
		Font,
		0.72f);
}

void AVidaLocaHUD::DrawSmartphoneOverlay(UFont* Font, const FVidaLocaPlayerProfile& Profile, float ScreenW, float ScreenH)
{
	const float PhoneW = 324.0f;
	const float PhoneH = 540.0f;
	const float PhoneX = ScreenW - PhoneW - 26.0f;
	const float PhoneY = ScreenH - PhoneH - 26.0f;

	// Outer obsidian metallic chassis bezel
	DrawRect(FLinearColor(0.18f, 0.19f, 0.22f, 0.98f), PhoneX - 4.0f, PhoneY - 4.0f, PhoneW + 8.0f, PhoneH + 8.0f);
	DrawRect(FLinearColor(0.02f, 0.025f, 0.04f, 0.96f), PhoneX, PhoneY, PhoneW, PhoneH);
	// Dynamic Island notch
	DrawRect(FLinearColor(0.0f, 0.0f, 0.0f, 1.0f), PhoneX + PhoneW * 0.5f - 44.0f, PhoneY + 8.0f, 88.0f, 16.0f);
	DrawRect(FLinearColor(0.95f, 0.76f, 0.22f, 0.95f), PhoneX, PhoneY, PhoneW, 3.0f);

	// Status Bar
	const FDateTime Now = FDateTime::Now();
	DrawText(FString::Printf(TEXT("%02d:%02d"), Now.GetHour(), Now.GetMinute()), FLinearColor::White, PhoneX + 16.0f, PhoneY + 10.0f, Font, 0.78f);
	DrawText(TEXT("5G  100%"), FLinearColor(0.65f, 0.92f, 0.72f, 0.95f), PhoneX + PhoneW - 76.0f, PhoneY + 10.0f, Font, 0.75f);

	DrawText(TEXT("VidaOS +18"), FLinearColor(0.98f, 0.82f, 0.3f, 1.0f), PhoneX + 18.0f, PhoneY + 38.0f, Font, 1.08f);
	RegisterTouchButton(FName(TEXT("HitBox_PhoneClose")), PhoneX + PhoneW - 44.0f, PhoneY + 34.0f, 28.0f, 26.0f, TEXT("X"), FLinearColor(0.28f, 0.05f, 0.08f, 0.95f), FLinearColor(0.92f, 0.2f, 0.3f, 1.0f), Font, 0.8f);

	DrawText(
		FString::Printf(TEXT("%.0f EUR  |  %d VC"), Profile.Euros, Profile.VidaCoins),
		FLinearColor(0.84f, 0.88f, 0.94f, 0.95f),
		PhoneX + 18.0f,
		PhoneY + 64.0f,
		Font,
		0.84f);

	if (ActivePhoneScreen != EVidaLocaPhoneScreen::Home)
	{
		RegisterTouchButton(FName(TEXT("HitBox_PhoneBack")), PhoneX + 18.0f, PhoneY + 90.0f, 108.0f, 26.0f, TEXT("<- Inicio"), FLinearColor(0.08f, 0.1f, 0.14f, 0.92f), FLinearColor(0.45f, 0.65f, 0.95f, 0.9f), Font, 0.78f);
	}

	if (ActivePhoneScreen == EVidaLocaPhoneScreen::Home)
	{
		// Realistic 3x3 Smartphone App Grid
		struct FAppIcon { FName Id; const TCHAR* Label; FLinearColor Accent; };
		const FAppIcon Apps[] = {
			{ FName(TEXT("HitBox_App_Map")), TEXT("MAPA\nGPS"), FLinearColor(0.22f, 0.82f, 0.98f, 1.0f) },
			{ FName(TEXT("HitBox_App_Story")), TEXT("HISTORIA\n+18"), FLinearColor(0.94f, 0.28f, 0.42f, 1.0f) },
			{ FName(TEXT("HitBox_App_Missions")), TEXT("MISIONES\nCO-OP"), FLinearColor(0.98f, 0.76f, 0.22f, 1.0f) },
			{ FName(TEXT("HitBox_App_Garage")), TEXT("GARAJE\nCHAOS"), FLinearColor(0.32f, 0.88f, 0.54f, 1.0f) },
			{ FName(TEXT("HitBox_App_Shop")), TEXT("TIENDA\nP2P"), FLinearColor(0.68f, 0.48f, 0.98f, 1.0f) },
			{ FName(TEXT("HitBox_App_Casino")), TEXT("CASINO\nVIP"), FLinearColor(0.98f, 0.68f, 0.16f, 1.0f) },
			{ FName(TEXT("HitBox_App_Heists")), TEXT("GOLPES\nHEISTS"), FLinearColor(0.92f, 0.22f, 0.22f, 1.0f) },
			{ FName(TEXT("HitBox_App_Clans")), TEXT("CLANES\nFACCION"), FLinearColor(0.38f, 0.68f, 0.98f, 1.0f) },
			{ FName(TEXT("HitBox_App_Settings")), TEXT("AJUSTES\nCUENTA"), FLinearColor(0.75f, 0.78f, 0.84f, 1.0f) },
		};

		const float TileW = 90.0f;
		const float TileH = 92.0f;
		const float StartX = PhoneX + 18.0f;
		const float StartY = PhoneY + 112.0f;

		for (int32 i = 0; i < UE_ARRAY_COUNT(Apps); ++i)
		{
			const int32 Col = i % 3;
			const int32 Row = i / 3;
			const float Tx = StartX + Col * (TileW + 9.0f);
			const float Ty = StartY + Row * (TileH + 14.0f);
			RegisterTouchButton(
				Apps[i].Id,
				Tx,
				Ty,
				TileW,
				TileH,
				Apps[i].Label,
				FLinearColor(0.08f, 0.09f, 0.14f, 0.92f),
				Apps[i].Accent,
				Font,
				0.78f);
		}
	}
	else if (ActivePhoneScreen == EVidaLocaPhoneScreen::MapGps)
	{
		const FString LevelName = UGameplayStatics::GetCurrentLevelName(this, true);
		const UVidaLocaExplorationSubsystem* Expl = GetGameInstance() ? GetGameInstance()->GetSubsystem<UVidaLocaExplorationSubsystem>() : nullptr;
		const float Pct = Expl ? Expl->GetExploredPercent(LevelName) : 0.0f;
		const int32 FoundSecrets = Expl ? Expl->GetDiscoveredSecretsCount() : 0;
		DrawText(TEXT("MAPA Y GPS ESPANA"), FLinearColor(0.22f, 0.85f, 1.0f, 1.0f), PhoneX + 18.0f, PhoneY + 122.0f, Font, 0.9f);
		DrawText(
			FString::Printf(TEXT("Descubierto: %.0f%%  |  Secretos: %d/%d"), Pct, FoundSecrets, UVidaLocaExplorationSubsystem::TotalWorldSecrets),
			FLinearColor(0.98f, 0.82f, 0.3f, 0.96f),
			PhoneX + 18.0f,
			PhoneY + 144.0f,
			Font,
			0.74f);
		float Ry = PhoneY + 172.0f;
		RegisterTouchButton(FName(TEXT("HitBox_GPS_Madrid")), PhoneX + 18.0f, Ry, PhoneW - 36.0f, 44.0f, TEXT("Madrid · Gran Via"), FLinearColor(0.08f, 0.1f, 0.15f, 0.92f), FLinearColor(0.95f, 0.76f, 0.22f, 1.0f), Font, 0.86f); Ry += 52.0f;
		RegisterTouchButton(FName(TEXT("HitBox_GPS_Marbella")), PhoneX + 18.0f, Ry, PhoneW - 36.0f, 44.0f, TEXT("Marbella · Puerto Banus"), FLinearColor(0.08f, 0.1f, 0.15f, 0.92f), FLinearColor(0.95f, 0.62f, 0.22f, 1.0f), Font, 0.86f); Ry += 52.0f;
		RegisterTouchButton(FName(TEXT("HitBox_GPS_Barcelona")), PhoneX + 18.0f, Ry, PhoneW - 36.0f, 44.0f, TEXT("Barcelona · Gotico / Ramblas"), FLinearColor(0.08f, 0.1f, 0.15f, 0.92f), FLinearColor(0.28f, 0.82f, 0.98f, 1.0f), Font, 0.86f); Ry += 52.0f;
		RegisterTouchButton(FName(TEXT("HitBox_GPS_Ibiza")), PhoneX + 18.0f, Ry, PhoneW - 36.0f, 44.0f, TEXT("Ibiza · Marina Botafoch"), FLinearColor(0.08f, 0.1f, 0.15f, 0.92f), FLinearColor(0.92f, 0.34f, 0.78f, 1.0f), Font, 0.86f); Ry += 52.0f;
		RegisterTouchButton(FName(TEXT("HitBox_GPS_Casino")), PhoneX + 18.0f, Ry, PhoneW - 36.0f, 46.0f, TEXT("IR A GRAN CASINO MADRID"), FLinearColor(0.32f, 0.2f, 0.04f, 0.96f), FLinearColor(1.0f, 0.84f, 0.24f, 1.0f), Font, 0.86f);
	}
	else if (ActivePhoneScreen == EVidaLocaPhoneScreen::Settings)
	{
		DrawText(TEXT("AJUSTES Y CUENTA +18"), FLinearColor::White, PhoneX + 18.0f, PhoneY + 128.0f, Font, 0.9f);

		DrawText(TEXT("Calidad Grafica (UE 5.8)"), FLinearColor(0.75f, 0.8f, 0.88f, 1.0f), PhoneX + 18.0f, PhoneY + 162.0f, Font, 0.8f);
		RegisterTouchButton(FName(TEXT("HitBox_Gfx_1")), PhoneX + 18.0f, PhoneY + 184.0f, 92.0f, 36.0f, TEXT("MEDIO"), FLinearColor(0.08f, 0.1f, 0.14f, 0.92f), GraphicsQualityPreset == 1 ? FLinearColor(0.28f, 0.92f, 0.52f, 1.0f) : FLinearColor(0.3f, 0.34f, 0.4f, 0.8f), Font, 0.8f);
		RegisterTouchButton(FName(TEXT("HitBox_Gfx_2")), PhoneX + 116.0f, PhoneY + 184.0f, 92.0f, 36.0f, TEXT("ALTO"), FLinearColor(0.08f, 0.1f, 0.14f, 0.92f), GraphicsQualityPreset == 2 ? FLinearColor(0.28f, 0.92f, 0.52f, 1.0f) : FLinearColor(0.3f, 0.34f, 0.4f, 0.8f), Font, 0.8f);
		RegisterTouchButton(FName(TEXT("HitBox_Gfx_3")), PhoneX + 214.0f, PhoneY + 184.0f, 92.0f, 36.0f, TEXT("EPICO"), FLinearColor(0.08f, 0.1f, 0.14f, 0.92f), GraphicsQualityPreset == 3 ? FLinearColor(0.28f, 0.92f, 0.52f, 1.0f) : FLinearColor(0.3f, 0.34f, 0.4f, 0.8f), Font, 0.8f);

		const float CurSens = Cast<AVidaLocaCharacter>(GetOwningPawn()) ? Cast<AVidaLocaCharacter>(GetOwningPawn())->LookSensitivity : 1.0f;
		DrawText(FString::Printf(TEXT("Sensibilidad Camara: %.2f"), CurSens), FLinearColor(0.75f, 0.8f, 0.88f, 1.0f), PhoneX + 18.0f, PhoneY + 236.0f, Font, 0.8f);
		RegisterTouchButton(FName(TEXT("HitBox_Sens_Down")), PhoneX + 18.0f, PhoneY + 258.0f, 138.0f, 36.0f, TEXT("- Bajar"), FLinearColor(0.08f, 0.1f, 0.14f, 0.92f), FLinearColor(0.5f, 0.65f, 0.9f, 0.9f), Font, 0.82f);
		RegisterTouchButton(FName(TEXT("HitBox_Sens_Up")), PhoneX + 168.0f, PhoneY + 258.0f, 138.0f, 36.0f, TEXT("+ Subir"), FLinearColor(0.08f, 0.1f, 0.14f, 0.92f), FLinearColor(0.5f, 0.65f, 0.9f, 0.9f), Font, 0.82f);

		DrawText(TEXT("Distancia Camara 3a Persona"), FLinearColor(0.75f, 0.8f, 0.88f, 1.0f), PhoneX + 18.0f, PhoneY + 310.0f, Font, 0.8f);
		RegisterTouchButton(FName(TEXT("HitBox_Cam_Close")), PhoneX + 18.0f, PhoneY + 332.0f, 92.0f, 36.0f, TEXT("CERCA"), FLinearColor(0.08f, 0.1f, 0.14f, 0.92f), FLinearColor(0.95f, 0.76f, 0.22f, 0.9f), Font, 0.78f);
		RegisterTouchButton(FName(TEXT("HitBox_Cam_Gta")), PhoneX + 116.0f, PhoneY + 332.0f, 92.0f, 36.0f, TEXT("GTA VI"), FLinearColor(0.08f, 0.1f, 0.14f, 0.92f), FLinearColor(0.95f, 0.76f, 0.22f, 0.9f), Font, 0.78f);
		RegisterTouchButton(FName(TEXT("HitBox_Cam_Wide")), PhoneX + 214.0f, PhoneY + 332.0f, 92.0f, 36.0f, TEXT("AMPLIA"), FLinearColor(0.08f, 0.1f, 0.14f, 0.92f), FLinearColor(0.95f, 0.76f, 0.22f, 0.9f), Font, 0.78f);

		RegisterTouchButton(FName(TEXT("HitBox_Login18")), PhoneX + 18.0f, PhoneY + 392.0f, PhoneW - 36.0f, 44.0f, TEXT("ACCESO +18 / INVITADO"), FLinearColor(0.12f, 0.36f, 0.2f, 0.95f), FLinearColor(0.28f, 0.92f, 0.52f, 1.0f), Font, 0.84f);
	}
	else if (ActivePhoneScreen == EVidaLocaPhoneScreen::Story)
	{
		DrawText(TEXT("HISTORIA +18"), FLinearColor(0.96f, 0.32f, 0.45f, 1.0f), PhoneX + 18.0f, PhoneY + 128.0f, Font, 0.95f);
		DrawText(PhoneDataSummary, FLinearColor::White, PhoneX + 18.0f, PhoneY + 158.0f, Font, 0.8f);
		if (!StoryChoiceAId.IsEmpty())
		{
			RegisterTouchButton(FName(TEXT("HitBox_Story_A")), PhoneX + 18.0f, PhoneY + 210.0f, PhoneW - 36.0f, 48.0f, StoryChoiceALabel.Left(30), FLinearColor(0.14f, 0.08f, 0.12f, 0.94f), FLinearColor(0.94f, 0.28f, 0.42f, 1.0f), Font, 0.78f);
		}
		if (!StoryChoiceBId.IsEmpty())
		{
			RegisterTouchButton(FName(TEXT("HitBox_Story_B")), PhoneX + 18.0f, PhoneY + 270.0f, PhoneW - 36.0f, 48.0f, StoryChoiceBLabel.Left(30), FLinearColor(0.08f, 0.1f, 0.16f, 0.94f), FLinearColor(0.28f, 0.82f, 0.98f, 1.0f), Font, 0.78f);
		}
	}
	else if (ActivePhoneScreen == EVidaLocaPhoneScreen::CasinoVip)
	{
		DrawText(TEXT("CASINO VIP & POKER PvP"), FLinearColor(0.98f, 0.78f, 0.22f, 1.0f), PhoneX + 18.0f, PhoneY + 128.0f, Font, 0.92f);
		DrawText(PhoneDataSummary, FLinearColor::White, PhoneX + 18.0f, PhoneY + 162.0f, Font, 0.8f);
		RegisterTouchButton(FName(TEXT("HitBox_GPS_Casino")), PhoneX + 18.0f, PhoneY + 210.0f, PhoneW - 36.0f, 48.0f, TEXT("IR AL CASINO 3D"), FLinearColor(0.32f, 0.2f, 0.04f, 0.95f), FLinearColor(1.0f, 0.84f, 0.24f, 1.0f), Font, 0.86f);
		RegisterTouchButton(FName(TEXT("HitBox_Poker_Refresh")), PhoneX + 18.0f, PhoneY + 270.0f, PhoneW - 36.0f, 42.0f, TEXT("ACTUALIZAR MESAS PvP"), FLinearColor(0.06f, 0.22f, 0.34f, 0.95f), FLinearColor(0.28f, 0.82f, 1.0f, 1.0f), Font, 0.82f);
		if (!LastPokerTableId.IsEmpty())
		{
			RegisterTouchButton(FName(TEXT("HitBox_Poker_Join")), PhoneX + 18.0f, PhoneY + 322.0f, PhoneW - 36.0f, 42.0f, TEXT("UNIRSE A MESA"), FLinearColor(0.12f, 0.36f, 0.2f, 0.95f), FLinearColor(0.28f, 0.92f, 0.52f, 1.0f), Font, 0.82f);
		}
	}
	else
	{
		DrawText(TEXT("DATOS EN VIVO"), FLinearColor(0.28f, 0.88f, 0.52f, 1.0f), PhoneX + 18.0f, PhoneY + 128.0f, Font, 0.9f);
		DrawText(PhoneDataSummary, FLinearColor::White, PhoneX + 18.0f, PhoneY + 158.0f, Font, 0.8f);
		float LineY = PhoneY + 194.0f;
		for (int32 i = 0; i < PhoneListLines.Num(); ++i)
		{
			DrawRect(FLinearColor(0.08f, 0.09f, 0.14f, 0.9f), PhoneX + 18.0f, LineY - 2.0f, PhoneW - 36.0f, 30.0f);
			DrawText(FString::Printf(TEXT("%d. %s"), i + 1, *PhoneListLines[i]), FLinearColor(0.88f, 0.92f, 0.97f, 0.95f), PhoneX + 26.0f, LineY + 5.0f, Font, 0.78f);
			LineY += 36.0f;
		}
		if (PhoneListLines.Num() == 0)
		{
			DrawText(TEXT("Pulsa [E] o conecta sesion +18\npara cargar el catalogo completo."), FLinearColor(0.68f, 0.74f, 0.82f, 0.9f), PhoneX + 18.0f, LineY + 12.0f, Font, 0.76f);
		}
	}

	// Bottom home bar indicator
	DrawRect(FLinearColor(0.85f, 0.88f, 0.94f, 0.65f), PhoneX + PhoneW * 0.5f - 54.0f, PhoneY + PhoneH - 14.0f, 108.0f, 4.0f);
}

void AVidaLocaHUD::DrawAdultAgeGateOverlay(UFont* Font, float ScreenW, float ScreenH)
{
	const float ModalW = FMath::Min(540.0f, ScreenW - 48.0f);
	const float ModalH = 210.0f;
	const float ModalX = (ScreenW - ModalW) * 0.5f;
	const float ModalY = (ScreenH - ModalH) * 0.5f;

	DrawRect(FLinearColor(0.02f, 0.025f, 0.04f, 0.94f), ModalX, ModalY, ModalW, ModalH);
	DrawRect(FLinearColor(0.84f, 0.11f, 0.24f, 0.98f), ModalX, ModalY, ModalW, 4.0f);

	DrawText(TEXT("VIDALOCA MMORPG (+18) · VERIFICACION DE EDAD"), FLinearColor::White, ModalX + 22.0f, ModalY + 20.0f, Font, 1.02f);
	DrawText(
		TEXT("Juego urbano para mayores de 18 anos (casino virtual sin dinero real)."),
		FLinearColor(0.82f, 0.85f, 0.92f, 1.0f),
		ModalX + 22.0f,
		ModalY + 58.0f,
		Font,
		0.84f);
	DrawText(
		TEXT("Al entrar confirmas tener 18+ anos y aceptar los terminos."),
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
		TEXT("CONFIRMAR +18 Y ENTRAR"),
		FLinearColor(0.14f, 0.52f, 0.28f, 0.95f),
		FLinearColor(0.28f, 0.92f, 0.52f, 1.0f),
		Font,
		0.95f);
}
