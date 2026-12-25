#include "VidaLocaMmoSubsystem.h"
#include "Dom/JsonObject.h"
#include "Engine/GameInstance.h"
#include "Network/VidaLocaApiSubsystem.h"
#include "Serialization/JsonSerializer.h"
#include "Serialization/JsonWriter.h"

namespace
{
	FString NormalizeCasinoCurrency(const FString& RawCurrency)
	{
		const FString Upper = RawCurrency.TrimStartAndEnd().ToUpper();
		return Upper == TEXT("VIDACOIN") ? TEXT("VIDACOIN") : TEXT("EUR");
	}
}

void UVidaLocaMmoSubsystem::Dispatch(
	const FString& AppId,
	const FString& Endpoint,
	const FString& Verb,
	const TSharedPtr<FJsonObject>& Body,
	bool bRefreshProfile)
{
	UGameInstance* GI = GetGameInstance();
	UVidaLocaApiSubsystem* Api = GI ? GI->GetSubsystem<UVidaLocaApiSubsystem>() : nullptr;
	if (!Api)
	{
		OnMmoResponse.Broadcast(AppId, Endpoint, false, TEXT("ApiSubsystem unavailable"));
		return;
	}

	FString Payload;
	if (Body.IsValid() && Verb != TEXT("GET"))
	{
		TSharedRef<TJsonWriter<>> Writer = TJsonWriterFactory<>::Create(&Payload);
		FJsonSerializer::Serialize(Body.ToSharedRef(), Writer);
	}
	else if (Verb != TEXT("GET"))
	{
		Payload = TEXT("{}");
	}

	TWeakObjectPtr<UVidaLocaMmoSubsystem> WeakThis(this);
	Api->SendAuthenticatedJsonRequest(
		Endpoint,
		Verb,
		Payload,
		[WeakThis, AppId, Endpoint](bool bOk, const FString& Raw, const FString& Err)
		{
			if (UVidaLocaMmoSubsystem* Self = WeakThis.Get())
			{
				Self->OnMmoResponse.Broadcast(AppId, Endpoint, bOk, bOk ? Raw : Err);
			}
		},
		bRefreshProfile);
}

// --- Shop & Inventory ---
void UVidaLocaMmoSubsystem::FetchShopCatalog()
{
	Dispatch(TEXT("Shop"), TEXT("/inventory/shop"), TEXT("GET"));
}

void UVidaLocaMmoSubsystem::BuyShopItem(const FString& TemplateId, int32 Quantity, const FString& Currency)
{
	TSharedPtr<FJsonObject> Body = MakeShared<FJsonObject>();
	Body->SetStringField(TEXT("templateId"), TemplateId);
	Body->SetNumberField(TEXT("quantity"), FMath::Clamp(Quantity, 1, 100));
	Body->SetStringField(TEXT("currency"), Currency);
	Dispatch(TEXT("Shop"), TEXT("/inventory/buy"), TEXT("POST"), Body, true);
}

void UVidaLocaMmoSubsystem::EquipInventoryItem(const FString& ItemId)
{
	Dispatch(TEXT("Shop"), FString::Printf(TEXT("/inventory/equip/%s"), *ItemId), TEXT("POST"), nullptr, true);
}

void UVidaLocaMmoSubsystem::UseInventoryItem(const FString& ItemId)
{
	Dispatch(TEXT("Shop"), FString::Printf(TEXT("/inventory/use/%s"), *ItemId), TEXT("POST"), nullptr, true);
}

// --- VIP & P2P Marketplace ---
void UVidaLocaMmoSubsystem::FetchVipShop()
{
	Dispatch(TEXT("VipShop"), TEXT("/marketplace/vip-shop"), TEXT("GET"));
}

void UVidaLocaMmoSubsystem::BuyVipOffer(const FString& OfferId)
{
	TSharedPtr<FJsonObject> Body = MakeShared<FJsonObject>();
	Body->SetStringField(TEXT("offerId"), OfferId);
	Dispatch(TEXT("VipShop"), TEXT("/marketplace/vip-shop/buy"), TEXT("POST"), Body, true);
}

void UVidaLocaMmoSubsystem::FetchMarketListings()
{
	Dispatch(TEXT("MarketP2P"), TEXT("/marketplace/listings"), TEXT("GET"));
}

void UVidaLocaMmoSubsystem::BuyMarketListing(const FString& ListingId)
{
	Dispatch(TEXT("MarketP2P"), FString::Printf(TEXT("/marketplace/listings/%s/buy"), *ListingId), TEXT("POST"), nullptr, true);
}

