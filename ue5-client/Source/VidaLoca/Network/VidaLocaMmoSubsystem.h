#pragma once

#include "CoreMinimal.h"
#include "Subsystems/GameInstanceSubsystem.h"
#include "VidaLocaMmoSubsystem.generated.h"

DECLARE_DYNAMIC_MULTICAST_DELEGATE_FourParams(
	FOnMmoEndpointResponse,
	const FString&, AppId,
	const FString&, Endpoint,
	bool, bSuccess,
	const FString&, PayloadOrError);

UCLASS()
class VIDALOCA_API UVidaLocaMmoSubsystem : public UGameInstanceSubsystem
{
	GENERATED_BODY()

public:
	UPROPERTY(BlueprintAssignable, Category = "VidaLoca|MMO")
	FOnMmoEndpointResponse OnMmoResponse;

	// --- Shop & Inventory ---
	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Shop")
	void FetchShopCatalog();

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Shop")
	void BuyShopItem(const FString& TemplateId, int32 Quantity = 1, const FString& Currency = TEXT("EUR"));

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Shop")
	void EquipInventoryItem(const FString& ItemId);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Shop")
	void UseInventoryItem(const FString& ItemId);

	// --- VIP & P2P Marketplace ---
	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Marketplace")
	void FetchVipShop();

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Marketplace")
	void BuyVipOffer(const FString& OfferId);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Marketplace")
	void FetchMarketListings();

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Marketplace")
	void BuyMarketListing(const FString& ListingId);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Marketplace")
	void CancelMarketListing(const FString& ListingId);

	// --- Missions & Co-op ---
	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Missions")
	void FetchMissionTemplates();

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Missions")
	void FetchMyMissions();

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Missions")
	void StartMission(const FString& TemplateId);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Missions")
	void AdvanceMission(const FString& MissionId);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Missions")
	void ClaimMissionReward(const FString& MissionId);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Missions")
	void CreateCoopSquad(const FString& TemplateId);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Missions")
	void JoinCoopSquad(const FString& SquadCode);

	// --- Heists ---
	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Heists")
	void FetchHeists();

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Heists")
	void CreateHeistLobby(const FString& HeistId);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Heists")
	void JoinHeistLobby(const FString& LobbyId, const FString& Role = TEXT("DRIVER"));

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Heists")
	void ExecuteHeistLobby(const FString& LobbyId);

	// --- Vehicles ---
	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Vehicles")
	void FetchVehicleCatalog();

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Vehicles")
	void BuyVehicle(const FString& TemplateId, const FString& Currency = TEXT("EUR"));

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Vehicles")
	void SetPrimaryVehicle(const FString& VehicleId);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Vehicles")
	void RepairVehicle(const FString& VehicleId);

	// --- Properties ---
	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Properties")
	void FetchPropertyCatalog();

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Properties")
	void BuyProperty(const FString& TemplateId);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Properties")
	void CollectPropertyRent(const FString& PropertyId);

	// --- Casino (+18) ---
	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Casino")
	void FetchCasinoStatus();

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Casino")
	void PlayRoulette(double Bet, const FString& BetType, int32 Number = -1, const FString& Currency = TEXT("EUR"));

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Casino")
	void PlayDice(double Bet, const FString& Choice = TEXT("SEVEN"), const FString& Currency = TEXT("EUR"));

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Casino")
	void StartBlackjack(double Bet, const FString& Currency = TEXT("EUR"));

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Casino")
	void BlackjackAction(const FString& HandId, const FString& Action = TEXT("HIT"));

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Casino")
	void PlaySlots(double Bet, const FString& Currency = TEXT("EUR"));

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Casino")
	void FetchPokerTables();

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Casino")
	void JoinPokerTable(const FString& TableId);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Casino")
	void CreatePokerTable(const FString& Name = TEXT("Mesa VIP Madrid"), int32 BuyInVc = 0);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Casino")
	void StartPokerTable(const FString& TableId);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Casino")
	void PokerAction(const FString& TableId, const FString& Action = TEXT("CALL"), int32 RaiseAmount = 0);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Casino")
	void PokerNextHand(const FString& TableId);

	// --- Story Mode (+18) ---
	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Story")
	void FetchStoryState();

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Story")
	void MakeStoryChoice(const FString& ChapterId, const FString& ChoiceId);

	// --- Clans & Territories ---
	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Clans")
	void FetchMyClan();

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Clans")
	void CreateClan(const FString& Name, const FString& Tag);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Clans")
	void JoinClan(const FString& ClanId);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Clans")
	void DonateToClan(double Amount);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Clans")
	void FetchClanTerritories();

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Clans")
	void ClaimTerritory(const FString& TerritoryId);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Clans")
	void CollectTerritoryTax(const FString& TerritoryId);

	// --- Factions & Police ---
	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Factions")
	void FetchFactions();

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Factions")
	void JoinFaction(const FString& FactionCode);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Factions")
	void FetchWantedList();

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Factions")
	void InterceptSuspect(const FString& SuspectPlayerId);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|MMO|Factions")
	void PayBail();

private:
	void Dispatch(
		const FString& AppId,
		const FString& Endpoint,
		const FString& Verb,
		const TSharedPtr<class FJsonObject>& Body = nullptr,
		bool bRefreshProfile = false);
};
