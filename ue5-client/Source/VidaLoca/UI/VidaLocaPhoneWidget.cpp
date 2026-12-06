#include "VidaLocaPhoneWidget.h"
#include "Engine/GameInstance.h"
#include "Network/VidaLocaMmoSubsystem.h"

void UVidaLocaPhoneWidget::NativeConstruct()
{
	Super::NativeConstruct();

	if (UGameInstance* GI = GetGameInstance())
	{
		if (UVidaLocaMmoSubsystem* Mmo = GI->GetSubsystem<UVidaLocaMmoSubsystem>())
		{
			Mmo->OnMmoResponse.AddUniqueDynamic(this, &UVidaLocaPhoneWidget::HandleMmoResponse);
		}
	}
}

void UVidaLocaPhoneWidget::NativeDestruct()
{
	if (UGameInstance* GI = GetGameInstance())
	{
		if (UVidaLocaMmoSubsystem* Mmo = GI->GetSubsystem<UVidaLocaMmoSubsystem>())
		{
			Mmo->OnMmoResponse.RemoveDynamic(this, &UVidaLocaPhoneWidget::HandleMmoResponse);
		}
	}

	Super::NativeDestruct();
}

void UVidaLocaPhoneWidget::OpenApp(EVidaLocaPhoneApp App)
{
	CurrentApp = App;
	UGameInstance* GI = GetGameInstance();
	UVidaLocaMmoSubsystem* Mmo = GI ? GI->GetSubsystem<UVidaLocaMmoSubsystem>() : nullptr;
	if (!Mmo)
	{
		return;
	}

	switch (App)
	{
	case EVidaLocaPhoneApp::Shop:
		Mmo->FetchShopCatalog();
		break;
	case EVidaLocaPhoneApp::VipShop:
		Mmo->FetchVipShop();
		break;
	case EVidaLocaPhoneApp::MarketP2P:
		Mmo->FetchMarketListings();
		break;
	case EVidaLocaPhoneApp::Missions:
		Mmo->FetchMissionTemplates();
		Mmo->FetchMyMissions();
		break;
	case EVidaLocaPhoneApp::Heists:
		Mmo->FetchHeists();
		break;
	case EVidaLocaPhoneApp::Vehicles:
		Mmo->FetchVehicleCatalog();
		break;
	case EVidaLocaPhoneApp::Properties:
		Mmo->FetchPropertyCatalog();
		break;
	case EVidaLocaPhoneApp::Casino:
		Mmo->FetchCasinoStatus();
		break;
	case EVidaLocaPhoneApp::Clans:
		Mmo->FetchMyClan();
		Mmo->FetchClanTerritories();
		break;
	case EVidaLocaPhoneApp::Factions:
		Mmo->FetchFactions();
		Mmo->FetchWantedList();
		break;
	default:
		break;
	}
}

void UVidaLocaPhoneWidget::HandleMmoResponse(
	const FString& AppId,
	const FString& Endpoint,
	bool bSuccess,
	const FString& PayloadOrError)
{
	BP_OnPhoneDataLoaded(AppFromId(AppId), Endpoint, bSuccess, PayloadOrError);
}

EVidaLocaPhoneApp UVidaLocaPhoneWidget::AppFromId(const FString& AppId)
{
	if (AppId == TEXT("VipShop")) return EVidaLocaPhoneApp::VipShop;
	if (AppId == TEXT("MarketP2P")) return EVidaLocaPhoneApp::MarketP2P;
	if (AppId == TEXT("Missions")) return EVidaLocaPhoneApp::Missions;
	if (AppId == TEXT("Heists")) return EVidaLocaPhoneApp::Heists;
	if (AppId == TEXT("Vehicles")) return EVidaLocaPhoneApp::Vehicles;
	if (AppId == TEXT("Properties")) return EVidaLocaPhoneApp::Properties;
	if (AppId == TEXT("Casino")) return EVidaLocaPhoneApp::Casino;
	if (AppId == TEXT("Clans")) return EVidaLocaPhoneApp::Clans;
	if (AppId == TEXT("Factions")) return EVidaLocaPhoneApp::Factions;
	return EVidaLocaPhoneApp::Shop;
}