void UVidaLocaMmoSubsystem::CancelMarketListing(const FString& ListingId)
{
	Dispatch(TEXT("MarketP2P"), FString::Printf(TEXT("/marketplace/listings/%s/cancel"), *ListingId), TEXT("POST"), nullptr, true);
}

// --- Missions & Co-op ---
void UVidaLocaMmoSubsystem::FetchMissionTemplates()
{
	Dispatch(TEXT("Missions"), TEXT("/missions/templates"), TEXT("GET"));
}

void UVidaLocaMmoSubsystem::FetchMyMissions()
{
	Dispatch(TEXT("Missions"), TEXT("/missions/my"), TEXT("GET"));
}

void UVidaLocaMmoSubsystem::StartMission(const FString& TemplateId)
{
	TSharedPtr<FJsonObject> Body = MakeShared<FJsonObject>();
	Body->SetStringField(TEXT("templateId"), TemplateId);
	Dispatch(TEXT("Missions"), TEXT("/missions/start"), TEXT("POST"), Body, true);
}

void UVidaLocaMmoSubsystem::AdvanceMission(const FString& MissionId)
{
	Dispatch(TEXT("Missions"), FString::Printf(TEXT("/missions/%s/advance"), *MissionId), TEXT("POST"), nullptr, true);
}

void UVidaLocaMmoSubsystem::ClaimMissionReward(const FString& MissionId)
{
	TSharedPtr<FJsonObject> Body = MakeShared<FJsonObject>();
	Body->SetStringField(TEXT("missionId"), MissionId);
	Dispatch(TEXT("Missions"), TEXT("/missions/claim"), TEXT("POST"), Body, true);
}

void UVidaLocaMmoSubsystem::CreateCoopSquad(const FString& TemplateId)
{
	TSharedPtr<FJsonObject> Body = MakeShared<FJsonObject>();
	Body->SetStringField(TEXT("templateId"), TemplateId);
	Dispatch(TEXT("Missions"), TEXT("/missions/coop/create"), TEXT("POST"), Body, false);
}

void UVidaLocaMmoSubsystem::JoinCoopSquad(const FString& SquadCode)
{
	TSharedPtr<FJsonObject> Body = MakeShared<FJsonObject>();
	Body->SetStringField(TEXT("squadCode"), SquadCode);
	Dispatch(TEXT("Missions"), TEXT("/missions/coop/join"), TEXT("POST"), Body, false);
}

// --- Heists ---
void UVidaLocaMmoSubsystem::FetchHeists()
{
	Dispatch(TEXT("Heists"), TEXT("/heists"), TEXT("GET"));
}

void UVidaLocaMmoSubsystem::CreateHeistLobby(const FString& HeistId)
{
	TSharedPtr<FJsonObject> Body = MakeShared<FJsonObject>();
	Body->SetStringField(TEXT("heistId"), HeistId);
	Dispatch(TEXT("Heists"), TEXT("/heists/create"), TEXT("POST"), Body, false);
}

void UVidaLocaMmoSubsystem::JoinHeistLobby(const FString& LobbyId, const FString& Role)
{
	const FString NormalizedRole = Role.TrimStartAndEnd().ToUpper();
	const FString Endpoint = FString::Printf(TEXT("/heists/%s/join"), *LobbyId);
	if (NormalizedRole != TEXT("DRIVER") && NormalizedRole != TEXT("HACKER") && NormalizedRole != TEXT("ENFORCER"))
	{
		OnMmoResponse.Broadcast(TEXT("Heists"), Endpoint, false, TEXT("Invalid heist role; expected DRIVER, HACKER, or ENFORCER"));
		return;
	}

	TSharedPtr<FJsonObject> Body = MakeShared<FJsonObject>();
	Body->SetStringField(TEXT("role"), NormalizedRole);
	Dispatch(TEXT("Heists"), Endpoint, TEXT("POST"), Body, false);
}

void UVidaLocaMmoSubsystem::ExecuteHeistLobby(const FString& LobbyId)
{
	Dispatch(TEXT("Heists"), FString::Printf(TEXT("/heists/%s/execute"), *LobbyId), TEXT("POST"), nullptr, true);
}

// --- Vehicles ---
void UVidaLocaMmoSubsystem::FetchVehicleCatalog()
{
	Dispatch(TEXT("Vehicles"), TEXT("/vehicles/catalog"), TEXT("GET"));
}

void UVidaLocaMmoSubsystem::BuyVehicle(const FString& TemplateId, const FString& Currency)
{
	TSharedPtr<FJsonObject> Body = MakeShared<FJsonObject>();
	Body->SetStringField(TEXT("templateId"), TemplateId);
	Body->SetStringField(TEXT("currency"), Currency);
	Dispatch(TEXT("Vehicles"), TEXT("/vehicles/buy"), TEXT("POST"), Body, true);
}

void UVidaLocaMmoSubsystem::SetPrimaryVehicle(const FString& VehicleId)
{
	Dispatch(TEXT("Vehicles"), FString::Printf(TEXT("/vehicles/%s/primary"), *VehicleId), TEXT("POST"), nullptr, true);
}

void UVidaLocaMmoSubsystem::RepairVehicle(const FString& VehicleId)
{
	TSharedPtr<FJsonObject> Body = MakeShared<FJsonObject>();
	Body->SetStringField(TEXT("vehicleId"), VehicleId);
	Dispatch(TEXT("Vehicles"), TEXT("/vehicles/repair"), TEXT("POST"), Body, true);
}

// --- Properties ---
void UVidaLocaMmoSubsystem::FetchPropertyCatalog()
{
	Dispatch(TEXT("Properties"), TEXT("/properties/catalog"), TEXT("GET"));
}

void UVidaLocaMmoSubsystem::BuyProperty(const FString& TemplateId)
{
	const FString CleanId = TemplateId.TrimStartAndEnd();
	if (CleanId.IsEmpty())
	{
		OnMmoResponse.Broadcast(TEXT("Properties"), TEXT("/properties/buy"), false, TEXT("templateId is required"));
		return;
	}

	TSharedPtr<FJsonObject> Body = MakeShared<FJsonObject>();
	Body->SetStringField(TEXT("templateId"), CleanId);
	Dispatch(TEXT("Properties"), TEXT("/properties/buy"), TEXT("POST"), Body, true);
}

void UVidaLocaMmoSubsystem::CollectPropertyRent(const FString& PropertyId)
{
	Dispatch(TEXT("Properties"), FString::Printf(TEXT("/properties/%s/rent"), *PropertyId), TEXT("POST"), nullptr, true);
}

// --- Casino ---
void UVidaLocaMmoSubsystem::FetchCasinoStatus()
{
	Dispatch(TEXT("Casino"), TEXT("/casino/status"), TEXT("GET"));
}

void UVidaLocaMmoSubsystem::PlayRoulette(double Bet, const FString& BetType, int32 Number, const FString& Currency)
{
	const FString NormalizedType = BetType.TrimStartAndEnd().ToUpper();
	if (NormalizedType != TEXT("RED") && NormalizedType != TEXT("BLACK") && NormalizedType != TEXT("GREEN") &&
		NormalizedType != TEXT("EVEN") && NormalizedType != TEXT("ODD") && NormalizedType != TEXT("NUMBER"))
	{
		OnMmoResponse.Broadcast(TEXT("Casino"), TEXT("/casino/roulette"), false, TEXT("Invalid roulette betType"));
		return;
	}

	TSharedPtr<FJsonObject> Body = MakeShared<FJsonObject>();
	Body->SetNumberField(TEXT("bet"), Bet);
	Body->SetStringField(TEXT("betType"), NormalizedType);
	if (NormalizedType == TEXT("NUMBER"))
	{
		if (Number < 0 || Number > 36)
		{
			OnMmoResponse.Broadcast(TEXT("Casino"), TEXT("/casino/roulette"), false, TEXT("Roulette NUMBER bet requires number in 0..36"));
			return;
		}
		Body->SetNumberField(TEXT("number"), Number);
	}
	else if (Number >= 0 && Number <= 36)
	{
		Body->SetNumberField(TEXT("number"), Number);
	}
	Body->SetStringField(TEXT("currency"), NormalizeCasinoCurrency(Currency));
	Dispatch(TEXT("Casino"), TEXT("/casino/roulette"), TEXT("POST"), Body, true);
}

void UVidaLocaMmoSubsystem::PlayDice(double Bet, const FString& Choice, const FString& Currency)
{
	const FString NormalizedChoice = Choice.TrimStartAndEnd().ToUpper();
	if (NormalizedChoice != TEXT("HIGH") && NormalizedChoice != TEXT("LOW") && NormalizedChoice != TEXT("SEVEN"))
	{
		OnMmoResponse.Broadcast(TEXT("Casino"), TEXT("/casino/dice"), false, TEXT("Invalid dice choice; expected HIGH, LOW, or SEVEN"));
		return;
	}

	TSharedPtr<FJsonObject> Body = MakeShared<FJsonObject>();
	Body->SetNumberField(TEXT("bet"), Bet);
	Body->SetStringField(TEXT("choice"), NormalizedChoice);
	Body->SetStringField(TEXT("currency"), NormalizeCasinoCurrency(Currency));
	Dispatch(TEXT("Casino"), TEXT("/casino/dice"), TEXT("POST"), Body, true);
}

void UVidaLocaMmoSubsystem::StartBlackjack(double Bet, const FString& Currency)
{
	TSharedPtr<FJsonObject> Body = MakeShared<FJsonObject>();
	Body->SetNumberField(TEXT("bet"), Bet);
	Body->SetStringField(TEXT("currency"), NormalizeCasinoCurrency(Currency));
	Dispatch(TEXT("Casino"), TEXT("/casino/blackjack/start"), TEXT("POST"), Body, true);
}

void UVidaLocaMmoSubsystem::BlackjackAction(const FString& HandId, const FString& Action)
{
	const FString CleanHandId = HandId.TrimStartAndEnd();
	const FString NormalizedAction = Action.TrimStartAndEnd().ToUpper();
	if (CleanHandId.IsEmpty())
	{
		OnMmoResponse.Broadcast(TEXT("Casino"), TEXT("/casino/blackjack/action"), false, TEXT("handId is required"));
		return;
	}
	if (NormalizedAction != TEXT("HIT") && NormalizedAction != TEXT("STAND") && NormalizedAction != TEXT("DOUBLE"))
	{
		OnMmoResponse.Broadcast(TEXT("Casino"), TEXT("/casino/blackjack/action"), false, TEXT("Invalid blackjack action; expected HIT, STAND, or DOUBLE"));
		return;
	}

	TSharedPtr<FJsonObject> Body = MakeShared<FJsonObject>();
	Body->SetStringField(TEXT("handId"), CleanHandId);
	Body->SetStringField(TEXT("action"), NormalizedAction);
	Dispatch(TEXT("Casino"), TEXT("/casino/blackjack/action"), TEXT("POST"), Body, true);
}

void UVidaLocaMmoSubsystem::PlaySlots(double Bet, const FString& Currency)
{
	TSharedPtr<FJsonObject> Body = MakeShared<FJsonObject>();
	Body->SetNumberField(TEXT("bet"), Bet);
	Body->SetStringField(TEXT("currency"), NormalizeCasinoCurrency(Currency));
	Dispatch(TEXT("Casino"), TEXT("/casino/slots"), TEXT("POST"), Body, true);
}

void UVidaLocaMmoSubsystem::FetchPokerTables()
{
	Dispatch(TEXT("Casino"), TEXT("/casino/poker/tables"), TEXT("GET"));
}

void UVidaLocaMmoSubsystem::JoinPokerTable(const FString& TableId)
{
	const FString CleanId = TableId.TrimStartAndEnd();
	if (CleanId.IsEmpty())
	{
		OnMmoResponse.Broadcast(TEXT("Casino"), TEXT("/casino/poker/tables/join"), false, TEXT("tableId is required"));
		return;
	}
	Dispatch(TEXT("Casino"), FString::Printf(TEXT("/casino/poker/tables/%s/join"), *CleanId), TEXT("POST"), nullptr, true);
}

void UVidaLocaMmoSubsystem::CreatePokerTable(const FString& Name, int32 BuyInVc)
{
	TSharedPtr<FJsonObject> Body = MakeShared<FJsonObject>();
	Body->SetStringField(TEXT("name"), Name.TrimStartAndEnd());
	Body->SetNumberField(TEXT("buyInVidaCoins"), FMath::Max(0, BuyInVc));
	Body->SetNumberField(TEXT("maxPlayers"), 6);
	Dispatch(TEXT("Casino"), TEXT("/casino/poker/tables"), TEXT("POST"), Body, true);
}

void UVidaLocaMmoSubsystem::StartPokerTable(const FString& TableId)
{
	const FString CleanId = TableId.TrimStartAndEnd();
	if (CleanId.IsEmpty()) return;
	Dispatch(TEXT("Casino"), FString::Printf(TEXT("/casino/poker/tables/%s/start"), *CleanId), TEXT("POST"), nullptr, true);
}

void UVidaLocaMmoSubsystem::PokerAction(const FString& TableId, const FString& Action, int32 RaiseAmount)
{
	const FString CleanId = TableId.TrimStartAndEnd();
	if (CleanId.IsEmpty()) return;
	TSharedPtr<FJsonObject> Body = MakeShared<FJsonObject>();
	Body->SetStringField(TEXT("action"), Action.TrimStartAndEnd().ToUpper());
	if (RaiseAmount > 0)
	{
		Body->SetNumberField(TEXT("amount"), RaiseAmount);
	}
	Dispatch(TEXT("Casino"), FString::Printf(TEXT("/casino/poker/tables/%s/action"), *CleanId), TEXT("POST"), Body, true);
}

void UVidaLocaMmoSubsystem::PokerNextHand(const FString& TableId)
{
	const FString CleanId = TableId.TrimStartAndEnd();
	if (CleanId.IsEmpty()) return;
	Dispatch(TEXT("Casino"), FString::Printf(TEXT("/casino/poker/tables/%s/next-hand"), *CleanId), TEXT("POST"), nullptr, true);
}

// --- Story Mode (+18) ---
void UVidaLocaMmoSubsystem::FetchStoryState()
{
	Dispatch(TEXT("Story"), TEXT("/story/state"), TEXT("GET"));
}

void UVidaLocaMmoSubsystem::MakeStoryChoice(const FString& ChapterId, const FString& ChoiceId)
{
	TSharedPtr<FJsonObject> Body = MakeShared<FJsonObject>();
	Body->SetStringField(TEXT("chapterId"), ChapterId.TrimStartAndEnd());
	Body->SetStringField(TEXT("choiceId"), ChoiceId.TrimStartAndEnd());
	Dispatch(TEXT("Story"), TEXT("/story/choose"), TEXT("POST"), Body, true);
}

// --- Clans & Territories ---
void UVidaLocaMmoSubsystem::FetchMyClan()
{
	Dispatch(TEXT("Clans"), TEXT("/clans/my"), TEXT("GET"));
}

void UVidaLocaMmoSubsystem::CreateClan(const FString& Name, const FString& Tag)
{
	TSharedPtr<FJsonObject> Body = MakeShared<FJsonObject>();
	Body->SetStringField(TEXT("name"), Name.TrimStartAndEnd());
	Body->SetStringField(TEXT("tag"), Tag.TrimStartAndEnd().ToUpper());
	Dispatch(TEXT("Clans"), TEXT("/clans/create"), TEXT("POST"), Body, true);
}

void UVidaLocaMmoSubsystem::JoinClan(const FString& ClanId)
{
	Dispatch(TEXT("Clans"), FString::Printf(TEXT("/clans/join/%s"), *ClanId), TEXT("POST"), nullptr, true);
}

void UVidaLocaMmoSubsystem::DonateToClan(double Amount)
{
	TSharedPtr<FJsonObject> Body = MakeShared<FJsonObject>();
	Body->SetNumberField(TEXT("amount"), Amount);
	Dispatch(TEXT("Clans"), TEXT("/clans/donate"), TEXT("POST"), Body, true);
}

void UVidaLocaMmoSubsystem::FetchClanTerritories()
{
	Dispatch(TEXT("Clans"), TEXT("/clans/territories"), TEXT("GET"));
}

void UVidaLocaMmoSubsystem::ClaimTerritory(const FString& TerritoryId)
{
	Dispatch(TEXT("Clans"), FString::Printf(TEXT("/clans/territories/%s/claim"), *TerritoryId), TEXT("POST"), nullptr, true);
}

void UVidaLocaMmoSubsystem::CollectTerritoryTax(const FString& TerritoryId)
{
	Dispatch(TEXT("Clans"), FString::Printf(TEXT("/clans/territories/%s/collect"), *TerritoryId), TEXT("POST"), nullptr, true);
}

// --- Factions & Police ---
void UVidaLocaMmoSubsystem::FetchFactions()
{
	Dispatch(TEXT("Factions"), TEXT("/factions"), TEXT("GET"));
}

void UVidaLocaMmoSubsystem::JoinFaction(const FString& FactionCode)
{
	TSharedPtr<FJsonObject> Body = MakeShared<FJsonObject>();
	Body->SetStringField(TEXT("faction"), FactionCode);
	Dispatch(TEXT("Factions"), TEXT("/factions/join"), TEXT("POST"), Body, true);
}

void UVidaLocaMmoSubsystem::FetchWantedList()
{
	Dispatch(TEXT("Factions"), TEXT("/factions/wanted"), TEXT("GET"));
}

void UVidaLocaMmoSubsystem::InterceptSuspect(const FString& SuspectPlayerId)
{
	TSharedPtr<FJsonObject> Body = MakeShared<FJsonObject>();
	Body->SetStringField(TEXT("suspectPlayerId"), SuspectPlayerId);
	Dispatch(TEXT("Factions"), TEXT("/factions/intercept"), TEXT("POST"), Body, true);
}

void UVidaLocaMmoSubsystem::PayBail()
{
	Dispatch(TEXT("Factions"), TEXT("/factions/bail"), TEXT("POST"), nullptr, true);
}
